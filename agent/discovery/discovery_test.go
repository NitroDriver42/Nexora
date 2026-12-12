package discovery

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/gosnmp/gosnmp"

	"nexora/agent/core"
)

// xorProtector is geen versleuteling; hij laat alleen zien dat geheimen niet leesbaar op schijf komen.
type xorProtector struct{}

func flip(b []byte) []byte {
	out := make([]byte, len(b))
	for i := range b {
		out[i] = b[i] ^ 0x5a
	}
	return out
}
func (xorProtector) Seal(b []byte) ([]byte, error) { return flip(b), nil }
func (xorProtector) Open(b []byte) ([]byte, error) { return flip(b), nil }

type memoryLog struct {
	mu    sync.Mutex
	lines []string
}

func (l *memoryLog) Printf(format string, args ...any) {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.lines = append(l.lines, fmt.Sprintf(format, args...))
}
func (l *memoryLog) String() string {
	l.mu.Lock()
	defer l.mu.Unlock()
	return strings.Join(l.lines, "\n")
}

// fakeNet: adressen in alive antwoorden; alles wordt geteld zodat een test ziet wat er het netwerk op ging.
type fakeNet struct {
	mu      sync.Mutex
	onLink  netip.Prefix
	alive   func(netip.Addr) bool
	delay   time.Duration
	touched map[netip.Addr]int
	snmp    []netip.Addr
	poll    func(netip.Addr, Ask) (Reading, bool)
}

func (f *fakeNet) touch(a netip.Addr) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.touched == nil {
		f.touched = map[netip.Addr]int{}
	}
	f.touched[a]++
}
func (f *fakeNet) count() int {
	f.mu.Lock()
	defer f.mu.Unlock()
	return len(f.touched)
}
func (f *fakeNet) OnLink(a netip.Addr) bool { return f.onLink.IsValid() && f.onLink.Contains(a) }
func (f *fakeNet) Echo(_ context.Context, a netip.Addr) (time.Duration, bool) {
	f.touch(a)
	time.Sleep(f.delay)
	return 1500 * time.Microsecond, f.alive(a) && !f.OnLink(a) // binnen het eigen netwerk doen deze apparaten alsof ze ping blokkeren
}
func (f *fakeNet) Poll(_ context.Context, a netip.Addr, _ Credential, ask *Ask) (Reading, bool) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.poll == nil {
		return Reading{}, false
	}
	return f.poll(a, *ask)
}
func (f *fakeNet) MAC(_ context.Context, a netip.Addr) string {
	f.touch(a)
	if !f.alive(a) {
		return ""
	}
	return fmt.Sprintf("3C:52:82:00:00:%02X", a.As4()[3])
}
func (f *fakeNet) Name(context.Context, netip.Addr) string { return "host.lan." }
func (f *fakeNet) SNMP(_ context.Context, a netip.Addr, _ Credential) (Device, bool) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.snmp = append(f.snmp, a)
	return Device{Name: "sw\x00-1", Descr: "regel 1\r\nregel 2", Vendor: "Cisco", Serial: "FOC1", MAC: "00:00:5E:00:53:01"}, true
}

type fakeServer struct {
	*httptest.Server
	mu      sync.Mutex
	config  map[string]any
	scopes  []scope
	reports []report
	answer  func(n int, r report) (int, any)
	calls   int

	targets  []target
	measures []measureCall
	refuse   int  // status voor meetberichten met inhoud; 0 is aannemen
	down     bool // alles geeft 503
}

func newServer(t *testing.T, scopes ...scope) *fakeServer {
	f := &fakeServer{scopes: scopes}
	f.Server = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		f.mu.Lock()
		defer f.mu.Unlock()
		f.calls++
		if f.down {
			w.WriteHeader(http.StatusServiceUnavailable)
			return
		}
		if r.Header.Get("Authorization") != "Bearer "+testKey {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		switch r.URL.Path {
		case "/api/v1/collector/config":
			f.config = nil
			json.NewDecoder(r.Body).Decode(&f.config)
			json.NewEncoder(w).Encode(map[string]any{"collector": true, "scopes": f.scopes})
		case "/api/v1/collector/scans":
			var m report
			json.NewDecoder(r.Body).Decode(&m)
			status, body := http.StatusOK, any(map[string]any{"continue": m.State == "running"})
			if f.answer != nil {
				status, body = f.answer(len(f.reports), m)
			}
			f.reports = append(f.reports, m)
			w.WriteHeader(status)
			json.NewEncoder(w).Encode(body)
		case "/api/v1/collector/measurements":
			var m measureCall
			json.NewDecoder(r.Body).Decode(&m)
			if m.Targets {
				json.NewEncoder(w).Encode(map[string]any{"collector": true, "targets": f.targets})
				return
			}
			if f.refuse != 0 {
				w.WriteHeader(f.refuse)
				return
			}
			f.measures = append(f.measures, m)
			json.NewEncoder(w).Encode(map[string]any{"collector": true})
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	t.Cleanup(f.Close)
	return f
}

func (f *fakeServer) all() []report {
	f.mu.Lock()
	defer f.mu.Unlock()
	return slices.Clone(f.reports)
}

var testKey = "nxd_" + strings.Repeat("a", 64)

func setup(t *testing.T, f *fakeServer, n Prober, subnets string) (*Loop, *memoryLog) {
	t.Helper()
	store, err := core.OpenStore(t.TempDir(), xorProtector{})
	if err != nil {
		t.Fatal(err)
	}
	if err := store.SaveConfig(core.Config{Server: f.URL, Credential: testKey}); err != nil {
		t.Fatal(err)
	}
	if subnets != "" {
		list, err := ParseSubnets(subnets)
		if err != nil {
			t.Fatal(err)
		}
		if err := SaveSettings(store, Settings{Subnets: list}); err != nil {
			t.Fatal(err)
		}
	}
	log := &memoryLog{}
	l := NewLoop(store, n, log)
	l.reportEach = 30 * time.Millisecond
	return l, log
}

func TestParseSubnet(t *testing.T) {
	for in, want := range map[string]string{"192.168.1.9/24": "192.168.1.0/24", " 10.7.0.0/20 ": "10.7.0.0/20", "172.31.255.255/32": "172.31.255.255/32"} {
		if p, err := ParseSubnet(in); err != nil || p.String() != want {
			t.Errorf("%q gaf %v, %v", in, p, err)
		}
	}
	for _, in := range []string{"8.8.8.0/24", "10.0.0.0/8", "10.0.0.0/19", "172.32.0.0/24", "0.0.0.0/0", "127.0.0.0/24", "169.254.1.0/24", "fd00::/120", "::ffff:10.0.0.0/120", "10.0.0.1", "", "x"} {
		if p, err := ParseSubnet(in); err == nil {
			t.Errorf("%q hoort geweigerd te worden, gaf %v", in, p)
		}
	}
	if _, err := ParseSubnets(" , "); err == nil {
		t.Error("een lege lijst hoort een fout te geven")
	}
}

func TestHosts(t *testing.T) {
	for in, want := range map[string]int{"10.0.0.0/24": 254, "10.0.0.0/20": 4094, "10.0.0.0/30": 2, "10.0.0.0/31": 2, "10.0.0.7/32": 1} {
		list := Hosts(netip.MustParsePrefix(in))
		if len(list) != want {
			t.Errorf("%s gaf %d adressen, verwacht %d", in, len(list), want)
		}
	}
	if list := Hosts(netip.MustParsePrefix("10.0.0.0/24")); list[0].String() != "10.0.0.1" || list[253].String() != "10.0.0.254" {
		t.Error("netwerk- en broadcastadres horen niet mee te doen")
	}
}

func TestEditedSettingsKeepLimits(t *testing.T) {
	dir := t.TempDir()
	store, _ := core.OpenStore(dir, xorProtector{})
	os.WriteFile(filepath.Join(dir, settingsFile), []byte(`{"subnets":["0.0.0.0/0","8.8.8.0/24","10.0.0.0/8","10.1.2.0/24"]}`), 0o600)
	s, found, err := LoadSettings(store)
	if err != nil || !found || len(s.Subnets) != 1 || s.Subnets[0].String() != "10.1.2.0/24" {
		t.Fatalf("handmatig gewijzigd bestand omzeilt de grenzen: %v %v %v", s, found, err)
	}
}

func TestCredentialsStaySecret(t *testing.T) {
	dir := t.TempDir()
	store, _ := core.OpenStore(dir, xorProtector{})
	wide, narrow := netip.MustParsePrefix("10.0.0.0/20"), netip.MustParsePrefix("10.0.1.0/24")
	v3 := Credential{Subnet: wide, Version: "3", User: "lezer", Auth: "sha256", AuthPass: "geheim-auth", Priv: "aes", PrivPass: "geheim-priv"}
	v2 := Credential{Subnet: narrow, Version: "2c", Community: "geheim-community"}
	for _, c := range []Credential{v3, v2, v3} {
		if err := PutCredential(store, c); err != nil {
			t.Fatal(err)
		}
	}
	list, err := LoadCredentials(store)
	if err != nil || len(list) != 2 {
		t.Fatalf("%v %v", list, err)
	}
	raw, _ := os.ReadFile(filepath.Join(dir, snmpFile))
	for _, shown := range []string{string(raw), fmt.Sprintf("%v %+v %#v %s", v3, v3, v3, v3), fmt.Sprintf("%v %+v %#v", v2, &v2, v2)} {
		if strings.Contains(shown, "geheim") {
			t.Errorf("geheim zichtbaar: %s", shown)
		}
	}
	if c := credentialFor(list, netip.MustParseAddr("10.0.1.5")); c == nil || c.Version != "2c" {
		t.Error("het kleinste subnet hoort voor te gaan")
	}
	if c := credentialFor(list, netip.MustParseAddr("10.0.99.5")); c != nil {
		t.Error("buiten de subnetten hoort er geen aanmelding te zijn")
	}
	for _, bad := range []Credential{{Version: "3", User: "x", Auth: "md5", Priv: "aes", AuthPass: "12345678", PrivPass: "12345678"},
		{Version: "3", User: "x", Auth: "sha", Priv: "des", AuthPass: "12345678", PrivPass: "12345678"},
		{Version: "3", User: "x", Auth: "sha", Priv: "aes", AuthPass: "kort", PrivPass: "12345678"}, {Version: "2c"}, {Version: "1", Community: "x"}} {
		if PutCredential(store, bad) == nil {
			t.Errorf("hoort geweigerd te worden: %v", bad)
		}
	}
	if RemoveCredential(store, wide) != nil || RemoveCredential(store, narrow) != nil || RemoveCredential(store, narrow) == nil {
		t.Error("verwijderen werkt niet")
	}
	if _, err := os.Stat(filepath.Join(dir, snmpFile)); !errors.Is(err, os.ErrNotExist) {
		t.Error("het bestand hoort weg te zijn")
	}
}

func TestNothingWithoutLocalConsent(t *testing.T) {
	f := newServer(t, scope{ID: "s", CIDR: "10.9.0.0/29", Rate: 100, Due: true})
	n := &fakeNet{alive: func(netip.Addr) bool { return true }}
	l, _ := setup(t, f, n, "")
	if err := l.Tick(t.Context()); err != nil || f.calls != 0 || n.count() != 0 {
		t.Fatalf("zonder collector enable hoort er niets te gebeuren: %v, %d verzoeken", err, f.calls)
	}
}

func TestServerCannotWidenScope(t *testing.T) {
	f := newServer(t, scope{ID: "a", CIDR: "10.9.1.0/29", Rate: 100, Due: true}, scope{ID: "b", CIDR: "8.8.8.0/29", Rate: 100, Due: true},
		scope{ID: "c", CIDR: "10.9.0.0/20", Rate: 100, Due: true}, scope{ID: "d", CIDR: "10.9.0.0/29", Rate: 100, Due: false})
	n := &fakeNet{alive: func(netip.Addr) bool { return true }}
	l, _ := setup(t, f, n, "10.9.0.0/24")
	if err := l.Tick(t.Context()); err == nil || !strings.Contains(err.Error(), "10.9.1.0/29") {
		t.Fatalf("een geweigerd subnet hoort in het logboek: %v", err)
	}
	if n.count() != 0 || len(f.all()) != 0 {
		t.Fatalf("er ging verkeer naar %d adressen", n.count())
	}
	if fmt.Sprint(f.config["subnets"]) != "[10.9.0.0/24]" {
		t.Fatalf("de lokale lijst hoort gemeld te worden: %v", f.config)
	}
}

func TestScanFindsAndReports(t *testing.T) {
	f := newServer(t, scope{ID: "kantoor", CIDR: "10.9.0.0/24", Rate: 100, Due: true, UseSNMP: true})
	last := func(a netip.Addr) byte { return a.As4()[3] }
	n := &fakeNet{alive: func(a netip.Addr) bool { return last(a)%10 == 1 }, onLink: netip.MustParsePrefix("10.9.0.0/25")}
	l, log := setup(t, f, n, "10.9.0.0/24")
	if err := PutCredential(l.Store, Credential{Subnet: netip.MustParsePrefix("10.9.0.0/27"), Version: "2c", Community: "geheim"}); err != nil {
		t.Fatal(err)
	}
	if err := l.Tick(t.Context()); err != nil {
		t.Fatal(err)
	}
	hosts := map[string]Host{}
	reports := f.all()
	for i, r := range reports {
		if r.ScanID != reports[0].ScanID || r.ScopeID != "kantoor" || (r.State == "running") != (i < len(reports)-1) {
			t.Fatalf("onverwacht bericht %d: %+v", i, r)
		}
		for _, h := range r.Hosts {
			hosts[h.IP] = h
		}
	}
	if end := reports[len(reports)-1]; end.State != "completed" || end.Probed != 254 || len(reports) < 3 {
		t.Fatalf("verkeerde afloop: %+v na %d berichten", end, len(reports))
	}
	if len(hosts) != 26 || n.count() != 254 {
		t.Fatalf("%d gevonden, %d onderzocht", len(hosts), n.count())
	}
	if h := hosts["10.9.0.1"]; h.MAC != "3C:52:82:00:00:01" || h.SysName != "sw -1" || h.SysDescr != "regel 1 regel 2" || h.Hostname != "host.lan" || !slices.Equal(h.Methods, []string{"arp", "dns", "snmp"}) {
		t.Errorf("verkeerd apparaat: %+v", h)
	}
	if h := hosts["10.9.0.251"]; h.MAC != "" || !slices.Equal(h.Methods, []string{"ping", "dns"}) {
		t.Errorf("buiten het eigen netwerk geen ARP: %+v", h)
	}
	if len(n.snmp) != 4 {
		t.Errorf("SNMP alleen naar apparaten die antwoordden en waar een aanmelding voor is: %v", n.snmp)
	}
	if strings.Contains(log.String(), "geheim") || !strings.Contains(log.String(), "afgerond, 26 apparaten") {
		t.Errorf("logboek: %s", log)
	}
}

func TestSNMPOffInNexora(t *testing.T) {
	f := newServer(t, scope{ID: "s", CIDR: "10.9.0.0/30", Rate: 100, Due: true, UseSNMP: false})
	n := &fakeNet{alive: func(netip.Addr) bool { return true }}
	l, _ := setup(t, f, n, "10.9.0.0/24")
	PutCredential(l.Store, Credential{Subnet: netip.MustParsePrefix("10.9.0.0/24"), Version: "2c", Community: "geheim"})
	if err := l.Tick(t.Context()); err != nil || len(n.snmp) != 0 {
		t.Fatalf("%v, SNMP naar %v", err, n.snmp)
	}
}

func TestRateIsRespected(t *testing.T) {
	n := &fakeNet{alive: func(netip.Addr) bool { return false }}
	var probed atomic.Int32
	found := make(chan Host)
	start := time.Now()
	go scan(t.Context(), n, Hosts(netip.MustParsePrefix("10.9.0.0/27")), 50, nil, &probed, found)
	for range found {
	}
	if d := time.Since(start); d < 550*time.Millisecond || probed.Load() != 30 {
		t.Fatalf("30 adressen met 50 per seconde duurden %v (%d onderzocht)", d, probed.Load())
	}
}

func stopTest(t *testing.T, sc scope, during func(*fakeServer, *Loop, context.CancelFunc)) (report, *fakeNet) {
	t.Helper()
	f := newServer(t, sc)
	n := &fakeNet{alive: func(netip.Addr) bool { return true }}
	l, _ := setup(t, f, n, "10.9.0.0/20")
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	done := make(chan struct{})
	go func() { l.Tick(ctx); close(done) }()
	if during != nil {
		time.Sleep(150 * time.Millisecond)
		during(f, l, cancel)
	}
	select {
	case <-done:
	case <-time.After(6 * time.Second):
		t.Fatal("de scan stopt niet")
	}
	if n.count() > 600 {
		t.Fatalf("te lang doorgegaan: %d adressen", n.count())
	}
	all := f.all()
	return all[len(all)-1], n
}

func TestScanStops(t *testing.T) {
	big := scope{ID: "s", CIDR: "10.9.0.0/20", Rate: 100, Due: true}
	t.Run("vanuit NEXORA", func(t *testing.T) {
		r, _ := stopTest(t, big, func(f *fakeServer, _ *Loop, _ context.CancelFunc) {
			f.mu.Lock()
			f.answer = func(int, report) (int, any) { return 200, map[string]any{"continue": false} }
			f.mu.Unlock()
		})
		if r.State != "running" {
			t.Errorf("na stoppen door de server hoort er geen bericht meer te volgen: %+v", r)
		}
	})
	t.Run("sleutel ingetrokken", func(t *testing.T) {
		stopTest(t, big, func(f *fakeServer, _ *Loop, _ context.CancelFunc) {
			f.mu.Lock()
			f.answer = func(int, report) (int, any) { return 401, map[string]any{"error": "ingetrokken"} }
			f.mu.Unlock()
		})
	})
	t.Run("toestemming op de computer ingetrokken", func(t *testing.T) {
		r, _ := stopTest(t, big, func(_ *fakeServer, l *Loop, _ context.CancelFunc) { Disable(l.Store) })
		if r.State != "aborted" || !strings.Contains(r.Error, "niet meer toegestaan") {
			t.Errorf("%+v", r)
		}
	})
	t.Run("service stopt", func(t *testing.T) {
		r, _ := stopTest(t, big, func(_ *fakeServer, _ *Loop, cancel context.CancelFunc) { cancel() })
		if r.State != "aborted" || !strings.Contains(r.Error, "gestopt") {
			t.Errorf("%+v", r)
		}
	})
	t.Run("tijdvenster voorbij", func(t *testing.T) {
		one := 1
		sc := big
		sc.RunForS = &one
		r, _ := stopTest(t, sc, nil)
		if r.State != "aborted" || !strings.Contains(r.Error, "tijdvenster") {
			t.Errorf("%+v", r)
		}
	})
}

func TestOutageKeepsFindings(t *testing.T) {
	f := newServer(t, scope{ID: "s", CIDR: "10.9.0.0/26", Rate: 100, Due: true})
	f.answer = func(n int, r report) (int, any) {
		if n > 0 && n < 5 {
			return 502, nil
		}
		return 200, map[string]any{"continue": r.State == "running"}
	}
	l, _ := setup(t, f, &fakeNet{alive: func(netip.Addr) bool { return true }}, "10.9.0.0/24")
	if err := l.Tick(t.Context()); err != nil {
		t.Fatal(err)
	}
	seen := map[string]bool{}
	for i, r := range f.all() {
		if i == 0 || i >= 5 {
			for _, h := range r.Hosts {
				seen[h.IP] = true
			}
		}
	}
	if len(seen) != 62 {
		t.Fatalf("%d van 62 apparaten aangekomen", len(seen))
	}
}

func TestNoTrafficBeforeServerAgrees(t *testing.T) {
	f := newServer(t, scope{ID: "s", CIDR: "10.9.0.0/29", Rate: 100, Due: true})
	f.answer = func(int, report) (int, any) { return 503, nil }
	n := &fakeNet{alive: func(netip.Addr) bool { return true }}
	l, _ := setup(t, f, n, "10.9.0.0/24")
	if err := l.Tick(t.Context()); err == nil || n.count() != 0 {
		t.Fatalf("zonder logboekregel geen scan: %v, %d adressen", err, n.count())
	}
}

func TestCategory(t *testing.T) {
	const e = "." + "1.3.6.1.4.1."
	for _, c := range []struct {
		oid                     string
		printer, bridge, router bool
		want                    string
	}{
		{e + "9.1.2494", false, true, true, "network_switch"}, {e + "9.1.1", false, false, true, "router"}, {e + "9.1.1", false, false, false, ""},
		{e + "11.2.3.9.1", true, false, false, "printer"}, {e + "6574.1", false, false, true, "nas"}, {e + "311.1.1.3.1.1", false, false, false, "desktop"},
		{e + "311.1.1.3.1.3", false, false, true, "server"}, {e + "8072.3.2.10", false, true, true, ""}, {"", false, true, true, ""}, {e + "99999.1", false, false, false, ""},
	} {
		if got := category(c.oid, c.printer, c.bridge, c.router); got != c.want {
			t.Errorf("%s: %q, verwacht %q", c.oid, got, c.want)
		}
	}
	if formatMAC(gosnmp.SnmpPDU{Value: []byte{0, 0, 0, 0, 0, 0}}) != "" || formatMAC(gosnmp.SnmpPDU{Value: []byte{0, 0x1b, 2, 3, 4, 5}}) != "00:1B:02:03:04:05" {
		t.Error("MAC-adres")
	}
}
