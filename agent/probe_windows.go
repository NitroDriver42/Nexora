package main

import (
	"context"
	"encoding/binary"
	"fmt"
	"net"
	"net/netip"
	"strings"
	"sync"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"

	"nexora/agent/discovery"
)

var (
	iphlpapi            = windows.NewLazySystemDLL("iphlpapi.dll")
	procSendARP         = iphlpapi.NewProc("SendARP")
	procIcmpCreateFile  = iphlpapi.NewProc("IcmpCreateFile")
	procIcmpCloseHandle = iphlpapi.NewProc("IcmpCloseHandle")
	procIcmpSendEcho    = iphlpapi.NewProc("IcmpSendEcho")

	procCounter   = kernel32.NewProc("QueryPerformanceCounter")
	procFrequency = kernel32.NewProc("QueryPerformanceFrequency")
)

// prober gebruikt de gewone Windows-functies voor ping en ARP. Die werken zonder beheerdersrechten en zonder
// extra stuurprogramma.
type prober struct {
	mu    sync.Mutex
	links []netip.Prefix
	own   map[netip.Addr]string // eigen adressen met hun MAC-adres
	until time.Time
}

// networkOrder: deze Windows-functies verwachten het adres in netwerkvolgorde in een uint32.
func networkOrder(a netip.Addr) uintptr {
	b := a.As4()
	return uintptr(binary.LittleEndian.Uint32(b[:]))
}

// refresh leest de netwerkadapters; die kunnen tijdens het draaien veranderen. Aanroepen met p.mu vast.
func (p *prober) refresh() {
	now := time.Now()
	if now.Before(p.until) {
		return
	}
	p.links, p.own, p.until = nil, map[netip.Addr]string{}, now.Add(30*time.Second)
	adapters, _ := net.Interfaces()
	for _, adapter := range adapters {
		if adapter.Flags&net.FlagUp == 0 || adapter.Flags&net.FlagLoopback != 0 {
			continue
		}
		addrs, _ := adapter.Addrs()
		for _, a := range addrs {
			if prefix, err := netip.ParsePrefix(a.String()); err == nil && prefix.Addr().Is4() {
				p.links = append(p.links, prefix.Masked())
				p.own[prefix.Addr()] = strings.ToUpper(adapter.HardwareAddr.String())
			}
		}
	}
}

func (p *prober) OnLink(addr netip.Addr) bool {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.refresh()
	for _, link := range p.links {
		if link.Contains(addr) {
			return true
		}
	}
	return false
}

func (p *prober) MAC(_ context.Context, addr netip.Addr) string {
	// Een computer beantwoordt geen ARP-vraag van zichzelf; zijn eigen adres staat bij de adapter.
	p.mu.Lock()
	p.refresh()
	self, mine := p.own[addr]
	p.mu.Unlock()
	if mine {
		return self
	}
	var mac [8]byte
	size := uint32(len(mac))
	r, _, _ := procSendARP.Call(networkOrder(addr), 0, uintptr(unsafe.Pointer(&mac[0])), uintptr(unsafe.Pointer(&size)))
	if r != 0 || size != 6 || [6]byte(mac[:6]) == ([6]byte{}) {
		return ""
	}
	return fmt.Sprintf("%02X:%02X:%02X:%02X:%02X:%02X", mac[0], mac[1], mac[2], mac[3], mac[4], mac[5])
}

// echoReply is het begin van ICMP_ECHO_REPLY.
type echoReply struct {
	Address, Status, RoundTrip uint32
}

// ticks leest de nauwkeurige klok van Windows; de gewone klok van Go springt hier met halve milliseconden.
func ticks(proc *windows.LazyProc) (n int64) {
	proc.Call(uintptr(unsafe.Pointer(&n)))
	return n
}

func (p *prober) Echo(_ context.Context, addr netip.Addr) (time.Duration, bool) {
	handle, _, _ := procIcmpCreateFile.Call()
	if windows.Handle(handle) == windows.InvalidHandle {
		return 0, false
	}
	defer procIcmpCloseHandle.Call(handle)
	data := []byte("NEXORA collector")
	reply := make([]uint64, 32) // uitgelijnd en ruim groter dan de structuur plus data
	start := ticks(procCounter)
	n, _, _ := procIcmpSendEcho.Call(handle, networkOrder(addr), uintptr(unsafe.Pointer(&data[0])), uintptr(len(data)), 0,
		uintptr(unsafe.Pointer(&reply[0])), uintptr(len(reply)*8), 1000)
	took := time.Duration(float64(ticks(procCounter)-start) / float64(max(ticks(procFrequency), 1)) * float64(time.Second))
	// Een router kan ook antwoorden met "onbereikbaar"; alleen status 0 van het adres zelf telt.
	first := (*echoReply)(unsafe.Pointer(&reply[0]))
	if n == 0 || first.Status != 0 || uintptr(first.Address) != networkOrder(addr) {
		return 0, false
	}
	// Windows meldt hele milliseconden; onder de 1 ms is onze eigen klok nauwkeuriger.
	if first.RoundTrip > 0 {
		return time.Duration(first.RoundTrip) * time.Millisecond, true
	}
	return min(took, time.Millisecond), true
}

func (p *prober) Name(ctx context.Context, addr netip.Addr) string {
	// De Windows-resolver luistert niet naar ctx; daarom op de achtergrond en na twee seconden verder.
	result := make(chan string, 1)
	go func() {
		names, err := net.DefaultResolver.LookupAddr(ctx, addr.String())
		if err != nil || len(names) == 0 {
			result <- ""
			return
		}
		result <- names[0]
	}()
	select {
	case name := <-result:
		return name
	case <-ctx.Done():
	case <-time.After(2 * time.Second):
	}
	return ""
}

func (p *prober) SNMP(ctx context.Context, addr netip.Addr, c discovery.Credential) (discovery.Device, bool) {
	return discovery.ReadDevice(ctx, addr, discovery.SNMPPort, c)
}

func (p *prober) Poll(ctx context.Context, addr netip.Addr, c discovery.Credential, ask *discovery.Ask) (discovery.Reading, bool) {
	return discovery.Poll(ctx, addr, discovery.SNMPPort, c, ask)
}
