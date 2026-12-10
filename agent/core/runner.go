package core

import (
	"context"
	"math/rand/v2"
	"time"
)

const (
	Interval          = 60 * time.Second
	inventoryInterval = 24 * time.Hour
	inventoryRetry    = time.Hour
	refusedRetry      = time.Hour
	maxBackoff        = 15 * time.Minute
	// Na een storing de achterstand geleidelijk versturen, zodat veel agents achter één adres de limiet niet opmaken.
	sendPerTick = 20
)

// Collector leest het apparaat uit; alleen-lezen.
type Collector interface {
	Sample() (Sample, error)
	Inventory(context.Context) (*Inventory, error)
}

type Logger interface {
	Printf(format string, args ...any)
}

type inventoryResult struct {
	inv *Inventory
	err error
}

type Runner struct {
	Client    *Client
	Store     *Store
	Collector Collector
	Log       Logger
	Now       func() time.Time

	config      Config
	state       State
	failures    int
	nextSend    time.Time
	refused     bool
	nextInv     time.Time
	invRunning  bool
	invResult   chan inventoryResult
	pendingInv  *Inventory
	lastFailure string
}

// NewRunner laadt de koppeling; zonder koppeling volgt ErrNotEnrolled.
func NewRunner(store *Store, collector Collector, log Logger) (*Runner, error) {
	config, err := store.LoadConfig()
	if err != nil {
		return nil, err
	}
	client, err := NewClient(config.Server)
	if err != nil {
		return nil, err
	}
	r := &Runner{Client: client, Store: store, Collector: collector, Log: log, Now: time.Now,
		config: config, state: store.LoadState(), invResult: make(chan inventoryResult, 1)}
	if r.state.LastInventoryVersion == Version {
		r.nextInv = r.state.LastInventory.Add(inventoryInterval)
	}
	return r, nil
}

// Run draait tot ctx stopt. De eerste meting volgt na enkele seconden, gespreid zodat niet alle apparaten
// na een stroomstoring tegelijk melden.
func (r *Runner) Run(ctx context.Context) {
	r.Log.Printf("agent %s gestart voor %s", Version, r.config.Server)
	timer := time.NewTimer(2*time.Second + rand.N(8*time.Second))
	defer timer.Stop()
	for {
		select {
		case <-ctx.Done():
			r.Log.Printf("agent gestopt")
			return
		case <-timer.C:
			timer.Reset(Interval)
			r.Tick(ctx)
		case res := <-r.invResult:
			r.takeInventory(res)
		}
	}
}

// Tick meet, bewaart en verstuurt.
func (r *Runner) Tick(ctx context.Context) {
	now := r.Now()
	// Een ingetrokken sleutel wordt nooit meer geldig; alleen elk uur nog één poging, voor het geval een proxy weigerde.
	if r.refused && now.Before(r.nextSend) {
		return
	}
	r.startInventory(ctx, now)

	sample, err := r.Collector.Sample()
	if err != nil {
		r.Log.Printf("meting onvolledig: %v", err)
	}
	for i := range sample.Metrics {
		sample.Metrics[i].At = now
	}
	r.state.LastSequence = max(r.state.LastSequence+1, now.UnixMilli())
	batch := &Batch{Sequence: r.state.LastSequence, CreatedAt: now, IntervalS: int(Interval / time.Second),
		UptimeS: sample.UptimeSeconds, Metrics: sample.Metrics, Inventory: r.pendingInv}
	dropped, err := r.Store.Enqueue(batch)
	if err != nil {
		r.Log.Printf("wachtrij niet beschikbaar: %v", err)
	} else if r.pendingInv != nil {
		r.pendingInv = nil
		r.state.LastInventory, r.state.LastInventoryVersion = now, Version
	}
	if dropped > 0 {
		r.Log.Printf("wachtrij vol: %d oudste metingen vervallen", dropped)
	}
	if !now.Before(r.nextSend) {
		r.flush(ctx)
	}
	if err := r.Store.SaveState(r.state); err != nil {
		r.Log.Printf("voortgang niet opgeslagen: %v", err)
	}
}

func (r *Runner) flush(ctx context.Context) {
	for i, seq := range r.Store.Queue() {
		if i == sendPerTick || ctx.Err() != nil {
			return
		}
		batch := r.Store.Load(seq, r.Now())
		if batch == nil {
			continue
		}
		body, err := batch.Body(r.Now(), time.Duration(r.state.ClockOffsetMs)*time.Millisecond)
		if err != nil {
			r.Log.Printf("batch %d is onleesbaar en vervalt: %v", seq, err)
			r.Store.Remove(seq)
			continue
		}
		res := r.Client.Send(ctx, r.config.Credential, body)
		if ctx.Err() != nil {
			return
		}
		r.SetClock(res.ServerTime)
		if !r.handle(seq, res) {
			return
		}
	}
}

// handle verwerkt het antwoord en zegt of de volgende batch verstuurd mag worden.
func (r *Runner) handle(seq int64, res Result) bool {
	now := r.Now()
	switch res.Outcome {
	case Accepted, Drop:
		r.Store.Remove(seq)
		if r.failures > 0 || r.refused {
			r.Log.Printf("verbinding hersteld")
		}
		r.failures, r.refused, r.nextSend, r.lastFailure = 0, false, time.Time{}, ""
		if res.Outcome == Drop {
			r.state.LastError = res.Detail
			r.Log.Printf("batch %d geweigerd en vervallen: %s", seq, res.Detail)
			return true
		}
		r.state.LastSuccess, r.state.LastError = now, ""
		if res.Detail != "" {
			r.Log.Printf("%s", res.Detail)
		}
		return true
	case Refused:
		if !r.refused {
			r.Log.Printf("toegang geweigerd (%s); sluit dit apparaat opnieuw aan in NEXORA", res.Detail)
		}
		r.refused, r.nextSend = true, now.Add(refusedRetry)
	default:
		r.failures++
		wait := res.RetryAfter
		if wait == 0 {
			wait = min(30*time.Second<<min(r.failures-1, 10), maxBackoff)
			wait += rand.N(wait/5 + 1)
		}
		r.nextSend = now.Add(wait)
		if r.failures == 1 || res.Detail != r.lastFailure {
			r.Log.Printf("versturen mislukt, metingen blijven bewaard: %s", res.Detail)
		}
		r.lastFailure = res.Detail
	}
	r.state.LastError = res.Detail
	return false
}

// SetClock onthoudt de afwijking van de lokale klok. De Date-header telt in hele seconden, dus kleine verschillen tellen niet.
func (r *Runner) SetClock(server time.Time) {
	if server.IsZero() {
		return
	}
	r.state.ClockOffsetMs = ClockOffset(server, r.Now()).Milliseconds()
}

// ClockOffset geeft servertijd min lokale tijd, of 0 als het verschil hoogstens 5 seconden is.
func ClockOffset(server, local time.Time) time.Duration {
	if server.IsZero() {
		return 0
	}
	offset := server.Sub(local)
	if offset.Abs() <= 5*time.Second {
		return 0
	}
	return offset
}

// startInventory draait op de achtergrond: het uitlezen kan langer duren dan een heartbeat.
func (r *Runner) startInventory(ctx context.Context, now time.Time) {
	if r.invRunning || r.pendingInv != nil || now.Before(r.nextInv) {
		return
	}
	r.invRunning = true
	go func() {
		inv, err := r.Collector.Inventory(ctx)
		r.invResult <- inventoryResult{inv, err}
	}()
}

func (r *Runner) takeInventory(res inventoryResult) {
	r.invRunning = false
	if res.err != nil {
		r.nextInv = r.Now().Add(inventoryRetry)
		r.Log.Printf("inventaris mislukt, over een uur opnieuw: %v", res.err)
		return
	}
	r.nextInv = r.Now().Add(inventoryInterval)
	r.pendingInv = res.inv // gaat mee met de volgende heartbeat
	r.Log.Printf("inventaris gelezen: %d programma's", len(res.inv.Software))
}
