package main

import (
	"archive/zip"
	"bytes"
	"crypto/ed25519"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/AndryTheBeast/KindleOS/kernel/osup"
)

// releases is GitHub as the updater sees it, with a release that can be
// spoiled in every way.
type releases struct {
	t    *testing.T
	srv  *httptest.Server
	key  ed25519.PrivateKey
	pub  string
	list *osup.List

	mu       sync.Mutex
	raw, sig []byte
	pkg      []byte
	none     bool // nothing published yet
	unsigned bool
	status   int           // answered to everything
	cutAt    int           // the package breaks off here, each time
	whole    bool          // no Range: whole files only
	slow     time.Duration // between two pieces of the package
	asked    []string
	agents   map[string]bool
}

func newReleases(t *testing.T, version string, files map[string]string) *releases {
	t.Helper()
	pub, key, _ := ed25519.GenerateKey(nil)
	r := &releases{t: t, key: key, pub: base64.StdEncoding.EncodeToString(pub), agents: map[string]bool{}}
	r.publish(version, files)
	r.srv = httptest.NewServer(http.HandlerFunc(r.serve))
	t.Cleanup(r.srv.Close)
	return r
}

func (r *releases) publish(version string, files map[string]string) {
	var b bytes.Buffer
	z := zip.NewWriter(&b)
	l := &osup.List{Format: 1, Version: version, Date: "2026-12-26", Notes: []string{"A first thing", "And another"}, Package: "KindleOS-" + version + ".zip", Data: 1, Files: map[string]osup.File{}}
	for n, body := range files {
		w, _ := z.Create(n)
		_, _ = w.Write([]byte(body))
		l.Files[n], _ = osup.Sum(strings.NewReader(body))
	}
	_ = z.Close()
	f, _ := osup.Sum(bytes.NewReader(b.Bytes()))
	l.SHA, l.Size, l.Build = f.SHA, f.Size, osup.Build(l.Files)
	r.list, r.pkg = l, b.Bytes()
	r.sign()
}

func (r *releases) sign() {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.raw, _ = json.Marshal(r.list)
	r.sig = osup.Sign(r.raw, r.key)
}

func (r *releases) serve(w http.ResponseWriter, req *http.Request) {
	r.mu.Lock()
	r.asked = append(r.asked, req.URL.Path)
	r.agents[req.Header.Get("User-Agent")+"|"+req.Header.Get("Authorization")] = true
	raw, sig, pkg, cut, slow := r.raw, r.sig, r.pkg, r.cutAt, r.slow
	none, status, whole, unsigned := r.none, r.status, r.whole, r.unsigned
	r.mu.Unlock()
	switch {
	case status != 0:
		w.WriteHeader(status)
	case none:
		http.NotFound(w, req)
	case req.URL.Path == "/latest/download/update.json":
		_, _ = w.Write(raw)
	case req.URL.Path == "/latest/download/update.json.sig" && !unsigned:
		_, _ = w.Write(sig)
	case req.URL.Path == "/download/v"+r.list.Version+"/"+r.list.Package:
		from := 0
		if h := req.Header.Get("Range"); h != "" && !whole {
			_, _ = fmt.Sscanf(h, "bytes=%d-", &from)
			w.Header().Set("Content-Range", fmt.Sprintf("bytes %d-%d/%d", from, len(pkg)-1, len(pkg)))
			w.Header().Set("Content-Length", fmt.Sprint(len(pkg)-from))
			w.WriteHeader(http.StatusPartialContent)
		} else {
			w.Header().Set("Content-Length", fmt.Sprint(len(pkg)))
		}
		for n := from; n < len(pkg); n += 1000 {
			if cut > 0 && n-from >= cut {
				panic(http.ErrAbortHandler)
			}
			_, _ = w.Write(pkg[n:min(n+1000, len(pkg))])
			w.(http.Flusher).Flush()
			time.Sleep(slow)
		}
	default:
		http.NotFound(w, req)
	}
}

// newBuild is a small but whole KindleOS.
func newBuild(mark string) map[string]string {
	return map[string]string{"kindleos/bin/kosd": "kosd " + mark, "kindleos/bin/start.sh": "start " + mark, "kindleos/ui/index.html": "page " + mark, "kindleos/ui/VERSION": mark,
		"kindleos/ui/js/same.js": "the same", "documents/KindleOS.sh": "launcher", "kindleos/ui/js/large.js": mark + strings.Repeat(" padding that differs "+mark, 20)}
}

// updKernel stands beside documents/ and extensions/, as on the Kindle.
func updKernel(t *testing.T, r *releases) *Kernel {
	t.Helper()
	k := newTestKernel(t)
	for n, body := range newBuild("old") {
		p := k.place(n)
		if strings.HasPrefix(n, "documents/") { // (the test's folder has other tests' folders beside it)
			continue
		}
		_ = os.MkdirAll(filepath.Dir(p), 0o755)
		_ = os.WriteFile(p, []byte(body), 0o644)
	}
	if r != nil {
		k.ext = map[string]string{"releases": r.srv.URL}
		k.Update.setKey(r.pub)
	}
	return k
}

// wait: until it is through; it says go as the shell does.
func (u *Updater) wait(t *testing.T) map[string]any {
	t.Helper()
	for end := time.Now().Add(20 * time.Second); time.Now().Before(end); time.Sleep(5 * time.Millisecond) {
		_ = u.Go()
		if s := u.Status(); s["state"] == "" {
			return s
		}
	}
	t.Fatalf("still busy: %v", u.Status())
	return nil
}

func version(t *testing.T, v string) {
	old := Version
	Version = v
	t.Cleanup(func() { Version = old })
}

func TestUpdateLooks(t *testing.T) {
	version(t, "0.1.0")
	r := newReleases(t, "0.2.0", newBuild("new"))
	k := updKernel(t, r)
	u := k.Update
	_ = k.Secrets.Set("github", "ghp_secret")
	if err := u.Look(); err != nil {
		t.Fatal(err)
	}
	s := u.Status()
	f, _ := s["found"].(*updateFound)
	if f == nil || f.Version != "0.2.0" || len(f.Notes) != 2 || f.Size != r.list.Size || s["error"] != "" || s["looked"].(int64) == 0 {
		t.Fatalf("%+v", s)
	}
	for a := range r.agents {
		if a != "KindleOS|" {
			t.Errorf("it told more than it should: %q", a)
		}
	}
	// it is in the notifications, once, and leads there
	n := u.notice()
	if n == nil || n.ID != "update:0.2.0" || n.App != "settings" || !strings.Contains(n.Title, "0.2.0") {
		t.Fatalf("%+v", n)
	}
	at := f.At
	_ = u.Look()
	if u.kept.Found.At != at {
		t.Error("the same release counts as a new one")
	}
	// kept across a restart; once installed it is no news any more
	if again := NewUpdater(k); again.kept.Found == nil {
		t.Error("forgotten at a restart")
	}
	Version = "0.2.0"
	if again := NewUpdater(k); again.kept.Found != nil {
		t.Error("offers what is installed")
	}
	if err := u.Look(); err != nil || u.kept.Found != nil {
		t.Error("offers what is installed", err)
	}
	// an older one than this is nothing to offer
	Version = "0.3.0-dev"
	if err := u.Look(); err != nil || u.Status()["found"].(*updateFound) != nil || u.Status()["test"] != true {
		t.Error("offers an older version", err)
	}
}

func TestUpdateLookFails(t *testing.T) {
	version(t, "0.1.0")
	for name, c := range map[string]struct {
		spoil func(r *releases, k *Kernel)
		say   string
	}{
		"no release yet":     {func(r *releases, k *Kernel) { r.none = true }, "no release"},
		"no Wi-Fi":           {func(r *releases, k *Kernel) { r.srv.Close() }, "reach"},
		"GitHub is down":     {func(r *releases, k *Kernel) { r.status = 503 }, "503"},
		"another key":        {func(r *releases, k *Kernel) { _, r.key, _ = ed25519.GenerateKey(nil); r.sign() }, "isn’t signed"},
		"not signed":         {func(r *releases, k *Kernel) { r.unsigned = true }, "isn’t signed"},
		"a hotel’s page":     {func(r *releases, k *Kernel) { r.raw = []byte("<!DOCTYPE html><html><body>Sign in</body></html>") }, "sign"},
		"a changed list":     {func(r *releases, k *Kernel) { r.raw = bytes.Replace(r.raw, []byte("0.2.0"), []byte("0.9.0"), 1) }, "isn’t signed"},
		"signed but damaged": {func(r *releases, k *Kernel) { r.list.Build = "x"; r.sign() }, "damaged"},
		"writes elsewhere": {func(r *releases, k *Kernel) {
			r.list.Files["documents/x.txt"] = r.list.Files["kindleos/ui/VERSION"]
			r.sign()
		}, "damaged"},
		"no key in it": {func(r *releases, k *Kernel) { k.Update.setKey("") }, "no release key"},
	} {
		t.Run(name, func(t *testing.T) {
			r := newReleases(t, "0.2.0", newBuild("new"))
			k := updKernel(t, r)
			c.spoil(r, k)
			err := k.Update.Look()
			if err == nil || !strings.Contains(strings.ToLower(err.Error()), strings.ToLower(c.say)) {
				t.Fatalf("says %v", err)
			}
			if s := k.Update.Status(); s["found"].(*updateFound) != nil || s["state"] != "" || s["error"] != err.Error() {
				t.Fatalf("%v", s)
			}
			// and nothing of it can be installed
			_ = k.Update.Start("0.2.0")
			if s := k.Update.wait(t); s["last"].(*updateLast) != nil {
				t.Fatal("installed all the same")
			}
			// what was found before stays, unless there is no release at all
			k.Update.kept.Found = &updateFound{Version: "0.2.0", At: 5}
			_ = k.Update.Look()
			if have := k.Update.kept.Found != nil; have == (name == "no release yet") {
				t.Errorf("found: %v", have)
			}
		})
	}
}

func TestUpdateInstalls(t *testing.T) {
	version(t, "0.1.0")
	r := newReleases(t, "0.2.0", newBuild("new"))
	k := updKernel(t, r)
	u := k.Update
	if err := u.Start("0.2.0"); err != nil {
		t.Fatal(err)
	}
	if err := u.Start("0.2.0"); err != errSwapBusy {
		t.Fatalf("tapped twice: %v", err)
	}
	s := u.wait(t)
	l := s["last"].(*updateLast)
	if s["error"] != "" || l == nil || !l.OK || l.From != "0.1.0" || l.To != "0.2.0" || len(l.Notes) != 2 || l.Seen {
		t.Fatalf("%+v %+v", s, l)
	}
	// a backup was made first; the simulator replaced nothing and left nothing
	if b := k.listBackups(); len(b) != 1 || b[0].Kind != "update" {
		t.Fatalf("%+v", b)
	}
	if read(t, k.place("kindleos/bin/kosd")) != "kosd old" {
		t.Fatal("the simulator replaced its files")
	}
	if _, err := os.Stat(k.swapStage()); err == nil {
		t.Fatal("the stage stayed")
	}
	if u.dueAt(wall()) {
		t.Error("looks again at once")
	}
	if w := u.kept.Found; w != nil {
		t.Error("still offered")
	}
}

func TestUpdateFails(t *testing.T) {
	version(t, "0.1.0")
	big := newBuild("new")
	for i := 0; i < 40; i++ {
		big[fmt.Sprintf("kindleos/ui/js/f%d.js", i)] = fmt.Sprintf("%x", bytes.Repeat([]byte{byte(i * 7), byte(i * 13), byte(i)}, 60)) + strings.Repeat(fmt.Sprint(i*i*977), 80)
	}
	for name, c := range map[string]struct {
		spoil func(r *releases, k *Kernel)
		say   string // "": it must go well
	}{
		"breaks off, goes on": {func(r *releases, k *Kernel) { r.cutAt = 4000 }, ""},
		"no Range":            {func(r *releases, k *Kernel) { r.whole = true }, ""},
		"damaged on the way": {func(r *releases, k *Kernel) {
			r.pkg = append([]byte(nil), r.pkg...)
			r.pkg[len(r.pkg)/2] ^= 8
		}, "damaged"},
		"shorter than said": {func(r *releases, k *Kernel) { r.pkg = r.pkg[:len(r.pkg)-50] }, "damaged"},
		"longer than said":  {func(r *releases, k *Kernel) { r.pkg = append(append([]byte(nil), r.pkg...), make([]byte, 5000)...) }, "larger than"},
		"a file is missing": {func(r *releases, k *Kernel) {
			r.list.Files["kindleos/ui/js/none.js"] = r.list.Files["kindleos/bin/kosd"]
			r.list.Build = osup.Build(r.list.Files)
			r.sign()
		}, "damaged"},
		"a file is another": {func(r *releases, k *Kernel) {
			r.list.Files["kindleos/ui/index.html"] = osup.File{SHA: r.list.Files["kindleos/bin/kosd"].SHA, Size: r.list.Files["kindleos/ui/index.html"].Size}
			r.list.Build = osup.Build(r.list.Files)
			r.sign()
		}, "damaged"},
		"not a zip": {func(r *releases, k *Kernel) {
			r.pkg = []byte(strings.Repeat("no zip ", 50))
			f, _ := osup.Sum(bytes.NewReader(r.pkg))
			r.list.SHA, r.list.Size = f.SHA, f.Size
			r.sign()
		}, "damaged"},
		"needs one between": {func(r *releases, k *Kernel) { r.list.After = "0.1.5"; r.sign() }, "can’t follow"},
		"another came out":  {func(r *releases, k *Kernel) { r.publish("0.2.1", big) }, "0.2.1 came out"},
		"an older one":      {func(r *releases, k *Kernel) { r.publish("0.0.9", big) }, "newest version"},
		"package gone":      {func(r *releases, k *Kernel) { r.list.Package = "KindleOS-x.zip"; r.sign(); r.list.Package = "gone" }, "404"},
		"a flat battery":    {func(r *releases, k *Kernel) { k.Dev.(*SimDevice).st.Battery = 12 }, "12%"},
		"an alarm is near": {func(r *releases, k *Kernel) {
			at := wall().Add(6 * time.Minute)
			putKV(t, k, "clock", "alarms", []alarmDef{{ID: "a1", Time: at.Format("15:04"), On: true}})
		}, "alarm"},
		"a timer is near": {func(r *releases, k *Kernel) {
			_ = k.KV.Put("clock", "timer", json.RawMessage(fmt.Sprintf(`{"state":"run","end":%d}`, wall().Add(5*time.Minute).UnixMilli())))
		}, "timer"},
		"no backup": {func(r *releases, k *Kernel) { _ = os.WriteFile(k.backupDir(), []byte("in the way"), 0o644) }, "backup"},
	} {
		t.Run(name, func(t *testing.T) {
			r := newReleases(t, "0.2.0", big)
			k := updKernel(t, r)
			c.spoil(r, k)
			err := k.Update.Start("0.2.0")
			s := k.Update.wait(t)
			got := fmt.Sprint(s["error"])
			if err != nil {
				got = err.Error()
			}
			if c.say == "" {
				if l := s["last"].(*updateLast); got != "" || l == nil || !l.OK {
					t.Fatalf("%q %+v", got, l)
				}
			} else if !strings.Contains(got, c.say) || s["last"].(*updateLast) != nil {
				t.Fatalf("says %q", got)
			}
			if _, err := os.Stat(k.swapStage()); err == nil {
				t.Error("the stage stayed")
			}
			if left, _ := filepath.Glob(filepath.Join(k.swapDir(), "*.part")); len(left) > 0 {
				t.Error("the package stayed")
			}
			if k.downloads.Load() != 0 {
				t.Error("still counted as a download: the Kindle never sleeps")
			}
			if read(t, k.place("kindleos/bin/kosd")) != "kosd old" {
				t.Error("something was changed")
			}
		})
	}
}

func TestUpdateStops(t *testing.T) {
	version(t, "0.1.0")
	r := newReleases(t, "0.2.0", newBuild("new"))
	r.slow = 300 * time.Millisecond
	k := updKernel(t, r)
	u := k.Update
	if u.Stop() == nil {
		t.Error("stopped nothing")
	}
	if err := u.Start(""); err != nil {
		t.Fatal(err)
	}
	time.Sleep(100 * time.Millisecond)
	if err := u.Stop(); err != nil {
		t.Fatal(err)
	}
	if s := u.wait(t); s["error"] != "" || s["last"].(*updateLast) != nil {
		t.Fatalf("%v", s)
	}
	if len(k.listBackups()) != 0 {
		t.Error("a backup for nothing")
	}
}

// The shell is asked first; with no answer nothing is touched.
func TestUpdateWaitsForThePage(t *testing.T) {
	version(t, "0.1.0")
	was := updateHold
	updateHold = 300 * time.Millisecond
	defer func() { updateHold = was }()
	r := newReleases(t, "0.2.0", newBuild("new"))
	k := updKernel(t, r)
	u := k.Update
	if u.Go() == nil {
		t.Error("began nothing")
	}
	until := func(state string) {
		for end := time.Now().Add(5 * time.Second); u.Status()["state"] != state; time.Sleep(time.Millisecond) {
			if time.Now().After(end) {
				t.Fatalf("never %q: %v", state, u.Status())
			}
		}
	}
	_ = u.Start("")
	until("ready")
	until("")
	if s := u.Status(); !strings.Contains(fmt.Sprint(s["error"]), "unsaved") || s["last"].(*updateLast) != nil || len(k.listBackups()) != 0 {
		t.Fatalf("%v", s)
	}
	// it can be stopped while it waits
	updateHold = 10 * time.Second
	_ = u.Start("")
	until("ready")
	if err := u.Stop(); err != nil {
		t.Fatal(err)
	}
	until("")
	if s := u.Status(); s["error"] != "" || s["last"].(*updateLast) != nil {
		t.Fatalf("%v", s)
	}
	_ = u.Start("")
	until("ready")
	if u.Go() != nil {
		t.Error("said go")
	}
	_ = u.Go()
	if l := u.wait(t)["last"].(*updateLast); l == nil || !l.OK {
		t.Fatalf("%+v", l)
	}
}

func TestUpdateDue(t *testing.T) {
	version(t, "0.1.0")
	k := updKernel(t, nil)
	u := k.Update
	now := wall()
	if len(u.pub) != 32 {
		t.Fatal("kernel/update.pub holds no release key: no Kindle could check an update")
	}
	u.setKey("") // a build made by hand, without one
	if u.dueAt(now) {
		t.Fatal("asks without a key")
	}
	u.setKey(base64.StdEncoding.EncodeToString(make([]byte, 32)))
	ago := func(d time.Duration) int64 { return now.Add(-d).UnixMilli() }
	for _, c := range []struct {
		looked, tried int64
		due           bool
	}{{0, 0, true}, {ago(time.Hour), ago(time.Hour), false}, {ago(25 * time.Hour), ago(25 * time.Hour), true},
		{ago(25 * time.Hour), ago(time.Hour), false}, {ago(-48 * time.Hour), ago(-48 * time.Hour), true}} {
		u.kept.Looked, u.kept.Tried = c.looked, c.tried
		if got := u.dueAt(now); got != c.due {
			t.Errorf("%+v: %v", c, got)
		}
	}
	u.kept.Looked, u.kept.Tried = 0, 0
	_ = k.Settings.Merge(map[string]any{"update": map[string]any{"look": false}})
	if u.dueAt(now) {
		t.Error("asks although switched off")
	}
	u.kept.Found = &updateFound{Version: "0.2.0"}
	if u.notice() != nil {
		t.Error("tells although switched off")
	}
}

// The script's verdict is kept for the owner, once, by whichever kosd runs.
func TestUpdateSettles(t *testing.T) {
	version(t, "0.2.0")
	k := updKernel(t, nil)
	put := func(j swapJob, state string) {
		_ = os.MkdirAll(k.swapDir(), 0o755)
		b, _ := json.Marshal(j)
		_ = os.WriteFile(filepath.Join(k.swapDir(), "job.json"), b, 0o644)
		_ = os.WriteFile(filepath.Join(k.swapDir(), "state"), []byte(state+"\n"), 0o644)
	}
	j := swapJob{ID: "u", Kind: "update", Version: "0.2.0", From: swapAbout{Version: "0.1.0"}, At: 77, Notes: []string{"x"}}
	put(j, "trying 1")
	k.Update.kept.Found = &updateFound{Version: "0.2.0"}
	go func() {
		time.Sleep(60 * time.Millisecond)
		put(j, "ok")
	}()
	k.Update.settle(10 * time.Millisecond)
	l := k.Update.kept.Last
	if l == nil || !l.OK || l.From != "0.1.0" || l.To != "0.2.0" || k.Update.kept.Found != nil {
		t.Fatalf("%+v", l)
	}
	l.Seen = true
	k.Sim = false
	k.Update.settle(time.Millisecond)
	if !k.Update.kept.Last.Seen {
		t.Error("told twice")
	}
	// put back: with why, and it is still offered
	Version = "0.1.0"
	j.At = 78
	k.Update.kept.Found = &updateFound{Version: "0.2.0"}
	put(j, "back the new version didn’t start")
	k.Update.settle(time.Millisecond)
	if l := k.Update.kept.Last; l.OK || l.Why != "the new version didn’t start" || l.Seen || k.Update.kept.Found == nil {
		t.Fatalf("%+v", l)
	}
	k.Sim = true
}

// Go back: the version before lies in prev/, and is put in place like an update.
func TestUpdateBack(t *testing.T) {
	version(t, "0.2.0")
	k := updKernel(t, nil)
	if err := k.Update.Back(); err == nil {
		t.Fatal("went back to nothing")
	}
	w := func(p, body string) {
		p = filepath.Join(k.swapDir(), filepath.FromSlash(p))
		_ = os.MkdirAll(filepath.Dir(p), 0o755)
		_ = os.WriteFile(p, []byte(body), 0o644)
	}
	w("prev/files/kindleos/bin/kosd", "older kosd")
	w("prev/files/kindleos/BUILD", "older")
	w("prev/new.txt", "kindleos/ui/js/large.js\nkindleos/config/settings.json\n")
	w("prev/about.json", `{"version":"0.1.0","build":"older","data":1,"at":5}`)
	w("state", "back it failed\n")
	if k.swapPrev() != nil {
		t.Fatal("offers what was put back")
	}
	w("state", "ok\n")
	p, _ := k.Update.Status()["prev"].(map[string]any)
	if p == nil || p["version"] != "0.1.0" || p["loses"] != false || p["newer"] != false {
		t.Fatalf("%v", p)
	}
	if err := k.Update.Back(); err != nil { // the simulator only says so
		t.Fatal(err)
	}
	if l := k.Update.kept.Last; l == nil || l.Kind != "back" || l.To != "0.1.0" {
		t.Fatalf("%+v", l)
	}
}

func TestUpdateRoutes(t *testing.T) {
	version(t, "0.1.0")
	r := newReleases(t, "0.2.0", newBuild("new"))
	k := updKernel(t, r)
	h := k.Routes()
	call := func(m, p, body string) (int, map[string]any) {
		req := httptest.NewRequest(m, p, strings.NewReader(body))
		req.Header.Set("X-KOS-Token", k.Token)
		w := httptest.NewRecorder()
		h.ServeHTTP(w, req)
		var v map[string]any
		_ = json.Unmarshal(w.Body.Bytes(), &v)
		return w.Code, v
	}
	if c, v := call("GET", "/api/update", ""); c != 200 || v["version"] != "0.1.0" || v["can"] != true || v["found"] != nil {
		t.Fatal(c, v)
	}
	for _, p := range []string{"look", "start", "go", "stop", "back", "seen"} {
		if c, _ := call("GET", "/api/update/"+p, ""); c != 405 {
			t.Errorf("GET %s: %d", p, c)
		}
	}
	if c, v := call("POST", "/api/update/look", "{}"); c != 200 || v["found"].(map[string]any)["version"] != "0.2.0" {
		t.Fatal(c, v)
	}
	if c, v := call("POST", "/api/update/back", "{}"); c != 409 || v["error"] == "" {
		t.Fatal(c, v)
	}
	if c, v := call("POST", "/api/update/stop", "{}"); c != 409 {
		t.Fatal(c, v)
	}
	if c, v := call("POST", "/api/update/start", `{"version":"0.2.0"}`); c != 200 || v["state"] == "" {
		t.Fatal(c, v)
	}
	k.Update.wait(t)
	if c, v := call("POST", "/api/update/seen", "{}"); c != 200 || v["last"].(map[string]any)["seen"] != true {
		t.Fatal(c, v)
	}
}

// On a Kindle (stand-ins for its programs) the script begins with the plan.
func TestUpdateOnAKindle(t *testing.T) {
	version(t, "0.1.0")
	k, s := newStandIn(t)
	r := newReleases(t, "0.2.0", newBuild("new"))
	k.ext = map[string]string{"releases": r.srv.URL}
	k.Update.setKey(r.pub)
	_ = os.MkdirAll(filepath.Join(k.Root, "ui", "js"), 0o755)
	_ = os.WriteFile(filepath.Join(k.Root, "ui", "js", "gone.js"), []byte("x"), 0o644)
	_ = os.WriteFile(filepath.Join(k.Root, "ui", "js", "same.js"), []byte("the same"), 0o644)
	if err := k.Update.Start("0.2.0"); err != nil {
		t.Fatal(err)
	}
	for end := time.Now().Add(10 * time.Second); time.Now().Before(end) && k.Update.Status()["state"] != "swapping"; time.Sleep(5 * time.Millisecond) {
		_ = k.Update.Go()
	}
	for end := time.Now().Add(5 * time.Second); time.Now().Before(end) && !k.swapGoing(); time.Sleep(5 * time.Millisecond) {
	}
	st := k.Update.Status()
	if st["state"] != "swapping" || st["error"] != "" {
		t.Fatalf("%v", st)
	}
	for end := time.Now().Add(5 * time.Second); time.Now().Before(end) && !strings.Contains(read(t, filepath.Join(s.dir, "calls")), "run.sh"); time.Sleep(5 * time.Millisecond) {
	}
	s.called("run.sh")
	plan := read(t, filepath.Join(k.swapDir(), "plan.txt"))
	if !strings.Contains(plan, "put kindleos/bin/kosd") || !strings.Contains(plan, "del kindleos/ui/js/gone.js") || strings.Contains(plan, "same.js") || !strings.HasSuffix(plan, "put kindleos/BUILD") {
		t.Fatalf("%s", plan)
	}
	if read(t, filepath.Join(k.swapStage(), "kindleos", "bin", "kosd")) != "kosd new" {
		t.Fatal("not staged")
	}
	j, _ := k.swapJob()
	if j.Kind != "update" || j.Version != "0.2.0" || j.From.Version != "0.1.0" || j.From.Backup == "" || j.Build != r.list.Build {
		t.Fatalf("%+v", j)
	}
	// nothing else may begin meanwhile
	if k.Update.Start("0.2.0") == nil || k.Update.Back() == nil || k.Update.Stop() == nil {
		t.Fatal("something else began")
	}
}
