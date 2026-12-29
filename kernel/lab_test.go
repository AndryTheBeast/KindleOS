package main

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"image/png"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"testing"
	"time"
)

// labBridge is a stand-in kosbridge: it hands out queued jobs, keeps the
// results, and serves a staged build.
type labBridge struct {
	mu      sync.Mutex
	jobs    []labJob
	results []map[string]any
	files   map[string][]byte
	damage  string   // a file served wrong
	asked   []string // the questions for a job, as they came
	drop    int      // so many results get no answer
	srv     *httptest.Server
}

func newLabBridge(t *testing.T) *labBridge {
	b := &labBridge{files: map[string][]byte{}}
	b.srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("X-Bridge-Token") != "tok" {
			w.WriteHeader(401)
			return
		}
		b.mu.Lock()
		defer b.mu.Unlock()
		switch r.URL.Path {
		case "/lab/next":
			b.asked = append(b.asked, r.URL.RawQuery)
			if len(b.jobs) == 0 {
				w.WriteHeader(204)
				return
			}
			j := b.jobs[0]
			b.jobs = b.jobs[1:]
			_ = json.NewEncoder(w).Encode(j)
		case "/lab/result":
			if b.drop > 0 {
				b.drop--
				w.WriteHeader(502)
				return
			}
			var m map[string]any
			_ = json.NewDecoder(r.Body).Decode(&m)
			b.results = append(b.results, m)
			_, _ = w.Write([]byte(`{"ok":true}`))
		case "/lab/build":
			files := map[string]any{}
			all := sha256.New()
			for n, c := range b.files {
				s := sha256.Sum256(c)
				files[n] = map[string]any{"sha": hex.EncodeToString(s[:]), "size": len(c)}
				all.Write(s[:])
			}
			_ = json.NewEncoder(w).Encode(map[string]any{"build": hex.EncodeToString(all.Sum(nil))[:16], "files": files})
		case "/lab/build/file":
			p := r.URL.Query().Get("path")
			c := b.files[p]
			if p == b.damage {
				c = append([]byte("x"), c[1:]...)
			}
			_, _ = w.Write(c)
		default:
			w.WriteHeader(404)
		}
	}))
	t.Cleanup(b.srv.Close)
	return b
}

func (b *labBridge) queue(j labJob) {
	b.mu.Lock()
	b.jobs = append(b.jobs, j)
	b.mu.Unlock()
}

func (b *labBridge) last() map[string]any {
	b.mu.Lock()
	defer b.mu.Unlock()
	if len(b.results) == 0 {
		return nil
	}
	return b.results[len(b.results)-1]
}

func labKernel(t *testing.T) (*Kernel, *labBridge) {
	t.Helper()
	k := newTestKernel(t)
	b := newLabBridge(t)
	_ = k.Secrets.Set(bridgeSecret, "tok")
	_ = k.Settings.Merge(map[string]any{"claude": map[string]any{"bridge": b.srv.URL}})
	return k, b
}

// answerShell plays the shell: each "lab" event with a rid gets fn's answer.
func answerShell(t *testing.T, k *Kernel, fn func(ev map[string]any) labReply) func() {
	stop := make(chan struct{})
	go func() {
		seen := map[string]bool{}
		for {
			select {
			case <-stop:
				return
			case <-time.After(5 * time.Millisecond):
			}
			k.Events.mu.Lock()
			evs := append([]Event(nil), k.Events.recent...)
			k.Events.mu.Unlock()
			for _, e := range evs {
				m, ok := e.Data.(map[string]any)
				rid, _ := m["rid"].(string)
				if e.Type != "lab" || !ok || rid == "" || seen[rid] {
					continue
				}
				seen[rid] = true
				k.Lab.reply(rid, fn(m))
			}
		}
	}()
	return func() { close(stop) }
}

func TestLabTurnsOnOnlyWhenPaired(t *testing.T) {
	k := newTestKernel(t)
	if err := k.Lab.setOn(true); err == nil || !strings.Contains(err.Error(), "Pair") {
		t.Fatalf("on without a bridge: %v", err)
	}
	_ = k.Secrets.Set(bridgeSecret, "tok")
	_ = k.Settings.Merge(map[string]any{"claude": map[string]any{"bridge": "http://127.0.0.1:9"}})
	if err := k.Lab.setOn(true); err != nil {
		t.Fatal(err)
	}
	st := k.Lab.status()
	if st["on"] != true || st["paired"] != true || !k.Lab.active() {
		t.Fatalf("status %v", st)
	}
	if u := k.Lab.until(); u < time.Now().Add(239*time.Minute).UnixMilli() || u > time.Now().Add(241*time.Minute).UnixMilli() {
		t.Fatalf("not four hours: %d", u)
	}
	// it runs out
	_ = k.Settings.Merge(map[string]any{"lab": map[string]any{"until": float64(time.Now().Add(-time.Second).UnixMilli())}})
	if k.Lab.active() || k.Lab.status()["on"] != false {
		t.Fatal("still on after its time")
	}
	// and turns itself off, telling the page (its switch follows: 26 Dec 2026)
	ctx, stop := context.WithCancel(context.Background())
	ran := make(chan struct{})
	go func() { k.Lab.RunCtx(ctx); close(ran) }()
	deadline := time.Now().Add(5 * time.Second)
	for k.Settings.Bool("lab.on", true) && time.Now().Before(deadline) {
		time.Sleep(20 * time.Millisecond)
	}
	stop()
	<-ran
	if k.Settings.Bool("lab.on", true) || k.Settings.Float("lab.until") != 0 {
		t.Fatalf("not turned off by itself: %v", k.Settings.Get("lab"))
	}
	told := false
	k.Events.mu.Lock()
	for _, e := range k.Events.recent {
		m, _ := e.Data.(map[string]any)
		if lab, ok := m["lab"].(map[string]any); ok && e.Type == "settings" && lab["on"] == false {
			told = true
		}
	}
	k.Events.mu.Unlock()
	if !told {
		t.Fatal("turned off, and the page was not told")
	}
	// never longer than four hours, whatever the settings say: an end written
	// past /api/lab (no question asked) is one that has passed
	_ = k.Lab.setOn(true)
	_ = k.Settings.Merge(map[string]any{"lab": map[string]any{"on": true, "until": float64(time.Now().Add(100 * 24 * time.Hour).UnixMilli())}})
	if k.Lab.active() || k.Lab.status()["on"] != false {
		t.Fatalf("on for a hundred days: %v", k.Lab.status())
	}
	_ = k.Settings.Merge(map[string]any{"lab": map[string]any{"on": true, "until": float64(time.Now().Add(239 * time.Minute).UnixMilli())}})
	if !k.Lab.active() {
		t.Fatal("off within its four hours")
	}
	// a long evening of it: eight hours, where its owner asked for them (28 Dec 2026), and never nine
	if err := k.Lab.setOnFor(true, 8); err != nil {
		t.Fatal(err)
	}
	if u := k.Lab.until(); u < time.Now().Add(479*time.Minute).UnixMilli() || u > time.Now().Add(481*time.Minute).UnixMilli() || k.Lab.status()["hours"] != 8.0 || !k.Lab.active() {
		t.Fatalf("not eight hours: %d %v", u, k.Lab.status())
	}
	_ = k.Settings.Merge(map[string]any{"lab": map[string]any{"until": float64(time.Now().Add(9 * time.Hour).UnixMilli())}})
	if k.Lab.active() {
		t.Fatal("on for nine hours where eight were asked for")
	}
	// a night of it: twelve hours
	if err := k.Lab.setOnFor(true, 12); err != nil {
		t.Fatal(err)
	}
	if u := k.Lab.until(); u < time.Now().Add(719*time.Minute).UnixMilli() || u > time.Now().Add(721*time.Minute).UnixMilli() || k.Lab.status()["hours"] != 12.0 || !k.Lab.active() {
		t.Fatalf("not twelve hours: %d %v", u, k.Lab.status())
	}
	// ...and never longer than those twelve
	_ = k.Settings.Merge(map[string]any{"lab": map[string]any{"until": float64(time.Now().Add(13 * time.Hour).UnixMilli())}})
	if k.Lab.active() {
		t.Fatal("on for thirteen hours")
	}
	// turned on again without a word about hours, it is four, and an end twelve hours off is one that has passed
	if err := k.Lab.setOn(true); err != nil || k.Lab.status()["hours"] != 4.0 {
		t.Fatalf("%v %v", err, k.Lab.status())
	}
	_ = k.Settings.Merge(map[string]any{"lab": map[string]any{"until": float64(time.Now().Add(12 * time.Hour).UnixMilli())}})
	if k.Lab.active() {
		t.Fatal("twelve hours where four were asked for")
	}
	// hours written past the question: twelve are the most, and any other number is four
	_ = k.Settings.Merge(map[string]any{"lab": map[string]any{"on": true, "hours": 99.0, "until": float64(time.Now().Add(5 * time.Hour).UnixMilli())}})
	if k.Lab.active() {
		t.Fatal("ninety-nine hours were taken for more than four")
	}
	// no other number of hours
	for _, h := range []int{1, 5, 9, 13, 24, -4, -8} {
		if err := k.Lab.setOnFor(true, h); err == nil || !strings.Contains(err.Error(), "4, 8 or 12 hours") {
			t.Fatalf("%d hours: %v", h, err)
		}
	}
	if err := k.Lab.setOnFor(true, 4); err != nil {
		t.Fatal(err)
	}
	// off: the next one is four hours again, whatever the last was
	_ = k.Lab.setOnFor(true, 12)
	_ = k.Lab.setOn(false)
	if k.Lab.status()["hours"] != 4.0 || k.Lab.until() != 0 {
		t.Fatalf("after off: %v", k.Lab.status())
	}
	// never in the Kids profile
	_ = k.Lab.setOn(true)
	_ = k.Settings.Merge(map[string]any{"kids": map[string]any{"on": true}})
	if k.Lab.active() {
		t.Fatal("on in the Kids profile")
	}
	if err := k.Lab.setOn(true); err == nil {
		t.Fatal("turned on in the Kids profile")
	}
	_ = k.Settings.Merge(map[string]any{"kids": map[string]any{"on": false}})
	if err := k.Lab.setOn(false); err != nil || k.Lab.until() != 0 {
		t.Fatalf("off: %v %d", err, k.Lab.until())
	}
}

func TestLabHoldsTheKindleAwakeAndTheWifi(t *testing.T) {
	k, dev, now := powerAt(t)
	_ = k.Secrets.Set(bridgeSecret, "tok")
	_ = k.Settings.Merge(map[string]any{"claude": map[string]any{"bridge": "http://127.0.0.1:9"},
		"batterySaver": map[string]any{"enabled": true, "idleMinutes": 10.0}})
	if err := k.Lab.setOn(true); err != nil {
		t.Fatal(err)
	}
	if by := k.awakeBy(); len(by) != 1 || by[0] != "lab" {
		t.Fatalf("awake by %v", by)
	}
	*now = now.Add(30 * time.Minute)
	k.Power.Tick()
	if !dev.Status().WifiOn {
		t.Fatal("the battery saver turned the Wi-Fi off during remote testing")
	}
	_ = k.Lab.setOn(false)
	if len(k.awakeBy()) != 0 {
		t.Fatalf("still awake by %v", k.awakeBy())
	}
	k.Power.Tick()
	if dev.Status().WifiOn {
		t.Fatal("the saver should work again once remote testing is off")
	}
}

func TestLabCommands(t *testing.T) {
	k, b := labKernel(t)
	_ = k.Lab.setOn(true)
	_ = k.KV.Put("todo", "items", json.RawMessage(`[{"id":"t1","text":"milk"}]`))
	_ = os.MkdirAll(filepath.Join(k.Root, "logs"), 0o755)
	_ = os.WriteFile(filepath.Join(k.Root, "logs", "kosd.log"), []byte("one\ntwo\nthree\n"), 0o644)

	run := func(j labJob) map[string]any {
		t.Helper()
		b.queue(j)
		k.Lab.Once()
		r := b.last()
		if r == nil || r["id"] != j.ID {
			t.Fatalf("%s: no result (%v)", j.Cmd, r)
		}
		return r
	}
	r := run(labJob{ID: "1", Cmd: "facts"})
	d, _ := r["data"].(map[string]any)
	if r["ok"] != true || d["version"] != Version || d["sim"] != true || len(d["screen"].([]any)) != 2 {
		t.Fatalf("facts %v", r)
	}
	r = run(labJob{ID: "2", Cmd: "kv", Args: map[string]any{"app": "todo", "key": "items"}})
	if !strings.Contains(labJSON(r["data"]), `"milk"`) {
		t.Fatalf("kv %v", r)
	}
	r = run(labJob{ID: "3", Cmd: "log", Args: map[string]any{"lines": 2.0}})
	if r["data"].(map[string]any)["text"] != "two\nthree\n" {
		t.Fatalf("log %q", r["data"])
	}
	r = run(labJob{ID: "4", Cmd: "nonsense"})
	if r["ok"] != false || !strings.Contains(r["error"].(string), "no such command") {
		t.Fatalf("unknown command %v", r)
	}
	// a screenshot: a PNG, with what was open (the shell answers "where")
	stop := answerShell(t, k, func(ev map[string]any) labReply {
		switch ev["op"] {
		case "where":
			return labReply{OK: true, Data: json.RawMessage(`{"app":"todo","title":"To-Do"}`)}
		case "touch":
			return labReply{OK: true, Data: json.RawMessage(labJSON(ev))}
		case "boom":
			return labReply{OK: false, Error: "no such thing on screen"}
		}
		return labReply{OK: true, Data: json.RawMessage(`{"done":true}`)}
	})
	defer stop()
	r = run(labJob{ID: "5", Cmd: "screenshot"})
	raw, err := jsonBytes(r["file"])
	if err != nil || r["ok"] != true {
		t.Fatalf("screenshot %v %v", r["error"], err)
	}
	if img, err := png.Decode(bytes.NewReader(raw)); err != nil || img.Bounds().Dx() != 1072 {
		t.Fatalf("not the screen as a PNG: %v", err)
	}
	if d := r["data"].(map[string]any); d["app"] != "todo" || d["title"] != "To-Do" {
		t.Fatalf("caption %v", d)
	}
	if _, err := os.Stat(filepath.Join(k.Root, "documents", "screenshots")); err == nil {
		t.Fatal("a lab screenshot landed in the person's Screenshots")
	}
	r = run(labJob{ID: "6", Cmd: "shell", Args: map[string]any{"op": "launch", "app": "todo"}})
	if r["ok"] != true || r["data"].(map[string]any)["done"] != true {
		t.Fatalf("shell %v", r)
	}
	r = run(labJob{ID: "7", Cmd: "shell", Args: map[string]any{"op": "boom"}})
	if r["ok"] != false || r["error"] != "no such thing on screen" {
		t.Fatalf("shell error %v", r)
	}
	// the simulator plays touches in the shell
	r = run(labJob{ID: "8", Cmd: "swipe", Args: map[string]any{"x1": 10.0, "y1": 20.0, "x2": 500.0, "y2": 20.0}})
	if r["ok"] != true || !strings.Contains(labJSON(r["data"]), `"points":[[10,20],[500,20]]`) || !strings.Contains(labJSON(r["data"]), `"ms":300`) {
		t.Fatalf("swipe %v", r)
	}
	r = run(labJob{ID: "9", Cmd: "touch", Args: map[string]any{"y": 20.0}})
	if r["ok"] != false {
		t.Fatalf("a touch without x %v", r)
	}
	r = run(labJob{ID: "10", Cmd: "device"})
	if c := r["data"].(map[string]any)["counts"].(map[string]any); r["ok"] != true || c["skip"] == nil || c["pass"] != nil {
		t.Fatalf("device checks in the simulator are skipped: %v", r)
	}
	r = run(labJob{ID: "11", Cmd: "restart"})
	if r["ok"] != false {
		t.Fatalf("the simulator restarted itself: %v", r)
	}
	if k.Lab.status()["count"].(int) != 11 {
		t.Fatalf("count %v", k.Lab.status())
	}
}

// Each question for a job says which kosd asks and what it got last, so the
// bridge can hand a lost one out again; a result is sent up to three times.
func TestLabSaysWhatItHas(t *testing.T) {
	old := labRetry
	labRetry = 0
	defer func() { labRetry = old }()
	k, b := labKernel(t)
	k.Lab.Once()
	b.queue(labJob{ID: "j 1", Cmd: "facts"})
	b.drop = 2
	k.Lab.Once()
	if r := b.last(); r == nil || r["id"] != "j 1" {
		t.Fatalf("the third try got through? %v", r)
	}
	b.queue(labJob{ID: "j2", Cmd: "facts"})
	b.drop = 3
	k.Lab.Once()
	k.Lab.Once()
	run := regexp.MustCompile(`&run=(\w+)&had=`).FindStringSubmatch(b.asked[0])
	if run == nil {
		t.Fatal(b.asked[0])
	}
	for i, had := range []string{"", "", "j+1", "j2"} {
		if want := "&run=" + run[1] + "&had=" + had; !strings.HasSuffix(b.asked[i], want) {
			t.Errorf("question %d: %s, not …%s", i, b.asked[i], want)
		}
	}
	if len(b.results) != 1 || b.drop != 0 {
		t.Errorf("%d results, %d drops left", len(b.results), b.drop)
	}
}

func TestLabShellTimesOut(t *testing.T) {
	k, _ := labKernel(t)
	if _, err := k.Lab.shell(map[string]any{"op": "where"}, 50*time.Millisecond); err == nil || !strings.Contains(err.Error(), "didn’t answer") {
		t.Fatalf("no shell: %v", err)
	}
	if k.Lab.reply("r-nobody", labReply{OK: true}) {
		t.Fatal("a reply nobody waits for was taken")
	}
}

func TestLabInstallFetchesWhatChanged(t *testing.T) {
	k, b := labKernel(t)
	_ = k.Lab.setOn(true)
	same := []byte("<html>same</html>")
	_ = os.WriteFile(filepath.Join(k.Root, "ui", "index.html"), same, 0o644)
	b.files = map[string][]byte{"ui/index.html": same, "ui/js/new.js": []byte("var x = 1;"), "bin/kosd": []byte("\x7fELF…")}
	b.queue(labJob{ID: "i1", Cmd: "install"})
	k.Lab.Once()
	r := b.last()
	d, _ := r["data"].(map[string]any)
	if r["ok"] != true || d["changed"] != 2.0 || d["sim"] != true || !strings.Contains(labJSON(d["files"]), "ui/js/new.js") {
		t.Fatalf("install %v", r)
	}
	if _, err := os.Stat(filepath.Join(k.Root, "ui", "js", "new.js")); err == nil {
		t.Fatal("the simulator replaced its files")
	}
	// a damaged file stops it before anything changes
	b.damage = "bin/kosd"
	b.queue(labJob{ID: "i2", Cmd: "install"})
	k.Lab.Once()
	if r := b.last(); r["ok"] != false || !strings.Contains(r["error"].(string), "damaged") {
		t.Fatalf("damaged %v", r)
	}
	// a path outside the shell, kosd and the store is refused
	b.damage = ""
	b.files["config/settings.json"] = []byte("{}")
	b.queue(labJob{ID: "i3", Cmd: "install"})
	k.Lab.Once()
	if r := b.last(); r["ok"] != false || !strings.Contains(r["error"].(string), "may not write") {
		t.Fatalf("config %v", r)
	}
}

func TestLabReportsAnInstallAfterTheRestart(t *testing.T) {
	k, b := labKernel(t)
	_ = os.WriteFile(filepath.Join(k.Root, "BUILD"), []byte("abc\n"), 0o644)
	put := func(job swapJob, state string) {
		_ = os.MkdirAll(k.swapDir(), 0o755)
		rec, _ := json.Marshal(job)
		_ = os.WriteFile(filepath.Join(k.swapDir(), "job.json"), rec, 0o644)
		_ = os.WriteFile(filepath.Join(k.swapDir(), "state"), []byte(state+"\n"), 0o644)
	}
	j9 := swapJob{ID: "j9", Kind: "lab", Build: "abc", Files: 1, At: time.Now().UnixMilli()}
	for _, going := range []string{"copying", "moving", "trying 1"} {
		put(j9, going)
		k.Lab.reportInstall()
		if b.last() != nil {
			t.Fatal("reported before the script's verdict")
		}
	}
	put(j9, "ok")
	k.Lab.reportInstall()
	r := b.last()
	if r == nil || r["id"] != "j9.done" || r["ok"] != true || r["data"].(map[string]any)["build"] != "abc" {
		t.Fatalf("report %v", r)
	}
	k.Lab.reportInstall()
	if len(b.results) != 1 {
		t.Fatal("reported twice")
	}
	// a rollback is reported as a failure
	put(swapJob{ID: "j10", Kind: "lab", Build: "def"}, "back the new version didn’t start")
	k.Lab.reportInstall()
	if r := b.last(); r["id"] != "j10.done" || r["ok"] != false || !strings.Contains(r["error"].(string), "rolled back: the new version") {
		t.Fatalf("rollback %v", r)
	}
	// an update isn't the lab's to report
	put(swapJob{ID: "u1", Kind: "update", Build: "ghi"}, "ok")
	k.Lab.reportInstall()
	if len(b.results) != 2 {
		t.Fatal("the lab told of an update")
	}
}

// What a kosd from before swap.go left behind is told once and cleared away.
func TestLabReportsAnInstallOfTheOldKind(t *testing.T) {
	k, b := labKernel(t)
	c := func(n string) string { return filepath.Join(k.Root, "cache", n) }
	_ = os.MkdirAll(c("lab-prev"), 0o755)
	_ = os.WriteFile(c("lab-install.json"), []byte(`{"id":"j1","build":"abc","files":["bin/kosd"],"at":1}`), 0o644)
	k.Lab.labLegacy()
	if b.last() != nil {
		t.Fatal("reported before the script's verdict")
	}
	_ = os.WriteFile(c("lab-install.state"), []byte("ok\n"), 0o644)
	k.Lab.labLegacy()
	if r := b.last(); r == nil || r["id"] != "j1.done" || r["ok"] != true {
		t.Fatalf("report %v", r)
	}
	for _, n := range []string{"lab-install.json", "lab-install.state", "lab-prev"} {
		if _, err := os.Stat(c(n)); err == nil {
			t.Errorf("%s stayed", n)
		}
	}
	k.Lab.labLegacy()
	if len(b.results) != 1 {
		t.Fatal("reported twice")
	}
}

func TestLabPaths(t *testing.T) {
	for rel, ok := range map[string]bool{"ui/index.html": true, "bin/kosd": true, "store/apps/x/app.js": true,
		"ui/token.js": false, "config/settings.json": false, "../etc/passwd": false, "/bin/sh": false,
		"ui/../config/x": false, "data/todo/items.json": false, "ui\\x": false, "": false} {
		if labRel(rel) != ok {
			t.Errorf("labRel(%q) = %v", rel, !ok)
		}
	}
	if !strings.Contains(labArgsLog(map[string]any{"js": strings.Repeat("a", 100)}), "…") {
		t.Error("long arguments are not cut in the log")
	}
}

func TestLabRoutes(t *testing.T) {
	k, _ := labKernel(t)
	h := k.Routes()
	call := func(method, path, body string) (int, map[string]any) {
		req := httptest.NewRequest(method, path, strings.NewReader(body))
		w := httptest.NewRecorder()
		h.ServeHTTP(w, req)
		var m map[string]any
		_ = json.Unmarshal(w.Body.Bytes(), &m)
		return w.Code, m
	}
	if c, m := call("POST", "/api/lab", `{"on":true}`); c != 200 || m["on"] != true {
		t.Fatalf("on %d %v", c, m)
	}
	if c, m := call("GET", "/api/lab", ""); c != 200 || m["until"].(float64) == 0 {
		t.Fatalf("status %d %v", c, m)
	}
	if c, m := call("POST", "/api/lab/reply", `{"rid":"r1","ok":true}`); c != 200 || m["ok"] != false {
		t.Fatalf("reply %d %v", c, m)
	}
	_ = k.Settings.Merge(map[string]any{"kids": map[string]any{"on": true}})
	if c, _ := call("POST", "/api/lab", `{"on":true}`); c != 403 {
		t.Fatalf("the Kids profile turned it on: %d", c)
	}
	_ = k.Settings.Merge(map[string]any{"kids": map[string]any{"on": false}})
	if c, m := call("POST", "/api/lab", `{"on":false}`); c != 200 || m["on"] != false {
		t.Fatalf("off %d %v", c, m)
	}
	if c, m := call("GET", "/api/ping", ""); c != 200 || m["build"] != "" {
		t.Fatalf("ping has no build %v", m)
	}
}

// jsonBytes reads a []byte that went through JSON (base64).
func jsonBytes(v any) ([]byte, error) {
	var b []byte
	err := json.Unmarshal([]byte(labJSON(v)), &b)
	return b, err
}

func labJSON(v any) string { b, _ := json.Marshal(v); return string(b) }
