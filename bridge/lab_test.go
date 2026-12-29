package main

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"image"
	"image/png"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"
)

func labServer(t *testing.T) (*server, *httptest.Server, *Config) {
	t.Helper()
	t.Setenv("KOSBRIDGE_HOME", t.TempDir())
	cfg := defaultConfig()
	cfg.Token, cfg.HookToken = "tok", "hook"
	s := &server{hub: &Hub{changed: make(chan struct{}), cfg: cfg, sessions: map[string]*Session{}, usage: map[string]int{}}, cfg: cfg}
	ts := httptest.NewServer(s.routes())
	t.Cleanup(ts.Close)
	_, port, _ := net.SplitHostPort(strings.TrimPrefix(ts.URL, "http://"))
	cfg.Port = atoiOr(port)
	_ = os.MkdirAll(dataDir(), 0o700)
	if err := writeJSONFile(configPath(), cfg, 0o600); err != nil {
		t.Fatal(err)
	}
	return s, ts, cfg
}

func atoiOr(s string) int {
	n := 0
	for _, c := range s {
		n = n*10 + int(c-'0')
	}
	return n
}

// fakeKindle polls like kosd and answers every job with fn's result.
func fakeKindle(t *testing.T, ts *httptest.Server, fn func(j labJob) labResult) func() {
	stop := make(chan struct{})
	var wg sync.WaitGroup
	wg.Add(1)
	go func() {
		defer wg.Done()
		for {
			select {
			case <-stop:
				return
			default:
			}
			req, _ := http.NewRequest("GET", ts.URL+"/lab/next?wait=1&device=Test+Kindle", nil)
			req.Header.Set("X-Bridge-Token", "tok")
			resp, err := http.DefaultClient.Do(req)
			if err != nil {
				return
			}
			var j labJob
			if resp.StatusCode == 200 {
				_ = json.NewDecoder(resp.Body).Decode(&j)
			}
			resp.Body.Close()
			if j.ID == "" {
				continue
			}
			for _, r := range []labResult{fn(j)} {
				b, _ := json.Marshal(r)
				req, _ := http.NewRequest("POST", ts.URL+"/lab/result", bytes.NewReader(b))
				req.Header.Set("X-Bridge-Token", "tok")
				if resp, err := http.DefaultClient.Do(req); err == nil {
					resp.Body.Close()
				}
			}
		}
	}()
	return func() { close(stop); wg.Wait() }
}

func TestLabHubQueuesAndWaits(t *testing.T) {
	l := newLabHub()
	if _, err := l.run(context.Background(), "facts", nil, time.Second); err == nil || !strings.Contains(err.Error(), "isn't asking") {
		t.Fatalf("no Kindle: %v", err)
	}
	go func() {
		j, ok := l.next(context.Background(), 2*time.Second, "K", "a")
		if ok {
			l.deliver(labResult{ID: j.ID, OK: true, Data: json.RawMessage(`{"cmd":"` + j.Cmd + `"}`)})
		}
	}()
	time.Sleep(50 * time.Millisecond) // the Kindle is polling
	r, err := l.run(context.Background(), "facts", nil, 2*time.Second)
	if err != nil || !r.OK || string(r.Data) != `{"cmd":"facts"}` {
		t.Fatalf("run %v %v", r, err)
	}
	// nobody answers: the job is taken back
	if _, err := l.run(context.Background(), "log", nil, 100*time.Millisecond); err == nil {
		t.Fatal("no timeout")
	}
	if len(l.queue) != 0 {
		t.Fatalf("a timed-out job stayed queued: %v", l.queue)
	}
	// a result that comes before anyone waits is kept for await
	l.deliver(labResult{ID: "x.done", OK: true})
	if r, err := l.await(context.Background(), "x.done", time.Second); err != nil || !r.OK {
		t.Fatalf("late result %v %v", r, err)
	}
	if _, err := l.await(context.Background(), "y.done", 50*time.Millisecond); err == nil {
		t.Fatal("await without a result")
	}
}

// The network drops as a job is handed over: the same kosd asks again without
// knowing of it and gets it once more. One it has, one nobody waits for any
// more, and one that ended its kosd are not handed out twice.
func TestLabHandsALostJobOutAgain(t *testing.T) {
	l, ctx := newLabHub(), context.Background()
	take := func(run, had string) string {
		l.lost(run, had)
		j, _ := l.next(ctx, 20*time.Millisecond, "K", run)
		return j.ID
	}
	run := func(cmd string) chan error {
		done, n := make(chan error, 1), 0
		go func() { _, err := l.run(ctx, cmd, nil, 2*time.Second); done <- err }()
		for ; n == 0; time.Sleep(time.Millisecond) {
			l.mu.Lock()
			n = len(l.queue)
			l.mu.Unlock()
		}
		return done
	}
	take("a", "")
	done := run("facts")
	id := take("a", "")
	if id == "" || take("a", "") != id || take("a", "") != id {
		t.Fatal("the lost job didn't come again")
	}
	if got := take("a", id); got != "" {
		t.Fatalf("%s again, though the Kindle has it", got)
	}
	l.deliver(labResult{ID: id, OK: true})
	if err := <-done; err != nil {
		t.Fatal(err)
	}
	// an older Kindle doesn't say what it has; a kosd started anew never saw it
	for _, r := range []string{"", "b"} {
		done = run("restart")
		id = take("a", "")
		if got := take(r, ""); id == "" || got != "" {
			t.Fatalf("run %q got %q again", r, got)
		}
		l.deliver(labResult{ID: id, OK: true})
		<-done
	}
	done = run("log")
	id = take("a", "")
	l.forget(id)
	if got := take("a", ""); got != "" {
		t.Fatal("nobody waits for it any more")
	}
}

func TestLabRoutesAreGuarded(t *testing.T) {
	s, _, _ := labServer(t)
	h := s.routes()
	call := func(method, path, tok, remote string) int {
		req := httptest.NewRequest(method, path, strings.NewReader(`{"cmd":"facts","timeout":1}`))
		if tok != "" {
			req.Header.Set("X-Bridge-Token", tok)
		}
		req.RemoteAddr = remote
		w := httptest.NewRecorder()
		h.ServeHTTP(w, req)
		return w.Code
	}
	for _, c := range []struct {
		method, path, tok, remote string
		want                      int
	}{
		{"GET", "/lab/next?wait=1", "", "192.168.1.5:4000", 401},
		{"GET", "/lab/next?wait=1", "tok", "192.168.1.5:4000", 204},
		{"POST", "/lab/run", "tok", "192.168.1.5:4000", 403},    // the Kindle's token runs nothing
		{"POST", "/lab/run", "hook", "192.168.1.5:4000", 403},   // only from this computer
		{"POST", "/lab/run", "tok", "127.0.0.1:4000", 403},      // and only with the hook secret
		{"POST", "/lab/stage", "hook", "192.168.1.5:4000", 403}, // a build too
		{"GET", "/lab/status", "hook", "127.0.0.1:4000", 200},
		{"GET", "/lab/build", "tok", "192.168.1.5:4000", 404}, // nothing staged
	} {
		if got := call(c.method, c.path, c.tok, c.remote); got != c.want {
			t.Errorf("%s %s (%s from %s): %d, want %d", c.method, c.path, c.tok, c.remote, got, c.want)
		}
	}
}

func makeRelease(t *testing.T) string {
	t.Helper()
	p := filepath.Join(t.TempDir(), "KindleOS-0.1.0.zip")
	f, _ := os.Create(p)
	zw := zip.NewWriter(f)
	for name, body := range map[string]string{
		"documents/KindleOS.sh":      "#!/bin/sh",
		"kindleos/bin/kosd":          "\x7fELF",
		"kindleos/bin/start.sh":      "#!/bin/sh",
		"kindleos/ui/index.html":     "<html>",
		"kindleos/ui/js/shell.js":    "var a;",
		"kindleos/ui/token.js":       "window.KOS_TOKEN='x'",
		"kindleos/config/token":      "secret",
		"kindleos/store/apps/a/x.js": "1",
		"extensions/kindleos/menu":   "{}",
	} {
		w, _ := zw.Create(name)
		_, _ = w.Write([]byte(body))
	}
	_ = zw.Close()
	_ = f.Close()
	return p
}

func TestLabStagesABuild(t *testing.T) {
	b, err := stageBuild(makeRelease(t))
	if err != nil {
		t.Fatal(err)
	}
	var names []string
	for n := range b.Files {
		names = append(names, n)
	}
	got := strings.Join(sortedStrings(names), " ")
	if got != "bin/kosd bin/start.sh store/apps/a/x.js ui/index.html ui/js/shell.js" {
		t.Fatalf("staged %s", got)
	}
	// the same files from a folder give the same build
	dir := t.TempDir()
	for n, c := range b.bytes {
		p := filepath.Join(dir, "kindleos", filepath.FromSlash(n))
		_ = os.MkdirAll(filepath.Dir(p), 0o755)
		_ = os.WriteFile(p, c, 0o644)
	}
	_ = os.MkdirAll(filepath.Join(dir, "kindleos", "data"), 0o755)
	_ = os.WriteFile(filepath.Join(dir, "kindleos", "data", "x.json"), []byte("{}"), 0o644)
	b2, err := stageBuild(dir)
	if err != nil || b2.Build != b.Build || len(b2.Files) != len(b.Files) {
		t.Fatalf("folder %v %v", b2, err)
	}
	if _, err := stageBuild(t.TempDir()); err == nil || !strings.Contains(err.Error(), "kosd") {
		t.Fatalf("an empty folder: %v", err)
	}
}

func sortedStrings(s []string) []string {
	for i := range s {
		for j := i + 1; j < len(s); j++ {
			if s[j] < s[i] {
				s[i], s[j] = s[j], s[i]
			}
		}
	}
	return s
}

func TestLabArgs(t *testing.T) {
	a, rest := labArgs([]string{"x=10", "y=2.5", "pin=0042", "on=true", "suites=Notes,To-Do", "p={\"a\":1}", "label=New note", "zip"})
	if a["x"] != 10.0 || a["y"] != 2.5 || a["pin"] != "0042" || a["on"] != true || a["label"] != "New note" ||
		len(a["suites"].([]any)) != 2 || a["p"].(map[string]any)["a"] != 1.0 || len(rest) != 1 || rest[0] != "zip" {
		t.Fatalf("%v %v", a, rest)
	}
}

func TestLabFromTheCommandLine(t *testing.T) {
	_, ts, _ := labServer(t)
	img := image.NewGray(image.Rect(0, 0, 4, 6))
	var pngb bytes.Buffer
	_ = png.Encode(&pngb, img)
	installs := 0
	var mu sync.Mutex
	var installID string
	stop := fakeKindle(t, ts, func(j labJob) labResult {
		switch j.Cmd {
		case "facts":
			return labResult{ID: j.ID, OK: true, Data: json.RawMessage(`{"version":"0.1.0","sim":false}`)}
		case "screenshot":
			return labResult{ID: j.ID, OK: true, File: pngb.Bytes(), Data: json.RawMessage(`{"app":"notes","theme":"ink","textScale":1.2,"at":"2026-12-16 10:00:00"}`)}
		case "log":
			return labResult{ID: j.ID, OK: true, Data: json.RawMessage(`{"text":"a\nb\n"}`)}
		case "install":
			mu.Lock()
			installs++
			installID = j.ID
			mu.Unlock()
			return labResult{ID: j.ID, OK: true, Data: json.RawMessage(`{"changed":2,"bytes":10,"restarting":true}`)}
		}
		return labResult{ID: j.ID, OK: false, Error: "no such command " + j.Cmd}
	})
	defer stop()
	time.Sleep(100 * time.Millisecond)

	var out bytes.Buffer
	if err := cmdLab([]string{"facts"}, &out); err != nil || !strings.Contains(out.String(), `"version": "0.1.0"`) {
		t.Fatalf("facts %v %q", err, out.String())
	}
	out.Reset()
	if err := cmdLab([]string{"log", "lines=2"}, &out); err != nil || out.String() != "a\nb\n" {
		t.Fatalf("log %v %q", err, out.String())
	}
	if err := cmdLab([]string{"warp"}, &out); err == nil || !strings.Contains(err.Error(), "no such command") {
		t.Fatalf("unknown %v", err)
	}
	shots := t.TempDir()
	out.Reset()
	if err := cmdLab([]string{"screenshot", "name=Notes (Ink)", "note=The list", "--out", shots}, &out); err != nil {
		t.Fatal(err)
	}
	if p := strings.TrimSpace(out.String()); filepath.Base(p) != "001-notes-ink.png" {
		t.Fatalf("saved as %s", p)
	}
	if b, _ := os.ReadFile(filepath.Join(shots, "001-notes-ink.json")); !strings.Contains(string(b), `"theme": "ink"`) {
		t.Fatalf("caption %s", b)
	}
	out.Reset()
	if err := cmdLab([]string{"sheet", shots}, &out); err != nil {
		t.Fatal(err)
	}
	page, _ := os.ReadFile(filepath.Join(shots, "index.html"))
	for _, want := range []string{"1 screens", `src="001-notes-ink.png"`, "<b>Notes (Ink)</b>", "notes · ink · text 120%", "The list", "E-Ink"} {
		if !strings.Contains(string(page), want) {
			t.Errorf("the contact sheet lacks %q", want)
		}
	}
	// install: staged, fetched, and the report after the restart awaited
	go func() {
		for i := 0; i < 100; i++ {
			time.Sleep(50 * time.Millisecond)
			mu.Lock()
			id := installID
			mu.Unlock()
			if id == "" {
				continue
			}
			b, _ := json.Marshal(labResult{ID: id + ".done", OK: true, Data: json.RawMessage(`{"verdict":"ok","build":"b1"}`)})
			req, _ := http.NewRequest("POST", ts.URL+"/lab/result", bytes.NewReader(b))
			req.Header.Set("X-Bridge-Token", "tok")
			if resp, err := http.DefaultClient.Do(req); err == nil {
				resp.Body.Close()
			}
			return
		}
	}()
	out.Reset()
	if err := cmdLab([]string{"install", makeRelease(t)}, &out); err != nil {
		t.Fatalf("install %v\n%s", err, out.String())
	}
	if s := out.String(); !strings.Contains(s, "Staged build") || !strings.Contains(s, "fetched the 2 files that differ") || !strings.Contains(s, `"verdict": "ok"`) || installs != 1 {
		t.Fatalf("install said %q", s)
	}
}

func TestLabSelftestWaitsForTheReport(t *testing.T) {
	_, ts, _ := labServer(t)
	labPoll = 20 * time.Millisecond
	defer func() { labPoll = 20 * time.Second }()
	asks := 0
	var launched map[string]any
	stop := fakeKindle(t, ts, func(j labJob) labResult {
		switch j.Cmd {
		case "kv":
			asks++
			if asks < 3 {
				return labResult{ID: j.ID, OK: true, Data: json.RawMessage(`{"value":{"at":1}}`)}
			}
			return labResult{ID: j.ID, OK: true, Data: json.RawMessage(`{"value":{"at":2,"tests":[{"suite":"Notes","name":"a","state":"pass","ms":1500},{"suite":"Notes","name":"b","state":"fail","detail":"no","ms":20250},{"suite":"Notes","name":"c","state":"skip"}]}}`)}
		case "shell":
			launched = j.Args
			return labResult{ID: j.ID, OK: true}
		}
		return labResult{ID: j.ID}
	})
	defer stop()
	time.Sleep(100 * time.Millisecond)
	var out bytes.Buffer
	err := cmdLab([]string{"selftest", "suites=Notes"}, &out)
	if err == nil || !strings.Contains(out.String(), "1 passed, 1 failed") || !strings.Contains(out.String(), "FAIL Notes: b — no") {
		t.Fatalf("%v %q", err, out.String())
	}
	// the timing report: slowest first, the untimed test left out
	if !strings.Contains(out.String(), "Slowest tests:\n    20.2 s  Notes: b\n     1.5 s  Notes: a\n") || strings.Contains(out.String(), "Notes: c") {
		t.Fatalf("no timing report: %q", out.String())
	}
	if launched["app"] != "selftest" || !strings.Contains(labJSONs(launched["params"]), `"only":["Notes"]`) {
		t.Fatalf("launched %v", launched)
	}
}

// Asking how selftest works must never start a run on the Kindle (it did,
// 2026-12-22), and neither must a word it doesn't know.
func TestLabSelftestHelp(t *testing.T) {
	t.Setenv("KOSBRIDGE_HOME", t.TempDir())
	if _, err := loadConfig(true); err != nil {
		t.Fatal(err)
	}
	var out bytes.Buffer
	if err := cmdLab([]string{"selftest", "--help"}, &out); err != nil || out.String() != labUsage {
		t.Fatalf("%v %q", err, out.String())
	}
	if err := cmdLab([]string{"selftest", "Notes"}, &out); err == nil || !strings.Contains(err.Error(), "unexpected") {
		t.Fatalf("a stray word: %v", err)
	}
}

func labJSONs(v any) string { b, _ := json.Marshal(v); return string(b) }

// A model for the Kindle's own AI: staged from this computer only, served
// to the Kindle in the parts it asks for.
func TestLabStagesAModel(t *testing.T) {
	s, ts, _ := labServer(t)
	h := s.routes()
	dir := t.TempDir()
	model := make([]byte, 300_000)
	for i := range model {
		model[i] = byte(i * 13)
	}
	path := filepath.Join(dir, "words-8m.kte")
	_ = os.WriteFile(path, model, 0o644)
	_ = os.WriteFile(filepath.Join(dir, "empty.kte"), nil, 0o644)
	_ = os.WriteFile(filepath.Join(dir, "notes.txt"), []byte("hello"), 0o644)
	stage := func(body, tok, remote string) (int, map[string]any) {
		req := httptest.NewRequest("POST", "/lab/pack", strings.NewReader(body))
		req.Header.Set("X-Bridge-Token", tok)
		req.RemoteAddr = remote
		w := httptest.NewRecorder()
		h.ServeHTTP(w, req)
		var m map[string]any
		_ = json.Unmarshal(w.Body.Bytes(), &m)
		return w.Code, m
	}
	get := func(rng string) (*http.Response, []byte) {
		req, _ := http.NewRequest("GET", ts.URL+"/lab/pack/file", nil)
		req.Header.Set("X-Bridge-Token", "tok")
		if rng != "" {
			req.Header.Set("Range", rng)
		}
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer resp.Body.Close()
		b, _ := io.ReadAll(resp.Body)
		return resp, b
	}
	body := func(p, as string) string {
		b, _ := json.Marshal(map[string]string{"path": p, "as": as})
		return string(b)
	}
	// nothing staged yet
	if resp, _ := get(""); resp.StatusCode != 404 {
		t.Errorf("nothing staged: %d", resp.StatusCode)
	}
	// only this computer stages, and only a model
	if code, _ := stage(body(path, ""), "tok", "127.0.0.1:4000"); code != 403 {
		t.Errorf("staged with the Kindle's token: %d", code)
	}
	if code, _ := stage(body(path, ""), "hook", "192.168.1.5:4000"); code != 403 {
		t.Errorf("staged from another computer: %d", code)
	}
	for _, bad := range [][2]string{
		{filepath.Join(dir, "notes.txt"), ""},        // no model
		{path, "../../bin/kosd"},                     // a name that would land elsewhere
		{path, "kosd"},                               //
		{path, "x y.ktm"},                            //
		{path, ".kte"},                               //
		{filepath.Join(dir, "empty.kte"), ""},        // nothing in it
		{filepath.Join(dir, "no-such-file.ktm"), ""}, //
		{dir, "folder.ktm"},                          // a folder
	} {
		if code, m := stage(body(bad[0], bad[1]), "hook", "127.0.0.1:4000"); code != 422 {
			t.Errorf("%v was staged: %d %v", bad, code, m)
		}
	}
	code, m := stage(body(path, "words.kte"), "hook", "127.0.0.1:4000")
	sum := sha256.Sum256(model)
	if code != 200 || m["name"] != "words.kte" || m["size"] != float64(len(model)) || m["sha"] != hex.EncodeToString(sum[:]) || m["path"] != nil {
		t.Fatalf("staged: %d %v", code, m)
	}
	// the Kindle needs its token; it gets the part it asks for, or all of it
	req, _ := http.NewRequest("GET", ts.URL+"/lab/pack/file", nil)
	if resp, err := http.DefaultClient.Do(req); err != nil || resp.StatusCode != 401 {
		t.Errorf("without the token: %v", resp.StatusCode)
	}
	resp, b := get("bytes=1000-1999")
	if resp.StatusCode != 206 || !bytes.Equal(b, model[1000:2000]) {
		t.Errorf("a part: %d, %d bytes", resp.StatusCode, len(b))
	}
	if resp, b := get("bytes=299000-299999"); resp.StatusCode != 206 || !bytes.Equal(b, model[299000:]) {
		t.Errorf("the last part: %d, %d bytes", resp.StatusCode, len(b))
	}
	if resp, b := get(""); resp.StatusCode != 200 || !bytes.Equal(b, model) {
		t.Errorf("all of it: %d, %d bytes", resp.StatusCode, len(b))
	}
	if resp, _ := get("bytes=400000-400010"); resp.StatusCode != 416 {
		t.Errorf("a part past its end: %d", resp.StatusCode)
	}
	// changed on the computer since: the Kindle is told, not handed the other one
	_ = os.WriteFile(path, model[:1000], 0o644)
	if resp, b := get("bytes=0-99"); resp.StatusCode != 409 || !strings.Contains(string(b), "stage it again") {
		t.Errorf("a changed model: %d %s", resp.StatusCode, b)
	}
	_ = os.Remove(path)
	if resp, _ := get("bytes=0-99"); resp.StatusCode != 404 {
		t.Errorf("a model gone from the computer: %d", resp.StatusCode)
	}
}

// "kosbridge lab pack": staged, fetched by the Kindle, its answer printed.
func TestLabPackFromTheCommandLine(t *testing.T) {
	_, ts, _ := labServer(t)
	path := filepath.Join(t.TempDir(), "talk.ktm")
	_ = os.WriteFile(path, []byte("KTM1 and so on"), 0o644)
	var asked labJob
	stop := fakeKindle(t, ts, func(j labJob) labResult {
		asked = j
		return labResult{ID: j.ID, OK: true, Data: json.RawMessage(`{"name":"talk.ktm","mb":0.1,"seconds":1}`)}
	})
	defer stop()
	var out bytes.Buffer
	if err := cmdLab([]string{"pack", path}, &out); err != nil {
		t.Fatal(err, out.String())
	}
	if asked.Cmd != "pack" || asked.Args["name"] != "talk.ktm" || asked.Args["size"] != float64(14) || len(asked.Args["sha"].(string)) != 64 {
		t.Errorf("the Kindle was asked %+v", asked)
	}
	if !strings.Contains(out.String(), "Staged talk.ktm") || !strings.Contains(out.String(), `"name": "talk.ktm"`) {
		t.Errorf("it printed:\n%s", out.String())
	}
	if err := cmdLab([]string{"pack"}, &out); err == nil {
		t.Error("pack without a file went through")
	}
	if err := cmdLab([]string{"pack", filepath.Join(t.TempDir(), "x.txt")}, &out); err == nil {
		t.Error("a text file was packed")
	}
}

// A Kindle that is busy between two things of the table isn't asking for a moment: the table
// waits for it, and gives up on one that stays away.
func TestLabPaceWaitsForABusyKindle(t *testing.T) {
	_, ts, _ := labServer(t)
	was, wasAgains := paceAgain, paceAgains
	defer func() { paceAgain, paceAgains = was, wasAgains }()
	paceAgain, paceAgains = 20*time.Millisecond, 2
	var out bytes.Buffer
	if err := cmdLab([]string{"pace", "ids=home", "times=1", "--out", t.TempDir()}, &out); err == nil || !strings.Contains(out.String(), "isn't asking") {
		t.Fatalf("nobody there: %v\n%s", err, out.String())
	}
	paceAgain, paceAgains = 100*time.Millisecond, 50
	stop := make(chan func(), 1)
	time.AfterFunc(300*time.Millisecond, func() {
		stop <- fakeKindle(t, ts, func(j labJob) labResult {
			return labResult{ID: j.ID, OK: true, Data: json.RawMessage(`{"first":90,"firstWorst":90,"rest":200,"restWorst":200,"bursts":1}`)}
		})
	})
	out.Reset()
	err := cmdLab([]string{"pace", "ids=home", "times=1", "--out", t.TempDir()}, &out)
	(<-stop)()
	if err != nil || !strings.Contains(out.String(), "home                  90") {
		t.Fatalf("a Kindle that comes back: %v\n%s", err, out.String())
	}
}

// "kosbridge lab pace": a job for each thing, the table printed and kept, and an earlier one
// laid beside it.
func TestLabPaceFromTheCommandLine(t *testing.T) {
	_, ts, _ := labServer(t)
	var asked []labJob
	first := 200
	stop := fakeKindle(t, ts, func(j labJob) labResult {
		asked = append(asked, j)
		id, _ := j.Args["id"].(string)
		switch id {
		case "":
			return labResult{ID: j.ID, OK: true, Data: json.RawMessage(`{"names":["home","quick","open-pet","wake"]}`)}
		case "quick":
			return labResult{ID: j.ID, Error: "the screen doesn’t come to rest"}
		case "open-pet":
			return labResult{ID: j.ID, OK: true, Data: json.RawMessage(`{"first":-1,"rest":-1,"none":"this Kindle has no pet"}`)}
		}
		return labResult{ID: j.ID, OK: true, Data: json.RawMessage(fmt.Sprintf(`{"first":%d,"firstWorst":300,"rest":900,"restWorst":1200,"bursts":2,"build":"abc"}`, first))}
	})
	defer stop()
	dir := t.TempDir()
	var out bytes.Buffer
	if err := cmdLab([]string{"pace", "times=4", "--out", dir}, &out); err != nil {
		t.Fatal(err, out.String())
	}
	for _, want := range []string{"the middle of 4 tries", "home                 200     300       900    1200      2", "quick             not measured: the screen doesn’t come to rest", "open-pet          not here: this Kindle has no pet", "Kept in "} {
		if !strings.Contains(out.String(), want) {
			t.Errorf("no %q in:\n%s", want, out.String())
		}
	}
	if len(asked) != 5 || asked[1].Args["times"] != 4.0 || asked[4].Args["times"] != 3.0 {
		t.Errorf("the Kindle was asked %+v", asked)
	}
	files, _ := filepath.Glob(filepath.Join(dir, "pace-*.json"))
	if len(files) != 1 {
		t.Fatalf("kept: %v", files)
	}
	first = 150
	out.Reset()
	if err := cmdLab([]string{"pace", "ids=home", "against=" + files[0], "--out", dir}, &out); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(out.String(), "Beside build abc.") || !strings.Contains(out.String(), "was   200   900  (-50, +0)") {
		t.Errorf("beside the first:\n%s", out.String())
	}
	if asked[len(asked)-1].Args["by"] != nil {
		t.Error("a real touch, and nobody asked for one")
	}
	if err := cmdLab([]string{"pace", "ids=home", "by=glass", "--out", dir}, &out); err != nil || asked[len(asked)-1].Args["by"] != "glass" {
		t.Errorf("by glass: %v %+v", err, asked[len(asked)-1])
	}
	for _, bad := range [][]string{{"pace", "home"}, {"pace", "times=50"}, {"pace", "by=nose"}, {"pace", "against=" + filepath.Join(dir, "none.json")}, {"pace", "ids=quick", "--out", dir}} {
		if err := cmdLab(bad, &out); err == nil {
			t.Errorf("%v went through", bad)
		}
	}
}
