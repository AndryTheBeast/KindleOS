package main

// The local AI: a model that runs on this computer's own processor, for the
// Kindle. No account, no subscription, no server: kosbridge fetches a program
// (llama.cpp's llama-server) and a model file once, after a click that showed
// their names, where they come from and how big they are, and from then on
// nothing of it leaves this computer. The program listens on 127.0.0.1 alone;
// the Kindle reaches it only through kosbridge, with its pairing token.
//
// For the Kindle (the token):
//
//	GET  /ai                    is there one, which, how fast
//	POST /ai/ask {system, messages, max, temperature, schema} → {id}
//	GET  /ai/ask?id=&from=      {text (from letter `from` on), length, done, error, state, ahead}
//	POST /ai/ask/stop {id}
//
// For kosbridge's own window (this computer only):
//
//	GET  /admin/ai              everything the window shows
//	POST /admin/ai {do, id}     fetch, pause, use, remove, on, off, start, stop, try
//
// The files lie in $KOSBRIDGE_AI, or in <data>/ai:
//
//	ai.json                what is used
//	runtime/<build>/       the program, unpacked
//	models/<file>          a model, whole and checked (<file>.ok holds its checksum)
//	*.part                 a file on its way: fetching goes on from there

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

func aiDir() string {
	if d := os.Getenv("KOSBRIDGE_AI"); d != "" {
		if abs, err := filepath.Abs(expandHome(d)); err == nil {
			return abs
		}
		return d
	}
	return filepath.Join(dataDir(), "ai")
}

// ------------------------------------------------------------ the catalogue

// aiFile is one file to fetch, pinned: its size and checksum are part of this
// program, so what arrives is what was looked at.
type aiFile struct {
	Name   string `json:"name"`
	URL    string `json:"url"`
	Size   int64  `json:"size"`
	SHA256 string `json:"sha256"`
}

type aiModel struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	Tier    string `json:"tier"` // small, middle, large
	By      string `json:"by"`
	Licence string `json:"licence"`
	Source  string `json:"source"` // its page, as shown
	For     string `json:"for"`
	Needs   int64  `json:"needs"` // memory, bytes
	File    aiFile `json:"file"`
}

type aiProgram struct {
	OS      string `json:"os"`
	Arch    string `json:"arch"`
	Name    string `json:"name"`
	Build   string `json:"build"`
	Licence string `json:"licence"`
	Source  string `json:"source"`
	Exe     string `json:"exe"` // the program's file inside
	File    aiFile `json:"file"`
}

type aiCatalog struct {
	Programs []aiProgram `json:"programs"`
	Models   []aiModel   `json:"models"`
}

const gb = int64(1) << 30 // of memory; files are counted in thousands, as where they come from does

// aiBuiltin: read from GitHub's and Hugging Face's own listings on 26 Dec 2026.
func aiBuiltin() aiCatalog {
	const rel = "https://github.com/ggml-org/llama.cpp/releases/download/b13368/"
	const hf = "https://huggingface.co/"
	prog := func(goos, arch, file, exe string, size int64, sum string) aiProgram {
		return aiProgram{OS: goos, Arch: arch, Name: "llama.cpp", Build: "b13368", Licence: "MIT", Source: "github.com/ggml-org/llama.cpp",
			Exe: exe, File: aiFile{Name: file, URL: rel + file, Size: size, SHA256: sum}}
	}
	return aiCatalog{
		Programs: []aiProgram{
			prog("windows", "amd64", "llama-b13368-bin-win-cpu-x64.zip", "llama-server.exe", 27446602, "6ddc1b22f4d41c191097cb1474e6ccc64d76f006c2b178cb04c61e64cddc103f"),
			prog("darwin", "arm64", "llama-b13368-bin-macos-arm64.tar.gz", "llama-server", 17629551, "615d610946ca893197d29d6fe4fced29db4a65aafc06c6883617902cdf8b066c"),
			prog("linux", "amd64", "llama-b13368-bin-ubuntu-x64.tar.gz", "llama-server", 24501903, "20bc773e5520fd593df1cd7f51d9845f4b7e565296fbda940db739727358ba83"),
		},
		Models: []aiModel{
			{ID: "qwen3.5-2b", Name: "Qwen3.5 2B", Tier: "small", By: "Alibaba", Licence: "Apache-2.0", Source: "huggingface.co/unsloth/Qwen3.5-2B-GGUF",
				For: "Quick, short answers. For a computer with little memory.", Needs: 3 * gb,
				File: aiFile{Name: "Qwen3.5-2B-Q4_K_M.gguf", URL: hf + "unsloth/Qwen3.5-2B-GGUF/resolve/main/Qwen3.5-2B-Q4_K_M.gguf", Size: 1280835840,
					SHA256: "aaf42c8b7c3cab2bf3d69c355048d4a0ee9973d48f16c731c0520ee914699223"}},
			{ID: "gemma-4-e2b", Name: "Gemma 4 E2B", Tier: "middle", By: "Google", Licence: "Apache-2.0", Source: "huggingface.co/google/gemma-4-E2B-it-qat-q4_0-gguf",
				For: "Chat, translating and summing up, at a good pace.", Needs: 5 * gb,
				File: aiFile{Name: "gemma-4-E2B_q4_0-it.gguf", URL: hf + "google/gemma-4-E2B-it-qat-q4_0-gguf/resolve/main/gemma-4-E2B_q4_0-it.gguf", Size: 3349516256,
					SHA256: "fa401b55b07ee70a54c6dae3903c783a6e65064312529ea57175cb5f8dec6634"}},
			{ID: "gemma-4-e4b", Name: "Gemma 4 E4B", Tier: "large", By: "Google", Licence: "Apache-2.0", Source: "huggingface.co/google/gemma-4-E4B-it-qat-q4_0-gguf",
				For: "The best answers, and the best Portuguese. Slower.", Needs: 8 * gb,
				File: aiFile{Name: "gemma-4-E4B_q4_0-it.gguf", URL: hf + "google/gemma-4-E4B-it-qat-q4_0-gguf/resolve/main/gemma-4-E4B_q4_0-it.gguf", Size: 5154941280,
					SHA256: "676c35070db6dbe52f93e9c864ee0fba4eddea94b9c875d9cb10daff453fbaee"}},
		},
	}
}

// aiCatalogNow is the built-in one, or the file $KOSBRIDGE_AI_CATALOG names
// once it is there (tests and trials: stand-in files from a server on this
// computer; they also set $KOSBRIDGE_AI_LOCAL, with which nothing at all is
// fetched from anywhere else, see aiFetchURL).
func aiCatalogNow() aiCatalog {
	if p := os.Getenv("KOSBRIDGE_AI_CATALOG"); p != "" {
		var c aiCatalog
		if b, err := os.ReadFile(p); err == nil && json.Unmarshal(b, &c) == nil {
			return c
		}
	}
	return aiBuiltin()
}

func (c aiCatalog) program() *aiProgram {
	for i := range c.Programs {
		if c.Programs[i].OS == runtime.GOOS && c.Programs[i].Arch == runtime.GOARCH {
			return &c.Programs[i]
		}
	}
	return nil
}

func (c aiCatalog) model(id string) *aiModel {
	for i := range c.Models {
		if c.Models[i].ID == id {
			return &c.Models[i]
		}
	}
	return nil
}

// ------------------------------------------------------------ what is kept

// aiChoice is ai.json.
type aiChoice struct {
	Use  string `json:"use"`  // "own:<model id>", or "ollama:<name>", "lmstudio:<name>", "server:<name>"
	Off  bool   `json:"off"`  // not offered to the Kindle
	Idle int    `json:"idle"` // minutes until its program is stopped again (0: five)
}

func aiChoicePath() string { return filepath.Join(aiDir(), "ai.json") }

func aiLoadChoice() aiChoice {
	var c aiChoice
	if b, err := os.ReadFile(aiChoicePath()); err == nil {
		_ = json.Unmarshal(b, &c)
	}
	return c
}

func (c aiChoice) save() error {
	if err := os.MkdirAll(aiDir(), 0o700); err != nil {
		return err
	}
	return writeJSONFile(aiChoicePath(), c, 0o600)
}

func aiModelPath(m *aiModel) string { return filepath.Join(aiDir(), "models", m.File.Name) }
func aiProgramDir(p *aiProgram) string {
	return filepath.Join(aiDir(), "runtime", p.Build)
}
func aiProgramZip(p *aiProgram) string { return filepath.Join(aiDir(), "runtime", p.File.Name) }

// aiFindExe looks for the program's file in its folder (archives differ in
// how deep they put it).
func aiFindExe(p *aiProgram) string {
	var found string
	_ = filepath.WalkDir(aiProgramDir(p), func(path string, d os.DirEntry, err error) error {
		if err == nil && !d.IsDir() && strings.EqualFold(d.Name(), p.Exe) && found == "" {
			found = path
		}
		return nil
	})
	return found
}

// aiHave: the file is there, whole. checked: its checksum was seen to be right.
func aiHave(path string, f aiFile) (have, checked bool) {
	st, err := os.Stat(path)
	if err != nil || st.Size() != f.Size {
		return false, false
	}
	b, err := os.ReadFile(path + ".ok")
	return true, err == nil && strings.TrimSpace(string(b)) == f.SHA256
}

// ------------------------------------------------------------ the hub

type aiHub struct {
	mu sync.Mutex

	fetches map[string]*aiFetch // by model id ("program" for the program alone)
	checks  map[string]string   // a file found, being checked or found damaged: "checking", "damaged"

	eng aiEngine

	queue   []*aiJob
	jobs    map[string]*aiJob
	seq     int
	working bool
	last    aiSpeed // the last answer's pace

	found   []aiFound
	foundAt time.Time

	tryID  string // the window's "Try it"
	closed bool
}

type aiSpeed struct {
	Model string  `json:"model"`
	Words float64 `json:"words"` // a second
	First float64 `json:"first"` // seconds until the first word
	Load  float64 `json:"load"`  // seconds the model took to load (0: it was loaded)
	Mem   int64   `json:"mem"`   // the program's memory, bytes
	At    int64   `json:"at"`
}

func newAIHub() *aiHub {
	h := &aiHub{fetches: map[string]*aiFetch{}, checks: map[string]string{}, jobs: map[string]*aiJob{}}
	go h.idler()
	return h
}

// close: the bridge ends. The program is stopped; what was being fetched goes
// on next time from where it is.
func (h *aiHub) close() {
	h.mu.Lock()
	h.closed = true
	h.mu.Unlock()
	h.quiet("the bridge ends")
}

// quiet: nothing is fetched, asked or running when it returns.
func (h *aiHub) quiet(why string) {
	h.mu.Lock()
	fs := make([]*aiFetch, 0, len(h.fetches))
	for _, f := range h.fetches {
		fs = append(fs, f)
	}
	jobs := append([]*aiJob(nil), h.queue...)
	h.mu.Unlock()
	for _, f := range fs {
		f.halt()
	}
	for _, j := range jobs {
		j.halt()
	}
	for _, f := range fs {
		f.wait()
	}
	h.eng.stop(why)
}

// ------------------------------------------------------------ others on this computer

// aiFound is a model somebody else's program already serves on this computer.
type aiFound struct {
	Kind  string `json:"kind"` // ollama, lmstudio, server
	Name  string `json:"name"` // the program's
	Model string `json:"model"`
	Base  string `json:"-"`
}

var aiProbes = []struct{ kind, name, base, list string }{
	{"ollama", "Ollama", "http://127.0.0.1:11434", "/api/tags"},
	{"lmstudio", "LM Studio", "http://127.0.0.1:1234", "/v1/models"},
	{"server", "llama.cpp", "http://127.0.0.1:9931", "/v1/models"},
	{"server", "llama.cpp", "http://127.0.0.1:8080", "/v1/models"},
}

// look asks the usual ports on this computer (and only this computer) who is
// there; at most every ten seconds.
func (h *aiHub) look() []aiFound {
	h.mu.Lock()
	if time.Since(h.foundAt) < 10*time.Second {
		f := h.found
		h.mu.Unlock()
		return f
	}
	h.foundAt = time.Now()
	own := h.eng.port
	h.mu.Unlock()
	var out []aiFound
	c := &http.Client{Timeout: 400 * time.Millisecond, Transport: aiTransport}
	for _, p := range aiProbes {
		if own != 0 && strings.HasSuffix(p.base, ":"+strconv.Itoa(own)) {
			continue
		}
		resp, err := c.Get(p.base + p.list)
		if err != nil {
			continue
		}
		var d struct {
			Models []struct{ Name string } `json:"models"`
			Data   []struct{ ID string }   `json:"data"`
		}
		err = json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&d)
		resp.Body.Close()
		if err != nil || resp.StatusCode != 200 {
			continue
		}
		for _, m := range d.Models {
			out = append(out, aiFound{Kind: p.kind, Name: p.name, Model: m.Name, Base: p.base})
		}
		for _, m := range d.Data {
			out = append(out, aiFound{Kind: p.kind, Name: p.name, Model: m.ID, Base: p.base})
		}
	}
	h.mu.Lock()
	h.found = out
	h.mu.Unlock()
	return out
}

// ------------------------------------------------------------ every connection is counted

// aiDials counts the connections this part of kosbridge tries, by where they
// go: "here" (this computer) and "out" (anywhere else). Fetching is the only
// thing that may go out, and only after a click; a test holds the rest to none.
var aiDials struct {
	here, out atomic.Int64
	mu        sync.Mutex
	outTo     []string
}

func aiDial(ctx context.Context, network, addr string) (net.Conn, error) {
	host, _, _ := net.SplitHostPort(addr)
	if ip := net.ParseIP(host); ip != nil && ip.IsLoopback() {
		aiDials.here.Add(1)
	} else {
		aiDials.out.Add(1)
		aiDials.mu.Lock()
		if len(aiDials.outTo) < 50 {
			aiDials.outTo = append(aiDials.outTo, addr)
		}
		aiDials.mu.Unlock()
	}
	return (&net.Dialer{Timeout: 20 * time.Second, KeepAlive: 30 * time.Second}).DialContext(ctx, network, addr)
}

// aiTransport is the only way this part of kosbridge connects to anything.
// No proxy: what is asked on this computer stays on this computer.
var aiTransport = &http.Transport{DialContext: aiDial, Proxy: nil, MaxIdleConns: 4, IdleConnTimeout: 30 * time.Second, ResponseHeaderTimeout: 10 * time.Minute}

// ------------------------------------------------------------ the program that runs the model

type aiEngine struct {
	life    sync.Mutex // one start at a time: a second asker waits for the first one's
	mu      sync.Mutex
	cmd     *exec.Cmd
	port    int
	model   string // the model's id
	state   string // "", "starting", "ready"
	err     string
	used    time.Time
	started time.Time
	load    float64 // seconds the last start took
	done    chan struct{}
	out     *limitedBuffer
}

func aiThreads() int {
	n := runtime.NumCPU() / 2 // the cores, not their twins: the twins make it slower
	if runtime.NumCPU() <= 2 {
		n = runtime.NumCPU()
	}
	return max(1, min(n, 8))
}

// aiArgs: on this computer only, nothing fetched by itself, no page of its own.
func aiArgs(model string, port int, plain bool) []string {
	a := []string{"-m", model, "--host", "127.0.0.1", "--port", strconv.Itoa(port), "--ctx-size", "8192", "--threads", strconv.Itoa(aiThreads()), "--parallel", "1"}
	if !plain {
		a = append(a, "--offline", "--no-webui")
	}
	return a
}

func aiFreePort() (int, error) {
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return 0, err
	}
	defer ln.Close()
	return ln.Addr().(*net.TCPAddr).Port, nil
}

func aiPidPath() string { return filepath.Join(aiDir(), "engine.pid") }

// ensure starts the program with this model unless it runs already, and waits
// until it answers. told is called once if it has to be started.
func (e *aiEngine) ensure(ctx context.Context, exe string, m *aiModel, told func()) (string, error) {
	e.life.Lock()
	defer e.life.Unlock()
	e.mu.Lock()
	if e.state == "ready" && e.model == m.ID && e.cmd != nil {
		e.used = time.Now()
		base := "http://127.0.0.1:" + strconv.Itoa(e.port)
		e.mu.Unlock()
		return base, nil
	}
	e.mu.Unlock()
	e.stop("another model")
	if told != nil {
		told()
	}
	var err error
	for _, plain := range []bool{false, true} {
		var base string
		if base, err = e.start(ctx, exe, m, plain); err == nil {
			return base, nil
		}
		// an older or newer program may not know one of the two switches
		if !strings.Contains(err.Error(), "unknown") && !strings.Contains(err.Error(), "invalid argument") {
			break
		}
	}
	return "", err
}

func (e *aiEngine) start(ctx context.Context, exe string, m *aiModel, plain bool) (string, error) {
	port, err := aiFreePort()
	if err != nil {
		return "", err
	}
	aiKillStale()
	cmd := exec.Command(exe, aiArgs(aiModelPath(m), port, plain)...)
	cmd.Dir = filepath.Dir(exe)
	hideChild(cmd, "")
	cmd.Env = aiChildEnv()
	said := &limitedBuffer{}
	cmd.Stdout, cmd.Stderr = said, said
	e.mu.Lock()
	e.out = said
	if err := cmd.Start(); err != nil {
		e.mu.Unlock()
		return "", errors.New("the program couldn't be started: " + err.Error())
	}
	aiTie(cmd) // it ends with kosbridge, however kosbridge ends
	done := make(chan struct{})
	e.cmd, e.port, e.model, e.state, e.err, e.started, e.done = cmd, port, m.ID, "starting", "", time.Now(), done
	e.mu.Unlock()
	_ = os.WriteFile(aiPidPath(), []byte(strconv.Itoa(cmd.Process.Pid)), 0o600)
	go func() {
		_ = cmd.Wait()
		// its number goes before it is said to be over, and only its own: the next program, started
		// at that word, has written its number into the same file
		if b, err := os.ReadFile(aiPidPath()); err == nil && string(b) == strconv.Itoa(cmd.Process.Pid) {
			_ = os.Remove(aiPidPath())
		}
		close(done)
		e.mu.Lock()
		if e.cmd == cmd {
			if e.state != "" {
				e.err = "the program ended by itself"
			}
			e.cmd, e.state, e.port = nil, "", 0
		}
		e.mu.Unlock()
	}()
	base := "http://127.0.0.1:" + strconv.Itoa(port)
	c := &http.Client{Timeout: 2 * time.Second, Transport: aiTransport}
	for end := time.Now().Add(aiLoadTime); ; {
		select {
		case <-ctx.Done():
			e.stop("stopped while it loaded")
			return "", ctx.Err()
		case <-done:
			e.mu.Lock()
			ours := e.cmd == nil && e.state == "" && e.err == ""
			e.mu.Unlock()
			if ours {
				return "", errors.New("stopped")
			}
			tail := clip(oneLine(lastLines(said.String(), 3)), 300)
			if tail == "" {
				tail = "it said nothing"
			}
			return "", errors.New("the program ended while it loaded the model: " + tail)
		case <-time.After(200 * time.Millisecond):
		}
		if resp, err := c.Get(base + "/health"); err == nil {
			_, _ = io.Copy(io.Discard, resp.Body)
			resp.Body.Close()
			if resp.StatusCode == 200 {
				break
			}
		}
		if time.Now().After(end) {
			e.stop("it took too long to load")
			return "", errors.New("the model didn't load within " + spanWords(aiLoadTime))
		}
	}
	e.mu.Lock()
	e.state, e.used, e.load = "ready", time.Now(), time.Since(e.started).Seconds()
	e.mu.Unlock()
	log.Printf("ai: %s ready on 127.0.0.1:%d after %.1f s", m.ID, port, time.Since(e.started).Seconds())
	return base, nil
}

var aiLoadTime = 4 * time.Minute

func spanWords(d time.Duration) string {
	if d < 2*time.Minute {
		return strconv.Itoa(int(d.Seconds())) + " seconds"
	}
	return strconv.Itoa(int(d.Minutes())) + " minutes"
}

func lastLines(s string, n int) string {
	lines := strings.Split(strings.TrimSpace(s), "\n")
	if len(lines) > n {
		lines = lines[len(lines)-n:]
	}
	return strings.Join(lines, " ")
}

func (e *aiEngine) stop(why string) {
	e.mu.Lock()
	cmd, done := e.cmd, e.done
	if cmd != nil {
		log.Printf("ai: stopping the program (%s)", why)
	}
	e.cmd, e.state, e.port = nil, "", 0
	e.mu.Unlock()
	if cmd == nil {
		return
	}
	killTree(cmd)
	select {
	case <-done:
	case <-time.After(5 * time.Second):
	}
}

func (e *aiEngine) pid() int {
	e.mu.Lock()
	defer e.mu.Unlock()
	if e.cmd == nil || e.cmd.Process == nil {
		return 0
	}
	return e.cmd.Process.Pid
}

// aiKillStale ends a program an earlier kosbridge left behind (it was killed
// before it could stop it): only a process that still runs our own program.
func aiKillStale() {
	b, err := os.ReadFile(aiPidPath())
	if err != nil {
		return
	}
	_ = os.Remove(aiPidPath())
	pid, _ := strconv.Atoi(strings.TrimSpace(string(b)))
	if pid <= 0 || !strings.HasPrefix(strings.ToLower(procPath(pid)), strings.ToLower(filepath.Join(aiDir(), "runtime"))) {
		return
	}
	if p, err := os.FindProcess(pid); err == nil {
		log.Printf("ai: ending the program an earlier kosbridge left (pid %d)", pid)
		_ = p.Kill()
	}
}

// aiChildEnv: the program gets nothing that could lead it anywhere: no proxy
// of the person's, no token, and any try through a proxy ends at nobody.
func aiChildEnv() []string {
	var env []string
	for _, kv := range os.Environ() {
		k := strings.ToUpper(strings.SplitN(kv, "=", 2)[0])
		if strings.Contains(k, "PROXY") || strings.HasPrefix(k, "HF_") || strings.HasPrefix(k, "HUGGING") || strings.Contains(k, "TOKEN") || strings.HasPrefix(k, "KOSBRIDGE") || strings.HasPrefix(k, "LLAMA_") {
			continue
		}
		env = append(env, kv)
	}
	trap := os.Getenv("KOSBRIDGE_AI_TRAP") // a test's listener that counts who comes
	if trap == "" {
		trap = "http://127.0.0.1:9" // nobody listens there
	}
	return append(env, "HTTP_PROXY="+trap, "HTTPS_PROXY="+trap, "ALL_PROXY="+trap, "http_proxy="+trap, "https_proxy="+trap, "all_proxy="+trap,
		"NO_PROXY=", "HF_HUB_OFFLINE=1", "LLAMA_OFFLINE=1")
}

// idler stops the program when nobody has asked for a while: its memory is
// the computer's again.
func (h *aiHub) idler() {
	for {
		time.Sleep(aiIdleLook)
		h.mu.Lock()
		closed, busy := h.closed, h.working || len(h.queue) > 0
		h.mu.Unlock()
		if closed {
			return
		}
		idle := time.Duration(aiLoadChoice().Idle) * time.Minute
		if idle <= 0 {
			idle = aiIdle
		}
		h.eng.mu.Lock()
		due := h.eng.state == "ready" && !busy && time.Since(h.eng.used) > idle
		h.eng.mu.Unlock()
		if due {
			h.eng.stop("nobody asked for a while")
		}
	}
}

var (
	aiIdle     = 5 * time.Minute
	aiIdleLook = 15 * time.Second
)

// ------------------------------------------------------------ questions

type aiMsg struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

type aiReq struct {
	System      string          `json:"system"`
	Messages    []aiMsg         `json:"messages"`
	Text        string          `json:"text"` // one question, instead of messages
	Max         int             `json:"max"`  // words of the answer, about (tokens)
	Temperature *float64        `json:"temperature"`
	Schema      json.RawMessage `json:"schema"` // the answer must be JSON of this shape
}

const (
	aiWaiting = 6 // questions that may wait
	aiAskText = 60000
	aiReply   = 200000
	aiTime    = 10 * time.Minute
)

type aiJob struct {
	id     string
	req    aiReq
	mu     sync.Mutex
	text   strings.Builder
	state  string // waiting, loading, answering
	err    string
	done   bool
	stop   bool
	cancel context.CancelFunc
	at     time.Time
	asked  time.Time
	first  time.Duration
	end    time.Duration
}

func (j *aiJob) halt() {
	j.mu.Lock()
	j.stop = true
	c := j.cancel
	j.mu.Unlock()
	if c != nil {
		c()
	}
}

var errAIFull = errors.New("busy: too many questions are waiting")

// aiReady: which model answers, and the program to run it ("" for another
// program's). An error says in plain words what is missing.
func (h *aiHub) ready() (m *aiModel, exe string, other *aiFound, err error) {
	ch := aiLoadChoice()
	if ch.Off {
		return nil, "", nil, errors.New("the local AI is switched off in kosbridge on the computer")
	}
	kind, name, _ := strings.Cut(ch.Use, ":")
	if kind == "" || name == "" {
		return nil, "", nil, errors.New("the local AI isn't set up yet: open kosbridge on the computer")
	}
	cat := aiCatalogNow()
	if kind == "own" {
		m = cat.model(name)
		p := cat.program()
		if m == nil || p == nil {
			return nil, "", nil, errors.New("the local AI isn't set up yet: open kosbridge on the computer")
		}
		if have, _ := aiHave(aiModelPath(m), m.File); !have {
			return nil, "", nil, errors.New("the model's file is missing: open kosbridge on the computer")
		}
		if exe = aiFindExe(p); exe == "" {
			return nil, "", nil, errors.New("the program that runs the model is missing: open kosbridge on the computer")
		}
		return m, exe, nil, nil
	}
	for _, f := range h.look() {
		if f.Kind == kind && f.Model == name {
			f := f
			return nil, "", &f, nil
		}
	}
	return nil, "", nil, fmt.Errorf("%s isn't running on the computer", map[string]string{"ollama": "Ollama", "lmstudio": "LM Studio", "server": "The model's program"}[kind])
}

func (h *aiHub) ask(req aiReq) (*aiJob, error) {
	if _, _, _, err := h.ready(); err != nil {
		return nil, err
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.closed {
		return nil, errors.New("kosbridge is closing")
	}
	for id, j := range h.jobs {
		j.mu.Lock()
		if j.done && time.Since(j.at) > 10*time.Minute {
			delete(h.jobs, id)
		}
		j.mu.Unlock()
	}
	if len(h.queue) >= aiWaiting {
		return nil, errAIFull
	}
	h.seq++
	j := &aiJob{id: strconv.Itoa(h.seq) + "-" + randomToken(6), req: req, state: "waiting", asked: time.Now(), at: time.Now()}
	h.jobs[j.id] = j
	h.queue = append(h.queue, j)
	if !h.working {
		h.working = true
		go h.work()
	}
	return j, nil
}

// work answers the questions one after another: one processor, one answer.
func (h *aiHub) work() {
	for {
		h.mu.Lock()
		if len(h.queue) == 0 {
			h.working = false
			h.mu.Unlock()
			return
		}
		j := h.queue[0]
		h.mu.Unlock()
		h.answer(j)
		h.mu.Lock()
		if len(h.queue) > 0 && h.queue[0] == j {
			h.queue = h.queue[1:]
		}
		h.mu.Unlock()
	}
}

func (h *aiHub) ahead(j *aiJob) int {
	h.mu.Lock()
	defer h.mu.Unlock()
	for i, q := range h.queue {
		if q == j {
			return i
		}
	}
	return 0
}

func (h *aiHub) answer(j *aiJob) {
	ctx, cancel := context.WithTimeout(context.Background(), aiTime)
	defer cancel()
	j.mu.Lock()
	if j.stop {
		j.err, j.done, j.at = "stopped", true, time.Now()
		j.mu.Unlock()
		return
	}
	j.cancel = cancel
	j.mu.Unlock()
	from := time.Now()
	model, load, err := h.run(ctx, j)
	// Never the hub's lock while a question's is held: the window takes them the other way round
	// (view), and each waited for the other for good, when it looked in the moment an answer ended
	// (29 Dec 2026). So what is kept of the pace comes first, and then the question is done.
	j.mu.Lock()
	failed := ""
	switch {
	case j.stop:
		failed = "stopped"
	case errors.Is(ctx.Err(), context.DeadlineExceeded):
		failed = "no end within " + spanWords(aiTime)
	case err != nil:
		failed = clip(oneLine(err.Error()), 400)
	case strings.TrimSpace(j.text.String()) == "":
		failed = "no answer"
	}
	end, first, words := time.Since(from), j.first, len(strings.Fields(j.text.String()))
	j.mu.Unlock()
	if failed == "" && words > 0 {
		sp := aiSpeed{Model: model, First: first.Seconds(), Load: load, At: nowMs()}
		if pid := h.eng.pid(); pid != 0 {
			sp.Mem, _ = procMemory(pid)
		}
		h.mu.Lock()
		// the pace of an answer long enough to tell; a one-word answer keeps the pace known before
		if secs := (end - first).Seconds(); secs > 0.01 && words >= 4 {
			sp.Words = float64(words-1) / secs
		} else if h.last.Model == model {
			sp.Words = h.last.Words
		}
		h.last = sp
		h.mu.Unlock()
	}
	j.mu.Lock()
	j.err, j.done, j.cancel, j.at, j.end = failed, true, nil, time.Now(), end
	j.mu.Unlock()
	log.Printf("ai %s: %d words in %.1f s (first after %.1f s), err %q", j.id, words, end.Seconds(), first.Seconds(), clip(failed, 120)) // (never what was asked)
}

// run sends the question to the model and takes the answer as it is written.
func (h *aiHub) run(ctx context.Context, j *aiJob) (model string, load float64, err error) {
	m, exe, other, err := h.ready()
	if err != nil {
		return "", 0, err
	}
	base, name := "", ""
	if other != nil {
		base, name, model = other.Base, other.Model, other.Model
	} else {
		model = m.Name
		loaded := false
		base, err = h.eng.ensure(ctx, exe, m, func() {
			loaded = true
			j.mu.Lock()
			j.state = "loading"
			j.mu.Unlock()
		})
		if err != nil {
			return model, 0, err
		}
		if loaded {
			h.eng.mu.Lock()
			load = h.eng.load
			h.eng.mu.Unlock()
		}
	}
	j.mu.Lock()
	j.state = "answering"
	j.mu.Unlock()
	msgs := []aiMsg{}
	if s := strings.TrimSpace(j.req.System); s != "" {
		msgs = append(msgs, aiMsg{Role: "system", Content: s})
	}
	msgs = append(msgs, j.req.Messages...)
	if t := strings.TrimSpace(j.req.Text); t != "" {
		msgs = append(msgs, aiMsg{Role: "user", Content: t})
	}
	body := map[string]any{"messages": msgs, "stream": true, "max_tokens": j.req.Max, "cache_prompt": true,
		"chat_template_kwargs": map[string]any{"enable_thinking": false}}
	if name != "" {
		body["model"] = name
	}
	if j.req.Temperature != nil {
		body["temperature"] = *j.req.Temperature
	}
	if len(j.req.Schema) > 0 && string(j.req.Schema) != "null" {
		body["response_format"] = map[string]any{"type": "json_schema", "json_schema": map[string]any{"name": "answer", "strict": true, "schema": j.req.Schema}}
	}
	b, _ := json.Marshal(body)
	asked := time.Now()
	req, _ := http.NewRequestWithContext(ctx, "POST", base+"/v1/chat/completions", bytes.NewReader(b))
	req.Header.Set("Content-Type", "application/json")
	resp, err := (&http.Client{Transport: aiTransport}).Do(req)
	if err != nil {
		return model, load, errors.New("the model's program didn't answer: " + err.Error())
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		eb, _ := io.ReadAll(io.LimitReader(resp.Body, 4000))
		var e struct {
			Error struct{ Message string } `json:"error"`
		}
		msg := strings.TrimSpace(string(eb))
		if json.Unmarshal(eb, &e) == nil && e.Error.Message != "" {
			msg = e.Error.Message
		}
		return model, load, fmt.Errorf("the model's program said %d: %s", resp.StatusCode, clip(oneLine(msg), 300))
	}
	think := &thinkCut{}
	sc := bufio.NewScanner(resp.Body)
	sc.Buffer(make([]byte, 64*1024), 4*1024*1024)
	for sc.Scan() {
		line := strings.TrimSpace(sc.Text())
		if !strings.HasPrefix(line, "data:") {
			continue
		}
		data := strings.TrimSpace(line[5:])
		if data == "[DONE]" {
			break
		}
		var ev struct {
			Choices []struct {
				Delta struct{ Content string } `json:"delta"`
			} `json:"choices"`
			Error *struct{ Message string } `json:"error"`
		}
		if json.Unmarshal([]byte(data), &ev) != nil {
			continue
		}
		if ev.Error != nil {
			return model, load, errors.New(ev.Error.Message)
		}
		for _, c := range ev.Choices {
			s := think.take(c.Delta.Content)
			if s == "" {
				continue
			}
			j.mu.Lock()
			if j.text.Len() == 0 {
				s = strings.TrimLeft(s, " \n\r\t")
				if s != "" {
					j.first = time.Since(asked)
				}
			}
			if j.text.Len()+len(s) <= aiReply {
				j.text.WriteString(s)
			}
			j.mu.Unlock()
		}
		h.eng.mu.Lock()
		h.eng.used = time.Now()
		h.eng.mu.Unlock()
	}
	if err := sc.Err(); err != nil && ctx.Err() == nil {
		return model, load, errors.New("the answer broke off: " + err.Error())
	}
	if s := think.rest(); s != "" { // an answer as short as the start of a mark
		j.mu.Lock()
		j.text.WriteString(s)
		j.mu.Unlock()
	}
	return model, load, nil
}

// thinkCut drops what a model writes between <think> and </think> before its
// answer, however the pieces fall (thinking is asked to be off; some models
// write an empty pair anyway).
type thinkCut struct {
	buf    string
	inside bool
	cut    bool // something was dropped: the answer begins after the blank lines that follow it
	past   bool // the answer has begun: nothing is looked for any more
}

func (t *thinkCut) take(s string) string {
	if t.past {
		return s
	}
	t.buf += s
	for {
		if t.inside {
			i := strings.Index(t.buf, "</think>")
			if i < 0 {
				if len(t.buf) > 8 { // keep only what could be the start of the end mark
					t.buf = t.buf[len(t.buf)-8:]
				}
				return ""
			}
			t.buf, t.inside, t.cut = t.buf[i+len("</think>"):], false, true
			continue
		}
		trim := strings.TrimLeft(t.buf, " \n\r\t")
		if strings.HasPrefix(trim, "<think>") {
			t.buf, t.inside = trim[len("<think>"):], true
			continue
		}
		if trim == "" || strings.HasPrefix("<think>", trim) {
			return "" // it may still become the mark
		}
		t.past = true
		out := t.buf
		if t.cut {
			out = trim
		}
		t.buf = ""
		return out
	}
}

// rest: what was held back because it could still have become the mark.
func (t *thinkCut) rest() string {
	if t.past || t.inside {
		return ""
	}
	t.past = true
	return strings.TrimSpace(t.buf)
}

// ------------------------------------------------------------ for the Kindle

func (s *server) aiHub() *aiHub {
	s.aiOnce.Do(func() { s.ai = newAIHub() })
	return s.ai
}

// aiInfo: is there a local AI, and which.
func (s *server) aiInfo(w http.ResponseWriter, r *http.Request) {
	h := s.aiHub()
	m, _, other, err := h.ready()
	// chosen: a model was picked here, though it may be off or missing just
	// now. The Kindle then says so in place of asking somebody else unasked.
	out := map[string]any{"ready": err == nil, "state": "asleep", "waiting": 0, "chosen": aiLoadChoice().Use != ""}
	if err != nil {
		out["why"] = err.Error()
	} else if other != nil {
		out["model"], out["by"], out["state"] = other.Model, other.Name, "ready"
	} else {
		out["model"], out["by"] = m.Name, "kosbridge"
		h.eng.mu.Lock()
		if h.eng.state != "" && h.eng.model == m.ID {
			out["state"] = h.eng.state
		}
		h.eng.mu.Unlock()
	}
	h.mu.Lock()
	out["waiting"] = len(h.queue)
	if h.last.At != 0 {
		out["speed"] = h.last
	}
	h.mu.Unlock()
	writeJSON(w, 200, out)
}

func (s *server) aiAsk(w http.ResponseWriter, r *http.Request) {
	var req aiReq
	if !readJSON(w, r, &req) {
		return
	}
	n := len(req.System) + len(req.Text)
	for _, m := range req.Messages {
		n += len(m.Content)
		if m.Role != "user" && m.Role != "assistant" && m.Role != "system" {
			fail(w, http.StatusBadRequest, "a message is from user, assistant or system")
			return
		}
	}
	if strings.TrimSpace(req.Text) == "" && len(req.Messages) == 0 || n > aiAskText {
		fail(w, http.StatusBadRequest, "nothing to ask, or too much")
		return
	}
	if req.Max <= 0 || req.Max > 2048 {
		req.Max = 600
	}
	j, err := s.aiHub().ask(req)
	if err != nil {
		code := http.StatusConflict
		if errors.Is(err, errAIFull) {
			code = http.StatusTooManyRequests
		}
		fail(w, code, err.Error())
		return
	}
	writeJSON(w, http.StatusAccepted, map[string]string{"id": j.id})
}

func (s *server) aiGet(w http.ResponseWriter, r *http.Request) {
	h := s.aiHub()
	h.mu.Lock()
	j := h.jobs[r.URL.Query().Get("id")]
	h.mu.Unlock()
	if j == nil {
		fail(w, http.StatusNotFound, "no such question")
		return
	}
	ahead := h.ahead(j)
	j.mu.Lock()
	defer j.mu.Unlock()
	t := j.text.String()
	from, _ := strconv.Atoi(r.URL.Query().Get("from"))
	if from < 0 || from > len(t) {
		from = 0
	}
	to := len(t)
	if !j.done { // never half a letter
		for i := 0; i < 4 && to > from && t[to-1]&0xc0 == 0x80; i++ {
			to--
		}
		if to > from && t[to-1] >= 0x80 {
			to--
		}
	}
	out := map[string]any{"text": t[from:to], "length": to, "done": j.done, "error": j.err, "state": j.state, "ahead": ahead}
	if j.done {
		out["state"] = "done"
		out["first"], out["secs"] = j.first.Seconds(), j.end.Seconds()
	}
	writeJSON(w, 200, out)
}

func (s *server) aiStop(w http.ResponseWriter, r *http.Request) {
	var req struct{ ID string }
	if !readJSON(w, r, &req) {
		return
	}
	h := s.aiHub()
	h.mu.Lock()
	j := h.jobs[req.ID]
	h.mu.Unlock()
	if j != nil {
		j.halt()
	}
	writeJSON(w, 200, map[string]bool{"ok": true})
}

// ------------------------------------------------------------ for the window

type aiRow struct {
	aiModel
	State     string  `json:"state"` // "", fetching, paused, checking, have, damaged, failed
	Have      int64   `json:"have"`  // bytes here so far
	Rate      float64 `json:"rate"`  // bytes a second
	Error     string  `json:"error"`
	InUse     bool    `json:"inUse"`
	Fits      bool    `json:"fits"`      // this computer has the memory
	Suggested bool    `json:"suggested"` // the one we would take here
}

type aiView struct {
	Dir     string     `json:"dir"`
	Memory  int64      `json:"memory"`
	Cores   int        `json:"cores"`
	Free    int64      `json:"free"` // on the disk the files go to
	Program *aiProgRow `json:"program"`
	Models  []aiRow    `json:"models"`
	Found   []aiFound  `json:"found"`
	Use     string     `json:"use"`
	UseName string     `json:"useName"`
	Off     bool       `json:"off"`
	Ready   bool       `json:"ready"`
	Why     string     `json:"why"`
	Engine  string     `json:"engine"` // "", starting, ready
	Busy    bool       `json:"busy"`
	EngErr  string     `json:"engErr"`
	Mem     int64      `json:"mem"`  // what the program holds now
	Idle    int        `json:"idle"` // minutes without a question until it is stopped
	Last    *aiSpeed   `json:"last"`
	Try     *aiTry     `json:"try"`
}

type aiProgRow struct {
	aiProgram
	State string  `json:"state"`
	Have  int64   `json:"have"`
	Rate  float64 `json:"rate"`
	Error string  `json:"error"`
}

type aiTry struct {
	ID    string `json:"id"`
	Text  string `json:"text"`
	State string `json:"state"`
	Error string `json:"error"`
	Done  bool   `json:"done"`
}

func partSize(path string) int64 {
	if st, err := os.Stat(path + ".part"); err == nil {
		return st.Size()
	}
	return 0
}

func (h *aiHub) view() aiView {
	cat, ch := aiCatalogNow(), aiLoadChoice()
	v := aiView{Dir: aiDir(), Cores: runtime.NumCPU(), Use: ch.Use, Off: ch.Off, Models: []aiRow{}, Found: h.look()}
	if v.Found == nil {
		v.Found = []aiFound{}
	}
	v.Memory = hostMemory()
	v.Free = diskFree(aiDir()) / 1e8 * 1e8 // (steady numbers: the window draws anew only when one changes)
	if v.Idle = ch.Idle; v.Idle <= 0 {
		v.Idle = int(aiIdle.Minutes())
	}
	_, _, _, err := h.ready()
	v.Ready = err == nil
	if err != nil {
		v.Why = err.Error()
	}
	if kind, name, _ := strings.Cut(ch.Use, ":"); kind != "own" {
		v.UseName = name
	} else if m := cat.model(name); m != nil {
		v.UseName = m.Name
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	if p := cat.program(); p != nil {
		row := &aiProgRow{aiProgram: *p}
		if aiFindExe(p) != "" {
			row.State, row.Have = "have", p.File.Size
		} else {
			row.Have = partSize(aiProgramZip(p))
		}
		if f := h.fetches["program"]; f != nil {
			row.State, row.Have, row.Rate, row.Error = f.look()
		}
		v.Program = row
	}
	best := ""
	for _, m := range cat.Models {
		if m.Needs <= v.Memory/2 || best == "" {
			best = m.ID
		}
	}
	for _, m := range cat.Models {
		m := m
		row := aiRow{aiModel: m, InUse: ch.Use == "own:"+m.ID, Fits: v.Memory == 0 || m.Needs <= v.Memory*8/10, Suggested: m.ID == best}
		path := aiModelPath(&m)
		if have, checked := aiHave(path, m.File); have {
			row.State, row.Have = "have", m.File.Size
			if !checked {
				row.State = "checking"
				if h.checks[m.ID] == "damaged" {
					row.State = "damaged"
				} else if h.checks[m.ID] == "" {
					h.checks[m.ID] = "checking"
					go h.check(m)
				}
			}
		} else {
			row.Have = partSize(path)
			if row.Have > 0 {
				row.State = "paused"
			}
		}
		if f := h.fetches[m.ID]; f != nil {
			st, have, rate, e := f.look()
			if st != "have" || row.State != "have" {
				row.State, row.Have, row.Rate, row.Error = st, have, rate, e
			}
		}
		v.Models = append(v.Models, row)
	}
	h.eng.mu.Lock()
	v.Engine, v.EngErr = h.eng.state, h.eng.err
	h.eng.mu.Unlock()
	v.Busy = h.working
	if pid := h.eng.pid(); pid != 0 {
		// in steps, so that the window isn't drawn anew for every megabyte;
		// a small program's memory is never rounded away to nothing
		if raw, _ := procMemory(pid); raw > 0 {
			step := int64(1e8)
			if raw < 1e9 {
				step = 1e7
			}
			v.Mem = max(step, (raw+step/2)/step*step)
		}
	}
	if h.last.At != 0 {
		l := h.last
		v.Last = &l
	}
	if j := h.jobs[h.tryID]; j != nil {
		j.mu.Lock()
		v.Try = &aiTry{ID: j.id, Text: j.text.String(), State: j.state, Error: j.err, Done: j.done}
		j.mu.Unlock()
	}
	return v
}

// check reads a model file that was found here (not fetched by us) once, and
// notes whether it is the one we know.
func (h *aiHub) check(m aiModel) {
	path := aiModelPath(&m)
	sum, err := fileSHA256(context.Background(), path)
	h.mu.Lock()
	defer h.mu.Unlock()
	if err == nil && sum == m.File.SHA256 {
		_ = os.WriteFile(path+".ok", []byte(sum), 0o600)
		delete(h.checks, m.ID)
		return
	}
	h.checks[m.ID] = "damaged"
	log.Printf("ai: %s has the size of the file we know, but not its checksum (%v)", m.File.Name, err)
}

const aiSpare = 5e8 // room that stays free on the disk after a fetch

const aiTryText = "Say hello to the person who has just set you up, and tell them in two short sentences what you can do for them on their Kindle."

func (s *server) aiAdminGet(w http.ResponseWriter, r *http.Request) {
	if !here(w, r) {
		return
	}
	writeJSON(w, 200, s.aiHub().view())
}

func (s *server) aiAdminPost(w http.ResponseWriter, r *http.Request) {
	var req struct{ Do, ID string }
	if !here(w, r) || !readJSON(w, r, &req) {
		return
	}
	if err := s.aiHub().do(req.Do, req.ID); err != nil {
		fail(w, http.StatusConflict, err.Error())
		return
	}
	writeJSON(w, 200, map[string]bool{"ok": true})
}

func (h *aiHub) do(what, id string) error {
	cat := aiCatalogNow()
	switch what {
	case "fetch": // a model, and the program if it isn't here yet
		m, p := cat.model(id), cat.program()
		if m == nil {
			return errors.New("no such model")
		}
		if p == nil {
			return fmt.Errorf("there is no program for this kind of computer yet (%s, %s)", runtime.GOOS, runtime.GOARCH)
		}
		need := m.File.Size - partSize(aiModelPath(m))
		if aiFindExe(p) == "" {
			need += 4 * p.File.Size // the archive and what is in it
		}
		if free := diskFree(aiDir()); free > 0 && free < need+aiSpare {
			return fmt.Errorf("not enough room on the disk: %s are needed, %s are free", sizeWords(need+aiSpare), sizeWords(free))
		}
		if aiFindExe(p) == "" {
			h.fetch("program", p.File, aiProgramZip(p), func(ctx context.Context) error { return aiUnpack(aiProgramZip(p), aiProgramDir(p), p.Exe) })
		}
		h.fetch(m.ID, m.File, aiModelPath(m), func(context.Context) error {
			if c := aiLoadChoice(); c.Use == "" { // the first one is used at once
				c.Use = "own:" + m.ID
				return c.save()
			}
			return nil
		})
	case "pause":
		h.mu.Lock()
		f, p := h.fetches[id], h.fetches["program"]
		h.mu.Unlock()
		if f != nil {
			f.halt()
		}
		if p != nil {
			p.halt()
		}
	case "use":
		kind, name, _ := strings.Cut(id, ":")
		if kind == "own" {
			m := cat.model(name)
			if m == nil {
				return errors.New("no such model")
			}
			if have, _ := aiHave(aiModelPath(m), m.File); !have {
				return errors.New("that model isn't on this computer yet")
			}
		} else {
			ok := false
			for _, f := range h.look() {
				ok = ok || f.Kind == kind && f.Model == name
			}
			if !ok {
				return errors.New("that one isn't running on this computer")
			}
		}
		c := aiLoadChoice()
		if c.Use != id {
			h.eng.stop("another model was chosen")
		}
		c.Use = id
		return c.save()
	case "on", "off":
		c := aiLoadChoice()
		c.Off = what == "off"
		if c.Off {
			h.eng.stop("switched off")
		}
		return c.save()
	case "stop":
		h.mu.Lock()
		jobs := append([]*aiJob(nil), h.queue...)
		h.mu.Unlock()
		for _, j := range jobs {
			j.halt()
		}
		h.eng.stop("stopped in the window")
	case "start":
		m, exe, other, err := h.ready()
		if err != nil {
			return err
		}
		if other == nil {
			go func() { _, _ = h.eng.ensure(context.Background(), exe, m, nil) }()
		}
	case "try":
		j, err := h.ask(aiReq{Text: aiTryText, Max: 120})
		if err != nil {
			return err
		}
		h.mu.Lock()
		h.tryID = j.id
		h.mu.Unlock()
	case "remove": // one model's file, or with "all" everything
		if id == "all" {
			h.quiet("the local AI is removed")
			h.mu.Lock()
			h.fetches, h.checks, h.last, h.tryID = map[string]*aiFetch{}, map[string]string{}, aiSpeed{}, ""
			h.mu.Unlock()
			if err := os.RemoveAll(filepath.Join(aiDir(), "runtime")); err != nil {
				return err
			}
			if err := os.RemoveAll(filepath.Join(aiDir(), "models")); err != nil {
				return err
			}
			_ = os.Remove(aiChoicePath())
			_ = os.Remove(aiPidPath())
			_ = os.Remove(aiDir()) // (only when nothing else is in it)
			return nil
		}
		m := cat.model(id)
		if m == nil {
			return errors.New("no such model")
		}
		h.mu.Lock()
		f := h.fetches[id]
		delete(h.fetches, id)
		delete(h.checks, id)
		h.mu.Unlock()
		if f != nil {
			f.halt()
			f.wait()
		}
		c := aiLoadChoice()
		if c.Use == "own:"+id {
			h.eng.stop("its model is removed")
			c.Use = ""
			// another one that is here takes its place
			for _, o := range cat.Models {
				if have, _ := aiHave(aiModelPath(&o), o.File); have && o.ID != id {
					c.Use = "own:" + o.ID
				}
			}
			if err := c.save(); err != nil {
				return err
			}
		}
		for _, p := range []string{aiModelPath(m), aiModelPath(m) + ".ok", aiModelPath(m) + ".part"} {
			if err := os.Remove(p); err != nil && !errors.Is(err, os.ErrNotExist) {
				return err
			}
		}
	default:
		return errors.New("no such thing to do: " + what)
	}
	return nil
}

func sizeWords(n int64) string {
	switch {
	case n >= 1e9:
		return strconv.FormatFloat(float64(n)/1e9, 'f', 1, 64) + " GB"
	case n >= 1e6:
		return strconv.FormatInt(n/1e6, 10) + " MB"
	}
	return strconv.FormatInt(max(n/1e3, 1), 10) + " KB"
}
