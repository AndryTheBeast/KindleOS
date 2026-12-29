package main

// Live from your computer: an app folder served by `kosbridge dev <folder>`
// on the computer, installed here and reloaded on every save.
//
// With the setting dev.live on, the kernel asks the paired bridge every two
// seconds (GET <bridge>/dev/app?have=<hash>); a changed folder is installed
// like a Store app (AppStore.installFiles, source "dev") and the event "dev"
// {id, hash} reloads the app if it is open. It turns itself off after two
// hours, so a forgotten switch doesn't keep the Wi-Fi busy.
//
//   GET  /api/dev       {live, id, name, hash, at, error, paired}
//   POST /api/dev/pull  asks the bridge now; {id, name, hash, changed}
//   POST /api/dev/log   {app, level, text}: a dev app's console line, on to
//                       the bridge (the shell sends what the app logs)

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"sync"
	"time"
)

const (
	devEvery   = 2 * time.Second
	devLasts   = 2 * time.Hour
	devMaxBody = 32 << 20
)

var devIDRe = regexp.MustCompile(`^[a-z0-9]+(\.[a-z0-9-]+)+$`)

type devApps struct {
	k     *Kernel
	mu    sync.Mutex
	id    string
	name  string
	hash  string
	at    int64
	err   string
	since time.Time // when Live reload was turned on
	logs  int       // lines forwarded this second
	logAt int64
}

func (d *devApps) status() map[string]any {
	d.mu.Lock()
	defer d.mu.Unlock()
	tok, _ := d.k.Secrets.Get(bridgeSecret).(string)
	return map[string]any{"live": d.k.Settings.Bool("dev.live", false), "id": d.id, "name": d.name, "hash": d.hash, "at": d.at,
		"error": d.err, "paired": tok != "" && d.k.bridgeURL() != ""}
}

// bridge calls the paired bridge.
func (d *devApps) bridge(method, path string, body io.Reader, out any) error {
	base := d.k.bridgeURL()
	tok, _ := d.k.Secrets.Get(bridgeSecret).(string)
	if base == "" || tok == "" {
		return errNoPC
	}
	req, err := http.NewRequest(method, base+path, body)
	if err != nil {
		return err
	}
	req.Header.Set("X-Bridge-Token", tok)
	req.Header.Set("Content-Type", "application/json")
	resp, err := bridgeClient.Do(req)
	if err != nil {
		// (counted: with only the Markdown folder in use nobody ever looked for a computer
		// whose address had changed, and the folder stood still until Claude was opened)
		d.k.bridgeFailed()
		return errPCAway
	}
	defer resp.Body.Close()
	d.k.bridgeOK()
	if resp.StatusCode == 401 || resp.StatusCode == 403 {
		return d.k.pcRefused(tok)
	}
	if resp.StatusCode != 200 {
		var e struct{ Error string }
		_ = json.NewDecoder(io.LimitReader(resp.Body, 1<<16)).Decode(&e)
		if e.Error == "" {
			e.Error = bridgeSaid(resp.StatusCode)
		}
		return errors.New(e.Error)
	}
	if out == nil {
		return nil
	}
	err = json.NewDecoder(io.LimitReader(resp.Body, devMaxBody)).Decode(out)
	if err == nil {
		d.k.pcHeard(out)
	}
	return err
}

// Pull asks the bridge for the app and installs it when it changed.
func (d *devApps) Pull() (map[string]any, error) {
	d.mu.Lock()
	have := d.hash
	d.mu.Unlock()
	var pkg struct {
		ID, Name, Hash string
		Same           bool
		Files          map[string][]byte
	}
	err := d.bridge("GET", "/dev/app?have="+url.QueryEscape(have), nil, &pkg)
	if err == nil && !devIDRe.MatchString(pkg.ID) {
		err = fmt.Errorf("kosbridge serves an app with the id %q", pkg.ID)
	}
	changed := false
	if err == nil && !pkg.Same {
		if _, err = d.k.Store.installFiles(pkg.ID, pkg.Files, "dev"); err == nil {
			changed = true
		}
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	d.at = time.Now().UnixMilli()
	if err != nil {
		d.err = err.Error()
		return nil, err
	}
	d.err, d.id, d.name, d.hash = "", pkg.ID, pkg.Name, pkg.Hash
	if changed {
		d.k.Events.Publish("dev", map[string]any{"id": pkg.ID, "hash": pkg.Hash})
	}
	return map[string]any{"id": pkg.ID, "name": pkg.Name, "hash": pkg.Hash, "changed": changed}, nil
}

// Run asks every two seconds while Live reload is on.
func (d *devApps) Run() {
	for {
		time.Sleep(devEvery)
		if !d.k.Settings.Bool("dev.live", false) {
			d.mu.Lock()
			d.since = time.Time{}
			d.mu.Unlock()
			continue
		}
		d.mu.Lock()
		if d.since.IsZero() {
			d.since = wall()
		}
		over := time.Since(d.since) > devLasts
		d.mu.Unlock()
		if over {
			_ = d.k.Settings.Merge(map[string]any{"dev": map[string]any{"live": false}})
			d.k.Events.Publish("settings", map[string]any{"dev": map[string]any{"live": false}})
			continue
		}
		_, _ = d.Pull()
	}
}

func (k *Kernel) devRoutes(mux *routeMux) {
	d := k.DevApp
	mux.HandleFunc("/api/dev", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, d.status())
	})
	mux.HandleFunc("/api/dev/pull", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("POST only"))
			return
		}
		out, err := d.Pull()
		if err != nil {
			writeErr(w, 502, err)
			return
		}
		writeJSON(w, out)
	})
	mux.HandleFunc("/api/dev/log", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("POST only"))
			return
		}
		var in struct{ App, Level, Text string }
		if err := readJSON(r, &in); err != nil {
			writeErr(w, 400, err)
			return
		}
		// at most 50 lines a second: an app logging in a loop mustn't flood the Wi-Fi
		d.mu.Lock()
		now := time.Now().Unix()
		if d.logAt != now {
			d.logAt, d.logs = now, 0
		}
		d.logs++
		over := d.logs > 50
		d.mu.Unlock()
		if over {
			writeJSON(w, map[string]any{"ok": false, "dropped": true})
			return
		}
		b, _ := json.Marshal(map[string]string{"app": in.App, "level": in.Level, "text": strings.TrimSpace(in.Text)})
		if err := d.bridge("POST", "/dev/log", strings.NewReader(string(b)), nil); err != nil {
			writeErr(w, 502, err)
			return
		}
		writeJSON(w, map[string]any{"ok": true})
	})
}

// bridgeSaid puts a refusal of kosbridge that came without words into words
// (an older kosbridge knows nothing of what a newer KindleOS asks for, and
// "kosbridge answered 404" told nobody what to do: seen 2026-12-26).
func bridgeSaid(status int) string {
	if status == http.StatusNotFound {
		return "The kosbridge on your computer doesn’t know this yet: update it there, then try again."
	}
	return fmt.Sprintf("The kosbridge on your computer couldn’t do that (it answered %d).", status)
}
