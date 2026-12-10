package main

import (
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"time"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/svc"
	"golang.org/x/sys/windows/svc/mgr"

	"nexora/agent/core"
)

const serviceName = "NexoraAgent"

func installDir() (string, error) {
	// KnownFolderPath en niet %ProgramFiles%: een omgevingsvariabele is door de gebruiker te wijzigen.
	root, err := windows.KnownFolderPath(windows.FOLDERID_ProgramFiles, 0)
	if err != nil {
		return "", err
	}
	return filepath.Join(root, "NEXORA Agent"), nil
}

// handler vertaalt opdrachten van Windows naar het stoppen van de lus.
type handler struct{ run func(context.Context) error }

func (h handler) Execute(_ []string, requests <-chan svc.ChangeRequest, status chan<- svc.Status) (bool, uint32) {
	status <- svc.Status{State: svc.StartPending}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	done := make(chan error, 1)
	go func() { done <- h.run(ctx) }()
	status <- svc.Status{State: svc.Running, Accepts: svc.AcceptStop | svc.AcceptShutdown}
	for {
		select {
		case err := <-done:
			if err != nil && !errors.Is(err, core.ErrNotEnrolled) {
				return false, 1 // Windows start de service opnieuw (herstelacties)
			}
			return false, 0
		case req := <-requests:
			switch req.Cmd {
			case svc.Interrogate:
				status <- req.CurrentStatus
			case svc.Stop, svc.Shutdown:
				status <- svc.Status{State: svc.StopPending, WaitHint: 10_000}
				cancel()
				select {
				case <-done:
				case <-time.After(8 * time.Second):
				}
				return false, 0
			}
		}
	}
}

func openService() (*mgr.Mgr, *mgr.Service, error) {
	m, err := mgr.Connect()
	if err != nil {
		return nil, nil, fmt.Errorf("Windows-servicebeheer: %w", err)
	}
	s, err := m.OpenService(serviceName)
	if err != nil {
		m.Disconnect()
		return nil, nil, err
	}
	return m, s, nil
}

func serviceExists() bool {
	m, s, err := openService()
	if err != nil {
		return false
	}
	s.Close()
	m.Disconnect()
	return true
}

func createService(exe string) error {
	m, err := mgr.Connect()
	if err != nil {
		return fmt.Errorf("Windows-servicebeheer: %w", err)
	}
	defer m.Disconnect()
	s, err := m.CreateService(serviceName, exe, mgr.Config{
		StartType:        mgr.StartAutomatic,
		DelayedAutoStart: true,
		ServiceStartName: `NT AUTHORITY\LocalService`, // geen beheerdersrechten nodig
		SidType:          windows.SERVICE_SID_TYPE_UNRESTRICTED,
		DisplayName:      "NEXORA Agent",
		Description:      "Stuurt status, metingen en inventaris van deze computer naar NEXORA. Alleen lezen.",
	}, "run")
	if err != nil {
		return fmt.Errorf("service aanmaken: %w", err)
	}
	defer s.Close()
	restart := mgr.RecoveryAction{Type: mgr.ServiceRestart, Delay: time.Minute}
	if err := s.SetRecoveryActions([]mgr.RecoveryAction{restart, restart, restart}, 86_400); err != nil {
		return fmt.Errorf("herstelacties: %w", err)
	}
	return s.SetRecoveryActionsOnNonCrashFailures(true)
}

func startService() error {
	m, s, err := openService()
	if err != nil {
		return err
	}
	defer m.Disconnect()
	defer s.Close()
	if err := s.Start(); err != nil && !errors.Is(err, windows.ERROR_SERVICE_ALREADY_RUNNING) {
		return fmt.Errorf("service starten: %w", err)
	}
	return nil
}

func stopService() error {
	m, s, err := openService()
	if errors.Is(err, windows.ERROR_SERVICE_DOES_NOT_EXIST) {
		return nil
	}
	if err != nil {
		return err
	}
	defer m.Disconnect()
	defer s.Close()
	if _, err := s.Control(svc.Stop); err != nil && !errors.Is(err, windows.ERROR_SERVICE_NOT_ACTIVE) {
		return fmt.Errorf("service stoppen: %w", err)
	}
	for range 60 {
		st, err := s.Query()
		if err != nil {
			return err
		}
		if st.State == svc.Stopped {
			return nil
		}
		time.Sleep(250 * time.Millisecond)
	}
	return errors.New("de service stopt niet")
}

func deleteService() error {
	m, s, err := openService()
	if errors.Is(err, windows.ERROR_SERVICE_DOES_NOT_EXIST) {
		return nil
	}
	if err != nil {
		return err
	}
	defer m.Disconnect()
	defer s.Close()
	return s.Delete()
}

// protectDataDir geeft alleen Windows, beheerders en deze ene service toegang. Andere services die ook als
// LocalService draaien, kunnen de sleutel dus niet lezen.
func protectDataDir(dir string) error {
	sid, _, _, err := windows.LookupSID("", `NT SERVICE\`+serviceName)
	if err != nil {
		return fmt.Errorf("service-id opzoeken: %w", err)
	}
	return restrictTo(dir, sid.String())
}

// restrictTo: volledige toegang voor SYSTEM en beheerders, wijzigen voor één account, verder niemand.
func restrictTo(dir, sid string) error {
	sd, err := windows.SecurityDescriptorFromString("D:P(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)(A;OICI;0x1301bf;;;" + sid + ")")
	if err != nil {
		return err
	}
	dacl, _, err := sd.DACL()
	if err != nil {
		return err
	}
	return windows.SetNamedSecurityInfo(dir, windows.SE_FILE_OBJECT, windows.DACL_SECURITY_INFORMATION|windows.PROTECTED_DACL_SECURITY_INFORMATION, nil, nil, dacl, nil)
}

func copyFile(from, to string) error {
	in, err := os.Open(from)
	if err != nil {
		return err
	}
	defer in.Close()
	out, err := os.OpenFile(to, os.O_CREATE|os.O_TRUNC|os.O_WRONLY, 0o755)
	if err != nil {
		return err
	}
	_, err = io.Copy(out, in)
	if closeErr := out.Close(); err == nil {
		err = closeErr
	}
	return err
}
