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
