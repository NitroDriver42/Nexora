package main

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"golang.org/x/sys/windows"
)

// Deze tests draaien alleen op Windows: build.sh maakt dist/agent-tests.exe. Ze tonen geen waarden van de computer.

func TestDpapiRoundTrip(t *testing.T) {
	sealed, err := dpapi{}.Seal([]byte("nxd_geheim"))
	if err != nil || strings.Contains(string(sealed), "geheim") {
		t.Fatalf("versleutelen: %v", err)
	}
	plain, err := dpapi{}.Open(sealed)
	if err != nil || string(plain) != "nxd_geheim" {
		t.Fatalf("ontsleutelen: %v", err)
	}
	sealed[len(sealed)-1] ^= 1
	if _, err := (dpapi{}).Open(sealed); err == nil {
		t.Error("gewijzigde gegevens horen te worden geweigerd")
	}
}

func TestSampleIsPlausible(t *testing.T) {
	c := newCollector()
	time.Sleep(1500 * time.Millisecond)
	s, err := c.Sample()
	if err != nil {
		t.Fatal(err)
	}
	if s.UptimeSeconds <= 0 {
		t.Error("uptime ontbreekt")
	}
	seen := map[string]bool{}
	for _, m := range s.Metrics {
		seen[m.Name] = true
		if m.Value < 0 || (m.Unit == "%" && m.Value > 100) {
			t.Errorf("%s buiten bereik", m.Name)
		}
	}
	for _, name := range []string{"cpu_percent", "memory_percent", "storage_used_percent", "storage_total_gb", "network_in_mbps", "network_out_mbps"} {
		if !seen[name] {
			t.Errorf("%s ontbreekt", name)
		}
	}
}

func TestInventoryScript(t *testing.T) {
	if len(collectScript) > 30_000 || strings.Contains(collectScript, `"`) {
		t.Fatal("het script moet op de opdrachtregel passen en geen dubbele aanhalingstekens bevatten")
	}
	inv, err := newCollector().Inventory(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	host, _ := os.Hostname()
	if !strings.EqualFold(inv.Hardware.System.Hostname, host) || inv.OS == nil || inv.Hardware.Processor.Model == "" ||
		inv.Hardware.Memory.TotalBytes == nil || len(inv.Hardware.Storage) == 0 || len(inv.Hardware.Volumes) == 0 || len(inv.Software) == 0 {
		t.Errorf("onvolledig: opslag %d, volumes %d, software %d", len(inv.Hardware.Storage), len(inv.Hardware.Volumes), len(inv.Software))
	}
	if len(inv.Hardware.Warnings) > 0 {
		t.Errorf("waarschuwingen: %v", inv.Hardware.Warnings)
	}
}

func TestRestrictTo(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "data")
	if err := os.Mkdir(dir, 0o700); err != nil {
		t.Fatal(err)
	}
	user, err := windows.GetCurrentProcessToken().GetTokenUser()
	if err != nil {
		t.Fatal(err)
	}
	if err := restrictTo(dir, user.User.Sid.String()); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "config.json"), []byte("x"), 0o600); err != nil {
		t.Fatal(err)
	}
	sd, err := windows.GetNamedSecurityInfo(filepath.Join(dir, "config.json"), windows.SE_FILE_OBJECT, windows.DACL_SECURITY_INFORMATION)
	if err != nil {
		t.Fatal(err)
	}
	dacl, _, err := sd.DACL()
	if err != nil || dacl.AceCount != 3 {
		t.Fatalf("verwacht precies SYSTEM, beheerders en één account: %v", err)
	}
}

func TestCommandRefusesTokenAsArgument(t *testing.T) {
	if err := command([]string{"install", "nxe_geheim"}); err == nil || strings.Contains(err.Error(), "nxe_geheim") {
		t.Fatalf("%v", err)
	}
	if err := command([]string{"wis-alles"}); err == nil {
		t.Fatal("onbekende opdracht hoort te falen")
	}
}
