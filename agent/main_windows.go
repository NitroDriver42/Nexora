// nexora-agent meldt status, metingen en inventaris van een Windows-computer aan NEXORA.
// Hij leest alleen, luistert nergens op en voert geen opdrachten van de server uit. Met de collectorrol zoekt hij ook
// apparaten in het netwerk, uitsluitend in subnetten die een beheerder van deze computer zelf heeft toegestaan.
package main

import (
	"bufio"
	"context"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"os/signal"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/svc"

	"nexora/agent/core"
	"nexora/agent/discovery"
)

const usage = `NEXORA Agent %s

Gebruik: nexora-agent <opdracht>

  install --server https://…   installeren als Windows-service en aansluiten (vraagt om het token)
  enroll  --server https://…   opnieuw aansluiten met een nieuw token
  upgrade                      de geïnstalleerde agent vervangen door deze versie
  status                       koppeling en laatste verzending tonen
  unenroll                     afmelden bij NEXORA; de service blijft staan
  uninstall                    afmelden, service en bestanden verwijderen
  version                      versienummer tonen

Netwerkdetectie (staat uit tot u hem aanzet):

  collector enable --subnet 192.168.1.0/24,10.0.5.0/24   apparaten zoeken in deze subnetten toestaan
  collector show                                         toegestane subnetten tonen
  collector disable                                      uitzetten en SNMP-gegevens wissen
  snmp add --subnet 192.168.1.0/24 --user naam           SNMPv3-aanmelding bewaren (vraagt om wachtwoorden)
  snmp list                                              aanmeldingen tonen, zonder geheimen
  snmp remove --subnet 192.168.1.0/24                    aanmelding verwijderen

De meeste opdrachten vragen een PowerShell-venster "als administrator".
`

func main() {
	if err := command(os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, "Fout:", err)
		os.Exit(1)
	}
}

func command(args []string) error {
	if len(args) == 0 {
		fmt.Printf(usage, core.Version)
		return nil
	}
	action, rest := "", args[1:]
	if (args[0] == "collector" || args[0] == "snmp") && len(rest) > 0 {
		action, rest = rest[0], rest[1:]
	}
	flags := flag.NewFlagSet(args[0], flag.ContinueOnError)
	server := flags.String("server", "", "adres van NEXORA")
	dataDir := flags.String("data-dir", "", "andere datamap, om zonder service te testen")
	snmp := snmpFlags(flags)
	flags.StringVar(&snmp.subnet, "subnet", "", "subnet, of een lijst met komma's bij collector enable")
	if err := flags.Parse(rest); err != nil {
		return errors.New("onbekende optie")
	}
	if flags.NArg() > 0 {
		return errors.New("onverwacht argument; geef tokens en wachtwoorden niet op de opdrachtregel, de agent vraagt erom")
	}
	dir, err := installDir()
	if err != nil {
		return err
	}
	data := *dataDir
	managed := data == ""
	if managed {
		data = filepath.Join(dir, "data")
	}

	switch args[0] {
	case "version":
		fmt.Println(core.Version)
		return nil
	case "run":
		return run(data)
	case "install", "upgrade", "uninstall":
		if !managed {
			return errors.New("--data-dir werkt alleen met enroll, run, status, unenroll, collector en snmp")
		}
	case "enroll", "status", "unenroll", "collector", "snmp":
	default:
		return fmt.Errorf("onbekende opdracht %q", args[0])
	}
	if managed && !windows.GetCurrentProcessToken().IsElevated() {
		return errors.New("open PowerShell als administrator en probeer het opnieuw")
	}

	switch args[0] {
	case "install":
		return install(dir, data, *server)
	case "upgrade":
		return upgrade(dir)
	case "enroll":
		return enroll(data, *server, managed)
	case "status":
		return showStatus(data, managed)
	case "unenroll":
		return unenroll(data, managed)
	case "collector", "snmp":
		if _, err := os.Stat(data); err != nil {
			return core.ErrNotEnrolled
		}
		store, err := core.OpenStore(data, dpapi{})
		if err != nil {
			return err
		}
		if args[0] == "collector" {
			return collectorCommand(store, action, snmp.subnet)
		}
		return snmpCommand(store, action, snmp)
	default:
		return uninstall(dir, data)
	}
}

func run(data string) error {
	service, err := svc.IsWindowsService()
	if err != nil {
		return err
	}
	var echo io.Writer
	if !service {
		echo = os.Stdout
	}
	loop := func(ctx context.Context) error {
		store, err := core.OpenStore(data, dpapi{})
		if err != nil {
			return err
		}
		log := core.NewFileLog(filepath.Join(data, "agent.log"), echo)
		runner, err := core.NewRunner(store, newCollector(), log)
		if err != nil {
			log.Printf("niet gestart: %v", err)
			return err
		}
		// Netwerkdetectie draait ernaast: een lange scan mag de eigen heartbeat niet ophouden.
		var wg sync.WaitGroup
		network := &prober{}
		wg.Go(func() { discovery.NewLoop(store, network, log).Run(ctx) })
		wg.Go(func() { discovery.NewMonitor(store, network, log).Run(ctx) })
		runner.Run(ctx)
		wg.Wait()
		return nil
	}
	if service {
		return svc.Run(serviceName, handler{loop})
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	return loop(ctx)
}

// readToken vraagt het token via de invoer: op de opdrachtregel zou het in proceslijsten en logboeken belanden.
func readToken() (string, error) {
	fmt.Print("Plak het enrollment-token uit NEXORA en druk op Enter: ")
	line, err := bufio.NewReader(io.LimitReader(os.Stdin, 200)).ReadString('\n')
	if err != nil && !errors.Is(err, io.EOF) {
		return "", err
	}
	token := strings.Trim(line, "\ufeff \t\r\n")
	if !strings.HasPrefix(token, "nxe_") || len(token) != 68 {
		return "", errors.New("dit is geen enrollment-token; maak er een in NEXORA bij Integraties")
	}
	return token, nil
}

// connect wisselt het token in en vervangt pas daarna een bestaande koppeling.
func connect(data, server, token string) error {
	client, err := core.NewClient(server)
	if err != nil {
		return err
	}
	store, err := core.OpenStore(data, dpapi{})
	if err != nil {
		return err
	}
	old, oldErr := store.LoadConfig()
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	config, serverTime, err := client.Enroll(ctx, token)
	if err != nil {
		return fmt.Errorf("aansluiten: %w", err)
	}
	if err := store.Reset(); err != nil {
		return err
	}
	if err := store.SaveConfig(config); err != nil {
		return err
	}
	if err := store.SaveState(core.State{ClockOffsetMs: core.ClockOffset(serverTime, time.Now()).Milliseconds()}); err != nil {
		return err
	}
	if oldErr == nil && old.Server != config.Server {
		// De toestemming gold voor de vorige server.
		if _, enabled, _ := discovery.LoadSettings(store); enabled {
			fmt.Println("Netwerkdetectie is uitgezet, omdat dit apparaat nu op een andere server is aangesloten.")
		}
		if err := discovery.Disable(store); err != nil {
			return err
		}
	}
	if oldErr == nil {
		if c, err := core.NewClient(old.Server); err == nil {
			if err := c.Unenroll(ctx, old.Credential); err != nil {
				fmt.Println("Let op: de vorige sleutel kon niet worden ingetrokken. Trek hem in bij Integraties in NEXORA.")
			}
		}
	}
	fmt.Println("Aangesloten op", config.Server)
	return nil
}

func install(dir, data, server string) (err error) {
	if serviceExists() {
		return errors.New("de agent is al geïnstalleerd; gebruik upgrade, enroll of uninstall")
	}
	if _, err := core.ValidateServer(server); err != nil {
		return err
	}
	token, err := readToken()
	if err != nil {
		return err
	}
	self, err := os.Executable()
	if err != nil {
		return err
	}
	defer func() {
		if err != nil { // niets half achterlaten
			stopService()
			deleteService()
			removeFiles(dir)
		}
	}()
	if err := os.MkdirAll(data, 0o700); err != nil {
		return err
	}
	exe := filepath.Join(dir, "nexora-agent.exe")
	if !strings.EqualFold(self, exe) {
		if err := copyFile(self, exe); err != nil {
			return err
		}
	}
	if err := createService(exe); err != nil {
		return err
	}
	if err := protectDataDir(data); err != nil {
		return err
	}
	// Als laatste, zodat een mislukte installatie het eenmalige token niet verbruikt.
	if err := connect(data, server, token); err != nil {
		return err
	}
	if err := startService(); err != nil {
		return err
	}
	fmt.Println("De service NEXORA Agent draait. Binnen een minuut staat dit apparaat op Online.")
	return nil
}

func upgrade(dir string) error {
	if !serviceExists() {
		return errors.New("de agent is nog niet geïnstalleerd; gebruik install")
	}
	self, err := os.Executable()
	if err != nil {
		return err
	}
	exe := filepath.Join(dir, "nexora-agent.exe")
	if strings.EqualFold(self, exe) {
		return errors.New("start upgrade vanuit het nieuwe bestand, niet vanuit de installatiemap")
	}
	if err := stopService(); err != nil {
		return err
	}
	// Eerst volledig kopiëren, dan wisselen: bij een fout blijft de oude versie werken.
	err = copyFile(self, exe+".new")
	if err == nil {
		err = os.Rename(exe+".new", exe)
	}
	if err != nil {
		os.Remove(exe + ".new")
	}
	if startErr := startService(); err == nil {
		err = startErr
	}
	if err == nil {
		fmt.Println("Bijgewerkt naar versie", core.Version)
	}
	return err
}

func enroll(data, server string, managed bool) error {
	if managed && !serviceExists() {
		return errors.New("de agent is nog niet geïnstalleerd; gebruik install")
	}
	if _, err := core.ValidateServer(server); err != nil {
		return err
	}
	token, err := readToken()
	if err != nil {
		return err
	}
	if !managed {
		return connect(data, server, token)
	}
	if err := stopService(); err != nil {
		return err
	}
	return errors.Join(connect(data, server, token), startService())
}

func showStatus(data string, managed bool) error {
	if _, err := os.Stat(data); err != nil {
		return core.ErrNotEnrolled
	}
	store, err := core.OpenStore(data, dpapi{})
	if err != nil {
		return err
	}
	config, err := store.LoadConfig()
	if err != nil {
		return err
	}
	state := store.LoadState()
	moment := func(t time.Time) string {
		if t.IsZero() {
			return "nog niet"
		}
		return t.Local().Format("2006-01-02 15:04:05")
	}
	fmt.Println("Versie:            ", core.Version)
	fmt.Println("Server:            ", config.Server)
	fmt.Println("Apparaat:          ", config.ComponentID)
	fmt.Println("Aangesloten:       ", moment(config.EnrolledAt))
	fmt.Println("Laatst verzonden:  ", moment(state.LastSuccess))
	fmt.Println("Laatste inventaris:", moment(state.LastInventory))
	fmt.Println("In wachtrij:       ", len(store.Queue()))
	if state.LastError != "" {
		fmt.Println("Laatste fout:      ", state.LastError)
	}
	if err := showCollector(store); err != nil {
		fmt.Println("Netwerkdetectie:   ", err)
	}
	if managed {
		fmt.Println("Logboek:           ", filepath.Join(data, "agent.log"))
	}
	return nil
}

// signOff trekt de sleutel in bij de server en vergeet hem lokaal, ook als de server niet bereikbaar is.
func signOff(data string) error {
	store, err := core.OpenStore(data, dpapi{})
	if err != nil {
		return err
	}
	config, err := store.LoadConfig()
	if err != nil {
		return err
	}
	var remote error
	if client, err := core.NewClient(config.Server); err != nil {
		remote = err
	} else {
		ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
		defer cancel()
		remote = client.Unenroll(ctx, config.Credential)
	}
	if err := errors.Join(store.Forget(), discovery.Disable(store)); err != nil {
		return err
	}
	if remote != nil {
		fmt.Println("Let op: afmelden bij NEXORA lukte niet:", remote)
		fmt.Println("De sleutel is hier verwijderd. Trek hem ook in bij Integraties in NEXORA.")
		return nil
	}
	fmt.Println("Afgemeld bij NEXORA; de sleutel is ingetrokken.")
	return nil
}

func unenroll(data string, managed bool) error {
	if managed {
		if err := stopService(); err != nil {
			return err
		}
	}
	return signOff(data)
}

func uninstall(dir, data string) error {
	if err := stopService(); err != nil {
		return err
	}
	if _, err := os.Stat(data); err == nil {
		if err := signOff(data); err != nil && !errors.Is(err, core.ErrNotEnrolled) {
			fmt.Println("Let op:", err)
		}
	}
	if err := deleteService(); err != nil {
		return fmt.Errorf("service verwijderen: %w", err)
	}
	removeFiles(dir)
	fmt.Println("De NEXORA Agent is verwijderd.")
	return nil
}

// removeFiles ruimt de installatiemap op. De draaiende exe zelf kan Windows pas bij een herstart verwijderen.
func removeFiles(dir string) {
	if os.RemoveAll(dir) == nil {
		return
	}
	os.RemoveAll(filepath.Join(dir, "data"))
	for _, path := range []string{filepath.Join(dir, "nexora-agent.exe"), dir} {
		if p, err := windows.UTF16PtrFromString(path); err == nil {
			windows.MoveFileEx(p, nil, windows.MOVEFILE_DELAY_UNTIL_REBOOT)
		}
	}
	fmt.Println("De laatste bestanden verdwijnen bij de volgende herstart van Windows.")
}
