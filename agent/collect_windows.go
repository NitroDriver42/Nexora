package main

import (
	"bytes"
	"context"
	_ "embed"
	"encoding/base64"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"

	"nexora/agent/core"
)

//go:embed collect.ps1
var collectScript string

var (
	kernel32             = windows.NewLazySystemDLL("kernel32.dll")
	getSystemTimes       = kernel32.NewProc("GetSystemTimes")
	globalMemoryStatusEx = kernel32.NewProc("GlobalMemoryStatusEx")
)

type octets struct{ in, out uint64 }

// windowsCollector rekent CPU en netwerk uit als verschil met de vorige meting.
type windowsCollector struct {
	at         time.Time
	idle, busy uint64
	interfaces map[uint64]octets
}

func newCollector() *windowsCollector {
	c := &windowsCollector{}
	c.Sample() // beginwaarden
	return c
}

func (c *windowsCollector) Sample() (core.Sample, error) {
	s := core.Sample{UptimeSeconds: int64(windows.DurationSinceBoot() / time.Second)}
	var problems []error
	add := func(name, unit string, value float64) {
		s.Metrics = append(s.Metrics, core.Metric{Name: name, Unit: unit, Value: float64(int64(value*100+0.5)) / 100})
	}
	now := time.Now()
	elapsed := now.Sub(c.at)
	first := c.at.IsZero()
	c.at = now

	if idle, busy, err := cpuTimes(); err != nil {
		problems = append(problems, err)
	} else {
		if dIdle, dBusy := idle-c.idle, busy-c.busy; !first && idle >= c.idle && busy >= c.busy && dIdle+dBusy > 0 {
			add("cpu_percent", "%", 100*float64(dBusy)/float64(dIdle+dBusy))
		}
		c.idle, c.busy = idle, busy
	}

	if used, err := memoryUsed(); err != nil {
		problems = append(problems, err)
	} else {
		add("memory_percent", "%", used)
	}

	if percent, totalGB, ok := fixedVolumes(); ok {
		add("storage_used_percent", "%", percent)
		add("storage_total_gb", "GB", totalGB)
	}

	if current, err := interfaceOctets(); err != nil {
		problems = append(problems, err)
	} else {
		// Na slaapstand klopt het tijdsverschil niet; dan liever geen waarde dan een verkeerde.
		if !first && elapsed > 0 && elapsed < 5*core.Interval {
			var in, out uint64
			for luid, o := range current {
				if p, ok := c.interfaces[luid]; ok && o.in >= p.in && o.out >= p.out {
					in, out = in+o.in-p.in, out+o.out-p.out
				}
			}
			add("network_in_mbps", "Mbps", float64(in)*8/1e6/elapsed.Seconds())
			add("network_out_mbps", "Mbps", float64(out)*8/1e6/elapsed.Seconds())
		}
		c.interfaces = current
	}
	return s, errors.Join(problems...)
}

func cpuTimes() (idle, busy uint64, err error) {
	var i, k, u windows.Filetime
	if ok, _, e := getSystemTimes.Call(uintptr(unsafe.Pointer(&i)), uintptr(unsafe.Pointer(&k)), uintptr(unsafe.Pointer(&u))); ok == 0 {
		return 0, 0, fmt.Errorf("GetSystemTimes: %w", e)
	}
	ticks := func(f windows.Filetime) uint64 { return uint64(f.HighDateTime)<<32 | uint64(f.LowDateTime) }
	// De kerneltijd bevat de idle-tijd.
	return ticks(i), ticks(k) + ticks(u) - ticks(i), nil
}

func memoryUsed() (float64, error) {
	var m struct {
		length, load                                                                    uint32
		totalPhys, availPhys, totalPage, availPage, totalVirt, availVirt, availExtended uint64
	}
	m.length = uint32(unsafe.Sizeof(m))
	if ok, _, e := globalMemoryStatusEx.Call(uintptr(unsafe.Pointer(&m))); ok == 0 || m.totalPhys == 0 {
		return 0, fmt.Errorf("GlobalMemoryStatusEx: %w", e)
	}
	return 100 * float64(m.totalPhys-m.availPhys) / float64(m.totalPhys), nil
}

// fixedVolumes geeft het volste vaste volume (daar ontstaat het probleem) en de totale capaciteit.
func fixedVolumes() (fullest, totalGB float64, ok bool) {
	mask, err := windows.GetLogicalDrives()
	if err != nil {
		return 0, 0, false
	}
	for i := 0; i < 26; i++ {
		if mask&(1<<i) == 0 {
			continue
		}
		root, _ := windows.UTF16PtrFromString(string(rune('A'+i)) + `:\`)
		var total, free uint64
		if windows.GetDriveType(root) != windows.DRIVE_FIXED || windows.GetDiskFreeSpaceEx(root, nil, &total, &free) != nil || total == 0 {
			continue // bijvoorbeeld een vergrendeld BitLocker-volume
		}
		fullest = max(fullest, 100*float64(total-free)/float64(total))
		totalGB += float64(total) / (1 << 30)
		ok = true
	}
	return fullest, totalGB, ok
}

// interfaceOctets telt alleen echte netwerkkaarten, zodat VPN- en filterlagen niet dubbel tellen.
func interfaceOctets() (map[uint64]octets, error) {
	var table *windows.MibIfTable2
	if err := windows.GetIfTable2Ex(0, &table); err != nil {
		return nil, fmt.Errorf("GetIfTable2Ex: %w", err)
	}
	defer windows.FreeMibTable(unsafe.Pointer(table))
	out := map[uint64]octets{}
	const hardwareInterface = 1 // eerste bit van InterfaceAndOperStatusFlags
	for _, row := range unsafe.Slice(&table.Table[0], table.NumEntries) {
		if row.InterfaceAndOperStatusFlags&hardwareInterface != 0 && row.OperStatus == windows.IfOperStatusUp {
			out[row.InterfaceLuid] = octets{row.InOctets, row.OutOctets}
		}
	}
	return out, nil
}

// Inventory draait het ingebouwde script via Windows PowerShell. De tekst staat leesbaar op de opdrachtregel
// (geen -EncodedCommand), zodat beheerders en beveiligingssoftware kunnen zien wat er gebeurt.
func (c *windowsCollector) Inventory(ctx context.Context) (*core.Inventory, error) {
	system, err := windows.GetSystemDirectory()
	if err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(ctx, 3*time.Minute)
	defer cancel()
	home := filepath.Join(system, "WindowsPowerShell", "v1.0")
	cmd := exec.CommandContext(ctx, filepath.Join(home, "powershell.exe"), "-NoLogo", "-NoProfile", "-NonInteractive", "-Command", collectScript)
	cmd.Dir = system
	// Vaste omgeving: PATH en modulepaden van anderen mogen niet bepalen wat er wordt uitgevoerd.
	cmd.Env = []string{
		"SystemRoot=" + filepath.Dir(system), "windir=" + filepath.Dir(system), "SystemDrive=" + filepath.VolumeName(system), "PATH=" + system,
		"PSModulePath=" + filepath.Join(home, "Modules"), "TEMP=" + os.TempDir(), "TMP=" + os.TempDir(),
	}
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: windows.CREATE_NO_WINDOW}
	cmd.WaitDelay = 5 * time.Second
	var stdout, stderr bytes.Buffer
	cmd.Stdout, cmd.Stderr = &stdout, &stderr
	if err := cmd.Run(); err != nil {
		detail := strings.Join(strings.Fields(stderr.String()), " ")
		return nil, fmt.Errorf("PowerShell: %w %.300s", err, detail)
	}
	raw, err := base64.StdEncoding.DecodeString(strings.TrimSpace(stdout.String()))
	if err != nil {
		return nil, fmt.Errorf("onverwachte uitvoer van PowerShell: %w", err)
	}
	return core.ParseInventory(raw)
}
