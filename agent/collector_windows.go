package main

import (
	"bufio"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"strings"

	"golang.org/x/sys/windows"

	"nexora/agent/core"
	"nexora/agent/discovery"
)

// collectorCommand: toestemming voor netwerkdetectie op deze computer geven, intrekken of tonen.
func collectorCommand(store *core.Store, action string, subnets string) error {
	switch action {
	case "enable":
		list, err := discovery.ParseSubnets(subnets)
		if err != nil {
			return err
		}
		if _, err := store.LoadConfig(); err != nil {
			return err
		}
		if err := discovery.SaveSettings(store, discovery.Settings{Subnets: list}); err != nil {
			return err
		}
		fmt.Println("Deze computer mag nu apparaten zoeken en meten in:")
		for _, p := range list {
			fmt.Println("  ", p)
		}
		fmt.Println("Er wordt pas gescand als een beheerder hetzelfde subnet in NEXORA heeft toegevoegd.")
		fmt.Println("Apparaten die iemand in NEXORA bevestigt, worden daarna elke minuut gemeten.")
		return nil
	case "disable":
		if err := discovery.Disable(store); err != nil {
			return err
		}
		fmt.Println("Netwerkdetectie staat uit op deze computer. Opgeslagen SNMP-gegevens zijn verwijderd.")
		return nil
	case "show":
		return showCollector(store)
	}
	return errors.New("gebruik collector enable, collector disable of collector show")
}

func showCollector(store *core.Store) error {
	settings, enabled, err := discovery.LoadSettings(store)
	if err != nil {
		return err
	}
	if !enabled {
		fmt.Println("Netwerkdetectie:    uit")
		return nil
	}
	for i, p := range settings.Subnets {
		label := "Netwerkdetectie:   "
		if i > 0 {
			label = "                   "
		}
		fmt.Println(label, p)
	}
	return nil
}

type snmpOptions struct {
	subnet, user, auth, priv string
	v2c                      bool
}

func snmpFlags(flags *flag.FlagSet) *snmpOptions {
	o := &snmpOptions{}
	flags.StringVar(&o.user, "user", "", "SNMPv3-gebruiker")
	flags.StringVar(&o.auth, "auth", "sha256", "sha, sha256 of sha512")
	flags.StringVar(&o.priv, "priv", "aes", "aes, aes256 of aes256c")
	flags.BoolVar(&o.v2c, "v2c", false, "SNMPv2c met een community, zonder versleuteling")
	return o
}

func snmpCommand(store *core.Store, action string, o *snmpOptions) error {
	if action == "list" {
		list, err := discovery.LoadCredentials(store)
		if err != nil {
			return err
		}
		if len(list) == 0 {
			fmt.Println("Er zijn geen SNMP-aanmeldingen op deze computer.")
		}
		for _, c := range list {
			fmt.Println(c)
		}
		return nil
	}
	if action != "add" && action != "remove" {
		return errors.New("gebruik snmp add, snmp list of snmp remove")
	}
	subnet, err := discovery.ParseSubnet(o.subnet)
	if err != nil {
		return err
	}
	if action == "remove" {
		if err := discovery.RemoveCredential(store, subnet); err != nil {
			return err
		}
		fmt.Println("SNMP-aanmelding verwijderd voor", subnet)
		return nil
	}

	settings, enabled, err := discovery.LoadSettings(store)
	if err != nil {
		return err
	}
	if !enabled || !discovery.Contains(settings.Subnets, subnet) {
		return fmt.Errorf("%s is op deze computer niet toegestaan; gebruik eerst collector enable", subnet)
	}
	input := bufio.NewReader(io.LimitReader(os.Stdin, 2000))
	c := discovery.Credential{Subnet: subnet, Version: "3", User: o.user, Auth: strings.ToLower(o.auth), Priv: strings.ToLower(o.priv)}
	if o.v2c {
		fmt.Println("Let op: SNMPv2c verstuurt de community leesbaar naar elk gevonden apparaat in dit subnet. Gebruik SNMPv3 als het apparaat dat kan.")
		c = discovery.Credential{Subnet: subnet, Version: "2c"}
		c.Community, err = readSecret(input, "Community: ")
	} else {
		// Eerst de opties controleren, zodat niemand voor niets wachtwoorden intypt.
		check := c
		check.AuthPass, check.PrivPass = "xxxxxxxx", "xxxxxxxx"
		if err := check.Validate(); err != nil {
			return err
		}
		if c.AuthPass, err = readSecret(input, "Wachtwoord voor aanmelden (auth): "); err == nil {
			c.PrivPass, err = readSecret(input, "Wachtwoord voor versleutelen (priv): ")
		}
	}
	if err != nil {
		return err
	}
	if err := discovery.PutCredential(store, c); err != nil {
		return err
	}
	fmt.Println("Bewaard voor", c)
	fmt.Println("De gegevens staan versleuteld op deze computer en gaan niet naar NEXORA.")
	return nil
}

// readSecret leest een regel zonder die op het scherm te tonen.
func readSecret(input *bufio.Reader, prompt string) (string, error) {
	fmt.Print(prompt)
	console := windows.Handle(os.Stdin.Fd())
	var mode uint32
	if windows.GetConsoleMode(console, &mode) == nil {
		if err := windows.SetConsoleMode(console, mode&^windows.ENABLE_ECHO_INPUT); err != nil {
			return "", err
		}
		defer func() {
			windows.SetConsoleMode(console, mode)
			fmt.Println()
		}()
	}
	line, err := input.ReadString('\n')
	if err != nil && !errors.Is(err, io.EOF) {
		return "", err
	}
	// Alleen het regeleinde en een BOM weg: een spatie kan bij het wachtwoord horen.
	return strings.TrimPrefix(strings.TrimRight(line, "\r\n"), "\ufeff"), nil
}
