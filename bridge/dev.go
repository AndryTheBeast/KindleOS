package main

// kosbridge dev: an app folder on this computer, live on the Kindle.
//
//   kosbridge dev <folder>
//
// says which folder to serve (it has a manifest.json with the app's id), then
// prints what the app logs on the Kindle until Ctrl+C, which stops serving it.
// The running bridge does the serving, to the paired Kindle only:
//
//   GET  /dev/app?have=<hash>   {id, name, hash}, and files {path: bytes} when
//                               the Kindle's copy (have) is not this one
//   POST /dev/log               {app, level, text}: a line of the app's
//                               console, for `kosbridge dev` to print
//
// The Kindle (Store › Live from your computer) asks every two seconds and
// installs a changed folder, and an open app reloads.

import (
	"bufio"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"
)

const (
	devMaxFiles = 400
	devMaxFile  = 4 << 20
	devMaxTotal = 16 << 20
	devMaxLog   = 1 << 20
)

var devIDPattern = regexp.MustCompile(`^[a-z0-9]+(\.[a-z0-9-]+)+$`)

func devPath() string    { return filepath.Join(dataDir(), "dev.json") }
func devLogPath() string { return filepath.Join(dataDir(), "dev.log") }

type devState struct {
	Folder string `json:"folder"`
	Since  int64  `json:"since"`
}

type devPackage struct {
	ID    string            `json:"id"`
	Name  string            `json:"name"`
	Hash  string            `json:"hash"`
	Same  bool              `json:"same,omitempty"`
	Files map[string][]byte `json:"files,omitempty"`
}

// readDevFolder reads an app folder: its manifest, every file (but hidden
// ones and node_modules) and a hash of them all.
func readDevFolder(folder string) (*devPackage, error) {
	mb, err := os.ReadFile(filepath.Join(folder, "manifest.json"))
	if err != nil {
		return nil, fmt.Errorf("%s has no manifest.json", folder)
	}
	var m struct{ ID, Name string }
	if err := json.Unmarshal(mb, &m); err != nil {
		return nil, fmt.Errorf("manifest.json: %w", err)
	}
	if !devIDPattern.MatchString(m.ID) {
		return nil, fmt.Errorf("manifest.json: the id %q should look like com.you.app", m.ID)
	}
	files := map[string][]byte{}
	total := 0
	err = filepath.Walk(folder, func(p string, fi os.FileInfo, err error) error {
		if err != nil {
			return err
		}
		name := fi.Name()
		if p != folder && (strings.HasPrefix(name, ".") || name == "node_modules") {
			if fi.IsDir() {
				return filepath.SkipDir
			}
			return nil
		}
		if fi.IsDir() || !fi.Mode().IsRegular() {
			return nil
		}
		if len(files) >= devMaxFiles {
			return fmt.Errorf("more than %d files", devMaxFiles)
		}
		if fi.Size() > devMaxFile {
			return fmt.Errorf("%s is over %d MB", name, devMaxFile>>20)
		}
		b, err := os.ReadFile(p)
		if err != nil {
			return err
		}
		total += len(b)
		if total > devMaxTotal {
			return fmt.Errorf("the folder is over %d MB", devMaxTotal>>20)
		}
		rel, _ := filepath.Rel(folder, p)
		files[filepath.ToSlash(rel)] = b
		return nil
	})
	if err != nil {
		return nil, err
	}
	names := make([]string, 0, len(files))
	for n := range files {
		names = append(names, n)
	}
	sort.Strings(names)
	h := sha256.New()
	for _, n := range names {
		fmt.Fprintf(h, "%s\x00%d\x00", n, len(files[n]))
		h.Write(files[n])
	}
	name := m.Name
	if name == "" {
		name = m.ID
	}
	return &devPackage{ID: m.ID, Name: name, Hash: hex.EncodeToString(h.Sum(nil))[:16], Files: files}, nil
}

func loadDevState() *devState {
	var d devState
	b, err := os.ReadFile(devPath())
	if err != nil || json.Unmarshal(b, &d) != nil || d.Folder == "" {
		return nil
	}
	return &d
}

func (s *server) devApp(w http.ResponseWriter, r *http.Request) {
	d := loadDevState()
	if d == nil {
		fail(w, http.StatusNotFound, "nothing to serve: run `kosbridge dev <folder>` on the computer")
		return
	}
	pkg, err := readDevFolder(d.Folder)
	if err != nil {
		fail(w, http.StatusUnprocessableEntity, err.Error())
		return
	}
	if r.URL.Query().Get("have") == pkg.Hash {
		pkg.Files, pkg.Same = nil, true
	}
	writeJSON(w, http.StatusOK, pkg)
}

var devLogMu sync.Mutex

func (s *server) devLog(w http.ResponseWriter, r *http.Request) {
	var in struct{ App, Level, Text string }
	if !readJSON(w, r, &in) {
		return
	}
	level := strings.ToLower(in.Level)
	if level != "warn" && level != "error" {
		level = "log"
	}
	line := fmt.Sprintf("%s %-5s %s\n", time.Now().Format("15:04:05"), level, clip(strings.TrimRight(in.Text, "\n"), 4000))
	devLogMu.Lock()
	defer devLogMu.Unlock()
	if fi, err := os.Stat(devLogPath()); err == nil && fi.Size() > devMaxLog {
		_ = os.Remove(devLogPath())
	}
	f, err := os.OpenFile(devLogPath(), os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o600)
	if err != nil {
		fail(w, http.StatusInternalServerError, err.Error())
		return
	}
	_, _ = f.WriteString(line)
	_ = f.Close()
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

// cmdDev serves a folder and prints the app's console until Ctrl+C.
func cmdDev(folder string, out io.Writer, stop <-chan os.Signal) error {
	if folder == "" {
		return errors.New("which folder? kosbridge dev <folder with a manifest.json>")
	}
	abs, err := filepath.Abs(expandHome(folder))
	if err != nil {
		return err
	}
	pkg, err := readDevFolder(abs)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(dataDir(), 0o700); err != nil {
		return err
	}
	if err := writeJSONFile(devPath(), devState{Folder: abs, Since: nowMs()}, 0o600); err != nil {
		return err
	}
	defer os.Remove(devPath())
	fmt.Fprintf(out, "Serving %s (%s) from %s, %d files.\n", pkg.Name, pkg.ID, abs, len(pkg.Files))
	fmt.Fprintln(out, "On the Kindle: Store › Live from your computer › Live reload on. Every save reloads the app there.")
	fmt.Fprintln(out, "The app's console shows here. Ctrl+C stops serving.")
	cfg, _ := loadConfig(false)
	if cfg != nil && !bridgeUp(cfg) {
		fmt.Fprintln(out, "The bridge isn't running: start it with `kosbridge run` (or install it) so the Kindle can reach it.")
	}

	// print the log from now on
	var off int64
	if fi, err := os.Stat(devLogPath()); err == nil {
		off = fi.Size()
	}
	last := pkg.Hash
	tick := time.NewTicker(500 * time.Millisecond)
	defer tick.Stop()
	for {
		select {
		case <-stop:
			fmt.Fprintln(out, "Stopped serving.")
			return nil
		case <-tick.C:
		}
		if p, err := readDevFolder(abs); err == nil && p.Hash != last {
			last = p.Hash
			fmt.Fprintf(out, "%s saved: the Kindle picks it up in a moment\n", time.Now().Format("15:04:05"))
		} else if err != nil && last != "" {
			fmt.Fprintln(out, "The folder can't be served: "+err.Error())
			last = ""
		}
		f, err := os.Open(devLogPath())
		if err != nil {
			continue
		}
		if fi, err := f.Stat(); err == nil && fi.Size() < off {
			off = 0 // the log was started again
		}
		if _, err := f.Seek(off, io.SeekStart); err == nil {
			rd := bufio.NewReader(f)
			for {
				line, err := rd.ReadString('\n')
				if err != nil {
					break
				}
				off += int64(len(line))
				fmt.Fprint(out, line)
			}
		}
		f.Close()
	}
}

func bridgeUp(cfg *Config) bool {
	c := &http.Client{Timeout: 2 * time.Second}
	resp, err := c.Get(fmt.Sprintf("http://127.0.0.1:%d/", cfg.Port))
	if err != nil {
		return false
	}
	resp.Body.Close()
	return resp.StatusCode == 200
}

func runDev(folder string) error {
	stop := make(chan os.Signal, 1)
	signal.Notify(stop, os.Interrupt)
	return cmdDev(folder, os.Stdout, stop)
}
