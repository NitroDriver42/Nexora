package discovery

import (
	"context"
	"errors"
	"fmt"
	"net/netip"
	"strconv"
	"strings"
	"time"

	"github.com/gosnmp/gosnmp"
)

var authProtocols = map[string]gosnmp.SnmpV3AuthProtocol{"sha": gosnmp.SHA, "sha256": gosnmp.SHA256, "sha512": gosnmp.SHA512}

var privProtocols = map[string]gosnmp.SnmpV3PrivProtocol{"aes": gosnmp.AES, "aes256": gosnmp.AES256, "aes256c": gosnmp.AES256C}

const (
	SNMPPort = 161

	oidDescr      = ".1.3.6.1.2.1.1.1.0"
	oidObjectID   = ".1.3.6.1.2.1.1.2.0"
	oidName       = ".1.3.6.1.2.1.1.5.0"
	oidForwarding = ".1.3.6.1.2.1.4.1.0"
	oidBridgeMAC  = ".1.3.6.1.2.1.17.1.1.0"
	oidPrinter    = ".1.3.6.1.2.1.43.5.1.1.17.1" // prtGeneralSerialNumber
	oidEntity     = ".1.3.6.1.2.1.47.1.1.1.1."
	enterprises   = ".1.3.6.1.4.1."
)

// maker koppelt het IANA-nummer van een fabrikant aan naam en, als die vastligt, de soort apparaat.
// Bron: https://www.iana.org/assignments/enterprise-numbers (gecontroleerd op 10-12-2026).
type maker struct{ name, category string }

var makers = map[int]maker{
	9: {"Cisco", ""}, 11: {"HP", ""}, 171: {"D-Link", ""}, 207: {"Allied Telesis", ""}, 253: {"Xerox", "printer"},
	318: {"APC", "other"}, 367: {"Ricoh", "printer"}, 641: {"Lexmark", "printer"}, 674: {"Dell", ""}, 890: {"Zyxel", ""},
	1248: {"Epson", "printer"}, 1347: {"Kyocera", "printer"}, 1602: {"Canon", "printer"}, 1916: {"Extreme Networks", ""}, 2011: {"Huawei", ""},
	2435: {"Brother", "printer"}, 2604: {"Sophos", "firewall"}, 2620: {"Check Point", "firewall"}, 2636: {"Juniper", ""},
	3097: {"WatchGuard", "firewall"}, 4526: {"Netgear", ""}, 6574: {"Synology", "nas"}, 6876: {"VMware", "server"}, 7367: {"DrayTek", ""},
	8741: {"SonicWall", "firewall"}, 11863: {"TP-Link", ""}, 12356: {"Fortinet", ""}, 14823: {"Aruba", ""}, 14988: {"MikroTik", ""},
	18334: {"Konica Minolta", "printer"}, 24681: {"QNAP", "nas"}, 25053: {"Ruckus", ""}, 25461: {"Palo Alto Networks", "firewall"},
	25506: {"H3C", ""}, 29671: {"Cisco Meraki", ""}, 41112: {"Ubiquiti", ""},
}

// Nummers van software: die zeggen niet wie het apparaat maakte. Daarom staan ze niet in makers.
const netSNMP, microsoft = 8072, 311

func enterprise(objectID string) int {
	rest, ok := strings.CutPrefix("."+strings.TrimPrefix(objectID, "."), enterprises)
	if !ok {
		return 0
	}
	first, _, _ := strings.Cut(rest, ".")
	n, _ := strconv.Atoi(first)
	return n
}

// category is een voorstel voor wie het apparaat bevestigt. Bij twijfel leeg.
func category(objectID string, printer, bridge, forwarding bool) string {
	id := enterprise(objectID)
	switch {
	case printer:
		return "printer"
	case makers[id].category != "":
		return makers[id].category
	case id == microsoft:
		switch strings.TrimPrefix(objectID, ".") {
		case "1.3.6.1.4.1.311.1.1.3.1.1":
			return "desktop"
		case "1.3.6.1.4.1.311.1.1.3.1.2", "1.3.6.1.4.1.311.1.1.3.1.3":
			return "server"
		}
		return ""
	case id == netSNMP || id == 0: // een Linux-server met containers stuurt ook pakketten door
		return ""
	case bridge:
		return "network_switch"
	case forwarding:
		return "router"
	}
	return ""
}

func text(v gosnmp.SnmpPDU) string {
	switch x := v.Value.(type) {
	case []byte:
		return clip(string(x), 500)
	case string:
		return x
	}
	return ""
}

func number(v gosnmp.SnmpPDU) int {
	if v.Type != gosnmp.Integer {
		return 0
	}
	return int(gosnmp.ToBigInt(v.Value).Int64())
}

func formatMAC(v gosnmp.SnmpPDU) string {
	b, ok := v.Value.([]byte)
	if !ok || len(b) != 6 || [6]byte(b) == ([6]byte{}) {
		return ""
	}
	return fmt.Sprintf("%02X:%02X:%02X:%02X:%02X:%02X", b[0], b[1], b[2], b[3], b[4], b[5])
}

func session(ctx context.Context, addr netip.Addr, port uint16, c Credential) *gosnmp.GoSNMP {
	s := &gosnmp.GoSNMP{Context: ctx, Target: addr.String(), Port: port, Timeout: 2 * time.Second, Retries: 1, MaxOids: 20, MaxRepetitions: 20}
	if c.Version == "2c" {
		s.Version, s.Community = gosnmp.Version2c, c.Community
		return s
	}
	s.Version, s.SecurityModel, s.MsgFlags = gosnmp.Version3, gosnmp.UserSecurityModel, gosnmp.AuthPriv
	s.SecurityParameters = &gosnmp.UsmSecurityParameters{UserName: c.User,
		AuthenticationProtocol: authProtocols[c.Auth], AuthenticationPassphrase: c.AuthPass,
		PrivacyProtocol: privProtocols[c.Priv], PrivacyPassphrase: c.PrivPass}
	return s
}

// ReadDevice leest alleen; er bestaat in deze agent geen SNMP-opdracht die iets wijzigt.
func ReadDevice(ctx context.Context, addr netip.Addr, port uint16, c Credential) (Device, bool) {
	ctx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	s := session(ctx, addr, port, c)
	if s.Connect() != nil {
		return Device{}, false
	}
	defer s.Close()
	res, err := s.Get([]string{oidDescr, oidObjectID, oidName, oidForwarding, oidBridgeMAC, oidPrinter})
	if err != nil || res.Error != gosnmp.NoError {
		return Device{}, false
	}
	var d Device
	var objectID string
	var forwarding, printer bool
	for _, v := range res.Variables {
		switch v.Name {
		case oidDescr:
			d.Descr = text(v)
		case oidObjectID:
			objectID = text(v)
		case oidName:
			d.Name = text(v)
		case oidForwarding:
			forwarding = number(v) == 1
		case oidBridgeMAC:
			d.MAC = formatMAC(v)
		case oidPrinter:
			d.Serial, printer = text(v), v.Type == gosnmp.OctetString
		}
	}
	// Een verkeerde gebruiker of een foutmelding is geen gelezen apparaat.
	if d.Descr == "" && objectID == "" && d.Name == "" {
		return Device{}, false
	}
	d.Vendor = makers[enterprise(objectID)].name
	d.Category = category(objectID, printer, d.MAC != "", forwarding)
	readChassis(s, &d)
	return d, true
}

var errEnough = errors.New("genoeg gelezen")

// readChassis zoekt in ENTITY-MIB het chassis (of de stack) en leest daarvan model, serienummer en fabrikant.
func readChassis(s *gosnmp.GoSNMP, d *Device) {
	index, seen := "", 0
	_ = s.BulkWalk(oidEntity+"5", func(v gosnmp.SnmpPDU) error {
		seen++
		class := number(v)
		if class == 3 || (class == 11 && index == "") {
			index = v.Name[strings.LastIndex(v.Name, ".")+1:]
		}
		if class == 3 || seen >= 200 { // het chassis staat vooraan; grote switches hebben duizenden onderdelen
			return errEnough
		}
		return nil
	})
	if index == "" {
		return
	}
	res, err := s.Get([]string{oidEntity + "11." + index, oidEntity + "12." + index, oidEntity + "13." + index})
	if err != nil || res.Error != gosnmp.NoError || len(res.Variables) != 3 {
		return
	}
	if serial := text(res.Variables[0]); serial != "" {
		d.Serial = serial
	}
	if d.Vendor == "" {
		d.Vendor = text(res.Variables[1])
	}
	d.Model = text(res.Variables[2])
}
