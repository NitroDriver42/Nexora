package core

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"
)

const credential = "nxd_" + "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"

// xorProtector is herkenbaar versleuteld, zodat een test kan zien of de sleutel leesbaar op schijf staat.
type xorProtector struct{}

func (xorProtector) Seal(b []byte) ([]byte, error) {
	out := make([]byte, len(b))
	for i := range b {
		out[i] = b[i] ^ 0x5a
	}
	return out, nil
}
func (p xorProtector) Open(b []byte) ([]byte, error) { return p.Seal(b) }

type fakeCollector struct{ inventories int }

func (*fakeCollector) Sample() (Sample, error) {
	return Sample{UptimeSeconds: 100, Metrics: []Metric{{Name: "cpu_percent", Value: 12.5, Unit: "%"}}}, nil
}
func (c *fakeCollector) Inventory(context.Context) (*Inventory, error) {
	c.inventories++
	return &Inventory{OS: &OS{Name: "Windows"}, Software: []Software{{Name: "Nginx"}}, Hardware: &Hardware{Category: "server"}}, nil
}

type memoryLog struct {
	mu   sync.Mutex
	text strings.Builder
}

func (l *memoryLog) Printf(format string, args ...any) {
	l.mu.Lock()
	defer l.mu.Unlock()
	fmt.Fprintf(&l.text, format+"\n", args...)
}

// fakeServer bewaart ontvangen payloads en antwoordt met de volgende status uit de lijst (daarna 202).
type fakeServer struct {
	*httptest.Server
	got      []map[string]any
	statuses []int
	header   http.Header
	date     func() time.Time
}

func newServer(t *testing.T, statuses ...int) *fakeServer {
	f := &fakeServer{statuses: statuses, header: http.Header{}}
	f.Server = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer "+credential || r.URL.Path != "/api/v1/ingest" {
			t.Errorf("onverwacht verzoek: %s", r.URL.Path)
		}
		status := 202
		if len(f.statuses) > 0 {
			status, f.statuses = f.statuses[0], f.statuses[1:]
		}
		for k, v := range f.header {
			w.Header()[k] = v
		}
		if f.date != nil {
			w.Header().Set("Date", f.date().UTC().Format(http.TimeFormat))
		}
		if status == 202 {
			var body map[string]any
			raw, _ := io.ReadAll(r.Body)
			if err := json.Unmarshal(raw, &body); err != nil {
				t.Errorf("geen JSON: %v", err)
			}
			f.got = append(f.got, body)
		}
		w.WriteHeader(status)
		io.WriteString(w, `{"error":"test","rejected_metrics":0}`)
	}))
	t.Cleanup(f.Close)
	return f
}

type harness struct {
	*Runner
	server *fakeServer
	log    *memoryLog
	coll   *fakeCollector
	now    time.Time
}

func setup(t *testing.T, server *fakeServer) *harness {
	store, err := OpenStore(t.TempDir(), xorProtector{})
	if err != nil {
		t.Fatal(err)
	}
	if err := store.SaveConfig(Config{Server: server.URL, ComponentID: "c1", Credential: credential}); err != nil {
		t.Fatal(err)
	}
	h := &harness{server: server, log: &memoryLog{}, coll: &fakeCollector{}, now: time.Now().Truncate(time.Second)}
	h.Runner, err = NewRunner(store, h.coll, h.log)
	if err != nil {
		t.Fatal(err)
	}
	h.Now = func() time.Time { return h.now }
	h.nextInv = h.now.Add(time.Hour) // inventaris staat uit, tenzij een test hem aanzet
	return h
}

func (h *harness) tick(advance time.Duration) {
	h.now = h.now.Add(advance)
	h.Tick(context.Background())
}

func sequences(got []map[string]any) []int64 {
	var out []int64
	for _, b := range got {
		out = append(out, int64(b["sequence"].(float64)))
	}
	return out
}

func TestValidateServer(t *testing.T) {
	for in, want := range map[string]string{
		"https://nexora.example.nl":      "https://nexora.example.nl",
		" https://nexora.example.nl/ ":   "https://nexora.example.nl",
		"http://localhost:3000":          "http://localhost:3000",
		"http://127.0.0.1:3000":          "http://127.0.0.1:3000",
		"http://nexora.example.nl":       "",
		"http://localhost.kwaad.example": "",
		"https://a:b@nexora.example.nl":  "",
		"https://nexora.example.nl/pad":  "",
		"https://nexora.example.nl?x=1":  "",
		"ftp://nexora.example.nl":        "",
		"nexora.example.nl":              "",
		"":                               "",
	} {
		got, err := ValidateServer(in)
		if got != want || (err == nil) != (want != "") {
			t.Errorf("ValidateServer(%q) = %q, %v", in, got, err)
		}
	}
}

func TestCredentialIsNotReadableOnDisk(t *testing.T) {
	dir := t.TempDir()
	store, _ := OpenStore(dir, xorProtector{})
	if _, err := store.LoadConfig(); !errors.Is(err, ErrNotEnrolled) {
		t.Fatalf("zonder koppeling: %v", err)
	}
	if err := store.SaveConfig(Config{Server: "https://x", Credential: credential}); err != nil {
		t.Fatal(err)
	}
	raw, _ := os.ReadFile(filepath.Join(dir, "config.json"))
	if strings.Contains(string(raw), credential[4:]) {
		t.Fatal("sleutel staat leesbaar op schijf")
	}
	c, err := store.LoadConfig()
	if err != nil || c.Credential != credential {
		t.Fatalf("teruglezen: %v", err)
	}
}

func TestTickSendsHeartbeatAndMetrics(t *testing.T) {
	h := setup(t, newServer(t))
	h.tick(0)
	h.tick(time.Minute)
	if len(h.server.got) != 2 || len(h.Store.Queue()) != 0 {
		t.Fatalf("verwacht 2 ontvangen en lege wachtrij, kreeg %d en %d", len(h.server.got), len(h.Store.Queue()))
	}
	b := h.server.got[0]
	if b["schema"] != "1" || b["agent"].(map[string]any)["version"] != Version || b["heartbeat"].(map[string]any)["interval_s"] != 60.0 {
		t.Errorf("payload: %v", b)
	}
	if s := sequences(h.server.got); s[1] <= s[0] {
		t.Errorf("volgnummers lopen niet op: %v", s)
	}
}

func TestOfflineBufferKeepsOrderAndSequence(t *testing.T) {
	h := setup(t, newServer(t, 503, 503))
	h.tick(0)                // 503
	h.tick(10 * time.Second) // nog in wachttijd: alleen bewaren
	if len(h.Store.Queue()) != 2 || len(h.server.statuses) != 1 {
		t.Fatalf("wachttijd niet gerespecteerd: wachtrij %d", len(h.Store.Queue()))
	}
	queued := h.Store.Queue()
	h.tick(time.Minute)     // tweede 503
	h.tick(5 * time.Minute) // hersteld
	if s := sequences(h.server.got); len(s) != 4 || s[0] != queued[0] || s[1] != queued[1] {
		t.Fatalf("volgorde %v, verwacht begin %v", s, queued)
	}
	if strings.Count(h.log.text.String(), "versturen mislukt") != 1 {
		t.Errorf("storing hoort één keer in het logboek:\n%s", h.log.text.String())
	}
}

func TestRetryAfterIsHonoured(t *testing.T) {
	server := newServer(t, 429)
	server.header.Set("Retry-After", "300")
	h := setup(t, server)
	h.tick(0)
	h.tick(4 * time.Minute)
	if len(server.got) != 0 {
		t.Fatal("te vroeg opnieuw verstuurd")
	}
	h.tick(2 * time.Minute)
	if len(server.got) != 3 {
		t.Fatalf("na Retry-After verwacht 3, kreeg %d", len(server.got))
	}
}

func TestRejectedBatchIsDroppedAndNextContinues(t *testing.T) {
	h := setup(t, newServer(t, 400))
	h.tick(0)
	if len(h.Store.Queue()) != 0 || !strings.Contains(h.state.LastError, "400") {
		t.Fatalf("batch blijft hangen: %v %q", h.Store.Queue(), h.state.LastError)
	}
	h.tick(time.Minute)
	if len(h.server.got) != 1 || h.state.LastError != "" {
		t.Fatal("volgende batch hoort gewoon te slagen")
	}
}

func TestRevokedCredentialPauses(t *testing.T) {
	h := setup(t, newServer(t, 401))
	h.tick(0)
	queued := len(h.Store.Queue())
	for range 30 {
		h.tick(time.Minute)
	}
	if len(h.server.got) != 0 || len(h.Store.Queue()) != queued {
		t.Fatal("een geweigerde sleutel hoort niet te blijven proberen of meten")
	}
	if strings.Contains(h.log.text.String(), credential) || strings.Count(h.log.text.String(), "toegang geweigerd") != 1 {
		t.Errorf("logboek: %s", h.log.text.String())
	}
	h.tick(time.Hour)
	if len(h.server.got) != 2 {
		t.Fatalf("na een uur één nieuwe poging, kreeg %d", len(h.server.got))
	}
}

func TestRedirectIsNotFollowed(t *testing.T) {
	leaked := false
	other := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { leaked = true }))
	defer other.Close()
	server := newServer(t, 307)
	server.header.Set("Location", other.URL)
	h := setup(t, server)
	h.tick(0)
	if leaked || len(h.Store.Queue()) != 1 {
		t.Fatal("redirect gevolgd of batch verloren")
	}
}

func TestClockOffsetIsCorrected(t *testing.T) {
	server := newServer(t)
	h := setup(t, server)
	server.date = func() time.Time { return h.now.Add(-2 * time.Hour) } // lokale klok loopt 2 uur voor
	h.tick(0)
	h.tick(time.Minute)
	at, err := time.Parse(time.RFC3339, server.got[1]["metrics"].([]any)[0].(map[string]any)["at"].(string))
	if err != nil || at.Sub(h.now.Add(-2*time.Hour)).Abs() > time.Second {
		t.Fatalf("tijdstip niet verrekend: %v (%v)", at, err)
	}
	if ClockOffset(h.now.Add(3*time.Second), h.now) != 0 || ClockOffset(time.Time{}, h.now) != 0 {
		t.Error("kleine of onbekende afwijking hoort 0 te zijn")
	}
}

func TestSequenceSurvivesRestartAndClockJump(t *testing.T) {
	h := setup(t, newServer(t))
	h.tick(0)
	again, err := NewRunner(h.Store, h.coll, h.log)
	if err != nil {
		t.Fatal(err)
	}
	again.Now = func() time.Time { return h.now.Add(-48 * time.Hour) } // klok teruggezet
	again.nextInv = h.now
	again.Tick(context.Background())
	if s := sequences(h.server.got); len(s) != 2 || s[1] != s[0]+1 {
		t.Fatalf("volgnummers na herstart: %v", s)
	}
}

func TestQueueIsBoundedAndExpires(t *testing.T) {
	store, _ := OpenStore(t.TempDir(), xorProtector{})
	now := time.Now()
	dropped := 0
	for i := range maxQueued + 3 {
		n, err := store.Enqueue(&Batch{Sequence: int64(i + 1), CreatedAt: now})
		if err != nil {
			t.Fatal(err)
		}
		dropped += n
	}
	if q := store.Queue(); len(q) != maxQueued || q[0] != 4 || dropped != 3 {
		t.Fatalf("wachtrij %d, eerste %d, vervallen %d", len(q), q[0], dropped)
	}
	if store.Load(4, now.Add(24*time.Hour)) != nil {
		t.Error("te oude batch hoort te vervallen")
	}
	os.WriteFile(store.batchPath(5), []byte("{half"), 0o600)
	if store.Load(5, now) != nil || store.Queue()[0] != 6 {
		t.Error("beschadigde batch hoort te verdwijnen")
	}
}

func TestInventoryOnceADay(t *testing.T) {
	h := setup(t, newServer(t))
	h.nextInv = time.Time{}
	h.tick(0)
	h.takeInventory(<-h.invResult)
	h.tick(time.Minute)
	h.tick(time.Minute)
	if h.coll.inventories != 1 || h.server.got[1]["inventory"] == nil || h.server.got[2]["inventory"] != nil {
		t.Fatalf("inventaris %d keer gelezen", h.coll.inventories)
	}
	again, _ := NewRunner(h.Store, h.coll, h.log)
	if !again.nextInv.After(h.now) {
		t.Error("na een herstart niet meteen opnieuw inventariseren")
	}
	h.tick(25 * time.Hour)
	<-h.invResult
	if h.coll.inventories != 2 {
		t.Error("na een dag opnieuw")
	}
}

func TestParseInventoryClipsAndFilters(t *testing.T) {
	long := strings.Repeat("é", 400)
	inv, err := ParseInventory([]byte(`{"category":"laptop","gebruiker":"x","system":{"hostname":"LT-1","model":"` + long + `","operatingSystem":"Windows 11","osVersion":"10.0"},
		"storage":[null],"network":[{"macAddress":"00:11:22:33:44:55","ipAddresses":["10.0.0.1"]}],"warnings":["w"],
		"software":[{"name":" "},null,{"name":"Nginx","version":"1.0","installLocation":"C:\\geheim"}]}`))
	if err != nil {
		t.Fatal(err)
	}
	raw, _ := json.Marshal(inv)
	if len([]rune(inv.Hardware.System.Model)) != 200 || len(inv.Hardware.Storage) != 0 || len(inv.Software) != 1 || inv.OS.Name != "Windows 11" ||
		len(inv.Hardware.Network[0].IPAddresses) != 1 || strings.Contains(string(raw), "geheim") || strings.Contains(string(raw), "gebruiker") {
		t.Fatalf("%s", raw)
	}
	if clip("a😀b", 2) != "a" || clip("a😀b", 3) != "a😀" {
		t.Error("clip telt UTF-16-eenheden")
	}
}

func TestOversizedSoftwareListIsShortened(t *testing.T) {
	inv := &Inventory{Hardware: &Hardware{}}
	for range maxSoftware {
		inv.Software = append(inv.Software, Software{strings.Repeat("n", 300), strings.Repeat("v", 100), strings.Repeat("p", 200)})
	}
	b := &Batch{Sequence: 1, Inventory: inv}
	raw, err := b.Body(time.Now(), 0)
	if err != nil || len(raw) > maxBodyBytes || !strings.Contains(string(raw), "ingekort") || len(inv.Software) != maxSoftware {
		t.Fatalf("%d bytes, %v", len(raw), err)
	}
}

func TestEnrollAndUnenroll(t *testing.T) {
	status := 201
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(status)
		if r.URL.Path == "/api/v1/enroll" {
			fmt.Fprintf(w, `{"credential":%q,"component_id":"c1","error":"fout"}`, credential)
		}
	}))
	defer server.Close()
	c, _ := NewClient(server.URL)
	config, _, err := c.Enroll(context.Background(), "nxe_x")
	if err != nil || config.Credential != credential || config.ComponentID != "c1" || config.Server != server.URL {
		t.Fatalf("%v %v", config, err)
	}
	status = 401
	if _, _, err := c.Enroll(context.Background(), "nxe_geheim"); err == nil || strings.Contains(err.Error(), "nxe_geheim") {
		t.Errorf("fout zonder token verwacht: %v", err)
	}
	if err := c.Unenroll(context.Background(), credential); err != nil {
		t.Errorf("al ingetrokken telt als afgemeld: %v", err)
	}
	status = 500
	if err := c.Unenroll(context.Background(), credential); err == nil {
		t.Error("serverfout hoort gemeld te worden")
	}
}

func TestLogRotates(t *testing.T) {
	path := filepath.Join(t.TempDir(), "agent.log")
	os.WriteFile(path, make([]byte, maxLogBytes+1), 0o600)
	NewFileLog(path, nil).Printf("nieuw")
	info, err := os.Stat(path)
	if _, old := os.Stat(path + ".1"); err != nil || old != nil || info.Size() > 100 {
		t.Fatal("logboek niet gewisseld")
	}
}
