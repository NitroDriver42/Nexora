package core

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"time"
)

const (
	maxQueued = 1440 // 24 uur aan minuten
	// De API weigert metingen ouder dan 24 uur; iets eerder weggooien voorkomt zinloze verzoeken.
	maxAge = 23*time.Hour + 55*time.Minute
)

// ErrNotEnrolled betekent dat er geen koppeling op dit apparaat staat.
var ErrNotEnrolled = errors.New("dit apparaat is nog niet aangesloten")

// Protector versleutelt de apparaatsleutel in rust (op Windows: DPAPI).
type Protector interface {
	Seal([]byte) ([]byte, error)
	Open([]byte) ([]byte, error)
}

// Config is de koppeling. De sleutel staat versleuteld in hetzelfde bestand, zodat server en sleutel nooit uiteenlopen.
type Config struct {
	Server      string    `json:"server"`
	ComponentID string    `json:"component_id"`
	EnrolledAt  time.Time `json:"enrolled_at"`
	Credential  string    `json:"-"`
}

type configFile struct {
	Config
	Sealed []byte `json:"credential"`
}

// State is de voortgang. Raakt dit bestand kwijt, dan volgt een nieuwe inventaris en loopt het volgnummer door op de klok.
type State struct {
	LastSequence         int64     `json:"last_sequence"`
	LastInventory        time.Time `json:"last_inventory"`
	LastInventoryVersion string    `json:"last_inventory_version"`
	LastSuccess          time.Time `json:"last_success"`
	LastError            string    `json:"last_error"`
	ClockOffsetMs        int64     `json:"clock_offset_ms"`
}

// Store beheert de datamap van de agent.
type Store struct {
	dir     string
	protect Protector
}

func OpenStore(dir string, protect Protector) (*Store, error) {
	if err := os.MkdirAll(filepath.Join(dir, "queue"), 0o700); err != nil {
		return nil, err
	}
	return &Store{dir: dir, protect: protect}, nil
}

func (s *Store) path(name string) string { return filepath.Join(s.dir, name) }

// writeAtomic laat bij stroomuitval óf het oude óf het nieuwe bestand achter, nooit een half bestand.
func writeAtomic(path string, data []byte) error {
	tmp := path + ".tmp"
	f, err := os.OpenFile(tmp, os.O_CREATE|os.O_TRUNC|os.O_WRONLY, 0o600)
	if err != nil {
		return err
	}
	_, err = f.Write(data)
	if err == nil {
		err = f.Sync()
	}
	if closeErr := f.Close(); err == nil {
		err = closeErr
	}
	if err == nil {
		err = os.Rename(tmp, path)
	}
	if err != nil {
		os.Remove(tmp)
	}
	return err
}

func (s *Store) SaveConfig(c Config) error {
	sealed, err := s.protect.Seal([]byte(c.Credential))
	if err != nil {
		return fmt.Errorf("sleutel versleutelen: %w", err)
	}
	raw, err := json.Marshal(configFile{Config: c, Sealed: sealed})
	if err != nil {
		return err
	}
	return writeAtomic(s.path("config.json"), raw)
}

func (s *Store) LoadConfig() (Config, error) {
	raw, err := os.ReadFile(s.path("config.json"))
	if errors.Is(err, fs.ErrNotExist) {
		return Config{}, ErrNotEnrolled
	}
	if err != nil {
		return Config{}, err
	}
	var file configFile
	if err := json.Unmarshal(raw, &file); err != nil {
		return Config{}, fmt.Errorf("config.json is beschadigd: %w", err)
	}
	plain, err := s.protect.Open(file.Sealed)
	if err != nil {
		return Config{}, fmt.Errorf("sleutel ontsleutelen: %w", err)
	}
	file.Config.Credential = string(plain)
	return file.Config, nil
}

// WriteJSON bewaart een instelling in de datamap; met sealed versleuteld.
func (s *Store) WriteJSON(name string, value any, sealed bool) error {
	raw, err := json.Marshal(value)
	if err == nil && sealed {
		raw, err = s.protect.Seal(raw)
	}
	if err != nil {
		return err
	}
	return writeAtomic(s.path(name), raw)
}

// ReadJSON leest een instelling terug. Bestaat het bestand niet, dan is found false zonder fout.
func (s *Store) ReadJSON(name string, value any, sealed bool) (found bool, err error) {
	raw, err := os.ReadFile(s.path(name))
	if errors.Is(err, fs.ErrNotExist) {
		return false, nil
	}
	if err == nil && sealed {
		raw, err = s.protect.Open(raw)
	}
	if err == nil {
		err = json.Unmarshal(raw, value)
	}
	if err != nil {
		return false, fmt.Errorf("%s is onleesbaar: %w", name, err)
	}
	return true, nil
}

// Discard verwijdert een instelling; dat het bestand er niet is, telt als gelukt.
func (s *Store) Discard(name string) error {
	if err := os.Remove(s.path(name)); err != nil && !errors.Is(err, fs.ErrNotExist) {
		return err
	}
	return nil
}

// Reset wist voortgang en wachtrij. Nodig bij een nieuwe koppeling: oude metingen horen bij het vorige apparaat.
func (s *Store) Reset() error {
	for _, seq := range s.Queue() {
		s.Remove(seq)
	}
	if err := os.Remove(s.path("state.json")); err != nil && !errors.Is(err, fs.ErrNotExist) {
		return err
	}
	return nil
}

// Forget verwijdert ook de koppeling zelf.
func (s *Store) Forget() error {
	if err := os.Remove(s.path("config.json")); err != nil && !errors.Is(err, fs.ErrNotExist) {
		return err
	}
	return s.Reset()
}

func (s *Store) LoadState() State {
	var state State
	if raw, err := os.ReadFile(s.path("state.json")); err == nil {
		if json.Unmarshal(raw, &state) != nil {
			return State{}
		}
	}
	return state
}

func (s *Store) SaveState(state State) error {
	raw, err := json.Marshal(state)
	if err != nil {
		return err
	}
	return writeAtomic(s.path("state.json"), raw)
}

func (s *Store) batchPath(seq int64) string {
	return filepath.Join(s.dir, "queue", fmt.Sprintf("%016d.json", seq))
}

// Queue geeft de wachtende volgnummers, oudste eerst.
func (s *Store) Queue() []int64 {
	entries, _ := os.ReadDir(filepath.Join(s.dir, "queue"))
	var out []int64
	for _, e := range entries {
		if seq, err := strconv.ParseInt(strings.TrimSuffix(e.Name(), ".json"), 10, 64); err == nil {
			out = append(out, seq)
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i] < out[j] })
	return out
}

// Enqueue bewaart een batch en gooit de oudste weg zodra de wachtrij vol is.
func (s *Store) Enqueue(b *Batch) (dropped int, err error) {
	raw, err := json.Marshal(b)
	if err != nil {
		return 0, err
	}
	if err := writeAtomic(s.batchPath(b.Sequence), raw); err != nil {
		return 0, err
	}
	queue := s.Queue()
	for len(queue) > maxQueued {
		s.Remove(queue[0])
		queue = queue[1:]
		dropped++
	}
	return dropped, nil
}

// Load leest een batch; een beschadigde of te oude batch wordt verwijderd en geeft nil.
func (s *Store) Load(seq int64, now time.Time) *Batch {
	var b Batch
	raw, err := os.ReadFile(s.batchPath(seq))
	if err != nil || json.Unmarshal(raw, &b) != nil || b.Sequence != seq || now.Sub(b.CreatedAt) > maxAge {
		s.Remove(seq)
		return nil
	}
	return &b
}

func (s *Store) Remove(seq int64) { os.Remove(s.batchPath(seq)) }
