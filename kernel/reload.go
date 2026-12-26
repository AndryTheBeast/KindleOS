package main

// A new shell without restarting the Kindle's browser.
//
// The browser keeps a page's files until it ends, so an update used to end
// it. Ended while KindleOS is in front, the Kindle puts up "Application
// Error", so Amazon's Home had to be opened first; with Free memory on, that
// meant starting its Java framework again: two and a half minutes with
// Amazon's Home on the screen, and once it stalled and crashed on the way,
// with KindleOS left behind it (2026-12-23).
//
// Now bin/start.sh marks every script and style of the new shell with a stamp
// (index.html: js/kos.js?b=…), which the browser takes for new files, and runs
// `kosd -ask reload -stamp …`. That asks the running kosd, which tells the
// open page to load itself again ("reload", shell.js) and waits until the new
// one says hello with that stamp. If it doesn't, start.sh does it the old way.

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"
)

type reloadWatch struct {
	mu    sync.Mutex
	hello string // the stamp of the shell that said hello last
}

var reloadStamp = regexp.MustCompile(`^[A-Za-z0-9._-]{1,40}$`)

// The times, as variables for the tests. reloadPoll: a shell whose kosd was
// restarted looks for it again within 30 s.
var (
	reloadPoll = 45 * time.Second
	reloadLoad = 40 * time.Second
	reloadStep = 200 * time.Millisecond
)

func (r *reloadWatch) said(stamp string) {
	r.mu.Lock()
	r.hello = stamp
	r.mu.Unlock()
}

// last is the shell that said hello since kosd began ("": none yet).
func (r *reloadWatch) last() string {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.hello
}

func (r *reloadWatch) is(stamp string) bool {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.hello == stamp
}

// reloadShell tells the open shell to load itself again and waits for it.
func (k *Kernel) reloadShell(stamp string) error {
	polled := func() bool {
		k.hang.mu.Lock()
		defer k.hang.mu.Unlock()
		return time.Since(k.hang.poll) < reloadPoll
	}
	for end := time.Now().Add(reloadPoll); !polled(); time.Sleep(reloadStep) {
		if time.Now().After(end) {
			return errors.New("KindleOS isn’t open")
		}
	}
	k.Events.Publish("reload", stamp)
	for end := time.Now().Add(reloadLoad); time.Now().Before(end); time.Sleep(reloadStep) {
		if k.reload.is(stamp) {
			return nil
		}
	}
	return errors.New("the new shell didn’t say hello")
}

func (k *Kernel) reloadRoutes(mux *routeMux) {
	mux.HandleFunc("/api/system/reload", func(w http.ResponseWriter, r *http.Request) {
		var in struct{ Stamp string }
		if r.Method != http.MethodPost || readJSON(r, &in) != nil || !reloadStamp.MatchString(in.Stamp) {
			writeErr(w, 400, errors.New("POST {stamp}"))
			return
		}
		if err := k.reloadShell(in.Stamp); err != nil {
			writeErr(w, 504, err)
			return
		}
		writeJSON(w, map[string]bool{"ok": true})
	})
}

// askKernel is `kosd -ask reload -stamp S`: a question to the kosd that runs.
func askKernel(root, addr, what, stamp string) error {
	if what != "reload" {
		return fmt.Errorf("-ask %s: only reload", what)
	}
	tok, _ := os.ReadFile(filepath.Join(root, "config", "token"))
	body, _ := json.Marshal(map[string]string{"stamp": stamp})
	req, err := http.NewRequest(http.MethodPost, "http://"+addr+"/api/system/reload", bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-KOS-Token", strings.TrimSpace(string(tok)))
	c := http.Client{Timeout: reloadPoll + reloadLoad + 10*time.Second}
	resp, err := c.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		b, _ := io.ReadAll(io.LimitReader(resp.Body, 400))
		return fmt.Errorf("%s: %s", resp.Status, strings.TrimSpace(string(b)))
	}
	return nil
}
