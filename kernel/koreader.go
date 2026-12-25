package main

import (
	"errors"
	"log"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"sync"
	"time"
)

// KOReader, a program of its own beside KindleOS (/mnt/us/koreader): a tile on
// Home that the Store puts there (its download: kopackage.go). KindleOS's books
// open in KindleOS; this only starts KOReader, which shows its own list. Its
// own start script does the work, as KUAL starts it: it pauses the Kindle's window manager, draws straight to the
// screen, and puts everything back when it closes. Its last step asks for the
// Kindle's Home, and that one request is left out (koEnv).
//
// KindleOS stays open underneath. X still hands it every touch, and whatever
// it drew would land on the page of the book: so while KOReader is open the
// shell shows one still page and takes no taps (ui/js/readers.js), and nothing
// here starts, ends or brings back the shell. When KOReader closes, KindleOS
// is in front again.
//
//	GET  /api/koreader        {there, open, version, ours, busy, done, total, state}
//	POST /api/koreader/open   then the event "koreader" {open:false, error}

const koTooSoon = 4 * time.Second // closed before this: it didn't start

type KOReader struct {
	k    *Kernel
	mu   sync.Mutex
	open bool
	pkg  *koPackage

	// run opens KOReader and returns when it has closed (the tests have their own)
	run func(script string) error
}

func NewKOReader(k *Kernel) *KOReader {
	o := &KOReader{k: k}
	o.pkg = newKOPackage(o)
	o.run = func(script string) error {
		return runKOReader(script, koEnv(filepath.Join(k.Root, "cache", "koreader")))
	}
	if k.Sim {
		o.run = func(string) error { time.Sleep(koTooSoon + 500*time.Millisecond); return nil }
	}
	return o
}

func (o *KOReader) script() string {
	return filepath.Join(o.k.userRoot(), "koreader", "koreader.sh")
}

func (o *KOReader) There() bool {
	st, err := os.Stat(o.script())
	return err == nil && st.Mode().IsRegular()
}

// Open: KOReader has the screen now.
func (o *KOReader) Open() bool {
	if o == nil {
		return false
	}
	o.mu.Lock()
	defer o.mu.Unlock()
	return o.open
}

var errKOOpen = errors.New("KOReader is open already.")

// Start opens KOReader; the rest happens when it closes.
func (o *KOReader) Start() error {
	if !o.There() {
		return errors.New("KOReader isn’t on this Kindle.")
	}
	o.mu.Lock()
	if o.open {
		o.mu.Unlock()
		return errKOOpen
	}
	o.open = true
	o.mu.Unlock()
	log.Printf("koreader: opening")
	go func() {
		at := time.Now()
		err := o.run(o.script())
		if err == nil && time.Since(at) < koTooSoon {
			err = errors.New("KOReader closed again at once.")
		}
		o.closed(err)
	}()
	return nil
}

// closed: KindleOS comes back.
func (o *KOReader) closed(err error) {
	if err != nil {
		log.Printf("koreader: %v", err)
	}
	if !o.k.Sim {
		// KindleOS never left the front (koEnv); if something else took it, ask for it
		time.Sleep(500 * time.Millisecond)
		openKindleOS()
	}
	o.k.shellPolled() // the hang watch counts from now
	o.mu.Lock()
	o.open = false
	o.mu.Unlock()
	out := map[string]any{"open": false}
	if err != nil {
		out["error"] = err.Error()
	}
	o.k.Events.Publish("koreader", out)
	o.k.Reading.scan(true) // the page it was closed on
}

// koHome is what KOReader's script asks the Kindle for when it closes.
const koHome = "com.lab126.appmgrd start app://com.lab126.booklet.home"

// koEnv is the environment KOReader's script runs in: a lipc-set-prop of ours
// comes first in its PATH, which leaves out the one request for Amazon's Home
// and passes everything else on. With Free memory on nothing answers that
// request, and half a minute later the Kindle said "Application Error. The
// selected application could not be started" over KindleOS (2026-12-23). No
// file of KOReader's is changed; opened from KUAL it goes Home as always, and
// so it does here when kosd is gone and couldn't bring KindleOS back.
func koEnv(dir string) []string {
	lipc, err := exec.LookPath("lipc-set-prop")
	if err != nil {
		lipc = "/usr/bin/lipc-set-prop"
	}
	if err = os.MkdirAll(dir, 0o755); err == nil {
		err = os.WriteFile(filepath.Join(dir, "lipc-set-prop"), []byte(koShim(lipc)), 0o755)
	}
	if err != nil {
		log.Printf("koreader: %v", err)
		return nil // as it always ran
	}
	return append(os.Environ(), "PATH="+dir+":"+os.Getenv("PATH"))
}

func koShim(lipc string) string {
	return "#!/bin/sh\n# Written by KindleOS (kernel/koreader.go).\n" +
		"case \" $* \" in\n*\" " + koHome + " \"*) pidof kosd >/dev/null 2>&1 && exit 0 ;;\nesac\n" +
		"exec \"" + lipc + "\" \"$@\"\n"
}

func runKOReader(script string, env []string) error {
	// --kual: as KUAL starts it; --asap: without the pauses for KUAL's own menu
	cmd := exec.Command("/bin/sh", script, "--kual", "--asap")
	cmd.Dir = filepath.Dir(script)
	cmd.Env = env
	detached(cmd) // an update or a crash of kosd doesn't close it
	return cmd.Run()
}

// Adopt: kosd was started again while KOReader is open (an update, a crash):
// it isn't ours to wait for, so look until it is gone.
func (o *KOReader) Adopt() {
	running := func() bool {
		for _, p := range procTable() {
			if p.Name == "reader.lua" || p.Name == "koreader.sh" {
				return true
			}
		}
		return false
	}
	if o.k.Sim || !running() {
		return
	}
	o.mu.Lock()
	o.open = true
	o.mu.Unlock()
	for running() {
		time.Sleep(2 * time.Second)
	}
	o.closed(nil)
}

func (o *KOReader) routes(mux *routeMux) {
	mux.HandleFunc("/api/koreader", func(w http.ResponseWriter, r *http.Request) {
		out := map[string]any{"there": o.There(), "open": o.Open()}
		o.pkg.about(out)
		writeJSON(w, out)
	})
	mux.HandleFunc("/api/koreader/open", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("POST only"))
			return
		}
		if err := o.Start(); err != nil {
			code := 400
			if errors.Is(err, errKOOpen) {
				code = 409
			}
			writeErr(w, code, err)
			return
		}
		writeJSON(w, map[string]any{"ok": true, "sim": o.k.Sim})
	})
	o.pkg.routes(mux)
}
