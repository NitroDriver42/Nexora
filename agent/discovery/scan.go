package discovery

import (
	"context"
	"net/netip"
	"strings"
	"sync"
	"sync/atomic"
	"time"
	"unicode"
)

// Wachten op een adres dat niet antwoordt duurt enkele seconden; met 64 tegelijk blijft het ingestelde tempo haalbaar.
const workers = 64

// Prober doet het echte netwerkverkeer. Alles is alleen-lezen en wacht niet langer dan enkele seconden.
type Prober interface {
	// OnLink: ligt het adres in een netwerk waar deze computer zelf in zit? Alleen dan bestaat er ARP.
	OnLink(netip.Addr) bool
	// Echo stuurt één ping en geeft de reactietijd.
	Echo(context.Context, netip.Addr) (time.Duration, bool)
	// MAC geeft "" als niemand op het adres antwoordt.
	MAC(context.Context, netip.Addr) string
	Name(context.Context, netip.Addr) string
	SNMP(context.Context, netip.Addr, Credential) (Device, bool)
	// Poll leest een bevestigd apparaat uit voor monitoring.
	Poll(context.Context, netip.Addr, Credential, *Ask) (Reading, bool)
}

// answers pingt hoogstens twee keer: één verloren pakket mag geen apparaat verbergen.
func answers(ctx context.Context, p Prober, addr netip.Addr) bool {
	for range 2 {
		if ctx.Err() != nil {
			return false
		}
		if _, ok := p.Echo(ctx, addr); ok {
			return true
		}
	}
	return false
}

// Device is wat een apparaat via SNMP over zichzelf vertelt. Onbekend blijft leeg.
type Device struct {
	Name, Descr, Vendor, Model, Serial, MAC, Category string
}

// Host is een gevonden apparaat, in de vorm van de API.
type Host struct {
	IP       string   `json:"ip"`
	MAC      string   `json:"mac,omitempty"`
	Hostname string   `json:"hostname,omitempty"`
	Vendor   string   `json:"vendor,omitempty"`
	Model    string   `json:"model,omitempty"`
	Serial   string   `json:"serial,omitempty"`
	SysName  string   `json:"sys_name,omitempty"`
	SysDescr string   `json:"sys_descr,omitempty"`
	Category string   `json:"category,omitempty"`
	Methods  []string `json:"methods"`
}

// clip verwijdert stuurtekens en kort in op hele tekens: tekst van het netwerk is onbetrouwbaar.
func clip(s string, limit int) string {
	s = strings.Join(strings.FieldsFunc(strings.ToValidUTF8(s, ""), func(r rune) bool { return unicode.IsControl(r) || unicode.IsSpace(r) }), " ")
	if r := []rune(s); len(r) > limit {
		s = string(r[:limit])
	}
	return s
}

// probe onderzoekt één adres. Via SNMP wordt alleen iets gevraagd aan adressen die al antwoordden.
func probe(ctx context.Context, p Prober, addr netip.Addr, creds []Credential) (Host, bool) {
	h := Host{IP: addr.String()}
	if p.OnLink(addr) {
		// Binnen het eigen netwerk beslist ARP: ook een pc die ping blokkeert, moet daarop antwoorden.
		if h.MAC = p.MAC(ctx, addr); h.MAC == "" {
			return h, false
		}
		h.Methods = append(h.Methods, "arp")
		if answers(ctx, p, addr) {
			h.Methods = append(h.Methods, "ping")
		}
	} else if answers(ctx, p, addr) {
		h.Methods = append(h.Methods, "ping")
	} else {
		return h, false
	}
	if name := clip(p.Name(ctx, addr), 255); name != "" {
		h.Hostname = strings.TrimSuffix(name, ".")
		h.Methods = append(h.Methods, "dns")
	}
	if c := credentialFor(creds, addr); c != nil && ctx.Err() == nil {
		if d, ok := p.SNMP(ctx, addr, *c); ok {
			h.Methods = append(h.Methods, "snmp")
			h.SysName, h.SysDescr, h.Vendor = clip(d.Name, 255), clip(d.Descr, 500), clip(d.Vendor, 120)
			h.Model, h.Serial, h.Category = clip(d.Model, 120), clip(d.Serial, 120), d.Category
			if h.MAC == "" {
				h.MAC = d.MAC
			}
		}
	}
	return h, true
}

// scan gaat alle adressen langs en stuurt gevonden apparaten naar found; die wordt aan het eind gesloten.
// Het tempo telt in adressen per seconde. Stopt zodra ctx stopt.
func scan(ctx context.Context, p Prober, hosts []netip.Addr, rate int, creds []Credential, probed *atomic.Int32, found chan<- Host) {
	defer close(found)
	queue := make(chan netip.Addr)
	var wg sync.WaitGroup
	for range min(workers, len(hosts)) {
		wg.Go(func() {
			for addr := range queue {
				h, ok := probe(ctx, p, addr, creds)
				if ctx.Err() != nil {
					continue // half onderzocht telt niet
				}
				if ok {
					found <- h
				}
				probed.Add(1)
			}
		})
	}
	ticker := time.NewTicker(time.Second / time.Duration(min(max(rate, 1), 100)))
	defer ticker.Stop()
feed:
	for _, addr := range hosts {
		select {
		case <-ctx.Done():
			break feed
		case <-ticker.C:
		}
		select {
		case <-ctx.Done():
			break feed
		case queue <- addr:
		}
	}
	close(queue)
	wg.Wait()
}
