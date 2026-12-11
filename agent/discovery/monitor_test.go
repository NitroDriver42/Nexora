package discovery

import (
	"errors"
	"net/http"
	"net/netip"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/gosnmp/gosnmp"

	"nexora/agent/core"
)

// monitorSetup: een collector die 10.7.0.0/24 mag, met SNMP-aanmelding en een klok die de test zelf vooruitzet.
func monitorSetup(t *testing.T, f *fakeServer, n Prober) (*Monitor, *memoryLog, *time.Time) {
	t.Helper()
	l, log := setup(t, f, n, "10.7.0.0/24")
	if err := PutCredential(l.Store, Credential{Subnet: netip.MustParsePrefix("10.7.0.0/24"), Version: "2c", Community: "geheim-x"}); err != nil {
		t.Fatal(err)
	}
	m := NewMonitor(l.Store, n, log)
	m.spread, m.pause = time.Millisecond, 0
	now := time.Date(2026, 12, 11, 12, 0, 0, 0, time.UTC)
	m.now = func() time.Time { return now }
	return m, log, &now
}

func (f *fakeServer) last() measureCall {
	f.mu.Lock()
	defer f.mu.Unlock()
	if len(f.measures) == 0 {
		return measureCall{}
	}
	return f.measures[len(f.measures)-1]
}

func only(ids ...byte) func(netip.Addr) bool {
	return func(a netip.Addr) bool { return slices.Contains(ids, a.As4()[3]) }
}

func TestMonitorReachability(t *testing.T) {
	f := newServer(t)
	f.targets = []target{
		{ID: "ping", IP: "10.7.0.1"}, {ID: "weg", IP: "10.7.0.2"},
		{ID: "arp", IP: "10.7.0.130", MAC: "3C:52:82:00:00:82"}, {ID: "ander", IP: "10.7.0.131", MAC: "00:11:22:33:44:55"},
		{ID: "buiten", IP: "10.8.0.1"}, {ID: "internet", IP: "8.8.8.8"}, {ID: "stuk", IP: "x"},
	}
	n := &fakeNet{onLink: netip.MustParsePrefix("10.7.0.128/25"), alive: only(1, 130, 131)}
	m, log, _ := monitorSetup(t, f, n)
	err := m.Round(t.Context())
	if err == nil || !strings.Contains(err.Error(), "3 apparaten liggen buiten") {
		t.Errorf("apparaten buiten het toegestane subnet horen gemeld te worden: %v", err)
	}
	for a := range n.touched {
		if !netip.MustParsePrefix("10.7.0.0/24").Contains(a) {
			t.Errorf("verkeer naar %v, buiten wat is toegestaan", a)
		}
	}
	got := map[string]string{}
	for _, d := range f.last().Devices {
		got[d.ID] = map[bool]string{true: "ja", false: "nee"}[d.Reachable] + d.Problem
	}
	want := map[string]string{"ping": "ja", "weg": "nee", "arp": "ja", "ander": "neeother_device"}
	if len(got) != len(want) {
		t.Errorf("kreeg %v", got)
	}
	for id, w := range want {
		if got[id] != w {
			t.Errorf("%s: %q, verwacht %q", id, got[id], w)
		}
	}
	// Alleen het apparaat dat op ping antwoordt heeft een reactietijd; blokkeren is geen pakketverlies.
	for _, x := range f.last().Metrics {
		if x.ID != "ping" || (x.Name == "latency_ms" && x.Value != 1.5) || (x.Name == "packet_loss_percent" && x.Value != 0) {
			t.Errorf("onverwachte meting %+v", x)
		}
	}
	if len(f.last().Metrics) != 2 {
		t.Errorf("metingen: %+v", f.last().Metrics)
	}
	if strings.Contains(log.String(), "geheim-x") {
		t.Error("geheim in het logboek")
	}
}

func TestMonitorWithoutPermission(t *testing.T) {
	f := newServer(t)
	f.targets = []target{{ID: "a", IP: "10.7.0.1"}}
	n := &fakeNet{alive: only(1)}
	l, log := setup(t, f, n, "")
	if err := NewMonitor(l.Store, n, log).Round(t.Context()); err != nil || f.calls != 0 || n.count() != 0 {
		t.Errorf("zonder collector enable gebeurt er niets: %v, %d aanroepen, %d adressen", err, f.calls, n.count())
	}
}

func TestMonitorSNMPAndPorts(t *testing.T) {
	f := newServer(t)
	f.targets = []target{{ID: "sw", IP: "10.7.0.1", SNMP: true, Ports: []string{"Gi9"}}, {ID: "zonder", IP: "10.7.0.2"}}
	n := &fakeNet{alive: only(1, 2)}
	m, _, now := monitorSetup(t, f, n)
	cpu := 12.5
	var asks []Ask
	in := uint64(1_000_000)
	n.poll = func(a netip.Addr, ask Ask) (Reading, bool) {
		if a.As4()[3] != 1 {
			t.Errorf("SNMP naar %v, dat staat uit", a)
		}
		asks = append(asks, ask)
		r := Reading{UptimeS: 99, Ports: []Port{{Name: "Gi1", Status: "up", SpeedMbps: 1000, In: in, Out: 0, Counted: true}}}
		if ask.Sensors {
			r.CPU = &cpu
		}
		if ask.Neighbours {
			r.Neighbours = []Neighbour{{Port: "Gi1", Protocol: "lldp", Name: "sw2"}}
		}
		return r, true
	}
	round := func() measured {
		if err := m.Round(t.Context()); err != nil {
			t.Fatal(err)
		}
		for _, d := range f.last().Devices {
			if d.ID == "sw" {
				return d
			}
		}
		t.Fatal("sw ontbreekt")
		return measured{}
	}
	d := round()
	if d.UptimeS != 99 || len(d.Neighbours) != 1 || d.Ports[0].InMbps != nil || !slices.Equal(asks[0].Ports, []string{"Gi9"}) {
		t.Errorf("eerste ronde: %+v, gevraagd %+v", d, asks[0])
	}
	*now = now.Add(time.Minute)
	in += 750_000_000 // 750 MB in 60 s is 100 Mbps
	d = round()
	if len(d.Neighbours) != 0 || d.Ports[0].InMbps == nil || *d.Ports[0].InMbps != 100 || *d.Ports[0].OutMbps != 0 {
		t.Errorf("tweede ronde: %+v", d)
	}
	if asks[1].Sensors || asks[1].Neighbours || !slices.Equal(asks[1].Ports, []string{"Gi9", "Gi1"}) || len(f.last().Metrics) != 0 {
		t.Errorf("tweede ronde vraagt te veel: %+v, %+v", asks[1], f.last().Metrics)
	}
	*now = now.Add(time.Minute)
	in = 5 // herstart: tellers beginnen opnieuw
	if d = round(); d.Ports[0].InMbps != nil {
		t.Errorf("na een herstart is het verkeer onbekend: %v", *d.Ports[0].InMbps)
	}
	*now = now.Add(3 * time.Minute)
	if round(); !asks[3].Sensors || asks[3].Neighbours {
		t.Errorf("na vijf minuten alleen de sensoren: %+v", asks[3])
	}
}

func TestMonitorOutage(t *testing.T) {
	f := newServer(t)
	f.targets = []target{{ID: "a", IP: "10.7.0.1"}}
	n := &fakeNet{alive: only(1)}
	m, log, now := monitorSetup(t, f, n)
	f.refuse = http.StatusInternalServerError
	first := *now
	if err := m.Round(t.Context()); err == nil || len(m.waiting) != 2 {
		t.Fatalf("storing: %v, %d metingen wachten", err, len(m.waiting))
	}
	f.refuse = 0
	*now = now.Add(5 * time.Minute)
	if err := m.Round(t.Context()); err != nil || len(m.waiting) != 0 {
		t.Fatalf("herstel: %v", err)
	}
	// De gemiste metingen komen na, met hun eigen tijd; de toestand van toen niet.
	if got := f.last(); len(got.Devices) != 1 || len(got.Metrics) != 4 || !got.Metrics[0].At.Equal(first) {
		t.Errorf("na herstel: %+v", got)
	}
	// Ook de lijst is niet op te halen: meten gaat door met de vorige lijst, tot die te oud is.
	f.down = true
	*now = now.Add(5 * time.Minute)
	gap := *now
	if err := m.Round(t.Context()); err == nil || !strings.Contains(err.Error(), "metingen blijven bewaard") || len(m.waiting) != 2 {
		t.Fatalf("onbereikbaar: %v, %d metingen wachten", err, len(m.waiting))
	}
	f.down = false
	*now = now.Add(5 * time.Minute)
	if err := m.Round(t.Context()); err != nil || len(m.waiting) != 0 || !f.last().Metrics[0].At.Equal(gap) {
		t.Fatalf("na onbereikbaarheid: %v, %+v", err, f.last())
	}
	f.down = true
	*now = now.Add(keepTargets + time.Minute)
	if err := m.Round(t.Context()); err == nil || len(m.waiting) != 0 {
		t.Errorf("een te oude lijst hoort niet meer gebruikt te worden: %v, %d wachten", err, len(m.waiting))
	}
	f.down = false
	if err := m.Round(t.Context()); err != nil {
		t.Fatal(err)
	}
	// Een geweigerd bericht houdt de volgende niet op.
	f.refuse = http.StatusBadRequest
	*now = now.Add(5 * time.Minute)
	if err := m.Round(t.Context()); err != nil || len(m.waiting) != 0 || !strings.Contains(log.String(), "bericht geweigerd") {
		t.Errorf("geweigerd bericht: %v, %d wachten", err, len(m.waiting))
	}
	f.refuse = http.StatusUnauthorized
	if err := m.Round(t.Context()); !errors.Is(err, core.ErrRefused) {
		t.Errorf("ingetrokken sleutel: %v", err)
	}
}

func octets(b ...byte) pdu { return pdu{Type: gosnmp.OctetString, Value: b} }
func str(s string) pdu     { return octets([]byte(s)...) }
func num(n int) pdu        { return pdu{Type: gosnmp.Integer, Value: n} }

func TestNeighbourTables(t *testing.T) {
	// Poort 1: switch. 2: telefoon (bridge en telephone). 3: pc (station). 4: accesspoint met poort als MAC. 5: zonder mogelijkheden.
	rows := map[string]pdu{}
	add := func(index string, caps []byte, values map[string]pdu) {
		rows["12."+index] = octets(caps...)
		for column, v := range values {
			rows[column+"."+index] = v
		}
	}
	mac := octets(0x02, 0x7c, 0, 0, 0, 9)
	add("0.1.1", []byte{0x28, 0}, map[string]pdu{"4": num(4), "5": mac, "6": num(5), "7": str("Gi1/0/24"), "8": str("uplink"), "9": str("sw\x002")})
	add("0.2.1", []byte{0x24, 0}, map[string]pdu{"4": num(4), "5": mac, "9": str("SEP001")})
	add("0.3.1", []byte{0x01, 0}, map[string]pdu{"4": num(4), "5": mac, "9": str("LT-JANSEN")})
	add("0.4.7", []byte{0x10}, map[string]pdu{"4": num(7), "5": str("ap-gang"), "6": num(3), "7": mac, "8": str("eth0")})
	add("0.5.1", nil, map[string]pdu{"9": str("stil")})
	got := lldpNeighbours(rows, func() map[string]string {
		return map[string]string{"1": "Gi1", "2": "Gi2", "3": "Gi3", "4": "Gi4", "5": "Gi5"}
	})
	slices.SortFunc(got, func(a, b Neighbour) int { return strings.Compare(a.Port, b.Port) })
	want := []Neighbour{{"Gi1", "lldp", "sw 2", "02:7C:00:00:00:09", "Gi1/0/24"}, {"Gi4", "lldp", "ap-gang", "", "eth0"}}
	if !slices.Equal(got, want) {
		t.Errorf("lldp: %+v", got)
	}
	cdp := map[string]pdu{
		"9.10101.1": octets(0, 0, 0, 0x28), "6.10101.1": str("core.lan"), "7.10101.1": str("GigabitEthernet0/1"),
		"9.10102.1": octets(0, 0, 4, 0x90), "6.10102.1": str("SEP002"),
		"9.10103.1": octets(0, 0, 0, 0x28), "6.10103.1": str("dubbel"),
		"9.10104.1": octets(0, 0, 0, 0x10), "6.10104.1": str("host"),
	}
	list := cdpNeighbours(cdp, map[string]string{"10101": "Gi9", "10102": "Gi8", "10103": "Gi1", "10104": "Gi7"}, want)
	if len(list) != 1 || list[0] != (Neighbour{"Gi9", "cdp", "core.lan", "", "GigabitEthernet0/1"}) {
		t.Errorf("cdp: %+v", list)
	}
}

func TestSensorValue(t *testing.T) {
	for _, c := range []struct {
		scale, precision, raw int64
		want                  float64
	}{{9, 0, 41, 41}, {9, 1, 415, 41.5}, {8, 0, 41500, 41.5}, {9, 0, -5, -5}} {
		if got := sensorValue(c.scale, c.precision, c.raw); got != c.want {
			t.Errorf("%+v gaf %v", c, got)
		}
	}
}
