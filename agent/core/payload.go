// Package core bevat het platformonafhankelijke deel van de NEXORA-agent: payload, opslag, verzending en de lus.
package core

import (
	"encoding/json"
	"strings"
	"time"
)

// Version staat in elke payload en in de User-Agent.
const Version = "1.0.0"

const (
	maxSoftware  = 2000
	maxBodyBytes = 900_000 // de API weigert boven 1.000.000
)

// Metric is één meting. At is de lokale klok; bij het verzenden wordt de afwijking met de server verrekend.
type Metric struct {
	Name  string    `json:"name"`
	Value float64   `json:"value"`
	Unit  string    `json:"unit,omitempty"`
	At    time.Time `json:"at"`
}

// Sample is wat elke minuut wordt gemeten.
type Sample struct {
	UptimeSeconds int64
	Metrics       []Metric
}

type Software struct {
	Name    string `json:"name"`
	Version string `json:"version,omitempty"`
	Vendor  string `json:"vendor,omitempty"`
}

type OS struct {
	Name    string `json:"name"`
	Version string `json:"version,omitempty"`
}

type System struct {
	Hostname              string `json:"hostname,omitempty"`
	Manufacturer          string `json:"manufacturer,omitempty"`
	Model                 string `json:"model,omitempty"`
	SerialNumber          string `json:"serialNumber,omitempty"`
	UUID                  string `json:"uuid,omitempty"`
	BiosVersion           string `json:"biosVersion,omitempty"`
	BiosManufacturer      string `json:"biosManufacturer,omitempty"`
	BaseboardManufacturer string `json:"baseboardManufacturer,omitempty"`
	BaseboardModel        string `json:"baseboardModel,omitempty"`
	OperatingSystem       string `json:"operatingSystem,omitempty"`
	OSVersion             string `json:"osVersion,omitempty"`
	OSBuild               string `json:"osBuild,omitempty"`
	InstallDate           string `json:"installDate,omitempty"`
	Architecture          string `json:"architecture,omitempty"`
}

type Processor struct {
	Manufacturer      string   `json:"manufacturer,omitempty"`
	Model             string   `json:"model,omitempty"`
	PhysicalCores     *float64 `json:"physicalCores,omitempty"`
	LogicalProcessors *float64 `json:"logicalProcessors,omitempty"`
	MaxClockMhz       *float64 `json:"maxClockMhz,omitempty"`
	Architecture      string   `json:"architecture,omitempty"`
}

type Memory struct {
	TotalBytes     *float64 `json:"totalBytes,omitempty"`
	AvailableBytes *float64 `json:"availableBytes,omitempty"`
	Type           string   `json:"type,omitempty"`
	SpeedMhz       *float64 `json:"speedMhz,omitempty"`
	SlotsUsed      *float64 `json:"slotsUsed,omitempty"`
	SlotsTotal     *float64 `json:"slotsTotal,omitempty"`
}

type Disk struct {
	Manufacturer string   `json:"manufacturer,omitempty"`
	Model        string   `json:"model,omitempty"`
	MediaType    string   `json:"mediaType,omitempty"`
	SizeBytes    *float64 `json:"sizeBytes,omitempty"`
}

type Volume struct {
	DriveLetter string   `json:"driveLetter,omitempty"`
	FileSystem  string   `json:"fileSystem,omitempty"`
	TotalBytes  *float64 `json:"totalBytes,omitempty"`
	FreeBytes   *float64 `json:"freeBytes,omitempty"`
}

type Adapter struct {
	Name        string   `json:"name,omitempty"`
	Description string   `json:"description,omitempty"`
	AdapterType string   `json:"adapterType,omitempty"`
	MacAddress  string   `json:"macAddress,omitempty"`
	IPAddresses []string `json:"ipAddresses,omitempty"`
	Connected   *bool    `json:"connected,omitempty"`
	SpeedBps    *float64 `json:"speedBps,omitempty"`
}

type GPU struct {
	Name             string   `json:"name,omitempty"`
	Manufacturer     string   `json:"manufacturer,omitempty"`
	VideoMemoryBytes *float64 `json:"videoMemoryBytes,omitempty"`
	DriverVersion    string   `json:"driverVersion,omitempty"`
}

type Hardware struct {
	Category  string    `json:"category,omitempty"`
	System    System    `json:"system"`
	Processor Processor `json:"processor"`
	Memory    Memory    `json:"memory"`
	Storage   []Disk    `json:"storage"`
	Volumes   []Volume  `json:"volumes"`
	Network   []Adapter `json:"network"`
	GPU       []GPU     `json:"gpu"`
	Warnings  []string  `json:"warnings"`
}

type Inventory struct {
	OS       *OS        `json:"os,omitempty"`
	Software []Software `json:"software"`
	Hardware *Hardware  `json:"hardware,omitempty"`
}

// ParseInventory leest de uitvoer van het PowerShell-script en maakt die passend voor het API-contract.
// Alleen velden uit de structs hierboven komen erdoor; te lange teksten worden ingekort in plaats van geweigerd.
func ParseInventory(raw []byte) (*Inventory, error) {
	var in struct {
		Hardware
		Storage  []*Disk     `json:"storage"`
		Volumes  []*Volume   `json:"volumes"`
		Network  []*Adapter  `json:"network"`
		GPU      []*GPU      `json:"gpu"`
		Warnings []*string   `json:"warnings"`
		Software []*Software `json:"software"`
	}
	if err := json.Unmarshal(raw, &in); err != nil {
		return nil, err
	}
	hw := in.Hardware
	hw.Category = clip(hw.Category, 40)
	s := &hw.System
	for _, f := range []struct {
		p   *string
		max int
	}{
		{&s.Hostname, 120}, {&s.Manufacturer, 200}, {&s.Model, 200}, {&s.SerialNumber, 200}, {&s.UUID, 100},
		{&s.BiosVersion, 200}, {&s.BiosManufacturer, 200}, {&s.BaseboardManufacturer, 200}, {&s.BaseboardModel, 200},
		{&s.OperatingSystem, 200}, {&s.OSVersion, 100}, {&s.OSBuild, 100}, {&s.InstallDate, 40}, {&s.Architecture, 80},
		{&hw.Processor.Manufacturer, 200}, {&hw.Processor.Model, 300}, {&hw.Processor.Architecture, 80}, {&hw.Memory.Type, 100},
	} {
		*f.p = clip(*f.p, f.max)
	}
	hw.Storage = collect(in.Storage, 128, func(d *Disk) {
		d.Manufacturer, d.Model, d.MediaType = clip(d.Manufacturer, 200), clip(d.Model, 300), clip(d.MediaType, 80)
	})
	hw.Volumes = collect(in.Volumes, 256, func(v *Volume) {
		v.DriveLetter, v.FileSystem = clip(v.DriveLetter, 20), clip(v.FileSystem, 80)
	})
	hw.Network = collect(in.Network, 64, func(a *Adapter) {
		a.Name, a.Description = clip(a.Name, 200), clip(a.Description, 300)
		a.AdapterType, a.MacAddress = clip(a.AdapterType, 100), clip(a.MacAddress, 40)
		a.IPAddresses = collect(pointers(a.IPAddresses), 32, func(ip *string) { *ip = clip(*ip, 64) })
	})
	hw.GPU = collect(in.GPU, 32, func(g *GPU) {
		g.Name, g.Manufacturer, g.DriverVersion = clip(g.Name, 300), clip(g.Manufacturer, 200), clip(g.DriverVersion, 120)
	})
	hw.Warnings = collect(in.Warnings, 50, func(w *string) { *w = clip(*w, 300) })
	software := make([]Software, 0, len(in.Software))
	for _, p := range in.Software {
		if p == nil || clip(p.Name, 300) == "" || len(software) == maxSoftware {
			continue
		}
		software = append(software, Software{clip(p.Name, 300), clip(p.Version, 100), clip(p.Vendor, 200)})
	}
	inv := &Inventory{Software: software, Hardware: &hw}
	if s.OperatingSystem != "" {
		inv.OS = &OS{Name: clip(s.OperatingSystem, 100), Version: clip(s.OSVersion, 60)}
	}
	return inv, nil
}

// clip knipt op UTF-16-eenheden, want zo telt ook de API.
func clip(s string, max int) string {
	s = strings.TrimSpace(strings.ReplaceAll(strings.ToValidUTF8(s, ""), "\x00", ""))
	n := 0
	for i, r := range s {
		size := 1
		if r > 0xFFFF {
			size = 2
		}
		if n+size > max {
			return strings.TrimSpace(s[:i])
		}
		n += size
	}
	return s
}

func pointers(in []string) []*string {
	out := make([]*string, len(in))
	for i := range in {
		out[i] = &in[i]
	}
	return out
}

func collect[T any](in []*T, max int, fix func(*T)) []T {
	out := make([]T, 0, len(in))
	for _, p := range in {
		if p == nil || len(out) == max {
			continue
		}
		fix(p)
		out = append(out, *p)
	}
	return out
}

// Batch is één verzoek zoals het in de wachtrij staat. Het volgnummer ligt vast: opnieuw sturen levert niets dubbel op.
type Batch struct {
	Sequence  int64      `json:"sequence"`
	CreatedAt time.Time  `json:"created_at"`
	IntervalS int        `json:"interval_s"`
	UptimeS   int64      `json:"uptime_s"`
	Metrics   []Metric   `json:"metrics"`
	Inventory *Inventory `json:"inventory,omitempty"`
}

// Body maakt de API-payload. offset is servertijd min lokale tijd.
func (b *Batch) Body(now time.Time, offset time.Duration) ([]byte, error) {
	metrics := make([]Metric, len(b.Metrics))
	for i, m := range b.Metrics {
		m.At = m.At.Add(offset).UTC().Truncate(time.Millisecond)
		metrics[i] = m
	}
	body := map[string]any{
		"schema":    "1",
		"agent":     map[string]string{"version": Version},
		"sequence":  b.Sequence,
		"sent_at":   now.Add(offset).UTC().Truncate(time.Millisecond),
		"heartbeat": map[string]int64{"interval_s": int64(b.IntervalS), "uptime_s": max(b.UptimeS, 0)},
		"metrics":   metrics,
	}
	if b.Inventory == nil {
		return json.Marshal(body)
	}
	inv := *b.Inventory
	for {
		body["inventory"] = inv
		raw, err := json.Marshal(body)
		if err != nil || len(raw) <= maxBodyBytes || len(inv.Software) == 0 {
			return raw, err
		}
		// Uitzonderlijk lange softwarelijst: liever een deel met waarschuwing dan een geweigerd verzoek.
		inv.Software = inv.Software[:len(inv.Software)/2]
		if inv.Hardware != nil {
			hw := *inv.Hardware
			hw.Warnings = []string{"De softwarelijst is ingekort omdat hij te groot was."}
			inv.Hardware = &hw
		}
	}
}
