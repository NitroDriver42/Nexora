package discovery

import (
	"context"
	"math"
	"net/netip"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/gosnmp/gosnmp"
)

// Alleen standaard-MIB's: HOST-RESOURCES, ENTITY-SENSOR, IF, LLDP, en CDP van Cisco.
const (
	oidSysUpTime    = ".1.3.6.1.2.1.1.3.0"      // honderdsten; telt vanaf de start van de SNMP-dienst
	oidHostUpTime   = ".1.3.6.1.2.1.25.1.1.0"   // honderdsten; telt vanaf de start van het apparaat
	oidEngineTime   = ".1.3.6.1.6.3.10.2.1.3.0" // seconden; loopt niet over na 497 dagen
	oidProcessor    = ".1.3.6.1.2.1.25.3.3.1.2" // hrProcessorLoad
	oidSensor       = ".1.3.6.1.2.1.99.1.1.1."  // entPhySensor: type 1, schaal 2, precisie 3, waarde 4, status 5
	oidIfDescr      = ".1.3.6.1.2.1.2.2.1.2"
	oidIfAdmin      = ".1.3.6.1.2.1.2.2.1.7."
	oidIfOper       = ".1.3.6.1.2.1.2.2.1.8."
	oidIfName       = ".1.3.6.1.2.1.31.1.1.1.1"
	oidIfIn         = ".1.3.6.1.2.1.31.1.1.1.6." // 64-bits tellers
	oidIfOut        = ".1.3.6.1.2.1.31.1.1.1.10."
	oidIfSpeed      = ".1.3.6.1.2.1.31.1.1.1.15." // Mbps
	oidIfAlias      = ".1.3.6.1.2.1.31.1.1.1.18."
	oidLLDPLocal    = ".1.0.8802.1.1.2.1.3.7.1"
	oidLLDPRemote   = ".1.0.8802.1.1.2.1.4.1.1"
	oidCDP          = ".1.3.6.1.4.1.9.9.23.1.2.1.1"
	maxRows         = 5000 // ruim voor een grote switch; een apparaat dat blijft antwoorden houdt ons niet vast
	maxPorts        = 128
	portsPerRequest = 5
)

// Ask is wat er deze ronde gelezen moet worden. index onthoudt welk nummer bij een poortnaam hoort.
type Ask struct {
	Ports               []string
	Sensors, Neighbours bool
	index               map[string]string
}

// Port is de stand van één poort. Tellers lopen op; het verkeer volgt uit het verschil met de vorige ronde.
type Port struct {
	Name, Alias, Status string
	SpeedMbps           int
	In, Out             uint64
	Counted             bool
}

// Neighbour is een netwerkapparaat dat zich via LLDP of CDP meldt.
type Neighbour struct {
	Port       string `json:"port"`
	Protocol   string `json:"protocol"`
	Name       string `json:"name,omitempty"`
	MAC        string `json:"mac,omitempty"`
	RemotePort string `json:"remote_port,omitempty"`
}

// Reading is wat een apparaat antwoordde. Wat het niet ondersteunt, blijft leeg.
type Reading struct {
	UptimeS    int64
	CPU, TempC *float64
	Ports      []Port
	Neighbours []Neighbour
}

// Poll leest een apparaat uit. Alleen leesvragen.
func Poll(ctx context.Context, addr netip.Addr, port uint16, c Credential, ask *Ask) (Reading, bool) {
	ctx, cancel := context.WithTimeout(ctx, 25*time.Second)
	defer cancel()
	s := session(ctx, addr, port, c)
	s.MaxOids = 7 * portsPerRequest
	if s.Connect() != nil {
		return Reading{}, false
	}
	defer s.Close()
	up, ok := get(s, oidHostUpTime, oidSysUpTime, oidEngineTime)
	if !ok || len(up) == 0 {
		return Reading{}, false
	}
	r := Reading{UptimeS: int64(up[oidHostUpTime].number() / 100)}
	if r.UptimeS == 0 {
		r.UptimeS = int64(max(up[oidSysUpTime].number()/100, up[oidEngineTime].number()))
	}
	if ask.Sensors {
		r.CPU, r.TempC = processor(s), temperature(s)
	}
	if ask.Neighbours {
		r.Neighbours = neighbours(s, ask)
	}
	names := slices.Clone(ask.Ports)
	for _, n := range r.Neighbours {
		names = append(names, n.Port)
	}
	slices.Sort(names)
	r.Ports = ports(s, ask, slices.Compact(names))
	return r, true
}

// pdu is één antwoord; hulpfuncties geven nul of leeg bij een onverwacht type.
type pdu gosnmp.SnmpPDU

func (v pdu) number() uint64 {
	switch v.Type {
	case gosnmp.Integer, gosnmp.Counter32, gosnmp.Counter64, gosnmp.Gauge32, gosnmp.TimeTicks, gosnmp.Uinteger32:
		if n := gosnmp.ToBigInt(v.Value); n.Sign() > 0 && n.IsUint64() {
			return n.Uint64()
		}
	}
	return 0
}
func (v pdu) signed() int64 {
	if v.Type != gosnmp.Integer {
		return 0
	}
	return gosnmp.ToBigInt(v.Value).Int64()
}
func (v pdu) text() string { return text(gosnmp.SnmpPDU(v)) }
func (v pdu) bytes() []byte {
	b, _ := v.Value.([]byte)
	return b
}

// get vraagt losse waarden op; wat het apparaat niet kent, ontbreekt in het antwoord.
func get(s *gosnmp.GoSNMP, oids ...string) (map[string]pdu, bool) {
	res, err := s.Get(oids)
	if err != nil || res.Error != gosnmp.NoError {
		return nil, false
	}
	out := map[string]pdu{}
	for _, v := range res.Variables {
		if v.Type != gosnmp.NoSuchObject && v.Type != gosnmp.NoSuchInstance && v.Type != gosnmp.Null {
			out[v.Name] = pdu(v)
		}
	}
	return out, true
}

// table leest een tabel; de sleutel is wat er na base komt, bijvoorbeeld "5.0.12.1".
func table(s *gosnmp.GoSNMP, base string) map[string]pdu {
	out := map[string]pdu{}
	_ = s.BulkWalk(base, func(v gosnmp.SnmpPDU) error {
		if key, ok := strings.CutPrefix(v.Name, base+"."); ok {
			out[key] = pdu(v)
		}
		if len(out) >= maxRows {
			return errEnough
		}
		return nil
	})
	return out
}

// processor geeft de gemiddelde belasting van alle kernen.
func processor(s *gosnmp.GoSNMP) *float64 {
	rows := table(s, oidProcessor)
	if len(rows) == 0 {
		return nil
	}
	var sum float64
	for _, v := range rows {
		sum += float64(v.number())
	}
	avg := math.Round(sum/float64(len(rows))*10) / 10
	if avg > 100 {
		return nil
	}
	return &avg
}

// temperature geeft de warmste sensor die zelf zegt dat hij werkt.
func temperature(s *gosnmp.GoSNMP) *float64 {
	var best *float64
	types := table(s, oidSensor+"1")
	for key, kind := range types {
		if kind.number() != 8 { // graden Celsius
			continue
		}
		row, ok := get(s, oidSensor+"2."+key, oidSensor+"3."+key, oidSensor+"4."+key, oidSensor+"5."+key)
		if !ok || row[oidSensor+"5."+key].number() != 1 {
			continue
		}
		value := sensorValue(row[oidSensor+"2."+key].signed(), row[oidSensor+"3."+key].signed(), row[oidSensor+"4."+key].signed())
		if value > -50 && value < 200 && (best == nil || value > *best) {
			best = &value
		}
	}
	return best
}

// sensorValue rekent om volgens ENTITY-SENSOR-MIB: schaal 9 is eenheden, 8 is duizendsten, 10 is duizendtallen;
// precisie is het aantal decimalen.
func sensorValue(scale, precision, raw int64) float64 {
	return math.Round(float64(raw)*math.Pow(10, float64(3*(scale-9)-precision))*10) / 10
}

// names leest welk nummer bij welke poortnaam hoort. Na een herstart kunnen nummers verschuiven.
func (a *Ask) names(s *gosnmp.GoSNMP) {
	a.index = map[string]string{}
	for number, v := range table(s, oidIfName) {
		if name := clip(v.text(), 120); name != "" {
			a.index[name] = number
		}
	}
}

func ports(s *gosnmp.GoSNMP, ask *Ask, names []string) []Port {
	if len(names) > maxPorts {
		names = names[:maxPorts]
	}
	var out []Port
	fresh := false
	for len(names) > 0 {
		n := min(portsPerRequest, len(names))
		list, ok, stale := portGroup(s, ask, names[:n])
		if stale && !fresh {
			ask.names(s)
			fresh = true
			continue // één keer opnieuw, met de juiste nummers
		}
		if !ok {
			return out
		}
		out, names = append(out, list...), names[n:]
	}
	return out
}

// portGroup leest enkele poorten. stale: een poort zit niet (meer) op het onthouden nummer.
func portGroup(s *gosnmp.GoSNMP, ask *Ask, names []string) (out []Port, ok, stale bool) {
	var oids []string
	for _, name := range names {
		i, known := ask.index[name]
		if !known {
			stale = true
			continue
		}
		oids = append(oids, oidIfName+"."+i, oidIfAlias+i, oidIfAdmin+i, oidIfOper+i, oidIfSpeed+i, oidIfIn+i, oidIfOut+i)
	}
	if len(oids) == 0 {
		return nil, true, stale
	}
	row, ok := get(s, oids...)
	if !ok {
		return nil, false, false
	}
	for _, name := range names {
		i, known := ask.index[name]
		if !known {
			continue
		}
		if clip(row[oidIfName+"."+i].text(), 120) != name {
			stale = true
			continue
		}
		p := Port{Name: name, Alias: clip(row[oidIfAlias+i].text(), 120), SpeedMbps: int(min(row[oidIfSpeed+i].number(), 10_000_000)), Status: "down"}
		switch {
		case row[oidIfOper+i].number() == 1:
			p.Status = "up"
		case row[oidIfAdmin+i].number() == 2:
			p.Status = "disabled"
		}
		in, hasIn := row[oidIfIn+i]
		uit, hasOut := row[oidIfOut+i]
		p.In, p.Out, p.Counted = in.number(), uit.number(), hasIn && hasOut
		out = append(out, p)
	}
	return out, true, stale
}

// neighbours leest LLDP en CDP. Alleen netwerkapparaten tellen: pc's, servers en telefoons melden zich soms ook,
// maar horen hier niet (docs/PRIVACY.md).
func neighbours(s *gosnmp.GoSNMP, ask *Ask) []Neighbour {
	lldp, cdp := table(s, oidLLDPRemote), table(s, oidCDP)
	if len(lldp)+len(cdp) == 0 {
		return nil
	}
	ask.names(s)
	byNumber := map[string]string{}
	for name, number := range ask.index {
		byNumber[number] = name
	}
	out := lldpNeighbours(lldp, func() map[string]string { return lldpPorts(s, byNumber) })
	out = append(out, cdpNeighbours(cdp, byNumber, out)...)
	slices.SortFunc(out, func(a, b Neighbour) int {
		return strings.Compare(a.Port+"\x00"+a.MAC+a.Name, b.Port+"\x00"+b.MAC+b.Name)
	})
	if len(out) > maxPorts {
		out = out[:maxPorts]
	}
	return out
}

// lldpPorts vertaalt een LLDP-poortnummer naar de poortnaam. Dat nummer is vaak, maar niet altijd, het ifIndex.
func lldpPorts(s *gosnmp.GoSNMP, byNumber map[string]string) map[string]string {
	known := map[string]string{} // naam of omschrijving -> naam
	for number, v := range table(s, oidIfDescr) {
		if d := clip(v.text(), 120); d != "" && byNumber[number] != "" {
			known[d] = byNumber[number]
		}
	}
	for _, name := range byNumber {
		known[name] = name
	}
	out := map[string]string{}
	local := table(s, oidLLDPLocal)
	for key := range local {
		number, ok := strings.CutPrefix(key, "3.")
		if !ok {
			continue
		}
		id, descr := clip(local["3."+number].text(), 120), clip(local["4."+number].text(), 120)
		subtype := local["2."+number].number()
		switch {
		case subtype != 3 && known[id] != "": // 3 is een MAC-adres
			out[number] = known[id]
		case known[descr] != "":
			out[number] = known[descr]
		case subtype == 7 && byNumber[id] != "":
			out[number] = byNumber[id]
		case byNumber[number] != "":
			out[number] = byNumber[number]
		case descr != "":
			out[number] = descr
		case subtype != 3 && id != "":
			out[number] = id
		}
	}
	return out
}

// Bits uit lldpRemSysCapEnabled (IEEE 802.1AB) en cdpCacheCapabilities.
const (
	lldpNetwork, lldpPhone = 0x40 | 0x20 | 0x10 | 0x08, 0x04 // repeater, bridge, accesspoint, router
	cdpNetwork, cdpPhone   = 0x01 | 0x02 | 0x04 | 0x08, 0x80 // router, bridges, switch
)

func lldpNeighbours(rows map[string]pdu, localPorts func() map[string]string) []Neighbour {
	var out []Neighbour
	var names map[string]string
	for key, v := range rows {
		index, ok := strings.CutPrefix(key, "12.") // kolom.tijd.poort.volgnummer
		if !ok {
			continue
		}
		if b := v.bytes(); len(b) == 0 || b[0]&lldpNetwork == 0 || b[0]&lldpPhone != 0 {
			continue
		}
		parts := strings.Split(index, ".")
		if len(parts) != 3 {
			continue
		}
		if names == nil {
			names = localPorts()
		}
		n := Neighbour{Port: names[parts[1]], Protocol: "lldp", Name: clip(rows["9."+index].text(), 255)}
		if rows["4."+index].number() == 4 {
			n.MAC = formatMAC(gosnmp.SnmpPDU(rows["5."+index]))
		}
		if n.MAC == "" && n.Name == "" {
			n.Name = clip(rows["5."+index].text(), 255)
		}
		id, descr := clip(rows["7."+index].text(), 120), clip(rows["8."+index].text(), 120)
		subtype := rows["6."+index].number()
		_, notNumber := strconv.Atoi(id)
		switch {
		case subtype != 3 && id != "" && (notNumber != nil || descr == ""):
			n.RemotePort = id
		case descr != "": // een MAC-adres of een los nummer zegt een mens niets
			n.RemotePort = descr
		case subtype == 3:
			n.RemotePort = formatMAC(gosnmp.SnmpPDU(rows["7."+index]))
		}
		if n.Port != "" && (n.MAC != "" || n.Name != "") {
			out = append(out, n)
		}
	}
	return out
}

func cdpNeighbours(rows map[string]pdu, byNumber map[string]string, have []Neighbour) []Neighbour {
	var out []Neighbour
	for key, v := range rows {
		index, ok := strings.CutPrefix(key, "9.") // kolom.ifIndex.volgnummer
		if !ok {
			continue
		}
		b := v.bytes()
		if len(b) == 0 || b[len(b)-1]&cdpNetwork == 0 || b[len(b)-1]&cdpPhone != 0 {
			continue
		}
		number, _, _ := strings.Cut(index, ".")
		n := Neighbour{Port: byNumber[number], Protocol: "cdp", Name: clip(rows["6."+index].text(), 255), RemotePort: clip(rows["7."+index].text(), 120)}
		// Meldt dezelfde poort zich ook via LLDP, dan is dat dezelfde buur met betere gegevens.
		if n.Port == "" || n.Name == "" || slices.ContainsFunc(have, func(o Neighbour) bool { return o.Port == n.Port }) {
			continue
		}
		out = append(out, n)
	}
	return out
}
