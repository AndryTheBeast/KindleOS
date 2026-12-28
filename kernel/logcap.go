package main

import (
	"bytes"
	"os"
	"path/filepath"
	"strings"
	"time"
)

// The kernel's own log is written by the shell that starts it (">>"), and
// nothing ever made it shorter: 17.5 MB on the Kindle after nine days of the
// lab (27 Dec 2026). Whatever grows by itself gets an end: a log over logMax
// keeps its newest logKeep, from a whole line on. Looked at when the kernel
// starts and once an hour.
const (
	logMax  = 2 << 20
	logKeep = 1 << 20
)

// capLog cuts the file at p to its last keep bytes once it is over max, and
// says whether it did. The shell holds the file open to append, so the file
// is made shorter in place (never replaced), and what is written next lands
// at its new end; the kept part is appended too, so a line that arrives in
// between is not written over.
func capLog(p string, max, keep int64, now time.Time) (bool, error) {
	st, err := os.Stat(p)
	if err != nil || st.IsDir() || st.Size() <= max {
		return false, nil
	}
	f, err := os.OpenFile(p, os.O_RDWR, 0)
	if err != nil {
		return false, err
	}
	defer f.Close()
	end, err := os.OpenFile(p, os.O_WRONLY|os.O_APPEND, 0) // (a hand of its own to append with: Windows cuts with no other)
	if err != nil {
		return false, err
	}
	defer end.Close()
	buf := make([]byte, keep)
	n, err := f.ReadAt(buf, st.Size()-keep)
	if n == 0 && err != nil {
		return false, err
	}
	buf = buf[:n]
	if i := bytes.IndexByte(buf, '\n'); i >= 0 {
		buf = buf[i+1:] // (the first line is a cut one)
	}
	if err := f.Truncate(0); err != nil {
		return false, err
	}
	head := "(older lines were cut on " + now.Format("2 Jan 2006, 15:04") + ": this log keeps its newest megabyte)\n"
	if _, err := end.Write(append([]byte(head), buf...)); err != nil {
		return true, err
	}
	return true, nil
}

// capLogs looks at every log in the logs folder; it returns how many it cut.
func (k *Kernel) capLogs(now time.Time) int {
	l, err := os.ReadDir(filepath.Join(k.Root, "logs"))
	if err != nil {
		return 0
	}
	cut := 0
	for _, e := range l {
		if e.IsDir() || !strings.HasSuffix(e.Name(), ".log") {
			continue
		}
		if did, _ := capLog(filepath.Join(k.Root, "logs", e.Name()), logMax, logKeep, now); did {
			cut++
		}
	}
	return cut
}
