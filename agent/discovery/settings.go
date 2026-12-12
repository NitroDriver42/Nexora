// Package discovery is de collectorrol van de agent: hij zoekt apparaten in subnetten die zowel in NEXORA als op
// deze computer zijn toegestaan. Dit pakket is platformonafhankelijk; het echte netwerkverkeer zit achter Prober.
package discovery

import (
	"errors"
	"fmt"
	"net/netip"
	"slices"
	"strings"

	"nexora/agent/core"
)

const (
	settingsFile = "collector.json"
	snmpFile     = "snmp.json"
	minPrefix    = 20 // hoogstens 4096 adressen, gelijk aan de grens in de database
)

var private = []netip.Prefix{
	netip.MustParsePrefix("10.0.0.0/8"), netip.MustParsePrefix("172.16.0.0/12"), netip.MustParsePrefix("192.168.0.0/16"),
}

// ParseSubnet accepteert alleen privé-IPv4 en hoogstens 4096 adressen. "192.168.1.5/24" wordt "192.168.1.0/24".
func ParseSubnet(text string) (netip.Prefix, error) {
	p, err := netip.ParsePrefix(strings.TrimSpace(text))
	if err != nil || !p.Addr().Is4() {
		return netip.Prefix{}, fmt.Errorf("%q is geen subnet; schrijf het als 192.168.1.0/24", clip(text, 40))
	}
	p = p.Masked()
	if !slices.ContainsFunc(private, func(r netip.Prefix) bool { return r.Bits() <= p.Bits() && r.Contains(p.Addr()) }) {
		return netip.Prefix{}, fmt.Errorf("%s is geen privénetwerk; alleen 10.x.x.x, 172.16.x.x t/m 172.31.x.x en 192.168.x.x mogen", p)
	}
	if p.Bits() < minPrefix {
		return netip.Prefix{}, fmt.Errorf("%s is te groot; kies /%d of kleiner, of geef meer subnetten op", p, minPrefix)
	}
	return p, nil
}

// ParseSubnets leest een lijst met komma's ertussen.
func ParseSubnets(list string) ([]netip.Prefix, error) {
	var out []netip.Prefix
	for part := range strings.SplitSeq(list, ",") {
		if strings.TrimSpace(part) == "" {
			continue
		}
		p, err := ParseSubnet(part)
		if err != nil {
			return nil, err
		}
		if !slices.Contains(out, p) {
			out = append(out, p)
		}
	}
	if len(out) == 0 {
		return nil, errors.New("geef minstens één subnet op, bijvoorbeeld --subnet 192.168.1.0/24")
	}
	if len(out) > 64 {
		return nil, errors.New("geef hoogstens 64 subnetten op")
	}
	return out, nil
}

// Contains zegt of het hele subnet binnen de lijst valt.
func Contains(allowed []netip.Prefix, p netip.Prefix) bool {
	return slices.ContainsFunc(allowed, func(a netip.Prefix) bool { return a.Bits() <= p.Bits() && a.Contains(p.Addr()) })
}

// Hosts geeft alle te scannen adressen, zonder netwerk- en broadcastadres.
func Hosts(p netip.Prefix) []netip.Addr {
	var out []netip.Addr
	for a := p.Masked().Addr(); p.Contains(a); a = a.Next() {
		out = append(out, a)
	}
	if p.Bits() < 31 {
		out = out[1 : len(out)-1]
	}
	return out
}

// Settings is de toestemming op deze computer. Zonder dit bestand doet de agent niets aan netwerkdetectie.
type Settings struct {
	Subnets []netip.Prefix `json:"subnets"`
}

func LoadSettings(store *core.Store) (Settings, bool, error) {
	var s Settings
	found, err := store.ReadJSON(settingsFile, &s, false)
	// Het bestand kan met de hand gewijzigd zijn: de grenzen gelden ook dan.
	s.Subnets = slices.DeleteFunc(s.Subnets, func(p netip.Prefix) bool {
		checked, err := ParseSubnet(p.String())
		return err != nil || checked != p
	})
	return s, found, err
}

func SaveSettings(store *core.Store, s Settings) error {
	return store.WriteJSON(settingsFile, s, false)
}

// Disable trekt de toestemming in; de SNMP-gegevens verdwijnen mee.
func Disable(store *core.Store) error {
	return errors.Join(store.Discard(settingsFile), store.Discard(snmpFile))
}

// Credential is een SNMP-aanmelding voor één subnet. Staat alleen versleuteld op deze computer en gaat nooit naar NEXORA.
type Credential struct {
	Subnet    netip.Prefix `json:"subnet"`
	Version   string       `json:"version"` // "3" of "2c"
	User      string       `json:"user,omitempty"`
	Auth      string       `json:"auth,omitempty"`
	AuthPass  string       `json:"auth_pass,omitempty"`
	Priv      string       `json:"priv,omitempty"`
	PrivPass  string       `json:"priv_pass,omitempty"`
	Community string       `json:"community,omitempty"`
}

// String verbergt de geheimen, zodat een aanmelding nooit per ongeluk in een logboek belandt.
func (c Credential) String() string {
	if c.Version == "2c" {
		return fmt.Sprintf("%s: SNMPv2c (niet versleuteld op het netwerk)", c.Subnet)
	}
	return fmt.Sprintf("%s: SNMPv3, gebruiker %s, %s/%s", c.Subnet, c.User, c.Auth, c.Priv)
}

func (c Credential) GoString() string { return c.String() }

func (c Credential) Validate() error {
	switch c.Version {
	case "2c":
		if c.Community == "" || len(c.Community) > 64 {
			return errors.New("de community moet 1 tot 64 tekens zijn")
		}
	case "3":
		if c.User == "" || len(c.User) > 32 {
			return errors.New("geef een SNMP-gebruiker op van hoogstens 32 tekens (--user)")
		}
		if _, ok := authProtocols[c.Auth]; !ok {
			return errors.New("--auth moet sha, sha256 of sha512 zijn")
		}
		if _, ok := privProtocols[c.Priv]; !ok {
			return errors.New("--priv moet aes, aes256 of aes256c zijn")
		}
		if len(c.AuthPass) < 8 || len(c.PrivPass) < 8 {
			return errors.New("SNMPv3-wachtwoorden hebben minstens 8 tekens")
		}
	default:
		return errors.New("onbekende SNMP-versie")
	}
	return nil
}

func LoadCredentials(store *core.Store) ([]Credential, error) {
	var list []Credential
	_, err := store.ReadJSON(snmpFile, &list, true)
	return list, err
}

func saveCredentials(store *core.Store, list []Credential) error {
	if len(list) == 0 {
		return store.Discard(snmpFile)
	}
	slices.SortFunc(list, func(a, b Credential) int { return strings.Compare(a.Subnet.String(), b.Subnet.String()) })
	return store.WriteJSON(snmpFile, list, true)
}

// PutCredential bewaart de aanmelding; per subnet is er één.
func PutCredential(store *core.Store, c Credential) error {
	if err := c.Validate(); err != nil {
		return err
	}
	list, err := LoadCredentials(store)
	if err != nil {
		return err
	}
	list = slices.DeleteFunc(list, func(o Credential) bool { return o.Subnet == c.Subnet })
	if len(list) >= 64 {
		return errors.New("er staan al 64 SNMP-aanmeldingen op deze computer")
	}
	return saveCredentials(store, append(list, c))
}

func RemoveCredential(store *core.Store, subnet netip.Prefix) error {
	list, err := LoadCredentials(store)
	if err != nil {
		return err
	}
	kept := slices.DeleteFunc(slices.Clone(list), func(o Credential) bool { return o.Subnet == subnet })
	if len(kept) == len(list) {
		return fmt.Errorf("er is geen SNMP-aanmelding voor %s", subnet)
	}
	return saveCredentials(store, kept)
}

// credentialFor kiest de aanmelding van het kleinste subnet waar het adres in valt.
func credentialFor(list []Credential, addr netip.Addr) *Credential {
	var best *Credential
	for i := range list {
		if list[i].Subnet.Contains(addr) && (best == nil || list[i].Subnet.Bits() > best.Subnet.Bits()) {
			best = &list[i]
		}
	}
	return best
}
