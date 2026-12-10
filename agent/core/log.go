package core

import (
	"fmt"
	"io"
	"os"
	"sync"
	"time"
)

const maxLogBytes = 1_000_000

// FileLog schrijft naar agent.log en bewaart één vorige versie. Sleutels en tokens komen hier nooit in.
type FileLog struct {
	mu   sync.Mutex
	path string
	echo io.Writer
}

func NewFileLog(path string, echo io.Writer) *FileLog { return &FileLog{path: path, echo: echo} }

func (l *FileLog) Printf(format string, args ...any) {
	l.mu.Lock()
	defer l.mu.Unlock()
	line := time.Now().Format("2006-01-02 15:04:05 ") + fmt.Sprintf(format, args...) + "\n"
	if l.echo != nil {
		io.WriteString(l.echo, line)
	}
	if info, err := os.Stat(l.path); err == nil && info.Size() > maxLogBytes {
		os.Rename(l.path, l.path+".1")
	}
	f, err := os.OpenFile(l.path, os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o600)
	if err != nil {
		return
	}
	defer f.Close()
	io.WriteString(f, line)
}
