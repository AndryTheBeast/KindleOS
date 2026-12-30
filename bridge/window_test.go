package main

import (
	"bytes"
	"context"
	"encoding/binary"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// The whole of it, with the bridge running, is tools/bridge-window.js. Here is
// what that can't see: who may use the page, and a code from its making to its
// end while no bridge runs.

func trialWindow(t *testing.T) (*window, *httptest.Server) {
	t.Setenv("KOSBRIDGE_HOME", "")
	t.Setenv("KOSBRIDGE_CLAUDE_SETTINGS", "")
	was, cfg := trialDir, trialConfig
	t.Cleanup(func() { trialDir, trialConfig = was, cfg })
	if err := useTrial(t.TempDir()); err != nil {
		t.Fatal(err)
	}
	w := newWindow()
	ctx, stop := context.WithCancel(context.Background())
	s := httptest.NewServer(w.handler())
	t.Cleanup(func() { stop(); s.Close() })
	go w.watch(ctx)
	return w, s
}

func call(t *testing.T, method, url, key, host string, body string) (int, string) {
	t.Helper()
	r, _ := http.NewRequest(method, url, strings.NewReader(body))
	r.Header.Set("Content-Type", "application/json")
	if key != "" {
		r.Header.Set("X-Window-Key", key)
	}
	if host != "" {
		r.Host = host
	}
	resp, err := http.DefaultClient.Do(r)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	b, _ := io.ReadAll(resp.Body)
	return resp.StatusCode, string(b)
}

func TestWindowIsForThisComputerOnly(t *testing.T) {
	w, s := trialWindow(t)
	port := s.URL[strings.LastIndex(s.URL, ":"):]
	for _, c := range []struct {
		method, path, key, host string
		want                    int
	}{
		{"GET", "/?k=" + w.key, "", "", 200},
		{"GET", "/", "", "", 403},
		{"GET", "/?k=" + w.key[1:], "", "", 403},
		{"GET", "/api/state", w.key, "", 200},
		{"GET", "/api/state", "", "", 403},
		{"GET", "/api/state?k=" + w.key, "", "", 403}, // the address alone opens the page, nothing else
		{"POST", "/api/remove", "", "", 403},
		{"POST", "/api/remove", "wrong", "", 403},
		{"POST", "/api/setup", w.key, "evil.example" + port, 403},
		{"GET", "/api/state", w.key, "localhost.evil.example" + port, 403},
		{"GET", "/api/nothing", w.key, "", 404},
	} {
		if got, body := call(t, c.method, s.URL+c.path, c.key, c.host, "{}"); got != c.want {
			t.Errorf("%s %s (key %q, host %q): %d, not %d: %s", c.method, c.path, c.key, c.host, got, c.want, body)
		}
	}
	if exists(configPath()) {
		t.Fatal("a look has written a config")
	}
	// what it can't do before the set-up is said, not half done
	for _, p := range []string{"autostart", "run", "claude", "forget"} {
		if got, body := call(t, "POST", s.URL+"/api/"+p, w.key, "", `{"on":true}`); got != 409 || !strings.Contains(body, "error") {
			t.Errorf("%s before the set-up: %d %s", p, got, body)
		}
	}
	if exists(autostartPath()) || exists(claudeSettingsPath()) {
		t.Fatal("something was written")
	}
}

func TestWindowClosesWithItsPage(t *testing.T) {
	w, s := trialWindow(t)
	if w.closed(0) {
		t.Fatal("closed before it was ever open")
	}
	ctx, leave := context.WithCancel(context.Background())
	r, _ := http.NewRequestWithContext(ctx, "GET", s.URL+"/api/state?v=99&wait=20", nil)
	r.Header.Set("X-Window-Key", w.key)
	done := make(chan struct{})
	go func() {
		defer close(done)
		if resp, err := http.DefaultClient.Do(r); err == nil {
			_, _ = io.Copy(io.Discard, resp.Body)
			resp.Body.Close()
			r2, _ := http.NewRequestWithContext(ctx, "GET", s.URL+"/api/state?v=2&wait=20", nil)
			r2.Header.Set("X-Window-Key", w.key)
			if resp, err := http.DefaultClient.Do(r2); err == nil {
				resp.Body.Close()
			}
		}
	}()
	time.Sleep(300 * time.Millisecond)
	if w.closed(0) {
		t.Fatal("closed while a page waits")
	}
	leave()
	<-done
	for i := 0; !w.closed(100 * time.Millisecond); i++ {
		if i > 50 {
			t.Fatal("the page is gone, and it doesn't see it")
		}
		time.Sleep(50 * time.Millisecond)
	}
}

func TestNoConsole(t *testing.T) {
	b := make([]byte, 0x200)
	copy(b, "MZ")
	binary.LittleEndian.PutUint32(b[0x3C:], 0x80)
	copy(b[0x80:], "PE\x00\x00")
	b[0x80+24+68] = 3
	noConsole(b)
	if b[0x80+24+68] != 2 {
		t.Fatal("still a console program")
	}
	noConsole(b)
	if b[0x80+24+68] != 2 {
		t.Fatal("twice changes it again")
	}
	for _, odd := range [][]byte{nil, []byte("MZ"), []byte("#!/bin/sh"), append([]byte("MZ"), bytes.Repeat([]byte{0xFF}, 100)...), b[:0x90]} {
		was := string(odd)
		noConsole(odd)
		if string(odd) != was {
			t.Fatal("something that is no program was changed")
		}
	}
}

func TestMenuEntryAndAutostart(t *testing.T) {
	trialWindow(t)
	exe := installedExe()
	if err := os.MkdirAll(filepath.Dir(exe), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(exe, []byte("x"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := installMenu(exe); err != nil {
		t.Fatal(err)
	}
	if _, err := installAutostart(exe, func(string) {}); err != nil {
		t.Fatal(err)
	}
	for _, p := range []string{menuPath(), autostartPath()} {
		if !strings.HasPrefix(p, trialDir) {
			t.Fatal("outside the trial: " + p)
		}
		b, err := os.ReadFile(p)
		if err != nil || len(b) == 0 {
			t.Fatal(p, err)
		}
	}
	if err := tearDown(true, func(string) {}); err != nil {
		t.Fatal(err)
	}
	if exists(menuPath()) || exists(autostartPath()) || exists(dataDir()) {
		t.Fatal("something is left")
	}
}

// The page shows what became of a change before the change itself has quite ended ("Asleep" while
// the program still goes): the next tap waits its turn, it isn't refused. (Seen in the window's
// check, 30 Dec 2026: the switch right after "Stop it now" got "That didn't work".)
func TestWindowNextTapWaitsItsTurn(t *testing.T) {
	w := newWindow()
	was := windowWait
	defer func() { windowWait = was }()
	begun, end, first := make(chan bool), make(chan bool), make(chan error, 1)
	go func() { first <- w.do("", func() error { close(begun); <-end; return nil }) }()
	<-begun
	done, second := false, make(chan error, 1)
	go func() { second <- w.do("", func() error { done = true; return nil }) }()
	select {
	case err := <-second:
		t.Fatalf("the second one did not wait: %v", err)
	case <-time.After(150 * time.Millisecond):
	}
	close(end)
	if err := <-first; err != nil {
		t.Error(err)
	}
	if err := <-second; err != nil || !done {
		t.Errorf("the second one after the first: %v, done %v", err, done)
	}
	// one that lasts longer than anybody waits for a tap: then the page says so
	windowWait = 100 * time.Millisecond
	begun, end = make(chan bool), make(chan bool)
	go func() { first <- w.do("", func() error { close(begun); <-end; return nil }) }()
	<-begun
	if err := w.do("", func() error { t.Error("two at once"); return nil }); err == nil || !strings.Contains(err.Error(), "wait until the last one is done") {
		t.Errorf("a long one goes on: %v", err)
	}
	close(end)
	<-first
}

func TestWindowState(t *testing.T) {
	w, s := trialWindow(t)
	code, body := call(t, "GET", s.URL+"/api/state?v=0&wait=5", w.key, "", "")
	var st winState
	if err := json.Unmarshal([]byte(body), &st); code != 200 || err != nil {
		t.Fatal(code, err, body)
	}
	if st.Ready || st.Running || st.Code != "" || st.Claude.There || st.Devices == nil || st.Addresses == nil || st.Now == 0 {
		t.Fatalf("%s", body)
	}
	// Claude Code appears: the page that waits hears of it
	if err := os.WriteFile(filepath.Join(trialDir, "claude", "claude-stand-in.exe"), []byte("x"), 0o755); err != nil {
		t.Fatal(err)
	}
	t0 := time.Now()
	_, body = call(t, "GET", s.URL+"/api/state?wait=10&v="+strings.TrimSpace(string(mustJSON(st.V))), w.key, "", "")
	if err := json.Unmarshal([]byte(body), &st); err != nil || !st.Claude.There || time.Since(t0) > 5*time.Second {
		t.Fatal(err, body, time.Since(t0))
	}
}

func mustJSON(v any) []byte { b, _ := json.Marshal(v); return b }
