package main

import (
	"archive/tar"
	"archive/zip"
	"bytes"
	"compress/gzip"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

// The stand-in for llama.cpp's llama-server: this test program itself, started
// by that name. It listens where it is told, "loads" for a moment and answers
// in pieces, as the real one does. What it does else is in KOS_STANDIN_LLAMA.
func standInLlama(how string, args []string) int {
	if f := os.Getenv("KOS_STANDIN_LOG"); f != "" {
		var env []string
		for _, kv := range os.Environ() {
			k := strings.ToUpper(strings.SplitN(kv, "=", 2)[0])
			if strings.Contains(k, "PROXY") || strings.Contains(k, "KOSBRIDGE") || strings.Contains(k, "TOKEN") || strings.HasPrefix(k, "HF_") {
				env = append(env, kv)
			}
		}
		b, _ := json.Marshal(map[string]any{"args": args, "env": env, "dir": func() string { d, _ := os.Getwd(); return d }()})
		l, _ := os.OpenFile(f, os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o600)
		_, _ = l.Write(append(b, '\n'))
		_ = l.Close()
	}
	arg := func(name string) string {
		if i := slices.Index(args, name); i >= 0 && i+1 < len(args) {
			return args[i+1]
		}
		return ""
	}
	switch how {
	case "dies":
		fmt.Fprintln(os.Stderr, "error: failed to load model: not a model at all")
		return 1
	case "old":
		if slices.Contains(args, "--offline") {
			fmt.Fprintln(os.Stderr, "error: unknown argument: --offline")
			return 1
		}
	}
	if _, err := os.Stat(arg("-m")); err != nil {
		fmt.Fprintln(os.Stderr, "error: no model file:", err)
		return 1
	}
	up := time.Now().Add(300 * time.Millisecond)
	mux := http.NewServeMux()
	mux.HandleFunc("/health", func(w http.ResponseWriter, r *http.Request) {
		if how == "never" || time.Now().Before(up) {
			http.Error(w, `{"error":{"message":"Loading model"}}`, 503)
			return
		}
		_, _ = w.Write([]byte(`{"status":"ok"}`))
	})
	mux.HandleFunc("/v1/models", func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte(`{"data":[{"id":"stand-in"}]}`))
	})
	mux.HandleFunc("/v1/chat/completions", func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			Messages []aiMsg
			Stream   bool
			Max      int            `json:"max_tokens"`
			Format   map[string]any `json:"response_format"`
			Kwargs   map[string]any `json:"chat_template_kwargs"`
		}
		_ = json.NewDecoder(r.Body).Decode(&req)
		if how == "refuses" {
			w.WriteHeader(500)
			_, _ = w.Write([]byte(`{"error":{"message":"the context is full"}}`))
			return
		}
		last := ""
		if len(req.Messages) > 0 {
			last = req.Messages[len(req.Messages)-1].Content
		}
		pieces := []string{"It ", "is ", "a ", "stand-in."}
		switch {
		case how == "think":
			pieces = []string{"<th", "ink>\nwhat shall I", " say</thi", "nk>\n\n", "Só ", "isto."}
		case how == "slow":
			pieces = strings.Split(strings.Repeat("word |", 400), "|")
		case how == "nothing":
			pieces = nil
		case req.Format != nil:
			pieces = []string{`{"ok":`, `true}`}
		case strings.HasPrefix(last, "echo"): // what reached the model, said back
			b, _ := json.Marshal(map[string]any{"messages": req.Messages, "max": req.Max, "think": req.Kwargs["enable_thinking"]})
			pieces = []string{string(b)}
		}
		w.Header().Set("Content-Type", "text/event-stream")
		fl, _ := w.(http.Flusher)
		for _, p := range pieces {
			b, _ := json.Marshal(map[string]any{"choices": []any{map[string]any{"delta": map[string]string{"content": p}}}})
			if _, err := fmt.Fprintf(w, "data: %s\n\n", b); err != nil {
				return
			}
			fl.Flush()
			select {
			case <-r.Context().Done(): // the asker went: stop writing, as the real one does
				if f := os.Getenv("KOS_STANDIN_GONE"); f != "" {
					_ = os.WriteFile(f, []byte("gone"), 0o600)
				}
				return
			case <-time.After(15 * time.Millisecond):
			}
		}
		_, _ = fmt.Fprint(w, "data: [DONE]\n\n")
	})
	ln, err := net.Listen("tcp", net.JoinHostPort(arg("--host"), arg("--port")))
	if err != nil {
		fmt.Fprintln(os.Stderr, "error:", err)
		return 1
	}
	_ = http.Serve(ln, mux)
	return 0
}

// ---------------------------------------------------------------- the rig

type aiRig struct {
	real   bool // the real program and model: it may take minutes
	t      *testing.T
	s      *server
	h      *aiHub
	url    string
	log    string
	served *aiServed
	cat    aiCatalog
}

// aiServed is the stand-in for GitHub and Hugging Face: it hands out the
// program's archive and two "models", and can be made to misbehave.
type aiServed struct {
	mu     sync.Mutex
	files  map[string][]byte
	ranges []string // the Range of every request
	cut    int64    // the connection breaks after this many bytes of a body (0: never)
	plain  bool     // it doesn't do parts: always the whole file
	slow   bool
	gone   bool
	hits   atomic.Int64
}

func (a *aiServed) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	a.hits.Add(1)
	a.mu.Lock()
	b, ok := a.files[strings.TrimPrefix(r.URL.Path, "/")]
	cut, plain, slow, gone := a.cut, a.plain, a.slow, a.gone
	a.ranges = append(a.ranges, r.Header.Get("Range"))
	a.mu.Unlock()
	if !ok || gone {
		http.NotFound(w, r)
		return
	}
	from := int64(0)
	if rg := r.Header.Get("Range"); rg != "" && !plain {
		from, _ = strconv.ParseInt(strings.TrimSuffix(strings.TrimPrefix(rg, "bytes="), "-"), 10, 64)
		if from >= int64(len(b)) {
			w.WriteHeader(http.StatusRequestedRangeNotSatisfiable)
			return
		}
		w.Header().Set("Content-Range", fmt.Sprintf("bytes %d-%d/%d", from, len(b)-1, len(b)))
		w.Header().Set("Content-Length", strconv.Itoa(len(b)-int(from)))
		w.WriteHeader(http.StatusPartialContent)
	} else {
		w.Header().Set("Content-Length", strconv.Itoa(len(b)))
	}
	rest := b[from:]
	if cut > 0 && int64(len(rest)) > cut {
		_, _ = w.Write(rest[:cut])
		if f, ok := w.(http.Flusher); ok {
			f.Flush()
		}
		if hj, ok := w.(http.Hijacker); ok { // the line drops
			if c, _, err := hj.Hijack(); err == nil {
				_ = c.Close()
			}
		}
		return
	}
	for len(rest) > 0 {
		n := min(len(rest), 32*1024)
		if _, err := w.Write(rest[:n]); err != nil {
			return
		}
		rest = rest[n:]
		if slow {
			if f, ok := w.(http.Flusher); ok {
				f.Flush()
			}
			select {
			case <-r.Context().Done():
				return
			case <-time.After(20 * time.Millisecond):
			}
		}
	}
}

func sumOf(b []byte) string { s := sha256.Sum256(b); return hex.EncodeToString(s[:]) }

func zipOf(t *testing.T, files map[string][]byte) []byte {
	var buf bytes.Buffer
	z := zip.NewWriter(&buf)
	for name, b := range files {
		w, err := z.CreateHeader(&zip.FileHeader{Name: name, Method: zip.Store})
		if err != nil {
			t.Fatal(err)
		}
		_, _ = w.Write(b)
	}
	if err := z.Close(); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

func newAIRig(t *testing.T, how string) *aiRig {
	t.Helper()
	home := t.TempDir()
	t.Setenv("KOSBRIDGE_HOME", home)
	t.Setenv("KOSBRIDGE_AI", "")
	t.Setenv("KOS_STANDIN_LLAMA", how)
	log := filepath.Join(t.TempDir(), "started.txt")
	t.Setenv("KOS_STANDIN_LOG", log)
	t.Setenv("KOSBRIDGE_TOKEN_OF_MINE", "secret") // must never reach the model's program
	self, err := os.ReadFile(os.Args[0])
	if err != nil {
		t.Fatal(err)
	}
	exe := "llama-server"
	if runtime.GOOS == "windows" {
		exe += ".exe"
	}
	model := bytes.Repeat([]byte("a model, but not really. "), 40000) // 1 MB
	big := bytes.Repeat([]byte("another one, a bigger one. "), 80000)
	arch := zipOf(t, map[string][]byte{"build/bin/" + exe: self, "build/bin/LICENSE": []byte("MIT")})
	served := &aiServed{files: map[string][]byte{"llama.zip": arch, "small.gguf": model, "large.gguf": big}}
	ts := httptest.NewServer(served)
	file := func(name string, b []byte) aiFile {
		return aiFile{Name: name, URL: ts.URL + "/" + name, Size: int64(len(b)), SHA256: sumOf(b)}
	}
	cat := aiCatalog{
		Programs: []aiProgram{{OS: runtime.GOOS, Arch: runtime.GOARCH, Name: "llama.cpp", Build: "b1", Licence: "MIT", Source: "example", Exe: exe, File: file("llama.zip", arch)}},
		Models: []aiModel{
			{ID: "small", Name: "Small One", Tier: "small", By: "Nobody", Licence: "Apache-2.0", Source: "example/small", Needs: 1 << 20, File: file("small.gguf", model)},
			{ID: "large", Name: "Large One", Tier: "large", By: "Nobody", Licence: "Apache-2.0", Source: "example/large", Needs: 1 << 50, File: file("large.gguf", big)},
		},
	}
	cf := filepath.Join(t.TempDir(), "catalog.json")
	if err := writeJSONFile(cf, cat, 0o600); err != nil {
		t.Fatal(err)
	}
	t.Setenv("KOSBRIDGE_AI_CATALOG", cf)
	t.Setenv("KOSBRIDGE_AI_LOCAL", "1") // whatever a test does, nothing is fetched from outside
	wasPause, wasProbes := aiFetchPause, aiProbes
	aiFetchPause, aiProbes = 10*time.Millisecond, nil // (nobody else's program on this computer is asked in a test)
	cfg := &Config{Token: "tok"}
	s := &server{cfg: cfg, hub: newHub(cfg)}
	bs := httptest.NewServer(s.routes())
	r := &aiRig{t: t, s: s, h: s.aiHub(), url: bs.URL, log: log, served: served, cat: cat}
	t.Cleanup(func() {
		r.h.close()
		bs.Close()
		ts.Close()
		aiFetchPause, aiProbes = wasPause, wasProbes
	})
	return r
}

// realAIRig: the real program and the real model, as they lie in dir (set up
// there through kosbridge's window). Nothing is fetched, nothing changed.
func realAIRig(t *testing.T, dir string) *aiRig {
	t.Helper()
	t.Setenv("KOSBRIDGE_HOME", t.TempDir())
	t.Setenv("KOSBRIDGE_AI", dir)
	t.Setenv("KOSBRIDGE_AI_CATALOG", "")
	was := aiProbes
	aiProbes = nil
	cfg := &Config{Token: "tok"}
	s := &server{cfg: cfg, hub: newHub(cfg)}
	bs := httptest.NewServer(s.routes())
	r := &aiRig{real: true, t: t, s: s, h: s.aiHub(), url: bs.URL, cat: aiCatalogNow(), served: &aiServed{}}
	t.Cleanup(func() { r.h.close(); bs.Close(); aiProbes = was })
	if _, _, _, err := r.h.ready(); err != nil {
		t.Skipf("no real model in %s: %v", dir, err)
	}
	return r
}

// trapProxy is where the model's program is told its proxy is: whoever comes is counted.
func trapProxy(t *testing.T) *atomic.Int64 {
	var n atomic.Int64
	trap := httptest.NewUnstartedServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {}))
	trap.Config.ConnState = func(_ net.Conn, st http.ConnState) {
		if st == http.StateNew {
			n.Add(1)
		}
	}
	trap.Start()
	t.Cleanup(trap.Close)
	t.Setenv("KOSBRIDGE_AI_TRAP", trap.URL)
	return &n
}

// place puts the program and a model where a fetch would have put them.
func (r *aiRig) place(ids ...string) {
	r.t.Helper()
	p := r.cat.program()
	dir := filepath.Join(aiProgramDir(p), "build", "bin")
	if err := os.MkdirAll(dir, 0o700); err != nil {
		r.t.Fatal(err)
	}
	if err := os.Link(os.Args[0], filepath.Join(dir, p.Exe)); err != nil {
		self, _ := os.ReadFile(os.Args[0])
		if err := os.WriteFile(filepath.Join(dir, p.Exe), self, 0o755); err != nil {
			r.t.Fatal(err)
		}
	}
	for _, id := range ids {
		m := r.cat.model(id)
		_ = os.MkdirAll(filepath.Dir(aiModelPath(m)), 0o700)
		r.served.mu.Lock()
		b := r.served.files[m.File.Name]
		r.served.mu.Unlock()
		if err := os.WriteFile(aiModelPath(m), b, 0o600); err != nil {
			r.t.Fatal(err)
		}
		_ = os.WriteFile(aiModelPath(m)+".ok", []byte(m.File.SHA256), 0o600)
	}
	if err := (aiChoice{Use: "own:" + ids[0]}).save(); err != nil {
		r.t.Fatal(err)
	}
}

func (r *aiRig) call(method, path, body string, head ...string) (int, map[string]any) {
	r.t.Helper()
	req, _ := http.NewRequest(method, r.url+path, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-Bridge-Token", "tok")
	for i := 0; i+1 < len(head); i += 2 {
		if head[i+1] == "" {
			req.Header.Del(head[i])
		} else {
			req.Header.Set(head[i], head[i+1])
		}
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		r.t.Fatal(err)
	}
	defer resp.Body.Close()
	var out map[string]any
	_ = json.NewDecoder(resp.Body).Decode(&out)
	return resp.StatusCode, out
}

func (r *aiRig) view() aiView {
	r.t.Helper()
	req, _ := http.NewRequest("GET", r.url+"/admin/ai", nil)
	req.Header.Set("X-Bridge-Token", "tok")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		r.t.Fatal(err)
	}
	defer resp.Body.Close()
	var v aiView
	if err := json.NewDecoder(resp.Body).Decode(&v); err != nil || resp.StatusCode != 200 {
		r.t.Fatal(resp.StatusCode, err)
	}
	return v
}

func (r *aiRig) row(id string) aiRow {
	for _, m := range r.view().Models {
		if m.ID == id {
			return m
		}
	}
	r.t.Fatalf("no model %s in the window", id)
	return aiRow{}
}

func (r *aiRig) do(what, id string) (int, string) {
	code, d := r.call("POST", "/admin/ai", fmt.Sprintf(`{"do":%q,"id":%q}`, what, id))
	e, _ := d["error"].(string)
	return code, e
}

func (r *aiRig) until(what string, ok func() bool) {
	r.t.Helper()
	for end := time.Now().Add(20 * time.Second); time.Now().Before(end); time.Sleep(15 * time.Millisecond) {
		if ok() {
			return
		}
	}
	r.t.Fatalf("never: %s", what)
}

// answer asks and waits for the end: the text put together from its pieces
// as the Kindle would, and the states it went through.
func (r *aiRig) answer(body string) (text, failed string, states []string) {
	r.t.Helper()
	code, d := r.call("POST", "/ai/ask", body)
	if code != 202 {
		r.t.Fatalf("ask: %d %v", code, d)
	}
	id := d["id"].(string)
	wait := 30 * time.Second
	if r.real {
		wait = 8 * time.Minute
	}
	for end := time.Now().Add(wait); time.Now().Before(end); time.Sleep(10 * time.Millisecond) {
		_, d := r.call("GET", "/ai/ask?id="+id+"&from="+strconv.Itoa(len(text)), "")
		text += d["text"].(string)
		if st, _ := d["state"].(string); len(states) == 0 || states[len(states)-1] != st {
			states = append(states, st)
		}
		if d["done"] == true {
			if int(d["length"].(float64)) != len(text) {
				r.t.Fatalf("length %v, but %d letters came", d["length"], len(text))
			}
			return text, d["error"].(string), states
		}
	}
	r.t.Fatal("no end")
	return
}

func (r *aiRig) started() []map[string]any {
	b, _ := os.ReadFile(r.log)
	var out []map[string]any
	for _, l := range strings.Split(strings.TrimSpace(string(b)), "\n") {
		var m map[string]any
		if json.Unmarshal([]byte(l), &m) == nil {
			out = append(out, m)
		}
	}
	return out
}

// ---------------------------------------------------------------- fetching

func TestAIFetchFromAClickToAModelInUse(t *testing.T) {
	r := newAIRig(t, "says")
	v := r.view()
	if v.Ready || !strings.Contains(v.Why, "isn't set up yet") || v.Use != "" {
		t.Fatalf("before anything: %+v", v)
	}
	if v.Program == nil || v.Program.State != "" || len(v.Models) != 2 || v.Models[0].State != "" {
		t.Fatalf("nothing is here yet: %+v %+v", v.Program, v.Models)
	}
	if v.Memory <= 0 || v.Cores <= 0 || v.Free <= 0 {
		t.Errorf("this computer: memory %d, cores %d, free %d", v.Memory, v.Cores, v.Free)
	}
	// the one that fits is suggested: the large one needs more memory than any computer has
	if !v.Models[0].Suggested || v.Models[1].Suggested || !v.Models[0].Fits || v.Models[1].Fits {
		t.Errorf("which fits: %+v", v.Models)
	}
	if code, e := r.call("POST", "/ai/ask", `{"text":"hello"}`); code != 409 || !strings.Contains(e["error"].(string), "open kosbridge on the computer") {
		t.Fatalf("asked before it is set up: %d %v", code, e)
	}
	if r.served.hits.Load() != 0 {
		t.Fatal("something was fetched before any click")
	}
	if code, e := r.do("fetch", "nothing"); code != 409 || e != "no such model" {
		t.Fatalf("a model nobody knows: %d %q", code, e)
	}
	if code, e := r.do("fetch", "small"); code != 200 {
		t.Fatal(code, e)
	}
	r.until("the model and the program are here", func() bool { return r.row("small").State == "have" && r.view().Program.State == "have" })
	v = r.view()
	if v.Use != "own:small" || !v.Ready || v.UseName != "Small One" || !r.row("small").InUse {
		t.Fatalf("the first model is used at once: %+v", v)
	}
	p := r.cat.program()
	if aiFindExe(p) == "" || exists(aiProgramZip(p)) || exists(aiProgramZip(p)+".part") {
		t.Error("the program is unpacked and its archive gone")
	}
	m := r.cat.model("small")
	if have, checked := aiHave(aiModelPath(m), m.File); !have || !checked || exists(aiModelPath(m)+".part") {
		t.Error("the model is whole and checked")
	}
	if text, failed, states := r.answer(`{"text":"hello"}`); text != "It is a stand-in." || failed != "" || !slices.Contains(states, "loading") {
		t.Fatalf("its first answer: %q %q %v", text, failed, states)
	}
	// a second fetch of what is here fetches nothing
	before := r.served.hits.Load()
	r.do("fetch", "small")
	time.Sleep(100 * time.Millisecond)
	// (on a busy computer the look at what is here takes longer than that)
	r.until("the model is known as here again", func() bool { return r.row("small").State == "have" })
	if n := r.served.hits.Load(); n != before {
		t.Errorf("what is here was fetched again: %d requests, %d before", n, before)
	}
}

func TestAIFetchGoesOnAfterAStopAndABrokenLine(t *testing.T) {
	r := newAIRig(t, "says")
	r.place("small") // (the program is here: only the large model is fetched)
	m := r.cat.model("large")
	part := aiModelPath(m) + ".part"
	// stopped by the person: what came stays
	r.served.mu.Lock()
	r.served.slow = true
	r.served.mu.Unlock()
	r.do("fetch", "large")
	r.until("some of it is here", func() bool { row := r.row("large"); return row.State == "fetching" && row.Have > 64*1024 })
	if row := r.row("large"); row.Have >= m.File.Size {
		t.Fatal("too fast to stop")
	}
	r.do("pause", "large")
	r.until("paused", func() bool { return r.row("large").State == "paused" })
	kept := partSize(aiModelPath(m))
	if kept < 64*1024 || kept >= m.File.Size || r.row("large").Have != kept {
		t.Fatalf("what came is kept: %d of %d", kept, m.File.Size)
	}
	// kosbridge closed and opened again: still there, and it says so
	r.h.mu.Lock()
	r.h.fetches = map[string]*aiFetch{}
	r.h.mu.Unlock()
	if row := r.row("large"); row.State != "paused" || row.Have != kept {
		t.Fatalf("after a restart: %+v", row)
	}
	// it goes on from there, over a line that breaks every 200 KB
	r.served.mu.Lock()
	r.served.slow, r.served.cut, r.served.ranges = false, 200*1024, nil
	r.served.mu.Unlock()
	r.do("fetch", "large")
	r.until("the whole model", func() bool { return r.row("large").State == "have" })
	r.served.mu.Lock()
	ranges := r.served.ranges
	r.served.mu.Unlock()
	if len(ranges) < 5 || ranges[0] != fmt.Sprintf("bytes=%d-", kept) {
		t.Errorf("it went on from where it was, piece by piece: %v", ranges)
	}
	for i := 1; i < len(ranges); i++ {
		if ranges[i] == "" || ranges[i] == ranges[i-1] {
			t.Errorf("a piece was fetched twice or from the start: %v", ranges)
			break
		}
	}
	if exists(part) {
		t.Error("the part file is still there")
	}
	if b, _ := os.ReadFile(aiModelPath(m)); sumOf(b) != m.File.SHA256 {
		t.Error("the pieces don't make the file")
	}
	// the first model stays the one in use
	if v := r.view(); v.Use != "own:small" {
		t.Errorf("in use: %s", v.Use)
	}
}

func TestAIFetchRefusesWhatItDoesNotKnow(t *testing.T) {
	r := newAIRig(t, "says")
	r.place("small")
	m := r.cat.model("large")
	// other bytes of the right size: the checksum says no, and nothing is kept
	r.served.mu.Lock()
	good := r.served.files["large.gguf"]
	r.served.files["large.gguf"] = bytes.Repeat([]byte("x"), len(good))
	r.served.mu.Unlock()
	r.do("fetch", "large")
	r.until("thrown away", func() bool { return r.row("large").State == "failed" })
	if row := r.row("large"); !strings.Contains(row.Error, "checksum is wrong") || exists(aiModelPath(m)) || exists(aiModelPath(m)+".part") {
		t.Fatalf("a wrong file: %+v", row)
	}
	// another size: not even begun
	r.served.mu.Lock()
	r.served.files["large.gguf"] = good[:len(good)-5]
	r.served.mu.Unlock()
	r.do("fetch", "large")
	r.until("refused", func() bool {
		row := r.row("large")
		return row.State == "failed" && strings.Contains(row.Error, "not the one we know")
	})
	if partSize(aiModelPath(m)) != 0 {
		t.Error("something of a file of the wrong size was kept")
	}
	// gone from where it was
	r.served.mu.Lock()
	r.served.gone = true
	r.served.mu.Unlock()
	r.do("fetch", "large")
	r.until("no longer there", func() bool {
		row := r.row("large")
		return row.State == "failed" && strings.Contains(row.Error, "no longer there")
	})
	// a place that doesn't do parts: the whole file, from the start
	r.served.mu.Lock()
	r.served.gone, r.served.plain, r.served.files["large.gguf"] = false, true, good
	r.served.mu.Unlock()
	_ = os.MkdirAll(filepath.Dir(aiModelPath(m)), 0o700)
	_ = os.WriteFile(aiModelPath(m)+".part", []byte("an old beginning that is not this file's"), 0o600)
	r.do("fetch", "large")
	r.until("the whole of it", func() bool { return r.row("large").State == "have" })
	// in a trial, nothing from outside this computer, whatever the list says
	if err := aiFetchURL("https://huggingface.co/x"); err == nil || !strings.Contains(err.Error(), "this is a trial") {
		t.Errorf("a trial would have fetched from outside: %v", err)
	}
	t.Setenv("KOSBRIDGE_AI_LOCAL", "")
	// only https, or this computer
	for _, u := range []string{"http://example.com/x.gguf", "ftp://example.com/x", "file:///c:/x"} {
		if aiFetchURL(u) == nil {
			t.Errorf("%s would have been fetched", u)
		}
	}
	if aiFetchURL("https://huggingface.co/x") != nil || aiFetchURL("http://127.0.0.1:99/x") != nil {
		t.Error("https, and a stand-in on this computer, are fine")
	}
	t.Setenv("KOSBRIDGE_AI_LOCAL", "1")
	// not enough room: said before anything is fetched
	big := r.cat
	big.Models[1].File.Size = 1 << 60
	_ = writeJSONFile(os.Getenv("KOSBRIDGE_AI_CATALOG"), big, 0o600)
	_ = os.Remove(aiModelPath(m))
	if code, e := r.do("fetch", "large"); code != 409 || !strings.Contains(e, "not enough room on the disk") {
		t.Errorf("no room: %d %q", code, e)
	}
}

func TestAIFoundFileIsCheckedOnce(t *testing.T) {
	r := newAIRig(t, "says")
	r.place("small")
	m := r.cat.model("large")
	r.served.mu.Lock()
	b := r.served.files["large.gguf"]
	r.served.mu.Unlock()
	// copied here by hand (no .ok beside it): read once, then trusted
	_ = os.WriteFile(aiModelPath(m), b, 0o600)
	r.until("checked", func() bool { return r.row("large").State == "have" })
	if _, checked := aiHave(aiModelPath(m), m.File); !checked {
		t.Error("no note of the check")
	}
	// the right size, the wrong bytes
	_ = os.Remove(aiModelPath(m) + ".ok")
	_ = os.WriteFile(aiModelPath(m), bytes.Repeat([]byte("y"), len(b)), 0o600)
	r.until("damaged", func() bool { return r.row("large").State == "damaged" })
	if code, e := r.do("use", "own:large"); code != 200 { // (its size is right: using it is the person's call, the window says "damaged")
		t.Log(code, e)
	}
	if r.served.hits.Load() != 0 {
		t.Error("checking a file fetched something")
	}
}

func TestAIUnpackStaysInside(t *testing.T) {
	dir := t.TempDir()
	evil := filepath.Join(dir, "evil.zip")
	_ = os.WriteFile(evil, zipOf(t, map[string][]byte{"../../out.txt": []byte("x"), "llama-server.exe": []byte("x")}), 0o600)
	if err := aiUnpack(evil, filepath.Join(dir, "rt"), "llama-server.exe"); err == nil || !strings.Contains(err.Error(), "outside") {
		t.Errorf("a file outside the folder: %v", err)
	}
	if exists(filepath.Join(dir, "out.txt")) || exists(filepath.Join(filepath.Dir(dir), "out.txt")) || exists(filepath.Join(dir, "rt")) || exists(filepath.Join(dir, "rt.new")) {
		t.Error("something was written, or left behind")
	}
	for _, name := range []string{"c:/windows/x", "/etc/x", "a/../../x", `..\x`, `\\server\share\x`, `a\..\..\x`} {
		if _, err := inside(dir, name); err == nil {
			t.Errorf("%q is not inside", name)
		}
	}
	// without the program in it: not the archive we wanted, and the old folder stays
	_ = os.MkdirAll(filepath.Join(dir, "rt2"), 0o700)
	_ = os.WriteFile(filepath.Join(dir, "rt2", "old"), []byte("old"), 0o600)
	none := filepath.Join(dir, "none.zip")
	_ = os.WriteFile(none, zipOf(t, map[string][]byte{"readme.txt": []byte("x")}), 0o600)
	if err := aiUnpack(none, filepath.Join(dir, "rt2"), "llama-server.exe"); err == nil || !exists(filepath.Join(dir, "rt2", "old")) {
		t.Errorf("an archive without the program: %v", err)
	}
	// a tar.gz, as for macOS and Linux, with a link beside the file and one that leads away
	var buf bytes.Buffer
	gz := gzip.NewWriter(&buf)
	tw := tar.NewWriter(gz)
	_ = tw.WriteHeader(&tar.Header{Name: "llama/", Typeflag: tar.TypeDir, Mode: 0o755})
	_ = tw.WriteHeader(&tar.Header{Name: "llama/llama-server", Typeflag: tar.TypeReg, Mode: 0o755, Size: 5})
	_, _ = tw.Write([]byte("hello"))
	_ = tw.WriteHeader(&tar.Header{Name: "llama/away", Typeflag: tar.TypeSymlink, Linkname: "../../../etc/passwd"})
	_ = tw.Close()
	_ = gz.Close()
	tgz := filepath.Join(dir, "llama.tar.gz")
	_ = os.WriteFile(tgz, buf.Bytes(), 0o600)
	if err := aiUnpack(tgz, filepath.Join(dir, "rt3"), "llama-server"); err != nil {
		t.Fatal(err)
	}
	if b, _ := os.ReadFile(filepath.Join(dir, "rt3", "llama", "llama-server")); string(b) != "hello" || exists(tgz) {
		t.Error("the tar's program, and the archive gone")
	}
	if _, err := os.Lstat(filepath.Join(dir, "rt3", "llama", "away")); err == nil {
		t.Error("a link that leads away was made")
	}
}

// ---------------------------------------------------------------- asking

func TestAIAnswersOnThisComputerAlone(t *testing.T) {
	r := newAIRig(t, "says")
	r.place("small")
	trapped := trapProxy(t)
	trapURL := os.Getenv("KOSBRIDGE_AI_TRAP")
	t.Setenv("HTTPS_PROXY", "http://proxy.example:3128") // the person's own: not for the model's program
	here0, out0 := aiDials.here.Load(), aiDials.out.Load()

	if _, d := r.call("GET", "/ai", ""); d["ready"] != true || d["chosen"] != true || d["state"] != "asleep" || d["model"] != "Small One" {
		t.Fatalf("before the first question: %v", d)
	}
	text, failed, states := r.answer(`{"system":"Be short.","text":"echo"}`)
	if failed != "" || strings.Join(states, " ") != "waiting loading answering done" && strings.Join(states, " ") != "loading answering done" {
		t.Fatalf("%q %q %v", text, failed, states)
	}
	var got struct {
		Messages []aiMsg
		Max      int
		Think    any
	}
	if json.Unmarshal([]byte(text), &got) != nil || len(got.Messages) != 2 || got.Messages[0] != (aiMsg{"system", "Be short."}) || got.Messages[1] != (aiMsg{"user", "echo"}) || got.Max != 600 || got.Think != false {
		t.Fatalf("what reached the model: %s", text)
	}
	// a talk with its turns, a length, a shape to keep
	text, _, _ = r.answer(`{"messages":[{"role":"user","content":"one"},{"role":"assistant","content":"two"},{"role":"user","content":"echo three"}],"max":40}`)
	if json.Unmarshal([]byte(text), &got) != nil || len(got.Messages) != 3 || got.Messages[1].Role != "assistant" || got.Max != 40 {
		t.Fatalf("a talk: %s", text)
	}
	if text, failed, _ := r.answer(`{"text":"are you there","schema":{"type":"object","properties":{"ok":{"type":"boolean"}}}}`); text != `{"ok":true}` || failed != "" {
		t.Fatalf("a shape: %q %q", text, failed)
	}
	if text, _, _ := r.answer(`{"text":"and now in plain words"}`); text != "It is a stand-in." {
		t.Fatalf("plain words: %q", text)
	}
	if _, d := r.call("GET", "/ai", ""); d["state"] != "ready" || d["speed"] == nil {
		t.Fatalf("after: %v", d)
	}
	// one program for all three, started as it must be
	st := r.started()
	if len(st) != 1 {
		t.Fatalf("the program was started %d times", len(st))
	}
	args := fmt.Sprint(st[0]["args"])
	for _, want := range []string{"--host 127.0.0.1", "--offline", "--no-webui", "-m " + aiModelPath(r.cat.model("small")), "--parallel 1"} {
		if !strings.Contains(args, want) {
			t.Errorf("started without %q: %s", want, args)
		}
	}
	env := strings.ToUpper(fmt.Sprint(st[0]["env"])) // (Windows keeps one spelling of a name)
	if strings.Contains(env, "SECRET") || strings.Contains(env, "KOSBRIDGE") || strings.Contains(env, "PROXY.EXAMPLE") || !strings.Contains(env, "HTTPS_PROXY="+strings.ToUpper(trapURL)) || !strings.Contains(env, "ALL_PROXY=") {
		t.Errorf("what the program was given: %s", env)
	}
	// it listens on this computer only: from its other addresses nobody gets in
	port := r.h.eng.port
	for _, a := range lanAddresses() {
		if c, err := net.DialTimeout("tcp", net.JoinHostPort(a, strconv.Itoa(port)), 500*time.Millisecond); err == nil {
			c.Close()
			t.Errorf("the model's program answers on %s", a)
		}
	}
	// every connection was counted: some on this computer, none anywhere else
	if n := aiDials.out.Load() - out0; n != 0 {
		t.Errorf("%d connections went out: %v", n, aiDials.outTo)
	}
	if aiDials.here.Load() == here0 {
		t.Error("the count counts nothing")
	}
	if trapped.Load() != 0 {
		t.Errorf("the program tried %d connections through a proxy", trapped.Load())
	}
	if r.served.hits.Load() != 0 {
		t.Error("something was fetched")
	}
	// the window's view of it
	if v := r.view(); v.Engine != "ready" || v.Last == nil || v.Last.Model != "Small One" || v.Last.Words <= 0 || v.Mem <= 0 {
		t.Errorf("in the window: engine %q, last %+v, memory %d", v.Engine, v.Last, v.Mem)
	}
}

func TestAIStopQueueAndIdle(t *testing.T) {
	r := newAIRig(t, "slow")
	r.place("small")
	gone := filepath.Join(t.TempDir(), "gone")
	t.Setenv("KOS_STANDIN_GONE", gone)
	ask := func() string {
		code, d := r.call("POST", "/ai/ask", `{"text":"go on and on"}`)
		if code != 202 {
			t.Fatal(code, d)
		}
		return d["id"].(string)
	}
	get := func(id string) map[string]any { _, d := r.call("GET", "/ai/ask?id="+id, ""); return d }
	a, b, c := ask(), ask(), ask()
	r.until("the first is being answered", func() bool { return get(a)["state"] == "answering" && len(get(a)["text"].(string)) > 20 })
	if get(b)["state"] != "waiting" || get(b)["ahead"] != 1.0 || get(c)["ahead"] != 2.0 {
		t.Fatalf("one at a time, in their order: %v %v", get(b), get(c))
	}
	// too many wait: said at once, in words
	for i := 0; i < aiWaiting-3; i++ {
		ask()
	}
	if code, d := r.call("POST", "/ai/ask", `{"text":"one more"}`); code != 429 || !strings.Contains(d["error"].(string), "busy") {
		t.Fatalf("a full queue: %d %v", code, d)
	}
	// one that waits is stopped: it never reaches the model
	r.call("POST", "/ai/ask/stop", fmt.Sprintf(`{"id":%q}`, c))
	// the one being answered is stopped: the model's program is told (the asker goes)
	r.call("POST", "/ai/ask/stop", fmt.Sprintf(`{"id":%q}`, a))
	r.until("stopped", func() bool { return get(a)["done"] == true })
	if d := get(a); d["error"] != "stopped" || len(d["text"].(string)) < 20 || len(d["text"].(string)) > 1500 {
		t.Fatalf("stopped in the middle, its words kept: %v", d)
	}
	r.until("the program saw the asker go", func() bool { return exists(gone) })
	r.until("the next one's turn", func() bool { return get(b)["state"] == "answering" })
	r.until("the stopped one was passed over", func() bool { return get(c)["done"] == true || get(b)["done"] == true })
	// "Stop it now" in the window: everything ends, and the program with it
	pid := r.h.eng.pid()
	if pid == 0 {
		t.Fatal("no program runs")
	}
	if code, e := r.do("stop", ""); code != 200 {
		t.Fatal(code, e)
	}
	r.until("all of them ended", func() bool { return get(b)["done"] == true && r.view().Engine == "" && !r.view().Busy })
	if d := get(c); d["error"] != "stopped" || d["text"] != "" {
		t.Errorf("the one that waited: %v", d)
	}
	r.until("the program is gone", func() bool { return procPath(pid) == "" })
	if code, d := r.call("GET", "/ai/ask?id=nobody", ""); code != 404 {
		t.Errorf("a question nobody asked: %d %v", code, d)
	}
	// one stops and the next starts, again and again: once a program is said to be over its number is gone,
	// and the next one's stays (it went a moment later, and could take the next one's with it: 30 Dec 2026)
	if m, exe, _, err := r.h.ready(); err != nil {
		t.Fatal(err)
	} else {
		for i := 0; i < 8; i++ {
			if _, err := r.h.eng.ensure(context.Background(), exe, m, nil); err != nil {
				t.Fatal(err)
			}
			if b, _ := os.ReadFile(aiPidPath()); string(b) != strconv.Itoa(r.h.eng.pid()) {
				t.Fatalf("round %d: the number on file is %q, the program is %d", i, b, r.h.eng.pid())
			}
			r.h.eng.stop("the next round")
			if exists(aiPidPath()) {
				t.Fatalf("round %d: it is over, and its number is there still", i)
			}
		}
		if _, err := r.h.eng.ensure(context.Background(), exe, m, nil); err != nil {
			t.Fatal(err)
		}
		_ = os.WriteFile(aiPidPath(), []byte("4000000001"), 0o600) // the next one's, already there
		r.h.eng.stop("the next round")
		time.Sleep(100 * time.Millisecond)
		if b, _ := os.ReadFile(aiPidPath()); string(b) != "4000000001" {
			t.Errorf("it took the next one's number with it: %q", b)
		}
		_ = os.Remove(aiPidPath())
	}
	// nobody asks for a while: the program is stopped, its memory given back
	was, look := aiIdle, aiIdleLook
	aiIdle, aiIdleLook = 300*time.Millisecond, 50*time.Millisecond
	defer func() { aiIdle, aiIdleLook = was, look }()
	h := newAIHub() // (its idler reads the short times)
	defer h.close()
	m, exe, _, err := h.ready()
	if err != nil {
		t.Fatal(err)
	}
	if _, err := h.eng.ensure(context.Background(), exe, m, nil); err != nil {
		t.Fatal(err)
	}
	pid = h.eng.pid()
	r.until("stopped by itself", func() bool { return h.eng.pid() == 0 && procPath(pid) == "" })
	r.until("its note of the program gone too", func() bool { return !exists(aiPidPath()) })
}

func TestAIThinkingIsCutAndOddProgramsAreSaid(t *testing.T) {
	r := newAIRig(t, "think")
	r.place("small")
	if text, failed, _ := r.answer(`{"text":"olá"}`); text != "Só isto." || failed != "" {
		t.Fatalf("thinking shown: %q %q", text, failed)
	}
	for _, c := range []struct {
		how, want string
	}{
		{"dies", "the program ended while it loaded the model: error: failed to load model: not a model at all"},
		{"refuses", "the model's program said 500: the context is full"},
		{"nothing", "no answer"},
	} {
		r.h.eng.stop("the next kind")
		t.Setenv("KOS_STANDIN_LLAMA", c.how)
		if text, failed, _ := r.answer(`{"text":"olá"}`); failed != c.want || text != "" {
			t.Errorf("%s: %q, not %q (text %q)", c.how, failed, c.want, text)
		}
	}
	// an older program that doesn't know --offline: started again without it
	r.h.eng.stop("the next kind")
	_ = os.Remove(r.log)
	t.Setenv("KOS_STANDIN_LLAMA", "old")
	if text, failed, _ := r.answer(`{"text":"olá"}`); text != "It is a stand-in." || failed != "" {
		t.Fatalf("an older program: %q %q", text, failed)
	}
	if st := r.started(); len(st) != 2 || !strings.Contains(fmt.Sprint(st[0]["args"]), "--offline") || strings.Contains(fmt.Sprint(st[1]["args"]), "--offline") || !strings.Contains(fmt.Sprint(st[1]["args"]), "--host 127.0.0.1") {
		t.Errorf("how it was started: %v", st)
	}
	// one that never finishes loading: said, and not left running
	r.h.eng.stop("the next kind")
	was := aiLoadTime
	aiLoadTime = 600 * time.Millisecond
	defer func() { aiLoadTime = was }()
	t.Setenv("KOS_STANDIN_LLAMA", "never")
	if _, failed, _ := r.answer(`{"text":"olá"}`); !strings.Contains(failed, "didn't load within 0 seconds") {
		t.Errorf("never loads: %q", failed)
	}
	if r.h.eng.pid() != 0 {
		t.Error("it was left running")
	}
	// the pieces of the mark, however they fall
	for _, c := range []struct {
		in   []string
		want string
	}{
		{[]string{"Hello", " there"}, "Hello there"},
		{[]string{"<think>", "x", "</think>", "Yes."}, "Yes."},
		{[]string{"<", "think>a</", "think>", "\n\nYes", "."}, "Yes."},
		{[]string{"<think></think>Yes."}, "Yes."},
		{[]string{"\n", "<thi", "nk>long ", "thoughts ", "go on</think", ">", " Yes."}, "Yes."},
		{[]string{"<think>a</think>", "\n", "\n", "Yes. ", "And no."}, "Yes. And no."},
		{[]string{"  Hello"}, "  Hello"},
		{[]string{"<3 you"}, "<3 you"},
		{[]string{"<"}, "<"},
		{[]string{"<think>never ends"}, ""},
		{[]string{"A <think> in the middle</think> stays"}, "A <think> in the middle</think> stays"},
	} {
		tc, got := &thinkCut{}, ""
		for _, p := range c.in {
			got += tc.take(p)
		}
		got += tc.rest()
		if got != c.want {
			t.Errorf("%q: %q, not %q", c.in, got, c.want)
		}
	}
}

// The window looks in the very moment an answer ends: it has the hub's lock and wants the question's.
// Whoever ends an answer must not hold that one while it waits for the hub's (they waited for each
// other for good, and the Kindle got no answer any more, 29 Dec 2026).
func TestAIAnswerEndsWhileTheWindowLooks(t *testing.T) {
	r := newAIRig(t, "slow")
	r.place("small")
	j, err := r.h.ask(aiReq{Text: "go on and on"})
	if err != nil {
		t.Fatal(err)
	}
	words := func() int { j.mu.Lock(); defer j.mu.Unlock(); return len(strings.Fields(j.text.String())) }
	r.until("it is being answered", func() bool { return words() > 5 })
	r.h.mu.Lock() // the window looks, for as long as the answer lasts and a second more
	held, end := false, time.Now().Add(60*time.Second)
	var over time.Time
	for ; time.Now().Before(end) && (over.IsZero() || time.Since(over) < time.Second); time.Sleep(5 * time.Millisecond) {
		got := false
		for i := 0; i < 100 && !got; i++ { // (a moment's hold is nothing: half a second is)
			if got = j.mu.TryLock(); !got {
				time.Sleep(5 * time.Millisecond)
			}
		}
		if !got {
			held = true
			break
		}
		if over.IsZero() && len(strings.Fields(j.text.String())) >= 400 {
			over = time.Now()
		}
		j.mu.Unlock()
	}
	r.h.mu.Unlock()
	if held {
		t.Error("the end of an answer holds the question while it waits for the hub: the window would wait for it, and it for the window")
	}
	r.until("it is done", func() bool { j.mu.Lock(); defer j.mu.Unlock(); return j.done && j.err == "" })
	if v := r.view(); v.Last == nil || v.Last.Words <= 0 {
		t.Errorf("its pace is kept: %+v", v.Last)
	}
}

func TestAIUseRemoveAndSwitchOff(t *testing.T) {
	r := newAIRig(t, "says")
	r.place("small", "large")
	if text, _, _ := r.answer(`{"text":"hello"}`); text == "" {
		t.Fatal("no answer")
	}
	pid := r.h.eng.pid()
	// another model: the program is started anew with it
	if code, e := r.do("use", "own:large"); code != 200 {
		t.Fatal(code, e)
	}
	r.until("the old program ended", func() bool { return procPath(pid) == "" })
	if text, _, states := r.answer(`{"text":"hello"}`); text == "" || !slices.Contains(states, "loading") {
		t.Fatalf("with the other model: %v", states)
	}
	if st := r.started(); len(st) != 2 || !strings.Contains(fmt.Sprint(st[1]["args"]), "large.gguf") {
		t.Errorf("started with: %v", st)
	}
	for _, id := range []string{"own:nothing", "ollama:llama3", "", "own"} {
		if code, _ := r.do("use", id); code != 409 {
			t.Errorf("use %q: %d", id, code)
		}
	}
	// switched off for the Kindle: said in words, the program stopped
	r.do("off", "")
	if code, d := r.call("POST", "/ai/ask", `{"text":"hello"}`); code != 409 || !strings.Contains(d["error"].(string), "switched off in kosbridge") {
		t.Fatalf("off: %d %v", code, d)
	}
	// (chosen: a model was picked here, so the Kindle says "switched off" in place of asking somebody else)
	if _, d := r.call("GET", "/ai", ""); d["ready"] != false || d["chosen"] != true || r.h.eng.pid() != 0 {
		t.Errorf("off: %v", d)
	}
	r.do("on", "")
	// "Try it": the window's own question
	if code, e := r.do("try", ""); code != 200 {
		t.Fatal(code, e)
	}
	r.until("its answer in the window", func() bool { v := r.view(); return v.Try != nil && v.Try.Done && v.Try.Text == "It is a stand-in." })
	// the model in use is removed: the other one takes its place, its file is gone
	pid = r.h.eng.pid()
	if code, e := r.do("remove", "large"); code != 200 {
		t.Fatal(code, e)
	}
	m := r.cat.model("large")
	if v := r.view(); v.Use != "own:small" || exists(aiModelPath(m)) || exists(aiModelPath(m)+".ok") || r.row("large").State != "" {
		t.Fatalf("after removing it: %+v", v)
	}
	r.until("its program ended", func() bool { return procPath(pid) == "" })
	// everything removed: no file of it is left, and asking says what to do
	if text, _, _ := r.answer(`{"text":"hello"}`); text == "" {
		t.Fatal("the other model doesn't answer")
	}
	if code, e := r.do("remove", "all"); code != 200 {
		t.Fatal(code, e)
	}
	if exists(aiDir()) {
		left, _ := os.ReadDir(aiDir())
		t.Errorf("left in %s: %v", aiDir(), left)
	}
	if v := r.view(); v.Ready || v.Use != "" || v.Engine != "" || v.Program.State != "" {
		t.Errorf("after removing all: %+v", v)
	}
	if code, d := r.call("POST", "/ai/ask", `{"text":"hello"}`); code != 409 || !strings.Contains(d["error"].(string), "isn't set up yet") {
		t.Errorf("asked after removing: %d %v", code, d)
	}
	if _, d := r.call("GET", "/ai", ""); d["ready"] != false || d["chosen"] != false {
		t.Errorf("after removing all, nothing is chosen: %v", d)
	}
	if code, e := r.do("dance", ""); code != 409 || !strings.Contains(e, "no such thing") {
		t.Errorf("an unknown thing: %d %q", code, e)
	}
}

func TestAIIsForThePairedKindleAndTheWindowOnly(t *testing.T) {
	r := newAIRig(t, "says")
	r.place("small")
	for _, c := range []struct {
		method, path string
		head         []string
		want         int
	}{
		{"GET", "/ai", []string{"X-Bridge-Token", ""}, 401},
		{"POST", "/ai/ask", []string{"X-Bridge-Token", "wrong"}, 401},
		{"GET", "/ai/ask?id=1", []string{"X-Bridge-Token", ""}, 401},
		{"POST", "/ai/ask/stop", []string{"X-Bridge-Token", ""}, 401},
		{"GET", "/admin/ai", []string{"X-Bridge-Token", ""}, 401},
		{"POST", "/admin/ai", []string{"X-Bridge-Token", ""}, 401},
		// the token alone isn't enough to set it up: only from this computer, not through a proxy
		{"GET", "/admin/ai", []string{"X-Forwarded-For", "203.0.113.9"}, 403},
		{"POST", "/admin/ai", []string{"X-Forwarded-For", "203.0.113.9"}, 403},
		{"GET", "/ai", nil, 200},
		{"GET", "/admin/ai", nil, 200},
	} {
		if code, d := r.call(c.method, c.path, `{"do":"remove","id":"all","text":"x"}`, c.head...); code != c.want {
			t.Errorf("%s %s %v: %d, not %d (%v)", c.method, c.path, c.head, code, c.want, d)
		}
	}
	if !exists(aiModelPath(r.cat.model("small"))) {
		t.Fatal("somebody without the right removed the model")
	}
	for _, body := range []string{`{}`, `{"text":"  "}`, `{"messages":[{"role":"tool","content":"x"}]}`, `{"text":"` + strings.Repeat("x", aiAskText+1) + `"}`} {
		if code, _ := r.call("POST", "/ai/ask", body); code != 400 {
			t.Errorf("asked %s: %d", clip(body, 40), code)
		}
	}
	if r.started() != nil {
		t.Error("the program was started for a question that was refused")
	}
}

// The pinned files are the ones looked at on 26 Dec 2026: a change here is a
// change of what people's computers fetch.
func TestAICatalogIsPinned(t *testing.T) {
	t.Setenv("KOSBRIDGE_AI_CATALOG", "")
	c := aiCatalogNow()
	if len(c.Models) != 3 || len(c.Programs) != 3 {
		t.Fatalf("%d models, %d programs", len(c.Models), len(c.Programs))
	}
	var total int64
	tiers := ""
	for _, m := range c.Models {
		total += m.File.Size
		tiers += m.Tier + " "
		if !strings.HasPrefix(m.File.URL, "https://huggingface.co/") || len(m.File.SHA256) != 64 || m.Licence != "Apache-2.0" || m.Needs < m.File.Size || !strings.HasSuffix(m.File.URL, "/"+m.File.Name) {
			t.Errorf("%s: %+v", m.ID, m)
		}
		if !strings.Contains(m.File.URL, strings.TrimPrefix(m.Source, "huggingface.co/")) {
			t.Errorf("%s is shown as coming from %s, and comes from %s", m.ID, m.Source, m.File.URL)
		}
	}
	if tiers != "small middle large " || total != 1280835840+3349516256+5154941280 {
		t.Errorf("tiers %q, %d bytes", tiers, total)
	}
	for _, p := range c.Programs {
		if !strings.HasPrefix(p.File.URL, "https://github.com/ggml-org/llama.cpp/releases/download/"+p.Build+"/") || len(p.File.SHA256) != 64 || p.Licence != "MIT" {
			t.Errorf("%s/%s: %+v", p.OS, p.Arch, p)
		}
	}
	if p := c.program(); runtime.GOOS == "windows" && runtime.GOARCH == "amd64" && (p == nil || p.Exe != "llama-server.exe" || p.File.Size != 27446602) {
		t.Errorf("this computer's program: %+v", p)
	}
}
