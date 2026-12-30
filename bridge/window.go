package main

// The window: what opens when somebody double-clicks kosbridge.
//
// It is a small page in the KindleOS look, served by this process to this
// computer alone (127.0.0.1, a random port, a key made for this one time in
// its address) and shown in a window of its own by a browser that can do so
// (Edge is on every Windows; Chrome, Brave, Chromium), or else in a tab. The
// process ends when the window is closed. The bridge itself is another
// process, in the background: closing the window doesn't stop it.
//
//	GET  /api/state?v=N&wait=S  everything it shows, as soon as it differs from version N
//	POST /api/setup {autostart, claude}   put in place, start, make a code
//	POST /api/code                        a new pairing code
//	POST /api/claude|autostart|run {on}   the three switches
//	POST /api/forget                      all Kindles need a new code
//	POST /api/ai {do, id}                 the local AI: fetch, pause, use, on, off, try, stop, remove (ai.go)
//	POST /api/remove                      take it all away again
//
// `kosbridge window --trial DIR` is for tests and pictures: everything is
// kept in DIR, no other file is touched, nothing starts with the computer,
// only this computer can connect, and no window is opened.

import (
	"bytes"
	"context"
	"crypto/subtle"
	"embed"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"time"
)

//go:embed window
var windowFiles embed.FS

var trialDir string

type winClaude struct {
	On    bool `json:"on"`
	There bool `json:"there"`
}

type winState struct {
	V         int64     `json:"v"`
	Ready     bool      `json:"ready"`   // set up on this computer
	Running   bool      `json:"running"` // the bridge answers
	Version   string    `json:"version"` // this program's
	Old       string    `json:"old"`     // the version that runs, when it is another
	Host      string    `json:"host"`
	Addresses []string  `json:"addresses"`
	Claude    winClaude `json:"claude"`
	Autostart bool      `json:"autostart"`
	Devices   []Device  `json:"devices"`
	Code      string    `json:"code"`
	Expires   int64     `json:"expires"`
	Shut      bool      `json:"shut"`  // too many wrong codes: a new one only when asked for
	Asked     int64     `json:"asked"` // when a Kindle last asked who we are
	Since     int64     `json:"since"` // when this code was made
	Busy      string    `json:"busy"`
	OS        string    `json:"os"`
	Program   string    `json:"program"`
	Settings  string    `json:"settings"`
	AI        *aiView   `json:"ai"` // the local AI, as the bridge that runs sees it (nil: none runs, or an older one)
	Now       int64     `json:"now"`

	Folder *folderView `json:"folder"` // the user's folder for the Kindle (nil: as above)
}

type window struct {
	key string

	job sync.Mutex // one change at a time

	mu       sync.Mutex
	busy     string
	code     string // the one we made
	made     int64
	expires  int64
	known    int // how many Kindles were paired when it was made
	wantCode bool
	last     []byte
	v        int64
	changed  chan struct{}
	open     int // pages that wait for news
	gone     time.Time
	quit     chan struct{}
}

func newWindow() *window {
	return &window{key: randomToken(18), changed: make(chan struct{}), v: 1, quit: make(chan struct{})}
}

// ------------------------------------------------------------ what it shows

func (w *window) look() winState {
	s := winState{Version: Version, Host: hostName(), OS: runtime.GOOS, Addresses: []string{}, Devices: []Device{},
		Program: installedExe(), Settings: claudeSettingsPath(), Claude: winClaude{On: true}}
	cfg, err := loadConfig(false)
	if err != nil {
		cfg = defaultConfig()
	} else {
		s.Ready = exists(installedExe())
		s.Claude.On = !cfg.ClaudeOff && hooksInstalled(claudeSettingsPath()) > 0
		s.Autostart = exists(autostartPath())
		s.Devices = append(s.Devices, cfg.Devices...)
	}
	_, cerr := findClaude(cfg.Claude)
	s.Claude.There = cerr == nil
	if s.Ready {
		if info := serverInfo(cfg); info != nil {
			s.Running = true
			if v, _ := info["version"].(string); v != Version {
				s.Old = v
			}
			if a, ok := info["asked"].(float64); ok {
				s.Asked = int64(a)
			}
			s.AI = bridgeAI(cfg)
			s.Folder = bridgeFolder(cfg)
		}
	}
	for _, a := range lanAddresses() {
		s.Addresses = append(s.Addresses, net.JoinHostPort(a, strconv.Itoa(cfg.Port)))
	}
	w.mu.Lock()
	defer w.mu.Unlock()
	s.Busy = w.busy
	if w.code != "" {
		switch {
		case len(s.Devices) > w.known: // it was used
			w.code, w.wantCode = "", false
		case nowMs() > w.expires:
			w.code = ""
		case !pairCodeWaits():
			w.code, s.Shut = "", true
			w.wantCode = false
		}
	}
	if w.code == "" && s.Ready && s.Running && w.busy == "" && !w.wantCode && len(s.Devices) == 0 && w.made == 0 {
		w.wantCode = true // the first Kindle
	}
	if w.code == "" && w.wantCode && s.Ready && s.Running {
		if code, exp, err := newPairCode(); err == nil {
			w.code, w.expires, w.made, w.known = code, exp.UnixMilli(), nowMs(), len(s.Devices)
		}
	}
	s.Shut = s.Shut || w.code == "" && w.made != 0 && !w.wantCode && w.known == len(s.Devices)
	s.Code, s.Expires, s.Since = w.code, w.expires, w.made
	return s
}

// refresh looks again; a page that waits gets what is new.
func (w *window) refresh() {
	s := w.look()
	b, _ := json.Marshal(s) // without v and now, which always differ
	w.mu.Lock()
	defer w.mu.Unlock()
	if bytes.Equal(b, w.last) {
		return
	}
	w.last = b
	w.v++
	close(w.changed)
	w.changed = make(chan struct{})
}

func (w *window) watch(ctx context.Context) {
	for {
		w.refresh()
		select {
		case <-ctx.Done():
			return
		case <-time.After(time.Second):
		}
	}
}

// ------------------------------------------------------------ what it does

// how long a tap waits for the change before it
var windowWait = 5 * time.Second

// do runs one change, and says what it is while it lasts. The page can show what became of a change
// a moment before it has ended here: a tap in that moment waits its turn.
func (w *window) do(what string, f func() error) error {
	for end := time.Now().Add(windowWait); !w.job.TryLock(); time.Sleep(20 * time.Millisecond) {
		if time.Now().After(end) {
			return errors.New("wait until the last one is done")
		}
	}
	defer w.job.Unlock()
	say := func(s string) {
		w.mu.Lock()
		w.busy = s
		w.mu.Unlock()
		w.refresh()
	}
	say(what)
	defer say("")
	return f()
}

func (w *window) ask() { // a new code, as soon as the bridge runs
	w.mu.Lock()
	w.wantCode, w.code = true, ""
	w.mu.Unlock()
}

// post asks the running bridge; without one the change is made in its file.
func (w *window) post(path string, body any, without func(*Config)) error {
	cfg, err := loadConfig(false)
	if err != nil {
		return err
	}
	if serverInfo(cfg) == nil {
		without(cfg)
		return cfg.save()
	}
	b, _ := json.Marshal(body)
	req, _ := http.NewRequest("POST", localURL(cfg, path), bytes.NewReader(b))
	req.Header.Set("X-Bridge-Token", cfg.Token)
	resp, err := (&http.Client{Timeout: 5 * time.Second}).Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		return fmt.Errorf("the bridge that runs is an older one: update it first (it said %d)", resp.StatusCode)
	}
	return nil
}

// bridgeAI asks the bridge that runs about the local AI: it fetches, starts
// and stops it, so that all of it goes on when this window is closed.
func bridgeAI(cfg *Config) *aiView {
	req, _ := http.NewRequest("GET", localURL(cfg, "/admin/ai"), nil)
	req.Header.Set("X-Bridge-Token", cfg.Token)
	resp, err := (&http.Client{Timeout: 3 * time.Second}).Do(req)
	if err != nil {
		return nil
	}
	defer resp.Body.Close()
	var v aiView
	if resp.StatusCode != 200 || json.NewDecoder(resp.Body).Decode(&v) != nil {
		return nil
	}
	return &v
}

// bridgeFolder asks the bridge that runs about the user's folder (nil: none runs, or an older one).
func bridgeFolder(cfg *Config) *folderView {
	req, _ := http.NewRequest("GET", localURL(cfg, "/admin/folder"), nil)
	req.Header.Set("X-Bridge-Token", cfg.Token)
	resp, err := (&http.Client{Timeout: 5 * time.Second}).Do(req)
	if err != nil {
		return nil
	}
	defer resp.Body.Close()
	var v folderView
	if resp.StatusCode != 200 || json.NewDecoder(resp.Body).Decode(&v) != nil {
		return nil
	}
	return &v
}

// pass hands a request of the page's about the folder on to the bridge, and its answer back.
func (w *window) pass(rw http.ResponseWriter, r *http.Request) {
	cfg, err := loadConfig(false)
	if err != nil || serverInfo(cfg) == nil {
		fail(rw, 409, "kosbridge isn't running: start it first")
		return
	}
	u := localURL(cfg, "/admin/"+strings.TrimPrefix(r.URL.Path, "/api/"))
	if r.URL.RawQuery != "" {
		u += "?" + r.URL.RawQuery
	}
	req, err := http.NewRequestWithContext(r.Context(), r.Method, u, r.Body)
	if err != nil {
		fail(rw, 400, err.Error())
		return
	}
	req.ContentLength = r.ContentLength
	req.Header.Set("X-Bridge-Token", cfg.Token)
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		fail(rw, 409, "kosbridge doesn't answer")
		return
	}
	defer resp.Body.Close()
	rw.Header().Set("Content-Type", resp.Header.Get("Content-Type"))
	rw.Header().Set("Cache-Control", "no-store")
	rw.WriteHeader(resp.StatusCode)
	_, _ = io.Copy(rw, resp.Body)
	if r.Method == http.MethodPost {
		w.refresh()
	}
}

// ai passes one thing to do with the local AI on to the bridge, and its answer back.
func (w *window) ai(what, id string) error {
	cfg, err := loadConfig(false)
	if err != nil {
		return err
	}
	if serverInfo(cfg) == nil {
		return errors.New("kosbridge isn't running: start it first")
	}
	return adminPost(cfg, "/admin/ai", map[string]string{"do": what, "id": id}, 60*time.Second)
}

func adminPost(cfg *Config, path string, body any, most time.Duration) error {
	b, _ := json.Marshal(body)
	req, _ := http.NewRequest("POST", localURL(cfg, path), bytes.NewReader(b))
	req.Header.Set("X-Bridge-Token", cfg.Token)
	req.Header.Set("Content-Type", "application/json")
	resp, err := (&http.Client{Timeout: most}).Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode == 200 {
		return nil
	}
	var e struct{ Error string }
	if json.NewDecoder(resp.Body).Decode(&e) != nil || e.Error == "" || resp.StatusCode == 404 {
		return fmt.Errorf("the bridge that runs is an older one: update it first (it said %d)", resp.StatusCode)
	}
	return errors.New(e.Error)
}

func (w *window) claude(on bool) error {
	if err := w.post("/admin/claude", map[string]bool{"on": on}, func(c *Config) { c.ClaudeOff = !on }); err != nil {
		return err
	}
	var hooks *Config
	if on {
		cfg, err := loadConfig(false)
		if err != nil {
			return err
		}
		hooks = cfg
	}
	_, err := editHooks(claudeSettingsPath(), hooks)
	return err
}

func (w *window) autostart(on bool) error {
	if !on {
		removeAutostart()
		return nil
	}
	exe := installedExe()
	if !exists(exe) {
		return errors.New("kosbridge isn't set up yet")
	}
	_, err := installAutostart(exe, func(string) {})
	return err
}

func (w *window) run(on bool) error {
	cfg, err := loadConfig(false)
	if err != nil {
		return err
	}
	if !on {
		stopServer(cfg)
		return nil
	}
	if serverInfo(cfg) != nil {
		return nil
	}
	if err := startDetached(installedExe()); err != nil {
		return err
	}
	if !waitForServer(cfg, 8*time.Second) {
		return fmt.Errorf("it doesn't answer on port %d: another program may be using it", cfg.Port)
	}
	return nil
}

func (w *window) handler() http.Handler {
	mux := http.NewServeMux()
	files := map[string]string{"/": "text/html; charset=utf-8", "/window.css": "text/css; charset=utf-8", "/window.js": "text/javascript; charset=utf-8", "/icon.png": "image/png"}
	for p, kind := range files {
		mux.HandleFunc("GET "+p, func(rw http.ResponseWriter, r *http.Request) {
			if r.URL.Path != p {
				http.NotFound(rw, r)
				return
			}
			name := strings.TrimPrefix(p, "/")
			if name == "" {
				name = "index.html"
			}
			b, err := windowFiles.ReadFile("window/" + name)
			if err != nil {
				http.NotFound(rw, r)
				return
			}
			rw.Header().Set("Content-Type", kind)
			rw.Header().Set("Cache-Control", "no-store")
			rw.Header().Set("Content-Security-Policy", "default-src 'self'; frame-ancestors 'none'")
			rw.Header().Set("Referrer-Policy", "no-referrer")
			_, _ = rw.Write(b)
		})
	}
	mux.HandleFunc("GET /api/state", w.stateHTTP)
	act := func(name, what string, f func(on, claude, autostart bool) error) {
		mux.HandleFunc("POST /api/"+name, func(rw http.ResponseWriter, r *http.Request) {
			var in struct{ On, Claude, Autostart bool }
			if !readJSON(rw, r, &in) {
				return
			}
			if err := w.do(what, func() error { return f(in.On, in.Claude, in.Autostart) }); err != nil {
				fail(rw, 409, err.Error())
				return
			}
			w.refresh()
			writeJSON(rw, 200, map[string]bool{"ok": true})
		})
	}
	mux.HandleFunc("POST /api/ai", func(rw http.ResponseWriter, r *http.Request) {
		var in struct{ Do, ID string }
		if !readJSON(rw, r, &in) {
			return
		}
		if err := w.do("", func() error { return w.ai(in.Do, in.ID) }); err != nil {
			fail(rw, 409, err.Error())
			return
		}
		w.refresh()
		writeJSON(rw, 200, map[string]bool{"ok": true})
	})
	for _, p := range []string{"GET /api/folder/item", "GET /api/folder/pic", "GET /api/folder/dirs", "GET /api/folder/count", "POST /api/folder", "POST /api/folder/drop"} {
		mux.HandleFunc(p, w.pass)
	}
	act("setup", "Setting up", func(_, claude, auto bool) error {
		_, err := setUp(setup{Autostart: auto, Start: true, Claude: claude}, func(string, string) {})
		return err
	})
	act("code", "", func(_, _, _ bool) error { w.ask(); return nil })
	act("claude", "Telling Claude Code", func(on, _, _ bool) error { return w.claude(on) })
	act("autostart", "Changing", func(on, _, _ bool) error { return w.autostart(on) })
	act("run", "Changing", func(on, _, _ bool) error { return w.run(on) })
	act("forget", "Forgetting", func(_, _, _ bool) error {
		w.mu.Lock()
		w.code, w.made, w.wantCode, w.known = "", 0, false, 0
		w.mu.Unlock()
		_ = os.Remove(pairPath())
		return w.post("/admin/forget", struct{}{}, func(c *Config) { c.Token, c.Devices = randomToken(24), []Device{} })
	})
	act("remove", "Removing", func(_, _, _ bool) error {
		w.mu.Lock()
		w.code, w.made, w.wantCode, w.known = "", 0, false, 0
		w.mu.Unlock()
		return tearDown(true, func(string) {})
	})
	return http.HandlerFunc(func(rw http.ResponseWriter, r *http.Request) {
		// Only this computer, by its number (a name could be somebody's web
		// page pointing here), and only the page we opened.
		host, _, err := net.SplitHostPort(r.Host)
		if err != nil || host != "127.0.0.1" || !isLoopback(r) || proxied(r) {
			http.Error(rw, "not for you", http.StatusForbidden)
			return
		}
		if r.URL.Path == "/" && !w.ours(r.URL.Query().Get("k")) || strings.HasPrefix(r.URL.Path, "/api/") && !w.ours(r.Header.Get("X-Window-Key")) {
			http.Error(rw, "open kosbridge again", http.StatusForbidden)
			return
		}
		mux.ServeHTTP(rw, r)
	})
}

func (w *window) ours(k string) bool {
	return subtle.ConstantTimeCompare([]byte(k), []byte(w.key)) == 1
}

func (w *window) stateHTTP(rw http.ResponseWriter, r *http.Request) {
	have, _ := strconv.ParseInt(r.URL.Query().Get("v"), 10, 64)
	wait, _ := strconv.Atoi(r.URL.Query().Get("wait"))
	end := time.After(time.Duration(max(0, min(wait, 30))) * time.Second)
	w.mu.Lock()
	w.open++
	w.mu.Unlock()
	defer func() {
		w.mu.Lock()
		w.open--
		w.gone = time.Now()
		w.mu.Unlock()
	}()
	for {
		w.mu.Lock()
		v, last, ch := w.v, w.last, w.changed
		w.mu.Unlock()
		if v != have && last != nil {
			var s winState
			_ = json.Unmarshal(last, &s)
			s.V, s.Now = v, nowMs()
			writeJSON(rw, 200, s)
			return
		}
		select {
		case <-ch:
		case <-end:
			writeJSON(rw, 200, map[string]any{"v": have, "same": true})
			return
		case <-r.Context().Done():
			return
		case <-w.quit:
			return
		}
	}
}

// closed: no page has asked for news for d.
func (w *window) closed(d time.Duration) bool {
	w.mu.Lock()
	defer w.mu.Unlock()
	return w.open == 0 && !w.gone.IsZero() && time.Since(w.gone) > d
}

// ------------------------------------------------------------ opening it

// appBrowsers can show a page in a window of its own.
func appBrowsers() []string {
	var out []string
	add := func(root string, rest ...string) {
		if root != "" {
			out = append(out, filepath.Join(append([]string{root}, rest...)...))
		}
	}
	switch runtime.GOOS {
	case "windows":
		for _, env := range []string{"ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA"} {
			add(os.Getenv(env), "Microsoft", "Edge", "Application", "msedge.exe")
		}
		for _, env := range []string{"ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"} {
			add(os.Getenv(env), "Google", "Chrome", "Application", "chrome.exe")
			add(os.Getenv(env), "BraveSoftware", "Brave-Browser", "Application", "brave.exe")
		}
	case "darwin":
		for _, root := range []string{"/Applications", filepath.Join(homeDir(), "Applications")} {
			for _, a := range []string{"Google Chrome", "Microsoft Edge", "Brave Browser", "Chromium"} {
				add(root, a+".app", "Contents", "MacOS", a)
			}
		}
	default:
		for _, n := range []string{"google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge", "brave-browser"} {
			if p, err := exec.LookPath(n); err == nil {
				out = append(out, p)
			}
		}
	}
	return out
}

func windowArgs(url, profile string) []string {
	return []string{"--app=" + url, "--window-size=480,800", "--user-data-dir=" + profile, "--no-first-run", "--no-default-browser-check", "--disable-sync", "--disable-extensions"}
}

// windowProfile is what the window's browser keeps, apart from the person's
// own browser. It goes when the window is closed.
func windowProfile() string {
	cache, err := os.UserCacheDir()
	if err != nil {
		cache = os.TempDir()
	}
	return filepath.Join(cache, "KindleOS", "window")
}

func showPage(url string) error {
	for _, b := range appBrowsers() {
		if !exists(b) {
			continue
		}
		cmd := exec.Command(b, windowArgs(url, windowProfile())...)
		if cmd.Start() == nil {
			go func() { _ = cmd.Wait() }()
			return nil
		}
	}
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "windows":
		cmd = exec.Command("rundll32.exe", "url.dll,FileProtocolHandler", url)
	case "darwin":
		cmd = exec.Command("open", url)
	default:
		cmd = exec.Command("xdg-open", url)
	}
	if err := cmd.Start(); err != nil {
		return err
	}
	go func() { _ = cmd.Wait() }()
	return nil
}

// useTrial keeps everything in dir.
func useTrial(dir string) error {
	abs, err := filepath.Abs(dir)
	if err != nil {
		return err
	}
	trialDir = abs
	for _, d := range []string{"home", "claude"} {
		if err := os.MkdirAll(filepath.Join(abs, d), 0o755); err != nil {
			return err
		}
	}
	_ = os.Setenv("KOSBRIDGE_HOME", filepath.Join(abs, "home"))
	_ = os.Setenv("KOSBRIDGE_CLAUDE_SETTINGS", filepath.Join(abs, "claude", "settings.json"))
	_ = os.Setenv("KOSBRIDGE_FOLDER", filepath.Join(abs, "My Kindle"))
	settingsOverride = ""
	if exists(filepath.Join(abs, "config.json")) || exists(configPath()) {
		return nil
	}
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return err
	}
	port := ln.Addr().(*net.TCPAddr).Port
	_ = ln.Close()
	// (not config.json yet: before the set-up there is none)
	trialConfig = func(c *Config) {
		c.Listen, c.Port, c.Claude = "127.0.0.1", port, filepath.Join(abs, "claude", "claude-stand-in.exe")
	}
	return nil
}

func cmdWindow(trial string) error {
	if trial != "" {
		if err := useTrial(trial); err != nil {
			return err
		}
	}
	w := newWindow()
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return err
	}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	go w.watch(ctx)
	hs := &http.Server{Handler: w.handler(), ReadHeaderTimeout: 10 * time.Second}
	go func() { _ = hs.Serve(ln) }()
	url := fmt.Sprintf("http://%s/?k=%s", ln.Addr(), w.key)
	if trial != "" {
		fmt.Println(url)
		_, _ = io.Copy(io.Discard, os.Stdin) // until whoever started it ends it
	} else {
		if err := showPage(url); err != nil {
			return fmt.Errorf("no browser could be opened (%w): use `kosbridge install` instead", err)
		}
		for t0 := time.Now(); !w.closed(6 * time.Second); time.Sleep(time.Second) {
			w.mu.Lock()
			never := w.gone.IsZero() && w.open == 0
			w.mu.Unlock()
			if never && time.Since(t0) > 2*time.Minute {
				break // nobody came
			}
		}
	}
	close(w.quit)
	w.job.Lock() // a change that is being made is finished first
	if trial == "" {
		for i := 0; i < 10 && os.RemoveAll(windowProfile()) != nil; i++ {
			time.Sleep(500 * time.Millisecond) // the browser is just ending
		}
		_ = os.Remove(filepath.Dir(windowProfile())) // (only when nothing else is in it)
	}
	return nil
}
