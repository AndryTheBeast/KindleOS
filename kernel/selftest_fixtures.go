package main

// Fixtures: a local server that stands in for the outside world during a
// self-test. It answers like kosbridge, Gemini, Open-Meteo, GitHub, a WebDAV
// folder, Wikipedia (wiki_fixture.go), a calendar feed and a web page, and keeps a log of what it was
// asked, so the checks can see what really went out. It only ever listens on
// 127.0.0.1 and only while a self-test runs.

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"image"
	"image/png"
	"io"
	"net"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

const (
	fixBridgeCode  = "246810"
	fixBridgeToken = "selftest-bridge-token"
	fixGeminiKey   = "selftest-gemini-key"
	fixDavUser     = "selftest"
	fixDavPass     = "selftest-pass"
	fixGitHubToken = "selftest-github-token"
	fixGitHubRepo  = "kindle/backups"
)

type fixtures struct {
	k   *Kernel // the sandbox kernel (for its clock and time zone)
	url string
	srv *http.Server

	mu  sync.Mutex
	log []map[string]any

	// computers with kosbridge open (tool "computers")
	pcs            atomic.Int32
	pcSlow, pcShut atomic.Bool
	// the connected one (the same tool): it sleeps, has forgotten this Kindle, or runs an older kosbridge
	pcAsleep, pcForgot, pcOld atomic.Bool
	folder                    map[string]string // its Markdown folder: path → text
	fold                      fixFolder         // the folder whose files come here (selftest_folder.go)

	// kosbridge
	v              int64
	changed        chan struct{}
	away           bool
	busy           bool
	messages       []map[string]any
	partial        string
	chatErr        string
	chatSeq        int
	asks, askPolls int // questions for Claude (bridgeAsk)
	askText        string
	// its local AI (selftest_ai.go)
	aiHow    atomic.Value
	aiJobs   map[string]*fixAIJob
	aiSeq    int
	calls    []map[string]any
	answers  map[string]map[string]any
	approved []map[string]any
	tasks    []map[string]any
	pending  []map[string]any // approvals

	// the remote test lab: jobs queued by the "lab-job" tool
	labJobs []labJob
	labWake chan struct{}
	labSeq  int

	// Wikipedia
	wiki *wikiStandIn
	// the made-up site's feed: it stops answering, it has one article more
	newsDown, newsMore atomic.Bool
	dict               *dictStandIn
	models             *tinyStandIn // the Kindle's own models to download (selftest_ai.go)
	releases           *releaseStandIn
	// the exchange rates: "" both answer, "ecb" only the second, "down"
	// neither, "rubbish" neither says anything useful
	ratesNet atomic.Value

	// GitHub
	ghSHA string
	dav   map[string]int
}

func startFixtures(k *Kernel) (*fixtures, error) {
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return nil, err
	}
	f := &fixtures{k: k, url: "http://" + ln.Addr().String(), changed: make(chan struct{}), v: 1,
		answers: map[string]map[string]any{}, dav: map[string]int{}}
	f.resetBridge()
	f.wiki = &wikiStandIn{note: f.note}
	f.dict, f.releases = &dictStandIn{}, newReleaseStandIn()
	f.models = &tinyStandIn{}
	f.srv = &http.Server{Handler: f.routes(), ReadHeaderTimeout: 10 * time.Second}
	go func() { _ = f.srv.Serve(ln) }()
	return f, nil
}

func (f *fixtures) close() {
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	_ = f.srv.Shutdown(ctx)
}

func (f *fixtures) note(kind string, data map[string]any) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if data == nil {
		data = map[string]any{}
	}
	data["kind"] = kind
	data["at"] = time.Now().UnixMilli()
	f.log = append(f.log, data)
	if len(f.log) > 400 {
		f.log = f.log[len(f.log)-400:]
	}
}

// Log returns what the fixtures were asked, oldest first.
func (f *fixtures) Log() []map[string]any {
	f.mu.Lock()
	defer f.mu.Unlock()
	return append([]map[string]any{}, f.log...)
}

func fixJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}

func (f *fixtures) routes() http.Handler {
	mux := http.NewServeMux()
	// ---- kosbridge
	mux.HandleFunc("/pair", f.bridgePair)
	mux.HandleFunc("/{$}", f.computer)
	mux.HandleFunc("/pc/", f.computer)
	mux.HandleFunc("/about", f.bridgeAuth(func(w http.ResponseWriter, r *http.Request) { // (Settings › Your computer)
		if f.pcOld.Load() {
			http.NotFound(w, r)
			return
		}
		fixJSON(w, 200, map[string]any{"host": "selftest-pc", "version": "0.3.0", "claude": map[string]bool{"on": true, "there": true}, "folder": "Notes"})
	}))
	mux.HandleFunc("/state", f.bridgeAuth(f.bridgeState))
	mux.HandleFunc("/chat", f.bridgeAuth(f.bridgeChat))
	mux.HandleFunc("/chat/new", f.bridgeAuth(f.bridgeChatNew))
	mux.HandleFunc("/chat/stop", f.bridgeAuth(f.bridgeChatStop))
	mux.HandleFunc("/ask", f.bridgeAuth(f.bridgeAsk))
	mux.HandleFunc("/ask/stop", f.bridgeAuth(func(w http.ResponseWriter, r *http.Request) {
		f.note("askStop", nil)
		fixJSON(w, 200, map[string]bool{"ok": true})
	}))
	f.aiRoutes(mux)
	f.folderRoutes(mux)
	mux.HandleFunc("/away", f.bridgeAuth(f.bridgeAway))
	mux.HandleFunc("/approve", f.bridgeAuth(f.bridgeApprove))
	mux.HandleFunc("/delegate", f.bridgeAuth(f.bridgeDelegate))
	mux.HandleFunc("/kos/answer", f.bridgeAuth(f.bridgeAnswer))
	// the Markdown folder: a highlight sent to the computer (logged, kept nowhere)
	mux.HandleFunc("/sync/append", f.bridgeAuth(func(w http.ResponseWriter, r *http.Request) {
		var in struct{ Path, Text, Head string }
		_ = json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&in)
		f.note("sync-append", map[string]any{"path": in.Path, "text": in.Text, "head": in.Head})
		fixJSON(w, 200, map[string]any{"ok": true, "made": true})
	}))
	// (and the folder itself: what the Kindle puts there it finds there again, or the next
	// sync would take its notes for deleted on the computer)
	mux.HandleFunc("/sync/files", f.bridgeAuth(func(w http.ResponseWriter, r *http.Request) {
		f.mu.Lock()
		defer f.mu.Unlock()
		out := []map[string]any{}
		for p, text := range f.folder {
			out = append(out, map[string]any{"path": p, "text": text, "mtime": time.Now().UnixMilli()})
		}
		fixJSON(w, 200, map[string]any{"folder": "Notes", "files": out})
	}))
	folder := func(put bool) http.HandlerFunc {
		return f.bridgeAuth(func(w http.ResponseWriter, r *http.Request) {
			var in struct{ Path, Text string }
			_ = json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&in)
			f.mu.Lock()
			if f.folder == nil {
				f.folder = map[string]string{}
			}
			if delete(f.folder, in.Path); put {
				f.folder[in.Path] = in.Text
			}
			f.mu.Unlock()
			fixJSON(w, 200, map[string]bool{"ok": true})
		})
	}
	mux.HandleFunc("/sync/put", folder(true))
	mux.HandleFunc("/sync/delete", folder(false))
	// the remote test lab: the Kindle asks for work and answers
	mux.HandleFunc("/lab/next", f.bridgeAuth(f.labNext))
	mux.HandleFunc("/lab/result", f.bridgeAuth(func(w http.ResponseWriter, r *http.Request) {
		var res labOut
		_ = json.NewDecoder(io.LimitReader(r.Body, 48<<20)).Decode(&res)
		data, _ := json.Marshal(res.Data)
		f.note("lab-result", map[string]any{"id": res.ID, "ok": res.OK, "error": res.Error, "data": string(data), "file": len(res.File)})
		fixJSON(w, 200, map[string]any{"ok": true})
	}))
	// ---- Gemini
	mux.HandleFunc("/v1beta/models", f.geminiModels)
	mux.HandleFunc("/v1beta/models/", f.geminiChat)
	mux.HandleFunc(geminiLivePath, f.geminiLine)
	// ---- Open-Meteo
	mux.HandleFunc("/v1/forecast", f.forecast)
	mux.HandleFunc("/v1/search", f.geocode)
	// ---- GitHub and WebDAV (backup push)
	mux.HandleFunc("/github/", f.github)
	mux.HandleFunc("/dav/", f.webdav)
	// ---- Wikipedia (articles, search, random) and its daily feed
	mux.Handle("/wikipedia/", f.wiki)
	mux.HandleFunc("/commons/", f.commons)
	mux.Handle("/feed/", f.wiki)
	// the offline pack the sandbox's Store offers; "wiki-offline" stops it too
	mux.HandleFunc("/wikipack/", func(w http.ResponseWriter, r *http.Request) {
		f.note("wikipack", map[string]any{"path": r.URL.Path})
		if f.wiki.down.Load() {
			http.Error(w, "stand-in is off", 503) // (a server that says no; the others don’t answer at all)
			return
		}
		b, _ := wikiStandInPack()
		w.Header().Set("Content-Type", "application/zip")
		w.Header().Set("Content-Length", fmt.Sprint(len(b)))
		_, _ = w.Write(b)
	})
	// ---- exchange rates
	mux.HandleFunc("/rates/v6/latest/EUR", f.ratesOpen)
	mux.HandleFunc("/ratesecb/stats/eurofxref/eurofxref-daily.xml", f.ratesECB)
	// ---- dictionaries to download, and Wiktionary (dict_fixture.go)
	mux.Handle("/dict/", f.dict)
	mux.Handle("/models/", f.models)
	mux.Handle("/releases/", f.releases)
	// ---- web content for Receive and Calendar
	mux.HandleFunc("/feed.ics", f.feed)
	mux.HandleFunc("/article.html", f.article)
	mux.HandleFunc("/site/", f.site) // the Browser's (web_fixture.go)
	mux.HandleFunc("/book.epub", func(w http.ResponseWriter, r *http.Request) {
		f.note("book", nil)
		w.Header().Set("Content-Type", "application/epub+zip")
		_, _ = w.Write(minimalEPUB("Self-test Download"))
	})
	return mux
}

// ---------------------------------------------------------------- kosbridge

// labQueue hands the sandbox's lab a job (the "lab-job" tool); its id.
func (f *fixtures) labQueue(cmd string, args map[string]any) string {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.labSeq++
	id := fmt.Sprintf("st-%d", f.labSeq)
	f.labJobs = append(f.labJobs, labJob{ID: id, Cmd: cmd, Args: args})
	if f.labWake != nil {
		close(f.labWake)
		f.labWake = nil
	}
	return id
}

// labNext: the next job, or 204 after up to two seconds.
func (f *fixtures) labNext(w http.ResponseWriter, r *http.Request) {
	deadline := time.After(2 * time.Second)
	for {
		f.mu.Lock()
		if len(f.labJobs) > 0 {
			j := f.labJobs[0]
			f.labJobs = f.labJobs[1:]
			f.mu.Unlock()
			fixJSON(w, 200, j)
			return
		}
		if f.labWake == nil {
			f.labWake = make(chan struct{})
		}
		wake := f.labWake
		f.mu.Unlock()
		select {
		case <-wake:
		case <-deadline:
			w.WriteHeader(204)
			return
		case <-r.Context().Done():
			return
		}
	}
}

func (f *fixtures) resetBridge() {
	now := time.Now().UnixMilli()
	f.mu.Lock()
	defer f.mu.Unlock()
	f.messages = []map[string]any{}
	f.tasks = []map[string]any{
		{"id": "t1", "project": "garden-site", "task": "Fix the footer links", "state": "done", "result": "## Done\n\n- Fixed **3** links", "started": now - 3600000, "ended": now - 3500000},
	}
	f.pending = []map[string]any{
		{"id": "a1", "session": "s2", "name": "budget", "tool": "Bash", "summary": "npm test", "desc": "Run the tests", "at": now - 60000},
	}
}

func (f *fixtures) bump() {
	f.v++
	close(f.changed)
	f.changed = make(chan struct{})
}

func (f *fixtures) bridgeAuth(h http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if f.asleep(w) {
			return
		}
		if r.Header.Get("X-Bridge-Token") != fixBridgeToken || f.pcForgot.Load() {
			fixJSON(w, 401, map[string]string{"error": "unknown device"})
			return
		}
		h(w, r)
	}
}

// asleep: the line is cut without a word, as far as a page can tell from a computer that sleeps.
func (f *fixtures) asleep(w http.ResponseWriter) bool {
	if !f.pcAsleep.Load() {
		return false
	}
	if hj, ok := w.(http.Hijacker); ok {
		if c, _, err := hj.Hijack(); err == nil {
			_ = c.Close()
		}
	}
	return true
}

// Computers on the Wi-Fi with kosbridge open, as many as a test wants (tool
// "computers"): the first is the stand-in bridge itself, and the only one that
// shows a pairing code.
func (f *fixtures) computers(url string) []string {
	url = strings.TrimRight(url, "/")
	out := []string{"http://127.0.0.1:1"} // nobody there
	for i := 1; i <= int(f.pcs.Load()); i++ {
		if i == 1 {
			out = append(out, url)
		} else {
			out = append(out, fmt.Sprintf("%s/pc/%d", url, i))
		}
	}
	return out
}

func (f *fixtures) computer(w http.ResponseWriter, r *http.Request) {
	if f.pcSlow.Load() {
		time.Sleep(1500 * time.Millisecond)
	}
	out := map[string]any{"name": bridgeName, "version": "0.2.0", "paired": false, "open": !f.pcShut.Load(), "host": "selftest-pc"}
	if n := strings.Trim(strings.TrimPrefix(r.URL.Path, "/pc/"), "/"); n != "" {
		out["open"] = false
		if out["host"] = "computer-" + n; n == "2" {
			out["host"] = strings.Repeat("the-long-name-of-a-computer-", 9)
		}
		if n == "3" { // an older kosbridge says no name
			delete(out, "host")
		}
	} else if f.pcShut.Load() {
		delete(out, "host")
	}
	fixJSON(w, 200, out)
}

func (f *fixtures) bridgePair(w http.ResponseWriter, r *http.Request) {
	var in struct{ Code, Device string }
	_ = json.NewDecoder(io.LimitReader(r.Body, 4096)).Decode(&in)
	if f.asleep(w) {
		return
	}
	f.note("pair", map[string]any{"code": in.Code, "device": in.Device})
	if in.Code != fixBridgeCode {
		fixJSON(w, 403, map[string]string{"error": "wrong or expired pairing code"})
		return
	}
	f.pcForgot.Store(false) // (a new code, and it knows this Kindle again)
	fixJSON(w, 200, map[string]string{"token": fixBridgeToken})
}

func (f *fixtures) snapshot() map[string]any {
	now := time.Now()
	usage := []map[string]any{}
	for i := 6; i >= 0; i-- {
		usage = append(usage, map[string]any{"day": now.AddDate(0, 0, -i).Format("2006-01-02"), "calls": (i * 3) % 7})
	}
	ms := now.UnixMilli()
	return map[string]any{
		"v": f.v, "host": "selftest-pc", "plan": "Claude Code", "away": f.away, "busy": f.busy,
		"chat": map[string]any{"session": "chat1", "model": "sonnet", "messages": f.messages, "partial": f.partial, "error": f.chatErr},
		"sessions": []map[string]any{
			{"id": "s1", "name": "garden-site", "cwd": "C:/code/garden-site", "state": "working", "last": "Editing index.html", "prompt": "Make the header sticky", "updated": ms - 5000},
			{"id": "s2", "name": "budget", "cwd": "C:/code/budget", "state": "waiting", "last": "Bash: npm test", "prompt": "Fix the totals", "updated": ms - 60000},
			{"id": "s3", "name": "notes", "cwd": "C:/code/notes", "state": "idle", "last": "Done", "prompt": "Tidy the README", "updated": ms - 3600000},
			{"id": "s4", "name": "old", "cwd": "C:/code/old", "state": "ended", "last": "Ended", "prompt": "", "updated": ms - 7200000},
		},
		"approvals": f.pending, "tasks": f.tasks, "calls": f.calls,
		"projects": []string{"garden-site", "budget"}, "usage": usage,
	}
}

func (f *fixtures) bridgeState(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	f.mu.Lock()
	since := q.Get("since")
	ch := f.changed
	cur := fmt.Sprint(f.v)
	f.mu.Unlock()
	if since != "" && since == cur {
		select { // a short long-poll: the runner shouldn't wait 25 s
		case <-ch:
		case <-time.After(1500 * time.Millisecond):
		case <-r.Context().Done():
			return
		}
	}
	f.mu.Lock()
	s := f.snapshot()
	f.mu.Unlock()
	fixJSON(w, 200, s)
}

// bridgeChat answers after a moment. A message that mentions "task" first
// asks the Kindle to run two tools (a read and a change), like a real chat
// that uses the KindleOS tools, and waits for the answers.
func (f *fixtures) bridgeChat(w http.ResponseWriter, r *http.Request) {
	var in struct{ Text string }
	_ = json.NewDecoder(io.LimitReader(r.Body, 1<<16)).Decode(&in)
	f.note("chat", map[string]any{"text": in.Text})
	f.mu.Lock()
	if f.busy {
		f.mu.Unlock()
		fixJSON(w, 409, map[string]string{"error": "busy: Claude is still answering"})
		return
	}
	f.busy, f.chatErr, f.partial = true, "", ""
	f.chatSeq++
	seq := f.chatSeq
	f.messages = append(f.messages, map[string]any{"role": "you", "text": in.Text, "at": time.Now().UnixMilli()})
	f.bump()
	f.mu.Unlock()
	fixJSON(w, 200, map[string]bool{"ok": true})
	go f.reply(seq, in.Text)
}

// bridgeAsk is one question for Claude (ask.go): the answer is there at the
// third time of asking. "says no" in the question: Claude isn't signed in.
func (f *fixtures) bridgeAsk(w http.ResponseWriter, r *http.Request) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if r.Method == http.MethodPost {
		var in struct{ Text, System string }
		_ = json.NewDecoder(io.LimitReader(r.Body, 1<<16)).Decode(&in)
		f.asks++
		f.askText, f.askPolls = fixAnswer(in.System, in.Text), 0
		if strings.Contains(in.Text, "says no") {
			f.askText = ""
		}
		go f.note("bridgeAsk", map[string]any{"text": in.Text, "system": in.System})
		fixJSON(w, 202, map[string]string{"id": strconv.Itoa(f.asks)})
		return
	}
	f.askPolls++
	from, _ := strconv.Atoi(r.URL.Query().Get("from"))
	to, done, failed := 0, f.askPolls >= 3, ""
	switch {
	case done && f.askText == "":
		failed = "Invalid API key · Please run /login"
	case done:
		to = len(f.askText)
	case f.askPolls == 2:
		to = strings.Index(f.askText, " ") + 1
	}
	fixJSON(w, 200, map[string]any{"text": f.askText[min(from, to):to], "length": to, "done": done, "error": failed})
}

// fixAnswer is what both assistants say to Translate and Ask.
func fixAnswer(system, text string) string {
	switch {
	case strings.HasPrefix(system, "You draw") && strings.Contains(text, "nothing to draw"):
		return "I can only describe that one."
	case strings.HasPrefix(system, "You draw") && strings.Contains(text, "a broken one"):
		return "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"nothing\"></svg>"
	case strings.HasPrefix(system, "You draw"): // with words and a fence around it, as they come
		return "Here it is:\n```svg\n<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 1000 1350\"><rect width=\"1000\" height=\"1350\" fill=\"#d8d8d8\"/>" +
			"<circle cx=\"640\" cy=\"380\" r=\"120\" fill=\"#ffffff\"/><path d=\"M0 900 Q300 700 520 880 T1000 820 V1350 H0 Z\" fill=\"#303030\"/></svg>\n```"
	case strings.HasPrefix(system, "You translate for") && strings.Contains(system, "Portugal"):
		return "Uma luz sobre a água."
	case strings.HasPrefix(system, "You translate for"):
		return "Ein Licht über dem Wasser."
	case strings.HasPrefix(system, "You help somebody"):
		return "It is a **lamp** that is carried by hand, with glass around its flame.\n\nPeople hung one where boats came home."
	}
	return ""
}

func (f *fixtures) reply(seq int, text string) {
	step := func(fn func()) bool {
		time.Sleep(400 * time.Millisecond)
		f.mu.Lock()
		defer f.mu.Unlock()
		if !f.busy || f.chatSeq != seq {
			return false // stopped
		}
		fn()
		f.bump()
		return true
	}
	if !step(func() { f.partial = "Thinking about it" }) {
		return
	}
	tools := []string{}
	// "calls: [{tool, args, write}]" asks for exactly those tool calls (the
	// self-test uses it for every KindleOS tool); "task" for the usual two.
	var asked []map[string]any
	if rest, ok := strings.CutPrefix(text, "calls: "); ok {
		var list []map[string]any
		if json.Unmarshal([]byte(rest), &list) == nil {
			for i, c := range list {
				w, _ := c["write"].(bool)
				args, _ := c["args"].(map[string]any)
				if args == nil {
					args = map[string]any{}
				}
				asked = append(asked, map[string]any{"id": fmt.Sprintf("c%d-%d", seq, i+1), "tool": c["tool"], "args": args,
					"write": w, "doing": fmt.Sprint("Using ", c["tool"]), "at": time.Now().UnixMilli()})
			}
		}
	} else if strings.Contains(strings.ToLower(text), "task") {
		asked = []map[string]any{
			{"id": fmt.Sprintf("c%d-1", seq), "tool": "list_tasks", "args": map[string]any{}, "write": false, "doing": "Reading your tasks", "at": time.Now().UnixMilli()},
			{"id": fmt.Sprintf("c%d-2", seq), "tool": "add_task", "args": map[string]any{"text": "Buy milk (self-test)", "due": time.Now().Format("2006-01-02"), "priority": 1}, "write": true, "doing": "Adding a task", "at": time.Now().UnixMilli()},
		}
	}
	if len(asked) > 0 {
		if !step(func() { f.calls = asked }) {
			return
		}
		deadline := time.Now().Add(90 * time.Second)
		for time.Now().Before(deadline) {
			time.Sleep(300 * time.Millisecond)
			f.mu.Lock()
			left := len(f.calls)
			stopped := !f.busy || f.chatSeq != seq
			for _, c := range asked { // in the order asked: f.answers is a map
				id, _ := c["id"].(string)
				a := f.answers[id]
				if d, _ := a["done"].(string); d != "" && a["seq"] == seq {
					tools = appendUnique(tools, d)
				}
			}
			f.mu.Unlock()
			if stopped {
				return
			}
			if left == 0 {
				break
			}
		}
	}
	step(func() {
		answer := "Hello from the self-test bridge. **Bold**, a list:\n\n- one\n- two"
		if len(tools) > 0 {
			answer = "Done: I read your tasks and added one."
			if strings.HasPrefix(text, "calls: ") {
				answer = "Done: " + strings.Join(tools, ", ") + "."
			}
		}
		f.messages = append(f.messages, map[string]any{"role": "claude", "text": answer, "at": time.Now().UnixMilli(), "tools": tools})
		f.busy, f.partial = false, ""
	})
}

func appendUnique(l []string, s string) []string {
	for _, x := range l {
		if x == s {
			return l
		}
	}
	return append(l, s)
}

func (f *fixtures) bridgeAnswer(w http.ResponseWriter, r *http.Request) {
	var in map[string]any
	_ = json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&in)
	id, _ := in["id"].(string)
	f.note("answer", in)
	f.mu.Lock()
	keep := []map[string]any{} // a list of its own: reply() goes through the calls it asked
	for _, c := range f.calls {
		if c["id"] != id {
			keep = append(keep, c)
		}
	}
	f.calls = keep
	in["seq"] = f.chatSeq
	f.answers[id] = in
	f.bump()
	f.mu.Unlock()
	fixJSON(w, 200, map[string]bool{"ok": true})
}

func (f *fixtures) bridgeChatNew(w http.ResponseWriter, r *http.Request) {
	f.note("chatNew", nil)
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.busy {
		fixJSON(w, 409, map[string]string{"error": "busy: stop the answer first"})
		return
	}
	f.messages, f.chatErr = []map[string]any{}, ""
	f.bump()
	fixJSON(w, 200, map[string]bool{"ok": true})
}

func (f *fixtures) bridgeChatStop(w http.ResponseWriter, r *http.Request) {
	f.note("chatStop", nil)
	f.mu.Lock()
	defer f.mu.Unlock()
	was := f.busy
	f.busy, f.partial, f.calls = false, "", nil
	if was {
		f.chatErr = "Stopped."
	}
	f.bump()
	fixJSON(w, 200, map[string]bool{"stopped": was})
}

func (f *fixtures) bridgeAway(w http.ResponseWriter, r *http.Request) {
	var in struct{ On *bool }
	_ = json.NewDecoder(io.LimitReader(r.Body, 4096)).Decode(&in)
	f.mu.Lock()
	if in.On != nil {
		f.away = *in.On
	}
	on := f.away
	f.bump()
	f.mu.Unlock()
	f.note("away", map[string]any{"on": on}) // note locks f.mu itself
	fixJSON(w, 200, map[string]bool{"away": on})
}

func (f *fixtures) bridgeApprove(w http.ResponseWriter, r *http.Request) {
	var in struct{ ID, Decision string }
	_ = json.NewDecoder(io.LimitReader(r.Body, 4096)).Decode(&in)
	f.note("approve", map[string]any{"id": in.ID, "decision": in.Decision})
	f.mu.Lock()
	defer f.mu.Unlock()
	keep := f.pending[:0]
	found := false
	for _, a := range f.pending {
		if a["id"] == in.ID {
			found = true
			continue
		}
		keep = append(keep, a)
	}
	f.pending = keep
	if !found {
		fixJSON(w, 404, map[string]string{"error": "that request is gone"})
		return
	}
	// a fresh request, so both Allow and Deny can be checked
	if in.Decision == "allow" {
		f.pending = append(f.pending, map[string]any{"id": "a2", "session": "s1", "name": "garden-site", "tool": "Edit", "summary": "index.html", "at": time.Now().UnixMilli()})
	}
	f.bump()
	fixJSON(w, 200, map[string]bool{"ok": true})
}

func (f *fixtures) bridgeDelegate(w http.ResponseWriter, r *http.Request) {
	var in struct{ Project, Task string }
	_ = json.NewDecoder(io.LimitReader(r.Body, 1<<16)).Decode(&in)
	f.note("delegate", map[string]any{"project": in.Project, "task": in.Task})
	now := time.Now().UnixMilli()
	t := map[string]any{"id": fmt.Sprintf("t%d", now), "project": in.Project, "task": in.Task, "state": "running", "result": "", "started": now, "ended": 0}
	f.mu.Lock()
	f.tasks = append(f.tasks, t) // like kosbridge: newest last
	f.bump()
	f.mu.Unlock()
	go func() {
		time.Sleep(2500 * time.Millisecond) // long enough for the Kindle to show it running (700 ms wasn't, once)
		f.mu.Lock()
		t["state"], t["result"], t["ended"] = "done", "## Finished\n\nThe self-test task is done.", time.Now().UnixMilli()
		f.bump()
		f.mu.Unlock()
	}()
	fixJSON(w, 200, map[string]any{"ok": true, "id": t["id"]})
}

// ---------------------------------------------------------------- Gemini

func (f *fixtures) geminiKeyOK(w http.ResponseWriter, r *http.Request) bool {
	if r.Header.Get("x-goog-api-key") != fixGeminiKey {
		fixJSON(w, 400, map[string]any{"error": map[string]any{"code": 400, "message": "API key not valid. Please pass a valid API key."}})
		return false
	}
	return true
}

func (f *fixtures) geminiModels(w http.ResponseWriter, r *http.Request) {
	f.note("geminiModels", nil)
	if !f.geminiKeyOK(w, r) {
		return
	}
	gen := []string{"generateContent"}
	// as Google's own list came to a key on 23 December 2026: every kind of
	// model, in no order, some of them on no price list
	m := func(id, name, about string, in, out int) map[string]any {
		return map[string]any{"name": "models/" + id, "displayName": name, "description": about, "inputTokenLimit": in, "outputTokenLimit": out, "thinking": in > 200000, "supportedGenerationMethods": gen}
	}
	first := []map[string]any{
		m("gemini-3.8-flash-tts", "Gemini 3.8 Flash TTS", "Speaks.", 8192, 16384),
		m("gemini-2.5-pro", "Gemini 2.5 Pro", "Retired.", 1048576, 65536),
		m("gemini-2.5-flash", "Gemini 2.5 Flash", "Retired.", 1048576, 65536),
		m("gemini-3.5-flash-lite", "Gemini 3.5 Flash Lite", "The quickest and the cheapest one.", 1048576, 65536),
		m("gemini-3.1-flash-image", "Gemini 3.1 Flash Image", "Makes pictures.", 65536, 32768),
		m("gemini-omni-1.2-flash", "Gemini Omni 1.2 Flash", "Makes films.", 65536, 32768),
		m("gemini-3.8-flash", "Gemini 3.8 Flash", "Stable version of Gemini 3.8 Flash, quick and able, for everyday questions.", 1048576, 65536),
		m("gemini-transcribe-1", "Gemini Transcribe 1", "Writes down what is said.", 65536, 32768),
		m("gemini-4-argon", "Gemini 4 Argon", "", 2097152, 65536),
		m("gemini-4-carbon", "Gemini 4 Carbon", "The most able one.", 2097152, 131072),
	}
	if r.URL.Query().Get("pageToken") == "" { // the list comes in pages
		fixJSON(w, 200, map[string]any{"models": first, "nextPageToken": "more"})
		return
	}
	fixJSON(w, 200, map[string]any{"models": []map[string]any{
		m("gemma-4-31b-it", "Gemma 4 31B IT", "Google’s open model.", 262144, 32768),
		{"name": "models/gemini-3.1-flash-live-preview", "displayName": "Gemini 3.1 Flash Live Preview", "description": "Talks.", "inputTokenLimit": 131072, "outputTokenLimit": 65536, "supportedGenerationMethods": []string{"bidiGenerateContent"}},
		{"name": "models/gemini-4-live", "displayName": "Gemini 4 Live", "description": "Hears, sees and speaks as you talk with it.", "inputTokenLimit": 131072, "outputTokenLimit": 65536, "supportedGenerationMethods": []string{"bidiGenerateContent"}},
		{"name": "models/gemini-live-1", "displayName": "Gemini Live 1", "description": "Talks, and thinks before it does.", "inputTokenLimit": 131072, "outputTokenLimit": 65536, "supportedGenerationMethods": []string{"bidiGenerateContent"}},
		{"name": "models/gemini-4-live-translate", "displayName": "Gemini 4 Live Translate", "supportedGenerationMethods": []string{"bidiGenerateContent"}},
		{"name": "models/embedding-001", "displayName": "Embedding", "supportedGenerationMethods": []string{"embedContent"}},
	}})
}

func (f *fixtures) geminiChat(w http.ResponseWriter, r *http.Request) {
	var in map[string]any
	_ = json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&in)
	f.note("geminiChat", map[string]any{"path": r.URL.Path, "body": in})
	if !f.geminiKeyOK(w, r) {
		return
	}
	if strings.HasSuffix(r.URL.Path, ":generateContent") { // a picture (backgrounds.go)
		f.geminiPicture(w, in)
		return
	}
	if b, _ := json.Marshal(in["contents"]); strings.Contains(string(b), "enough for today") {
		fixJSON(w, 429, fixGeminiQuota(geminiPathModel(r), "20", "day", "9h2m1.5s"))
		return
	} else if strings.Contains(string(b), "not in the plan") {
		fixJSON(w, 429, fixGeminiQuota(geminiPathModel(r), "0", "day", "9h2m1.5s"))
		return
	}
	w.Header().Set("Content-Type", "text/event-stream")
	fl, _ := w.(http.Flusher)
	parts := []string{"Hello from the ", "self-test. ", "This answer streams in **three** parts."}
	if sys, _ := json.Marshal(in["systemInstruction"]); len(sys) > 0 { // Translate and Ask
		_, said, _ := strings.Cut(string(sys), `"text":"`)
		words, _ := json.Marshal(in["contents"])
		if a := fixAnswer(said, string(words)); a != "" {
			mid := strings.Index(a, " ")
			parts = []string{a[:mid], a[mid:]}
		}
	}
	// "take your time": a long breath after the first words, so that the page, which
	// asks every 1.2 s, sees an answer that has begun and is not at its end
	words, _ := json.Marshal(in["contents"])
	slowly := strings.Contains(string(words), "take your time")
	for i, p := range parts {
		chunk := map[string]any{"candidates": []map[string]any{{"content": map[string]any{"role": "model", "parts": []map[string]any{{"text": p}}}}}}
		if i == len(parts)-1 {
			chunk["candidates"].([]map[string]any)[0]["finishReason"] = "STOP"
			chunk["usageMetadata"] = map[string]any{"promptTokenCount": 12, "candidatesTokenCount": 9}
		}
		b, _ := json.Marshal(chunk)
		_, _ = fmt.Fprintf(w, "data: %s\r\n\r\n", b)
		if fl != nil {
			fl.Flush()
		}
		pause := 250 * time.Millisecond
		if slowly && i == 0 {
			pause = 3500 * time.Millisecond
		}
		select {
		case <-r.Context().Done():
			return
		case <-time.After(pause):
		}
	}
}

func geminiPathModel(r *http.Request) string {
	m, _, _ := strings.Cut(strings.TrimPrefix(r.URL.Path, "/v1beta/models/"), ":")
	return m
}

// fixGeminiQuota is Google's own answer (HTTP 429) to a key that has had
// enough, word for word as the Kindle showed it on 23 December 2026: a line
// for each quota, with its limit; the last one is reached (per: minute, day).
func fixGeminiQuota(model, limit, per, wait string) map[string]any {
	msg := "You exceeded your current quota, please check your plan and billing details. For more information on this error, head to: https://aistudio.google.com/docs/rate-limits. To monitor your current usage, head to: https://aistudio.google.com/rate-limit. "
	line := func(metric, what, per string) string {
		return "\n* Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_" + metric + ", limit: " + limit + ", model: " + model +
			", description: Generate content " + what + " per " + per + " limit exceeded on Free Tier. See https://aistudio.google.com/docs/rate-limits."
	}
	if limit == "0" {
		msg += line("input_token_count", "input tokens", "minute") + line("requests", "requests", "minute")
	}
	return map[string]any{"error": map[string]any{"code": 429, "status": "RESOURCE_EXHAUSTED", "message": msg + line("requests", "requests", per) + "\nPlease retry in " + wait + ".",
		"details": []map[string]any{{"@type": "type.googleapis.com/google.rpc.Help", "links": []map[string]any{{"url": "https://aistudio.google.com/docs/rate-limits"}}}}}}
}

// commons is Wikimedia Commons: 30 photos of whatever is asked for (the
// good ones first), none of "zzz", and each one's picture.
func (f *fixtures) commons(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	if rest, ok := strings.CutPrefix(r.URL.Path, "/commons/pic/"); ok {
		var n, width int
		_, _ = fmt.Sscanf(rest, "%d/%d.png", &n, &width)
		width = clamp(width, 16, 1920) / 4
		img := image.NewGray(image.Rect(0, 0, width, width*2/3))
		for y := range width * 2 / 3 {
			for x := range width {
				v := 225 - y*90/width
				if x*30/width < n%30+1 && y > width/2 {
					v = 40
				}
				img.Pix[y*img.Stride+x] = uint8(v)
			}
		}
		w.Header().Set("Content-Type", "image/png")
		_ = png.Encode(w, img)
		return
	}
	f.note("commons", map[string]any{"q": q.Get("gsrsearch"), "titles": q.Get("titles"), "from": q.Get("gsroffset"), "ua": r.UserAgent()})
	page := func(n int, what string) map[string]any {
		return map[string]any{"title": fmt.Sprintf("File:%s %d.jpg", what, n), "index": n, "imageinfo": []map[string]any{{
			"url": fmt.Sprintf("%s/commons/pic/%d/4000.png", f.url, n), "thumburl": fmt.Sprintf("%s/commons/pic/%d/%s.png", f.url, n, q.Get("iiurlwidth")),
			"mime": "image/jpeg", "width": 4000, "height": 2667,
			"extmetadata": map[string]any{"Artist": map[string]any{"value": "<a href=\"//x\">Ana Silva</a>"}, "LicenseShortName": map[string]any{"value": "CC BY-SA 4.0"}}}}}
	}
	if t := q.Get("titles"); t != "" {
		var n int
		what := strings.TrimSuffix(strings.TrimPrefix(t, "File:"), ".jpg")
		if i := strings.LastIndex(what, " "); i > 0 {
			n, _ = strconv.Atoi(what[i+1:])
			what = what[:i]
		}
		if n == 0 {
			fixJSON(w, 200, map[string]any{"query": map[string]any{"pages": []map[string]any{{"title": t, "missing": true}}}})
			return
		}
		fixJSON(w, 200, map[string]any{"query": map[string]any{"pages": []map[string]any{page(n, what)}}})
		return
	}
	words, _, _ := strings.Cut(q.Get("gsrsearch"), " filetype:")
	good := strings.Contains(q.Get("gsrsearch"), "P6731")
	from, _ := strconv.Atoi(q.Get("gsroffset"))
	if strings.Contains(words, "zzz") || good && words == "ordinary" {
		fixJSON(w, 200, map[string]any{"batchcomplete": true})
		return
	}
	pages, out := []map[string]any{}, map[string]any{}
	last := 30
	if good {
		last = 12
	}
	for n := from + 24; n > from; n-- { // in no order, as Commons gives them
		if n <= last {
			pages = append(pages, page(n, strings.ToUpper(words[:1])+words[1:]))
		}
	}
	if last > from+24 {
		out["continue"] = map[string]any{"gsroffset": from + 24}
	}
	out["query"] = map[string]any{"pages": pages}
	fixJSON(w, 200, out)
}

// geminiPicture answers an image model's generateContent: a small square
// picture (a light sky, a dark hill, a white sun), or only words when the
// prompt has "nothing to draw" in it.
func (f *fixtures) geminiPicture(w http.ResponseWriter, in map[string]any) {
	b, _ := json.Marshal(in)
	if strings.Contains(string(b), "nothing to draw") {
		fixJSON(w, 200, map[string]any{"candidates": []map[string]any{{"finishReason": "STOP",
			"content": map[string]any{"role": "model", "parts": []map[string]any{{"text": "I can only describe that one."}}}}}})
		return
	}
	if strings.Contains(string(b), "on the free plan") {
		fixJSON(w, 429, fixGeminiQuota("gemini-3.1-flash-image", "0", "day", "13h20m18.774037769s"))
		return
	}
	const n = 512
	img := image.NewGray(image.Rect(0, 0, n, n))
	for y := 0; y < n; y++ {
		for x := 0; x < n; x++ {
			v := 140 + y*80/n // the sky: a soft ramp, never black or white
			if dx, dy := x-n/2, y-n/3; dx*dx+dy*dy < 60*60 {
				v = 236 // the sun
			}
			if y > n*2/3+(x-n/2)*(x-n/2)/900 {
				v = 60 // the hill
			}
			img.Pix[y*img.Stride+x] = uint8(v)
		}
	}
	var buf bytes.Buffer
	_ = png.Encode(&buf, img)
	fixJSON(w, 200, map[string]any{"candidates": []map[string]any{{"finishReason": "STOP", "content": map[string]any{"role": "model", "parts": []map[string]any{
		{"text": "Here it is."}, {"inlineData": map[string]any{"mimeType": "image/png", "data": base64.StdEncoding.EncodeToString(buf.Bytes())}}}}}}})
}

// ---------------------------------------------------------------- weather

func (f *fixtures) forecast(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	f.note("forecast", map[string]any{"lat": q.Get("latitude"), "lon": q.Get("longitude"), "units": q.Get("temperature_unit")})
	now := time.Now()
	hTime, hTemp, hCode, hRain := []string{}, []float64{}, []int{}, []int{}
	hFeels, hHum, hWind, hGust, hFrom, hWet := []float64{}, []int{}, []float64{}, []float64{}, []int{}, []float64{}
	// from midnight, as the real one: the hours of today that have passed too.
	// i counts from this hour, so what a page shows next is always the same.
	past := now.Hour()
	for i := -past; i < 168-past; i++ {
		t := time.Date(now.Year(), now.Month(), now.Day(), past+i, 0, 0, 0, now.Location())
		if i < 0 {
			hTime, hTemp, hCode, hRain = append(hTime, t.Format("2006-01-02T15:04")), append(hTemp, 9), append(hCode, 3), append(hRain, 5)
			hFeels, hHum, hWind, hGust, hFrom, hWet = append(hFeels, 7), append(hHum, 90), append(hWind, 4), append(hGust, 9), append(hFrom, 180), append(hWet, 0)
			continue
		}
		hFeels, hHum, hWind = append(hFeels, 12+float64(i%6)), append(hHum, 40+(i*3)%60), append(hWind, float64((i*5)%60))
		hGust, hFrom, hWet = append(hGust, float64((i*5)%60)+12.4), append(hFrom, (i*45)%360), append(hWet, float64(i%8)*0.4)
		hTime = append(hTime, t.Format("2006-01-02T15:04"))
		hTemp = append(hTemp, 14+float64(i%6))
		hCode = append(hCode, []int{0, 2, 3, 61, 71, 95}[i%6])
		hRain = append(hRain, (i*7)%100)
	}
	dTime, dCode, dMax, dMin, dRain, dRise, dSet := []string{}, []int{}, []float64{}, []float64{}, []int{}, []string{}, []string{}
	for i := 0; i < 7; i++ {
		d := now.AddDate(0, 0, i).Format("2006-01-02")
		dTime = append(dTime, d)
		dCode = append(dCode, []int{1, 3, 45, 63, 73, 80, 96}[i])
		dMax = append(dMax, 18+float64(i))
		dMin = append(dMin, 8+float64(i))
		dRain = append(dRain, i*12)
		dRise = append(dRise, d+"T07:12")
		dSet = append(dSet, d+"T17:48")
	}
	_, off := now.Zone()
	fixJSON(w, 200, map[string]any{
		"utc_offset_seconds": off,
		"current":            map[string]any{"temperature_2m": 16.4, "apparent_temperature": 15.1, "relative_humidity_2m": 72, "weather_code": 2, "wind_speed_10m": 11.5, "is_day": 1},
		"hourly": map[string]any{"time": hTime, "temperature_2m": hTemp, "weather_code": hCode, "precipitation_probability": hRain,
			"apparent_temperature": hFeels, "relative_humidity_2m": hHum, "wind_speed_10m": hWind, "wind_gusts_10m": hGust, "wind_direction_10m": hFrom, "precipitation": hWet},
		"daily": map[string]any{"time": dTime, "weather_code": dCode, "temperature_2m_max": dMax, "temperature_2m_min": dMin,
			"precipitation_probability_max": dRain, "sunrise": dRise, "sunset": dSet},
	})
}

func (f *fixtures) geocode(w http.ResponseWriter, r *http.Request) {
	name := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("name")))
	f.note("geocode", map[string]any{"name": name})
	all := []map[string]any{
		{"name": "Lisbon", "country": "Portugal", "admin1": "Lisbon", "latitude": 38.7167, "longitude": -9.1333, "timezone": "Europe/Lisbon"},
		{"name": "Lisbon", "country": "United States", "admin1": "Maine", "latitude": 44.0312, "longitude": -70.1045, "timezone": "America/New_York"},
		{"name": "Tokyo", "country": "Japan", "admin1": "Tokyo", "latitude": 35.6895, "longitude": 139.6917, "timezone": "Asia/Tokyo"},
		{"name": "Kathmandu", "country": "Nepal", "admin1": "Bagmati", "latitude": 27.7017, "longitude": 85.3206, "timezone": "Asia/Kathmandu"},
	}
	out := []map[string]any{}
	for _, p := range all {
		if strings.HasPrefix(strings.ToLower(p["name"].(string)), name) {
			out = append(out, p)
		}
	}
	fixJSON(w, 200, map[string]any{"results": out})
}

// ---------------------------------------------------------------- backup push

func (f *fixtures) github(w http.ResponseWriter, r *http.Request) {
	path := strings.TrimPrefix(r.URL.Path, "/github")
	f.note("github", map[string]any{"method": r.Method, "path": path})
	if r.Header.Get("Authorization") != "Bearer "+fixGitHubToken {
		fixJSON(w, 401, map[string]string{"message": "Bad credentials"})
		return
	}
	switch {
	case r.Method == "GET" && path == "/repos/"+fixGitHubRepo:
		fixJSON(w, 200, map[string]any{"full_name": fixGitHubRepo, "private": true})
	case r.Method == "GET" && path == "/repos/kindle/public":
		fixJSON(w, 200, map[string]any{"full_name": "kindle/public", "private": false})
	case strings.HasPrefix(path, "/repos/"+fixGitHubRepo+"/contents/"):
		f.mu.Lock()
		defer f.mu.Unlock()
		if r.Method == "GET" {
			if f.ghSHA == "" {
				fixJSON(w, 404, map[string]string{"message": "Not Found"})
				return
			}
			fixJSON(w, 200, map[string]any{"sha": f.ghSHA})
			return
		}
		var in struct{ Message, Content, SHA string }
		_ = json.NewDecoder(io.LimitReader(r.Body, 64<<20)).Decode(&in)
		raw, err := base64.StdEncoding.DecodeString(in.Content)
		if err != nil || !json.Valid(raw) || in.SHA != f.ghSHA {
			fixJSON(w, 422, map[string]string{"message": "bad content or sha"})
			return
		}
		f.ghSHA = fmt.Sprintf("sha%d", time.Now().UnixNano())
		fixJSON(w, 201, map[string]any{"content": map[string]any{"sha": f.ghSHA}})
	default:
		fixJSON(w, 404, map[string]string{"message": "Not Found"})
	}
}

func (f *fixtures) webdav(w http.ResponseWriter, r *http.Request) {
	user, pass, _ := r.BasicAuth()
	f.note("webdav", map[string]any{"method": r.Method, "path": r.URL.Path})
	if user != fixDavUser || pass != fixDavPass {
		w.WriteHeader(401)
		return
	}
	switch r.Method {
	case "MKCOL":
		w.WriteHeader(405) // the folder exists already
	case "PUT":
		b, _ := io.ReadAll(io.LimitReader(r.Body, 64<<20))
		if !json.Valid(b) {
			w.WriteHeader(400)
			return
		}
		f.mu.Lock()
		f.dav[r.URL.Path] = len(b)
		f.mu.Unlock()
		w.WriteHeader(201)
	default:
		w.WriteHeader(405)
	}
}

// ---------------------------------------------------------------- web content

// feed is a calendar with an event today, one tomorrow and a weekly one, in
// the sandbox's own time zone.
func (f *fixtures) feed(w http.ResponseWriter, r *http.Request) {
	f.note("feed", nil)
	loc := f.k.Location()
	if loc == nil {
		loc = time.Local
	}
	now := time.Now().In(loc)
	day := func(d int) string { return now.AddDate(0, 0, d).Format("20060102") }
	ev := func(uid, sum, start, end, extra string) string {
		return "BEGIN:VEVENT\r\nUID:" + uid + "\r\nSUMMARY:" + sum + "\r\nDTSTART:" + start + "\r\nDTEND:" + end + "\r\n" + extra + "END:VEVENT\r\n"
	}
	body := "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//KindleOS//Self-test//EN\r\nX-WR-CALNAME:Self-test Feed\r\n" +
		ev("st-1", "Feed lunch", day(0)+"T120000", day(0)+"T130000", "LOCATION:Cafe\r\n") +
		ev("st-2", "Feed meeting", day(1)+"T090000", day(1)+"T100000", "") +
		ev("st-3", "Feed weekly run", day(2)+"T070000", day(2)+"T073000", "RRULE:FREQ=WEEKLY;COUNT=4\r\n") +
		"END:VCALENDAR\r\n"
	w.Header().Set("Content-Type", "text/calendar; charset=utf-8")
	_, _ = w.Write([]byte(body))
}

func (f *fixtures) article(w http.ResponseWriter, r *http.Request) {
	f.note("article", nil)
	var p strings.Builder
	for i := 1; i <= 8; i++ {
		fmt.Fprintf(&p, "<p>Paragraph %d of the self-test article. It is long enough to read as an article and short enough to be quick.</p>", i)
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	_, _ = fmt.Fprintf(w, `<!DOCTYPE html><html><head><title>Self-test Article | Example</title><meta name="author" content="KindleOS"></head>
<body><nav>Menu Subscribe</nav><article><h1>Self-test Article</h1>%s</article><footer>Cookie settings</footer></body></html>`, p.String())
}

// Exchange rates that are easy to check by heart.
var fixRates = map[string]float64{"EUR": 1, "USD": 1.25, "GBP": 0.8, "CHF": 0.96, "JPY": 160, "CNY": 8, "AUD": 1.6, "CAD": 1.5,
	"SEK": 11.2, "PLN": 4.4, "TRY": 50, "INR": 100, "KWD": 0.375, "VND": 28000, "BTC": 0.00001}

func (f *fixtures) ratesOpen(w http.ResponseWriter, r *http.Request) {
	net, _ := f.ratesNet.Load().(string)
	f.note("rates", map[string]any{"from": "open", "query": r.URL.RawQuery})
	switch net {
	case "ecb", "down":
		http.Error(w, "stand-in is off", http.StatusServiceUnavailable)
	case "rubbish":
		_, _ = io.WriteString(w, "<html><title>Sign in to the hotel's Wi-Fi</title></html>")
	default:
		fixJSON(w, 200, map[string]any{"result": "success", "base_code": "EUR", "time_last_update_unix": time.Now().Unix(), "rates": fixRates})
	}
}

func (f *fixtures) ratesECB(w http.ResponseWriter, _ *http.Request) {
	net, _ := f.ratesNet.Load().(string)
	f.note("rates", map[string]any{"from": "ecb"})
	switch net {
	case "down":
		http.Error(w, "stand-in is off", http.StatusServiceUnavailable)
		return
	case "rubbish":
		_, _ = io.WriteString(w, "<html><title>Sign in to the hotel's Wi-Fi</title></html>")
		return
	}
	_, _ = fmt.Fprintf(w, `<?xml version="1.0" encoding="UTF-8"?><gesmes:Envelope xmlns:gesmes="http://www.gesmes.org/xml/2002-08-01" xmlns="http://www.ecb.int/vocabulary/2002-08-01/eurofxref"><Cube><Cube time='%s'>`, time.Now().UTC().Format("2006-01-02"))
	for _, c := range []string{"USD", "GBP", "CHF", "JPY", "CNY", "AUD", "CAD", "SEK", "PLN", "TRY", "INR"} {
		_, _ = fmt.Fprintf(w, "<Cube currency='%s' rate='%v'/>", c, fixRates[c]*2)
	}
	_, _ = io.WriteString(w, "</Cube></Cube></gesmes:Envelope>")
}
