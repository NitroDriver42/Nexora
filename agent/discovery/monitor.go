package discovery

import (
	"context"
	"errors"
	"fmt"
	"math"
	"net/netip"
	"slices"
	"sync"
	"time"

	"nexora/agent/core"
)

const (
	measureEvery    = time.Minute
	metricsEvery    = 5 * time.Minute  // gemiddelden en sensoren
	neighboursEvery = 10 * time.Minute // LLDP en CDP
	echoes          = 3
	measureWorkers  = 32
	devicesPerCall  = 20
	metricsPerCall  = 1000
	maxWaiting      = 50_000         // metingen die wachten op een bereikbare server
	keepTargets     = 24 * time.Hour // hoe lang de laatste lijst geldt zonder contact; oudere metingen neemt NEXORA niet aan
)

// target is een bevestigd apparaat dat gemeten mag worden, zoals NEXORA het opgeeft.
type target struct {
	ID    string   `json:"id"`
	IP    string   `json:"ip"`
	MAC   string   `json:"mac"`
	SNMP  bool     `json:"snmp"`
	Ports []string `json:"ports"`
}

type measured struct {
	ID         string       `json:"id"`
	Reachable  bool         `json:"reachable"`
	Problem    string       `json:"problem,omitempty"`
	UptimeS    int64        `json:"uptime_s,omitempty"`
	Ports      []portReport `json:"ports,omitempty"`
	Neighbours []Neighbour  `json:"neighbours,omitempty"`
}

type portReport struct {
	Name      string   `json:"name"`
	Alias     string   `json:"alias,omitempty"`
	Status    string   `json:"status"`
	SpeedMbps int      `json:"speed_mbps,omitempty"`
	InMbps    *float64 `json:"in_mbps,omitempty"`
	OutMbps   *float64 `json:"out_mbps,omitempty"`
}

type metric struct {
	ID    string    `json:"id"`
	Name  string    `json:"name"`
	Value float64   `json:"value"`
	At    time.Time `json:"at"`
}

type measureCall struct {
	Targets bool       `json:"targets,omitempty"`
	Devices []measured `json:"devices,omitempty"`
	Metrics []metric   `json:"metrics,omitempty"`
}

type measureReply struct {
	Collector bool     `json:"collector"`
	Targets   []target `json:"targets"`
}

type counters struct {
	in, out uint64
	at      time.Time
}

// history is wat we tussen twee rondes van een apparaat onthouden.
type history struct {
	ask                   Ask
	ports                 []string // poorten met een netwerkapparaat erachter
	counters              map[string]counters
	sent, answered        int
	total                 time.Duration
	nextMetrics, nextLink time.Time
}

// Monitor meet elke minuut de bevestigde apparaten. Hij draait naast de scans, zodat een lange scan niets ophoudt.
type Monitor struct {
	Store  *core.Store
	Prober Prober
	Log    core.Logger

	every, spread, pause time.Duration
	now                  func() time.Time
	devices              map[string]*history
	targets              []target // de laatst ontvangen lijst
	targetsAt            time.Time
	waiting              []metric
	lastProblem          string
	lastCount            int
}

func NewMonitor(store *core.Store, prober Prober, log core.Logger) *Monitor {
	return &Monitor{Store: store, Prober: prober, Log: log, every: measureEvery, spread: 20 * time.Second, pause: 200 * time.Millisecond,
		now: time.Now, devices: map[string]*history{}}
}

// Run draait tot ctx stopt.
func (m *Monitor) Run(ctx context.Context) {
	timer := time.NewTimer(min(m.every, 15*time.Second))
	defer timer.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-timer.C:
		}
		start := time.Now()
		err := m.Round(ctx)
		wait := max(m.every-time.Since(start), time.Second)
		if errors.Is(err, core.ErrRefused) {
			wait = time.Hour
		}
		text := ""
		if err != nil && ctx.Err() == nil {
			text = err.Error()
		}
		if text != "" && text != m.lastProblem {
			m.Log.Printf("meten: %s", text)
		}
		m.lastProblem = text
		timer.Reset(wait)
	}
}

// Round haalt de lijst op, meet en stuurt op. Zonder toestemming op deze computer gaat er niets over de lijn.
func (m *Monitor) Round(ctx context.Context) error {
	settings, enabled, err := LoadSettings(m.Store)
	if err != nil || !enabled {
		return err
	}
	config, err := m.Store.LoadConfig()
	if err != nil {
		return err
	}
	client, err := core.NewClient(config.Server)
	if err != nil {
		return err
	}
	call := func(in measureCall) (measureReply, error) {
		var out measureReply
		err := client.Call(ctx, "/api/v1/collector/measurements", config.Credential, in, &out)
		return out, err
	}
	reply, err := call(measureCall{Targets: true})
	offline := err
	switch {
	case err == nil:
		m.targets, m.targetsAt = reply.Targets, m.now()
	case ctx.Err() != nil:
		return ctx.Err()
	case errors.Is(err, core.ErrRefused):
		m.targets, m.waiting = nil, nil
		return fmt.Errorf("lijst ophalen: %w", err)
	case len(m.targets) == 0 || m.now().Sub(m.targetsAt) > keepTargets:
		return fmt.Errorf("lijst ophalen: %w", err)
	}
	// NEXORA is onbereikbaar: blijf meten met de laatste lijst. De metingen gaan later met hun eigen tijd mee.
	creds, problem := LoadCredentials(m.Store)

	seen, jobs := map[string]bool{}, []job{}
	refused := 0
	for _, t := range m.targets {
		addr, err := netip.ParseAddr(t.IP)
		// Net als bij scannen: NEXORA kan niets laten meten dat hier niet is toegestaan.
		if err != nil || seen[t.ID] || !Contains(settings.Subnets, netip.PrefixFrom(addr, addr.BitLen())) {
			refused++
			continue
		}
		seen[t.ID] = true
		if m.devices[t.ID] == nil {
			m.devices[t.ID] = &history{counters: map[string]counters{}}
		}
		j := job{target: t, addr: addr, past: m.devices[t.ID]}
		if t.SNMP {
			j.cred = credentialFor(creds, addr)
		}
		jobs = append(jobs, j)
	}
	for id := range m.devices {
		if !seen[id] {
			delete(m.devices, id)
		}
	}
	if len(jobs) != m.lastCount {
		m.Log.Printf("meten: %d netwerkapparaten worden elke minuut gemeten", len(jobs))
		m.lastCount = len(jobs)
	}
	if refused > 0 {
		problem = errors.Join(problem, fmt.Errorf("%d apparaten liggen buiten wat op deze computer is toegestaan; zie collector enable", refused))
	}
	results := m.measureAll(ctx, jobs)
	if ctx.Err() != nil {
		return ctx.Err() // half gemeten zou een apparaat ten onrechte onbereikbaar noemen
	}
	if offline != nil {
		m.trim()
		return errors.Join(problem, fmt.Errorf("NEXORA is niet bereikbaar, metingen blijven bewaard: %w", offline))
	}
	return errors.Join(problem, m.deliver(results, call))
}

type job struct {
	target target
	addr   netip.Addr
	cred   *Credential
	past   *history
}

// measureAll spreidt de apparaten over de eerste seconden van de minuut, zodat er geen piek ontstaat.
func (m *Monitor) measureAll(ctx context.Context, jobs []job) []measured {
	if len(jobs) == 0 {
		return nil
	}
	var mu sync.Mutex
	var out []measured
	queue := make(chan job)
	var wg sync.WaitGroup
	for range min(measureWorkers, len(jobs)) {
		wg.Go(func() {
			for j := range queue {
				r, metrics := m.measure(ctx, j)
				mu.Lock()
				out = append(out, r)
				m.waiting = append(m.waiting, metrics...)
				mu.Unlock()
			}
		})
	}
	ticker := time.NewTicker(max(m.spread/time.Duration(len(jobs)), time.Microsecond))
	defer ticker.Stop()
	for _, j := range jobs {
		select {
		case <-ctx.Done():
		case <-ticker.C:
			queue <- j
		}
	}
	close(queue)
	wg.Wait()
	return out
}

func (m *Monitor) measure(ctx context.Context, j job) (measured, []metric) {
	r := measured{ID: j.target.ID}
	if m.Prober.OnLink(j.addr) {
		mac := m.Prober.MAC(ctx, j.addr)
		if mac == "" {
			return r, nil
		}
		// Adressen worden hergebruikt: antwoordt er een ander apparaat, dan zegt dat niets over dit apparaat.
		if j.target.MAC != "" && mac != j.target.MAC {
			r.Problem = "other_device"
			return r, nil
		}
		r.Reachable = true
	}
	h := j.past
	for i := range echoes {
		if i > 0 {
			select {
			case <-ctx.Done():
				return r, nil
			case <-time.After(m.pause):
			}
		}
		h.sent++
		if took, ok := m.Prober.Echo(ctx, j.addr); ok {
			h.answered, h.total, r.Reachable = h.answered+1, h.total+took, true
		}
	}
	if !r.Reachable {
		return r, nil
	}
	now := m.now()
	slow := !now.Before(h.nextMetrics)
	var metrics []metric
	add := func(name string, value float64) {
		metrics = append(metrics, metric{ID: r.ID, Name: name, Value: value, At: now.UTC().Truncate(time.Millisecond)})
	}
	if slow {
		// Blokkeert een apparaat ping, dan weten we niets over vertraging en verlies; dat is geen 100% verlies.
		if h.answered > 0 {
			add("latency_ms", math.Round(float64(h.total)/float64(h.answered)/float64(time.Millisecond)*100)/100)
			add("packet_loss_percent", math.Round(1000*float64(h.sent-h.answered)/float64(h.sent))/10)
		}
		h.sent, h.answered, h.total, h.nextMetrics = 0, 0, 0, now.Add(metricsEvery-10*time.Second)
	}
	if j.cred == nil || ctx.Err() != nil {
		return r, metrics
	}
	h.ask.Sensors, h.ask.Neighbours = slow, !now.Before(h.nextLink)
	h.ask.Ports = slices.Concat(j.target.Ports, h.ports)
	reading, ok := m.Prober.Poll(ctx, j.addr, *j.cred, &h.ask)
	if !ok {
		return r, metrics
	}
	r.UptimeS = reading.UptimeS
	if reading.CPU != nil {
		add("cpu_percent", *reading.CPU)
	}
	if reading.TempC != nil {
		add("temperature_c", *reading.TempC)
	}
	if h.ask.Neighbours {
		r.Neighbours, h.ports, h.nextLink = reading.Neighbours, nil, now.Add(neighboursEvery-10*time.Second)
		for _, n := range reading.Neighbours {
			h.ports = append(h.ports, n.Port)
		}
	}
	for _, p := range reading.Ports {
		r.Ports = append(r.Ports, h.traffic(p, now))
	}
	return r, metrics
}

// traffic rekent de tellers om naar Mbps. Zonder vorige stand, of na een herstart van het apparaat, blijft het leeg.
func (h *history) traffic(p Port, now time.Time) portReport {
	out := portReport{Name: p.Name, Alias: p.Alias, Status: p.Status, SpeedMbps: p.SpeedMbps}
	last, known := h.counters[p.Name]
	if !p.Counted {
		delete(h.counters, p.Name)
		return out
	}
	h.counters[p.Name] = counters{p.In, p.Out, now}
	seconds := now.Sub(last.at).Seconds()
	if !known || seconds < 1 || seconds > 600 || p.In < last.in || p.Out < last.out {
		return out
	}
	rate := func(delta uint64) *float64 {
		v := math.Round(float64(delta)*8/seconds/1000) / 1000
		return &v
	}
	out.InMbps, out.OutMbps = rate(p.In-last.in), rate(p.Out-last.out)
	return out
}

// deliver stuurt alles in delen. De toestand van nu is later niets meer waard en gaat bij een storing verloren;
// metingen dragen hun eigen tijdstip en blijven wachten.
func (m *Monitor) deliver(results []measured, call func(measureCall) (measureReply, error)) error {
	m.trim()
	for len(results) > 0 || len(m.waiting) > 0 {
		d, n := min(devicesPerCall, len(results)), min(metricsPerCall, len(m.waiting))
		_, err := call(measureCall{Devices: results[:d], Metrics: m.waiting[:n]})
		if err != nil && !errors.Is(err, core.ErrRejected) {
			return fmt.Errorf("metingen versturen: %w", err)
		}
		results, m.waiting = results[d:], m.waiting[n:]
		if err != nil { // de server neemt dit bericht nooit aan; de rest misschien wel
			m.Log.Printf("meten: bericht geweigerd: %v", err)
		}
	}
	return nil
}

// trim laat de oudste metingen vallen als er te veel wachten.
func (m *Monitor) trim() {
	if extra := len(m.waiting) - maxWaiting; extra > 0 {
		m.waiting = slices.Clone(m.waiting[extra:])
	}
}
