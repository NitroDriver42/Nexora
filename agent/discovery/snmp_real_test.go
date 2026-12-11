package discovery

import (
	"net/netip"
	"os"
	"strings"
	"testing"
)

// TestRealSNMP praat met een echte snmpd; draait alleen als NEXORA_SNMP_TARGET is gezet (zie docs/TESTEN.md).
func TestRealSNMP(t *testing.T) {
	target := os.Getenv("NEXORA_SNMP_TARGET")
	if target == "" {
		t.Skip("geen NEXORA_SNMP_TARGET")
	}
	addr := netip.MustParseAddr(target)
	v3 := func(user, auth, priv string) Credential {
		return Credential{Version: "3", User: user, Auth: auth, AuthPass: "auth-test-1", Priv: priv, PrivPass: "priv-test-1"}
	}
	for _, c := range []Credential{{Version: "2c", Community: "nexora-test"}, v3("u-sha", "sha", "aes"), v3("u-sha256", "sha256", "aes"), v3("u-sha512", "sha512", "aes")} {
		d, ok := ReadDevice(t.Context(), addr, SNMPPort, c)
		if !ok || d.Name != "testtoestel" || !strings.Contains(d.Descr, "Linux") || d.Vendor != "" || d.Category != "" {
			t.Errorf("%s: %v %+v", c, ok, d)
		}
	}
	wrong := v3("u-sha256", "sha256", "aes")
	wrong.AuthPass = "verkeerd-1"
	for _, c := range []Credential{{Version: "2c", Community: "verkeerd"}, v3("onbekend", "sha256", "aes"), wrong} {
		if d, ok := ReadDevice(t.Context(), addr, SNMPPort, c); ok {
			t.Errorf("%s hoort geen apparaat te geven: %+v", c, d)
		}
	}
}

// TestRealPoll leest een echte snmpd met lldpd uit, zoals beschreven in docs/TESTEN.md: poort "kabel-a" met een
// switch erachter, poort "kabel-b" met een pc.
func TestRealPoll(t *testing.T) {
	target := os.Getenv("NEXORA_LLDP_TARGET")
	if target == "" {
		t.Skip("geen NEXORA_LLDP_TARGET")
	}
	addr, c := netip.MustParseAddr(target), Credential{Version: "3", User: "u-sha256", Auth: "sha256", AuthPass: "auth-test-1", Priv: "aes", PrivPass: "priv-test-1"}
	ask := Ask{Sensors: true, Neighbours: true, Ports: []string{"lo", "bestaat-niet"}}
	r, ok := Poll(t.Context(), addr, SNMPPort, c, &ask)
	if !ok || r.UptimeS <= 0 || r.CPU == nil {
		t.Fatalf("uitlezen mislukt: %v %+v", ok, r)
	}
	if len(r.Neighbours) != 1 || r.Neighbours[0].Port != "kabel-a" || r.Neighbours[0].Name != "switch-2" || r.Neighbours[0].RemotePort != "poort-2" || r.Neighbours[0].MAC == "" {
		t.Errorf("buren: %+v", r.Neighbours)
	}
	if len(r.Ports) != 2 || r.Ports[0].Name != "kabel-a" || r.Ports[0].Status != "up" || !r.Ports[0].Counted || r.Ports[1].Name != "lo" {
		t.Errorf("poorten: %+v", r.Ports)
	}
	// De tweede keer zonder tabellen: de nummers zijn onthouden. Een verschoven nummer wordt herkend.
	before := r.Ports[0].In
	ask.Neighbours, ask.Sensors, ask.Ports = false, false, []string{"kabel-a"}
	ask.index["kabel-a"] = ask.index["lo"]
	if r, ok = Poll(t.Context(), addr, SNMPPort, c, &ask); !ok || len(r.Ports) != 1 || r.Ports[0].In < before || r.CPU != nil {
		t.Errorf("tweede keer: %v %+v", ok, r)
	}
	c.AuthPass = "verkeerd-1"
	if _, ok := Poll(t.Context(), addr, SNMPPort, c, &ask); ok {
		t.Error("een verkeerd wachtwoord hoort niets te geven")
	}
}
