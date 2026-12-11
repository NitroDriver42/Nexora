package discovery

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"net/netip"
	"sync/atomic"
	"time"

	"nexora/agent/core"
)

const (
	maxPerReport = 100
	pollEvery    = time.Minute
	reportEvery  = 20 * time.Second
)

type scope struct {
	ID      string `json:"id"`
	CIDR    string `json:"cidr"`
	Rate    int    `json:"rate_per_second"`
	UseSNMP bool   `json:"use_snmp"`
	Due     bool   `json:"due"`
	RunForS *int   `json:"run_for_s"` // seconden tot het einde van het tijdvenster; leeg is geen venster
}

type configReply struct {
	Scopes []scope `json:"scopes"`
}

type report struct {
	ScanID  string `json:"scan_id"`
	ScopeID string `json:"scope_id"`
	State   string `json:"state"`
	Probed  int    `json:"hosts_probed"`
	Error   string `json:"error,omitempty"`
	Hosts   []Host `json:"hosts,omitempty"`
}

type reportReply struct {
	Continue bool `json:"continue"`
}

// Loop vraagt elke minuut wat er gescand mag worden en voert dat uit, één subnet tegelijk.
type Loop struct {
	Store  *core.Store
	Prober Prober
	Log    core.Logger

	poll, reportEach time.Duration
	lastProblem      string
}

func NewLoop(store *core.Store, prober Prober, log core.Logger) *Loop {
	return &Loop{Store: store, Prober: prober, Log: log, poll: pollEvery, reportEach: reportEvery}
}

// Run draait tot ctx stopt. Staat de collectorrol lokaal uit, dan gaat er niets over de lijn.
func (l *Loop) Run(ctx context.Context) {
	timer := time.NewTimer(min(l.poll, 10*time.Second))
	defer timer.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-timer.C:
		}
		wait := l.poll
		err := l.Tick(ctx)
		if errors.Is(err, core.ErrRefused) {
			wait = time.Hour
		}
		l.problem(err)
		timer.Reset(wait)
	}
}

// problem schrijft een fout één keer in het logboek, niet elke minuut.
func (l *Loop) problem(err error) {
	text := ""
	if err != nil && !errors.Is(err, context.Canceled) {
		text = err.Error()
	}
	if text != "" && text != l.lastProblem {
		l.Log.Printf("netwerkdetectie: %s", text)
	}
	l.lastProblem = text
}

func texts(list []netip.Prefix) []string {
	out := make([]string, len(list))
	for i, p := range list {
		out[i] = p.String()
	}
	return out
}

// Tick haalt de configuratie op en voert de scans uit die aan de beurt zijn.
func (l *Loop) Tick(ctx context.Context) error {
	settings, enabled, err := LoadSettings(l.Store)
	if err != nil || !enabled {
		return err
	}
	config, err := l.Store.LoadConfig()
	if err != nil {
		return err
	}
	client, err := core.NewClient(config.Server)
	if err != nil {
		return err
	}
	creds, credErr := LoadCredentials(l.Store)
	var snmp []netip.Prefix
	for _, c := range creds {
		snmp = append(snmp, c.Subnet)
	}
	var reply configReply
	if err := client.Call(ctx, "/api/v1/collector/config", config.Credential,
		map[string]any{"agent_version": core.Version, "subnets": texts(settings.Subnets), "snmp_subnets": texts(snmp)}, &reply); err != nil {
		return fmt.Errorf("configuratie ophalen: %w", err)
	}
	problems := []error{credErr}
	for _, s := range reply.Scopes {
		prefix, err := ParseSubnet(s.CIDR)
		// De server bepaalt niet alleen wat er gescand wordt: zonder toestemming op deze computer gebeurt er niets.
		if err != nil || !Contains(settings.Subnets, prefix) {
			problems = append(problems, fmt.Errorf("%s staat in NEXORA maar is op deze computer niet toegestaan; zie collector enable", clip(s.CIDR, 40)))
			continue
		}
		if !s.Due || ctx.Err() != nil {
			continue
		}
		use := creds
		if !s.UseSNMP {
			use = nil
		}
		problems = append(problems, l.scanScope(ctx, client, config.Credential, s, prefix, use))
	}
	return errors.Join(problems...)
}

// stillAllowed controleert tijdens een scan of de toestemming op deze computer er nog is.
func (l *Loop) stillAllowed(p netip.Prefix) bool {
	settings, enabled, err := LoadSettings(l.Store)
	return err == nil && enabled && Contains(settings.Subnets, p)
}

func (l *Loop) scanScope(ctx context.Context, client *core.Client, credential string, s scope, prefix netip.Prefix, creds []Credential) error {
	scanCtx, stop := context.WithCancelCause(ctx)
	defer stop(nil)
	if s.RunForS != nil {
		var cancel context.CancelFunc
		scanCtx, cancel = context.WithTimeoutCause(scanCtx, time.Duration(*s.RunForS)*time.Second, errors.New("het tijdvenster is voorbij"))
		defer cancel()
	}
	msg := report{ScanID: newID(), ScopeID: s.ID}
	var probed atomic.Int32
	var pending []Host
	total := 0

	// send stuurt de eerste vondsten op. Lukt dat niet, dan blijven ze staan voor de volgende poging.
	send := func(ctx context.Context, state, problem string) error {
		n := min(len(pending), maxPerReport)
		msg.State, msg.Error, msg.Probed, msg.Hosts = state, problem, int(probed.Load()), pending[:n]
		var reply reportReply
		if err := client.Call(ctx, "/api/v1/collector/scans", credential, msg, &reply); err != nil {
			if errors.Is(err, core.ErrRefused) || errors.Is(err, core.ErrRejected) {
				stop(err)
			}
			return err
		}
		pending = pending[n:]
		if state == "running" && !reply.Continue {
			stop(errStopped)
			return errStopped
		}
		return nil
	}

	// Pas na een geslaagde aanmelding gaat er verkeer het netwerk op: elke scan staat dus in het logboek van NEXORA.
	if err := send(scanCtx, "running", ""); err != nil {
		return fmt.Errorf("scan van %s niet gestart: %w", prefix, err)
	}
	hosts := Hosts(prefix)
	l.Log.Printf("scan van %s gestart (%d adressen, hoogstens %d per seconde)", prefix, len(hosts), s.Rate)
	found := make(chan Host, 16)
	go scan(scanCtx, l.Prober, hosts, s.Rate, creds, &probed, found)

	ticker := time.NewTicker(l.reportEach)
	defer ticker.Stop()
	for open := true; open; {
		select {
		case h, ok := <-found:
			if open = ok; ok {
				pending = append(pending, h)
				total++
			}
		case <-ticker.C:
			if !l.stillAllowed(prefix) {
				stop(errors.New("het subnet is op de collector niet meer toegestaan"))
				continue
			}
			_ = send(scanCtx, "running", "") // bij een storing blijven de vondsten staan
		}
	}

	// De afloop melden, ook als de service juist stopt; daarvoor zijn dan enkele seconden.
	cause := context.Cause(scanCtx)
	state, text := "completed", ""
	if int(probed.Load()) < len(hosts) {
		state, text = "aborted", "De agent op de collector is gestopt."
		if cause != nil && !errors.Is(cause, context.Canceled) {
			text = clip("Onderbroken: "+cause.Error()+".", 300)
		}
	}
	var problem error
	if errors.Is(cause, core.ErrRefused) || errors.Is(cause, core.ErrRejected) {
		problem = cause
	} else if !errors.Is(cause, errStopped) { // de server sloot de scan zelf al af
		limit := 2 * time.Minute
		if ctx.Err() != nil {
			limit = 4 * time.Second
		}
		endCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), limit)
		defer cancel()
		problem = l.finish(endCtx, &pending, state, text, send)
	}
	l.Log.Printf("scan van %s %s, %d apparaten gevonden", prefix, map[string]string{"completed": "afgerond", "aborted": "onderbroken"}[state], total)
	if problem != nil {
		return fmt.Errorf("scan van %s niet volledig gemeld: %w", prefix, problem)
	}
	return nil
}

var errStopped = errors.New("gestopt vanuit NEXORA")

// finish stuurt de rest van de vondsten en daarna de afloop, met enkele pogingen bij een storing.
func (l *Loop) finish(ctx context.Context, pending *[]Host, state, text string, send func(context.Context, string, string) error) error {
	wait := min(l.reportEach, 5*time.Second)
	for {
		current, problem := "running", ""
		if len(*pending) <= maxPerReport {
			current, problem = state, text
		}
		err := send(ctx, current, problem)
		if err == nil {
			if current != "running" {
				return nil
			}
			continue
		}
		if errors.Is(err, errStopped) {
			return nil
		}
		if errors.Is(err, core.ErrRefused) || errors.Is(err, core.ErrRejected) {
			return err
		}
		select {
		case <-ctx.Done():
			return err
		case <-time.After(wait):
			wait *= 2
		}
	}
}

// newID maakt een willekeurige UUID (versie 4).
func newID() string {
	var b [16]byte
	rand.Read(b[:])
	b[6], b[8] = b[6]&0x0f|0x40, b[8]&0x3f|0x80
	return fmt.Sprintf("%x-%x-%x-%x-%x", b[:4], b[4:6], b[6:8], b[8:10], b[10:])
}
