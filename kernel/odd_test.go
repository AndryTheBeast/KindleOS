package main

// Odd things with Store apps, the lock, and the other machines
// (docs/BREAK-IT.md, 61 to 75, what the kernel has a part in): two installs
// at once, ten locks in a row, KindleOS started twice, wrong codes again and
// again, the computer that goes away, two Kindles that change one list at the
// same moment, and strange things sent to Receive.

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func oddZip(t *testing.T, files map[string]string) []byte {
	t.Helper()
	var b bytes.Buffer
	z := zip.NewWriter(&b)
	for n, s := range files {
		w, err := z.Create(n)
		if err != nil {
			t.Fatal(err)
		}
		_, _ = io.WriteString(w, s)
	}
	if err := z.Close(); err != nil {
		t.Fatal(err)
	}
	return b.Bytes()
}

// oddApp is an app of 40 files that all say its version.
func oddApp(t *testing.T, version string) []byte {
	files := map[string]string{"manifest.json": `{"id":"org.odd.app","name":"Odd","version":"` + version + `"}`}
	for i := 0; i < 40; i++ {
		files[fmt.Sprintf("part%d/f.js", i)] = version
	}
	files["index.html"] = version
	return oddZip(t, files)
}

// oddWhole says what is wrong with the installed app (nothing at all of it
// is right too): every file there, and of one version.
func oddWhole(k *Kernel) (version, wrong string) {
	tree := oddTree(filepath.Join(k.Root, "apps"))
	if len(tree) == 0 {
		return "", ""
	}
	l := k.Store.Installed()
	if len(l) != 1 {
		return "", fmt.Sprintf("%d apps are installed, of %d files", len(l), len(tree))
	}
	n := 0
	for f, s := range tree {
		rel, ok := strings.CutPrefix(f, "org.odd.app/")
		if !ok {
			return "", "it left " + f
		}
		if rel == "manifest.json" {
			continue
		}
		n++
		if s != l[0].Version {
			return "", fmt.Sprintf("version %s with a file of %q (%s)", l[0].Version, s, rel)
		}
	}
	if n != 41 {
		return "", fmt.Sprintf("version %s has %d files of 41", l[0].Version, n)
	}
	return l[0].Version, ""
}

// 61: an app installed twice at once, updated while it installs, removed
// while it installs: one whole copy of it, or none.
func TestOddInstallTwice(t *testing.T) {
	k := newTestKernel(t)
	h := k.Routes()
	var version atomic.Value
	version.Store("1")
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/registry.json" {
			w.Header().Set("Content-Type", "application/json")
			_, _ = fmt.Fprintf(w, `{"version":1,"name":"R","apps":[{"id":"org.odd.app","name":"Odd","version":"1","download":"http://%s/app.zip"}]}`, r.Host)
			return
		}
		_, _ = w.Write(oddApp(t, version.Load().(string)))
	}))
	defer srv.Close()
	_ = k.Settings.Set("store", map[string]any{"registry": srv.URL + "/registry.json"})
	if _, err := k.Store.Catalog(true); err != nil {
		t.Fatal(err)
	}
	install := func() (int, string) {
		return askKernelHere(t, h, "POST", "/api/store/install", `{"id":"org.odd.app"}`)
	}
	remove := func() (int, string) {
		return askKernelHere(t, h, "POST", "/api/store/uninstall", `{"id":"org.odd.app"}`)
	}
	for round := 0; round < 6; round++ {
		var wg sync.WaitGroup
		for i := 0; i < 3; i++ {
			wg.Add(1)
			go func() {
				defer wg.Done()
				if code, body := install(); code != 200 {
					if m := oddMessage(body); m != "" {
						t.Errorf("installed three times at once: %d %.200s", code, m)
					}
				}
			}()
		}
		wg.Wait()
		if v, wrong := oddWhole(k); wrong != "" || v == "" {
			t.Fatalf("installed three times at once, round %d: version %q, %s", round, v, wrong)
		}
		version.Store(fmt.Sprint(round + 2)) // the next round is an update
	}
	for round := 0; round < 6; round++ {
		var wg sync.WaitGroup
		wg.Add(2)
		go func() { defer wg.Done(); _, _ = install() }()
		go func() {
			defer wg.Done()
			time.Sleep(time.Duration(round*4) * time.Millisecond)
			_, _ = remove()
		}()
		wg.Wait()
		if _, wrong := oddWhole(k); wrong != "" {
			t.Fatalf("removed while it installs, round %d: %s", round, wrong)
		}
	}
}

// 62, 63 (the kernel's part): an app keeps to its own drawer: another app's
// names, long names and far too much are refused, and removing it takes its
// data with it.
func TestOddAppStorage(t *testing.T) {
	k := newTestKernel(t)
	h := k.Routes()
	putKV(t, k, "notes", "items", []int{1})
	files, _ := unzip(oddApp(t, "1"), "")
	if _, err := k.Store.installFiles("org.odd.app", files, "store"); err != nil {
		t.Fatal(err)
	}
	if code, body := askKernelHere(t, h, "PUT", "/api/kv/org.odd.app/x", `{"a":1}`); code != 200 {
		t.Fatalf("%d %s", code, body)
	}
	big := `"` + strings.Repeat("a", 9<<20) + `"`
	if code, body := askKernelHere(t, h, "PUT", "/api/kv/org.odd.app/x", big); code < 400 || oddMessage(body) != "" {
		t.Errorf("9 MB in one value: %d %s", code, oddMessage(body))
	}
	if v, _ := k.KV.Get("org.odd.app", "x"); string(v) != `{"a":1}` {
		t.Errorf("after a value that is too big, the old one is %.60s", v)
	}
	for _, key := range []string{"..", "../notes/items", "%2e%2e%2fnotes%2fitems", strings.Repeat("k", 5000), "a b", "con"} {
		code, _ := askKernelHere(t, h, "PUT", "/api/kv/org.odd.app/"+strings.ReplaceAll(key, " ", "%20"), `"mine"`)
		if key != "con" && code == 200 {
			t.Errorf("the name %.20q is taken", key)
		}
	}
	if v, _ := k.KV.Get("notes", "items"); string(v) != "[1]" {
		t.Errorf("the notes are %s", v)
	}
	if code, _ := askKernelHere(t, h, "POST", "/api/store/uninstall", `{"id":"org.odd.app"}`); code != 200 {
		t.Error("it can’t be removed")
	}
	if left := oddTree(filepath.Join(k.Root, "data", "org.odd.app")); len(left) > 0 {
		t.Errorf("its data stays: %d files", len(left))
	}
	// what is no app of the Store's can't be removed by its name ("notes" is
	// a folder of data, "." all of them)
	if _, err := k.Store.installFiles("org.odd.app", files, "store"); err != nil {
		t.Fatal(err)
	}
	for _, id := range []string{"..", "", "../config", "org.nobody.app", "notes", "."} {
		putKV(t, k, "notes", "items", []int{1})
		before := oddTree(k.Root)
		code, body := askKernelHere(t, h, "POST", "/api/store/uninstall", `{"id":"`+id+`"}`)
		if d := oddDiff(before, oddTree(k.Root)); d != "" {
			t.Errorf("%q removed as an app: %d %.80s; %.300s", id, code, body, d)
		}
	}
}

// tapDev is a Kindle whose power button is pressed as the test says.
type tapDev struct {
	showDev
	events chan string
}

func (d *tapDev) WatchPower(ctx context.Context, out chan<- string) {
	for {
		select {
		case <-ctx.Done():
			return
		case e := <-d.events:
			out <- e
		}
	}
}

// 65: locked and opened ten times fast. It ends open, no lock picture comes
// up over the page, and the next lock works as ever.
func TestOddTenLocks(t *testing.T) {
	k := newTestKernel(t)
	d := &tapDev{showDev: showDev{Device: k.Dev}, events: make(chan string)}
	k.Dev = d
	go k.Lock.Run()
	time.Sleep(50 * time.Millisecond)
	k.Awake("odd", true) // something keeps it awake meanwhile, as a download does
	for i := 0; i < 10; i++ {
		for _, e := range []string{"lock", "wake", "unlock"} {
			select {
			case d.events <- e:
			case <-time.After(3 * time.Second):
				t.Fatalf("lock %d: nobody listens to %q any more", i+1, e)
			}
			time.Sleep(4 * time.Millisecond)
		}
	}
	for i := 0; i < 200 && k.Lock.isLocked(); i++ {
		time.Sleep(5 * time.Millisecond)
	}
	if k.Lock.isLocked() {
		t.Fatal("open, and KindleOS takes it for locked")
	}
	shown := d.shown.Load()
	time.Sleep(3500 * time.Millisecond) // the draws of those locks come to their end
	if n := d.shown.Load(); n != shown && lateEvents(k) == 0 {
		t.Errorf("%d lock pictures came over the open page, and the page isn’t told", n-shown)
	}
	if by := k.awakeBy(); len(by) != 1 || by[0] != "odd" {
		t.Error("what kept the Kindle awake is forgotten")
	}
	k.Events.mu.Lock()
	last := ""
	for _, e := range k.Events.recent {
		if e.Type == "power" {
			last = fmt.Sprint(e.Data)
		}
	}
	k.Events.mu.Unlock()
	if last != "unlock" {
		t.Errorf("the last the page hears is %q", last)
	}
}

// TestOddKosdProcess is kosd itself, for TestOddTwoKosd: this program started
// again. It does nothing in an ordinary run.
func TestOddKosdProcess(t *testing.T) {
	v := os.Getenv("KOS_ODD_KOSD")
	if v == "" {
		t.Skip("only for TestOddTwoKosd")
	}
	root, addr, _ := strings.Cut(v, "|")
	os.Args = []string{"kosd", "-root", root, "-addr", addr, "-sim"}
	flag.CommandLine = flag.NewFlagSet("kosd", flag.ExitOnError)
	main()
}

// 70: KindleOS is started twice: the second one ends and says why, the first
// goes on as if nothing had been, with everything it knows.
func TestOddTwoKosd(t *testing.T) {
	root, addr := t.TempDir(), freeAddr(t)
	if err := os.MkdirAll(filepath.Join(root, "ui"), 0o755); err != nil {
		t.Fatal(err)
	}
	start := func() (*exec.Cmd, *bytes.Buffer) {
		c := exec.Command(os.Args[0], "-test.run", "^TestOddKosdProcess$")
		c.Env = append(os.Environ(), "KOS_ODD_KOSD="+root+"|"+addr)
		out := &bytes.Buffer{}
		c.Stdout, c.Stderr = out, out
		if err := c.Start(); err != nil {
			t.Fatal(err)
		}
		return c, out
	}
	c := &http.Client{Timeout: 2 * time.Second}
	ping := func() bool {
		r, err := c.Get("http://" + addr + "/api/ping")
		if err != nil {
			return false
		}
		_ = r.Body.Close()
		return r.StatusCode == 200
	}
	first, out1 := start()
	defer func() { _ = first.Process.Kill(); _, _ = first.Process.Wait() }()
	up := false
	for i := 0; i < 80 && !up; i++ {
		if up = ping(); !up {
			time.Sleep(100 * time.Millisecond)
		}
	}
	if !up {
		t.Fatalf("the first one doesn’t answer: %s", out1)
	}
	r, err := c.Post("http://"+addr+"/api/settings", "application/json", strings.NewReader(`{"owner":"Ada"}`))
	if err != nil || r.StatusCode != 200 {
		t.Fatalf("a setting: %v", err)
	}
	_ = r.Body.Close()
	second, out2 := start()
	ended := make(chan error, 1)
	go func() { ended <- second.Wait() }()
	select {
	case err := <-ended:
		if err == nil {
			t.Error("the second one ends as if all were well")
		}
		if !strings.Contains(out2.String(), "bind") && !strings.Contains(out2.String(), "address") {
			t.Errorf("the second one doesn’t say why: %s", out2)
		}
	case <-time.After(8 * time.Second):
		_ = second.Process.Kill()
		t.Error("two run")
	}
	if !ping() {
		t.Error("the first one is gone")
	}
	if s := oddRead(filepath.Join(root, "config", "settings.json")); !strings.Contains(s, `"Ada"`) {
		t.Errorf("the settings after it: %.200s", s)
	}
}

// 70: KindleOS's start script run twice, one a moment after the other, after
// an update (its page is copied anew): one kosd, and a whole page.
func TestOddStartTwice(t *testing.T) {
	_, root, run := scriptEnv(t, map[string]string{
		"pidof":         `[ "$1" = kosd ] && [ -f "$KOS_ROOT/kosd-runs" ]`,
		"lipc-get-prop": "echo com.lab126.booklet.home", "lipc-set-prop": "exit 0", "sqlite3": "cat >/dev/null", "wget": "exit 0", "killall": "exit 0", "usleep": "exit 0",
		"sleep": `echo "$1" >> "$KOS_ROOT/slept"`, // (its own waits are for the Kindle)
	})
	oddWrite(t, filepath.Join(root, "bin", "kosd"), "#!/bin/sh\ntouch \"$KOS_ROOT/kosd-runs\"\necho x >> \"$KOS_ROOT/started\"\n")
	oddWrite(t, filepath.Join(root, "config", "token"), strings.Repeat("a", 36))
	oddWrite(t, filepath.Join(root, "ui", "VERSION"), "2")
	oddWrite(t, filepath.Join(root, "ui", "index.html"), `<script src="js/f0.js"></script><!-- the end -->`)
	for i := 0; i < 12; i++ {
		oddWrite(t, filepath.Join(root, "ui", "js", fmt.Sprintf("f%d.js", i)), strings.Repeat("x", 4000))
	}
	waf := filepath.Join(root, "waf")
	oddWrite(t, filepath.Join(waf, "VERSION"), "1")
	env := []string{"KOS_WAF=" + filepath.ToSlash(waf)}
	var wg sync.WaitGroup
	for i := 0; i < 2; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if out, err := run("start.sh", env); err != nil {
				t.Errorf("start.sh: %v %s", err, out)
			}
		}()
		time.Sleep(250 * time.Millisecond)
	}
	wg.Wait()
	for i := 0; i < 50 && !strings.Contains(oddRead(filepath.Join(root, "started")), "x"); i++ {
		time.Sleep(20 * time.Millisecond)
	}
	if n := strings.Count(oddRead(filepath.Join(root, "started")), "x"); n != 1 {
		t.Errorf("kosd was started %d times", n)
	}
	got := oddTree(waf)
	if len(got) != 15 || !strings.Contains(got["index.html"], "the end") || !strings.Contains(got["index.html"], "f0.js?b=") || strings.Count(got["index.html"], "?b=") != 1 || !strings.Contains(got["token.js"], "KOS_TOKEN") {
		t.Errorf("the page after it: %d files of 15; %s", len(got), got["index.html"])
	}
}

// An update the power cut short (kernel/swap.go): the next start lets it go on
// first and then starts what lies there; while one is at work, start.sh waits.
func TestStartGoesOnWithAnUpdate(t *testing.T) {
	for state, c := range map[string]struct{ rescue, want string }{
		"moving":   {"exit 0", "resume,new --reinstall"}, // from there on the new version's start.sh
		"trying 1": {"exit 0", "resume,new --reinstall"},
		"copying":  {"exit 1", "resume,kosd"}, // nothing was changed: as always
		"ok":       {"exit 0", "kosd"},
		"back x":   {"exit 0", "kosd"},
		"":         {"exit 0", "kosd"},
	} {
		t.Run("state "+state, func(t *testing.T) {
			_, root, run := scriptEnv(t, map[string]string{
				"pidof": `[ "$1" = kosd ] && [ -f "$KOS_ROOT/kosd-runs" ]`, "sleep": "exit 0", "usleep": "exit 0",
				"lipc-get-prop": "echo com.lab126.booklet.home", "lipc-set-prop": "exit 0", "sqlite3": "cat >/dev/null", "wget": "exit 0", "killall": "exit 0",
			})
			oddWrite(t, filepath.Join(root, "bin", "kosd"), "#!/bin/sh\ntouch \"$KOS_ROOT/kosd-runs\"\necho kosd >> \"$KOS_ROOT/seen\"\n")
			oddWrite(t, filepath.Join(root, "config", "token"), strings.Repeat("a", 36))
			oddWrite(t, filepath.Join(root, "ui", "VERSION"), "1")
			oddWrite(t, filepath.Join(root, "ui", "index.html"), "x")
			swap := filepath.Join(root, "cache", "swap")
			// the rescue puts another start.sh in place, as moving on does
			oddWrite(t, filepath.Join(swap, "run.sh"), "#!/bin/sh\n[ \"$2\" = --resume ] || exit 9\necho resume >> \"$1/seen\"\n"+
				"if [ \"$(cat \"$1/cache/swap/state\")\" != copying ]; then printf '#!/bin/sh\\necho \"new $1 $KOS_SWAP\" >> \"$KOS_ROOT/seen\"\\n' > \"$1/bin/start.sh.new\"; mv \"$1/bin/start.sh.new\" \"$1/bin/start.sh\"; fi\n"+c.rescue+"\n")
			if state != "" {
				oddWrite(t, filepath.Join(swap, "state"), state+"\n")
			}
			env := []string{"KOS_WAF=" + filepath.ToSlash(filepath.Join(root, "waf")), "KOS_SWAPLOCK=" + filepath.ToSlash(filepath.Join(root, "swaplock"))}
			if out, err := run("start.sh", env); err != nil {
				t.Fatalf("%v %s", err, out)
			}
			for i := 0; i < 100 && strings.Contains(c.want, "kosd") && !strings.Contains(oddRead(filepath.Join(root, "seen")), "kosd"); i++ {
				time.Sleep(20 * time.Millisecond)
			}
			got := strings.Join(strings.Fields(strings.ReplaceAll(strings.TrimSpace(oddRead(filepath.Join(root, "seen"))), "\n", ",")), " ")
			if want := strings.Replace(c.want, "--reinstall", "--reinstall 1", 1); got != want {
				t.Fatalf("%q, not %q", got, want)
			}
		})
	}
}

// 71: a wrong PIN again and again, for the Kids profile, a locked app and
// Settings: the wait grows each time, is said, the right PIN waits too, and a
// restart of KindleOS or another clock is no way round it.
func TestOddWrongPINs(t *testing.T) {
	k := newTestKernel(t)
	h := k.Routes()
	now := time.Date(2026, 12, 24, 9, 0, 0, 0, time.UTC)
	clock := func() time.Time { return now }
	k.kids.now, k.appLock.now = clock, clock
	if code, body := askKernelHere(t, h, "POST", "/api/applock/pin", `{"pin":"1234"}`); code != 200 {
		t.Fatalf("%d %s", code, body)
	}
	if code, body := askKernelHere(t, h, "POST", "/api/kids/pin", `{"pin":"1234"}`); code != 200 {
		t.Fatalf("%d %s", code, body)
	}
	for _, p := range []struct{ name, path, body string }{
		{"App lock", "/api/applock/check", `{"pin":"%s"}`}, {"App lock: a new PIN", "/api/applock/pin", `{"old":"%s","pin":"9999"}`}, {"Kids", "/api/kids/leave", `{"pin":"%s"}`},
	} {
		k.kids.reset()
		k.appLock.reset()
		if p.name == "Kids" {
			if code, body := askKernelHere(t, h, "POST", "/api/kids/start", `{"apps":["library"]}`); code != 200 {
				t.Fatalf("Kids: %d %s", code, body)
			}
		}
		last, waits := 0, 0
		for i := 0; i < 11; i++ {
			code, body := askKernelHere(t, h, "POST", p.path, fmt.Sprintf(p.body, "0000"))
			var a struct{ Wait int }
			_ = json.Unmarshal([]byte(body), &a)
			if code != 403 {
				t.Fatalf("%s, wrong PIN %d: %d %s", p.name, i+1, code, body)
			}
			if a.Wait == 0 {
				if i > 4 {
					t.Errorf("%s: wrong PIN %d, and no wait", p.name, i+1)
				}
				continue
			}
			waits++
			if a.Wait < last {
				t.Errorf("%s: the wait after wrong PIN %d is %d s, after %d s before it", p.name, i+1, a.Wait, last)
			}
			last = a.Wait
			// meanwhile nothing is tried, the right one neither
			if code, body := askKernelHere(t, h, "POST", p.path, fmt.Sprintf(p.body, "1234")); code != 429 || !strings.Contains(body, `"wait"`) {
				t.Fatalf("%s: the right PIN during the wait: %d %s", p.name, code, body)
			}
			now = now.Add(time.Duration(a.Wait-1) * time.Second)
			if code, _ := askKernelHere(t, h, "POST", p.path, fmt.Sprintf(p.body, "1234")); code != 429 {
				t.Fatalf("%s: a second before the end of the wait: %d", p.name, code)
			}
			now = now.Add(2 * time.Second)
		}
		if waits < 6 || last < 600 || last > 3600 {
			t.Errorf("%s: %d waits, the last of %d s", p.name, waits, last)
		}
		if code, body := askKernelHere(t, h, "POST", p.path, fmt.Sprintf(p.body, "1234")); code != 200 {
			t.Errorf("%s: the right PIN after the wait: %d %s", p.name, code, body)
		}
	}
}

// 72, 73: the computer goes while Claude answers, comes back, and no longer
// knows this Kindle (the pairing was removed there): each is said.
func TestOddComputerGoes(t *testing.T) {
	k := newTestKernel(t)
	h := k.Routes()
	var mode atomic.Value
	mode.Store("ok")
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch mode.Load() {
		case "unknown":
			w.WriteHeader(401)
			_, _ = io.WriteString(w, `{"error":"unknown device"}`)
		case "sleeps": // the connection is cut in the middle of the words
			w.Header().Set("Content-Length", "500")
			_, _ = io.WriteString(w, `{"online":true,"messages":[{"role":"assistant","text":"The words so f`)
			w.(http.Flusher).Flush()
			c, _, _ := w.(http.Hijacker).Hijack()
			_ = c.Close()
		default:
			if r.URL.Path == "/pair" {
				_, _ = io.WriteString(w, `{"token":"another-token-of-32-characters-x"}`)
				return
			}
			_, _ = io.WriteString(w, `{"online":true,"messages":[]}`)
		}
	}))
	defer srv.Close()
	_ = k.Settings.Merge(map[string]any{"claude": map[string]any{"bridge": srv.URL}})
	_ = k.Secrets.Set(bridgeSecret, "0123456789")
	ask := func() (int, string) { return askKernelHere(t, h, "GET", "/api/claude/b/state?rev=1", "") }
	if code, body := ask(); code != 200 {
		t.Fatalf("%d %s", code, body)
	}
	mode.Store("sleeps")
	if code, body := ask(); code == 200 {
		t.Errorf("the computer sleeps in the middle of its answer: the page gets half of it as a whole one: %s", body)
	} else if m := oddMessage(body); m != "" {
		t.Errorf("the computer sleeps in the middle of its answer: %d %s", code, m)
	}
	mode.Store("unknown")
	if code, body := ask(); code != 401 || !strings.Contains(body, "connect it again") {
		t.Errorf("the pairing was removed on the computer: %d %s", code, body)
	}
	mode.Store("ok")
	if code, body := askKernelHere(t, h, "POST", "/api/claude/pair", `{"address":"`+srv.URL+`","code":"123456"}`); code != 200 {
		t.Errorf("paired again: %d %s", code, body)
	}
	if code, body := ask(); code != 200 {
		t.Errorf("after pairing again: %d %s", code, body)
	}
	srv.Close()
	if code, body := ask(); code != 502 || oddMessage(body) != "" || oddNetRaw.MatchString(body) {
		t.Errorf("the computer is off: %d %s", code, body)
	}
}

// oddShare is a list two Kindles share, "a" and "b", with three tasks.
func oddShare(t *testing.T) (a, b *Kernel, sync func()) {
	t.Helper()
	a, b = shareKernel(t, "A"), shareKernel(t, "B")
	b.Drop.listenAddr = func() (string, error) { return "127.0.0.1:0", nil }
	b.Drop.failDelay = 0
	st := b.Drop.Start()
	t.Cleanup(func() { b.Drop.Stop("") })
	for i, x := range []string{"Milk", "Bread", "Eggs"} {
		putTodo(t, a, append(a.Share.todo(), map[string]any{"id": fmt.Sprintf("a%d", i), "text": x, "done": false, "list": "Groceries", "created": i + 1})...)
	}
	putTodo(t, b, map[string]any{"id": "b0", "text": "Mine alone", "done": false, "list": "Personal", "created": 1})
	raw, _ := json.Marshal(map[string]string{"address": strings.TrimPrefix(strings.TrimSuffix(st.URL, "/drop"), "http://"), "pin": b.Drop.State().PIN, "kind": "list", "id": "Groceries"})
	if code, body := askKernelHere(t, a.Routes(), "POST", "/api/beam", string(raw)); code != 200 {
		t.Fatalf("sharing: %d %s", code, body)
	}
	if n := len(todoOf(t, b)); n != 4 {
		t.Fatalf("B has %d tasks", n)
	}
	return a, b, func() { time.Sleep(5 * time.Millisecond); a.Share.Sync("") }
}

// 74: two Kindles change the same shared list at once: another task each, the
// same task each, one deletes what the other ticks. Both end with the same
// list, and no change of another task is lost.
func TestOddTwoKindlesAtOnce(t *testing.T) {
	a, b, sy := oddShare(t)
	edit := func(k *Kernel, id string, fn func(it map[string]any)) {
		items := k.Share.todo()
		for _, it := range items {
			if it["id"] == id {
				fn(it)
			}
		}
		putTodo(t, k, items...)
	}
	add := func(k *Kernel, id, text string) {
		putTodo(t, k, append(k.Share.todo(), map[string]any{"id": id, "text": text, "done": false, "list": "Groceries", "created": 9})...)
	}
	for round := 0; round < 2; round++ {
		edit(a, "a0", func(it map[string]any) { it["done"] = round%2 == 0 })
		edit(b, "a1", func(it map[string]any) { it["text"] = fmt.Sprintf("Bread %d", round) })
		edit(a, "a2", func(it map[string]any) { it["text"] = fmt.Sprintf("A’s eggs %d", round) })
		edit(b, "a2", func(it map[string]any) { it["text"] = fmt.Sprintf("B’s eggs %d", round) })
		add(a, fmt.Sprintf("na%d", round), "from A")
		add(b, fmt.Sprintf("nb%d", round), "from B")
		var wg sync.WaitGroup // and both sync at the same moment
		wg.Add(2)
		go func() { defer wg.Done(); a.Share.Sync("") }()
		go func() { defer wg.Done(); b.Share.Sync("") }()
		wg.Wait()
		sy()
		sy()
		ta, tb := todoOf(t, a), todoOf(t, b)
		delete(tb, "b0")
		if mustJSON(ta) != mustJSON(tb) {
			t.Fatalf("round %d: A has %s\nB has %s", round, mustJSON(ta), mustJSON(tb))
		}
		if ta["a0"]["done"] != (round%2 == 0) || ta["a1"]["text"] != fmt.Sprintf("Bread %d", round) || ta[fmt.Sprintf("na%d", round)] == nil || ta[fmt.Sprintf("nb%d", round)] == nil {
			t.Fatalf("round %d: a change is lost: %s", round, mustJSON(ta))
		}
		if s, _ := ta["a2"]["text"].(string); !strings.HasSuffix(s, fmt.Sprintf("eggs %d", round)) {
			t.Fatalf("round %d: the task both changed is %q", round, s)
		}
	}
	if todoOf(t, b)["b0"] == nil {
		t.Error("B’s own list is gone")
	}
}

// 51, 54, 74: one Kindle can't read or save its tasks for a while (a damaged
// file, a full disk). The other one must not take that for "all deleted".
func TestOddSharedListSurvives(t *testing.T) {
	t.Run("a damaged file", func(t *testing.T) {
		a, b, sy := oddShare(t)
		p := filepath.Join(a.Root, "data", "todo", "items.json")
		good := oddRead(p)
		oddWrite(t, p, good[:len(good)/2])
		sy()
		if n := len(todoOf(t, b)); n != 4 {
			t.Errorf("A’s file of tasks is damaged: B has %d tasks of 4", n)
		}
	})
	t.Run("the file deleted", func(t *testing.T) {
		a, b, sy := oddShare(t)
		_ = os.Remove(filepath.Join(a.Root, "data", "todo", "items.json"))
		sy()
		if n := len(todoOf(t, b)); n != 4 {
			t.Errorf("A’s file of tasks was deleted over USB: B has %d tasks of 4", n)
		}
	})
	t.Run("a full disk", func(t *testing.T) {
		a, b, sy := oddShare(t)
		noRoom(t, filepath.Join(a.Root, "data", "todo", "items.json"))
		putTodo(t, b, append(b.Share.todo(), map[string]any{"id": "new", "text": "New on B", "done": false, "list": "Groceries", "created": 9})...)
		sy() // A hears of it and can't save it
		sy() // and the next time
		if tb := todoOf(t, b); tb["new"] == nil {
			t.Errorf("A’s disk is full: the task B has just added is deleted on B (%d tasks left)", len(tb))
		}
		_ = os.RemoveAll(filepath.Join(a.Root, "data", "todo", "items.json.tmp"))
		sy()
		if ta := todoOf(t, a); ta["new"] == nil {
			t.Error("A has room again, and B’s task never comes")
		}
	})
	t.Run("the marks can’t be saved", func(t *testing.T) {
		a, b, sy := oddShare(t)
		noRoom(t, filepath.Join(a.Root, "data", "share", "lists.json"))
		putTodo(t, b, append(b.Share.todo(), map[string]any{"id": "new", "text": "New on B", "done": false, "list": "Groceries", "created": 9})...)
		sy()
		sy()
		if ta, tb := todoOf(t, a), todoOf(t, b); len(ta) != 4 || len(tb) != 5 {
			t.Errorf("A can’t keep its notes about the list: A has %d of 4 tasks, B %d of 5", len(ta), len(tb))
		}
	})
}

// 75: strange things sent to Receive: nothing at all, an empty file, a note
// that is too long, 201 MB, and two phones at once.
func TestOddReceive(t *testing.T) {
	k, base, c := dropRig(t)
	signIn(t, k, base, c)
	docs := filepath.Join(k.userRoot(), "kindleos", "user", "Books")
	say := func(what string, code int, out map[string]any) {
		t.Helper()
		m, _ := out["error"].(string)
		if code < 400 || strings.TrimSpace(m) == "" || oddRaw.MatchString(m) || oddNetRaw.MatchString(m) {
			t.Errorf("%s: %d %v", what, code, out)
		}
	}
	// empty books: a file of no bytes is nothing one can read
	for _, n := range []string{"nothing.epub", "nothing.pdf", "nothing.mobi"} {
		code, out := upload(t, c, base, n, nil)
		say("an empty file ("+n+")", code, out)
		if _, err := os.Stat(filepath.Join(docs, n)); err == nil {
			t.Errorf("an empty file: %s is in the Library", n)
		}
	}
	code, out := upload(t, c, base, "", []byte("x"))
	say("a file without a name", code, out)
	code, out = upload(t, c, base, "nothing.csv", nil)
	say("an empty deck", code, out)
	code, out = dropPost(t, c, base+"/drop/note", map[string]string{"text": strings.Repeat("long ", 30000)}, true)
	say("a note of 150 KB", code, out)
	code, out = dropPost(t, c, base+"/drop/note", []string{"x"}, true)
	say("something that is no note", code, out)
	code, out = dropPost(t, c, base+"/drop/link", map[string]string{"url": ""}, true)
	say("an empty link", code, out)

	// two phones at once, with files of the same name and notes
	jar, _ := cookiejar.New(nil)
	c2 := &http.Client{Jar: jar, Timeout: 10 * time.Second}
	signIn(t, k, base, c2)
	var wg sync.WaitGroup
	for i, phone := range []*http.Client{c, c2} {
		for j := 0; j < 5; j++ {
			wg.Add(2)
			go func() {
				defer wg.Done()
				if code, out := upload(t, phone, base, "same.txt", []byte(strings.Repeat(fmt.Sprintf("%d%d ", i, j), 20000))); code != 200 {
					t.Errorf("phone %d, file %d: %d %v", i, j, code, out)
				}
			}()
			go func() {
				defer wg.Done()
				if code, out := dropPost(t, phone, base+"/drop/note", map[string]string{"text": fmt.Sprintf("note %d%d", i, j)}, true); code != 200 {
					t.Errorf("phone %d, note %d: %d %v", i, j, code, out)
				}
			}()
		}
	}
	wg.Wait()
	seen := map[string]bool{}
	for f, s := range oddTree(docs) {
		if !strings.HasPrefix(f, "same") {
			continue
		}
		if len(s) != 60000 || strings.Trim(s, s[:3]) != "" {
			t.Errorf("%s: %d bytes, of two files mixed", f, len(s))
		}
		seen[s[:2]] = true
	}
	var notes []map[string]any
	_ = k.KV.GetInto("notes", "items", &notes)
	if len(seen) != 10 || len(notes) != 10 {
		t.Errorf("two phones at once: %d files of 10, %d notes of 10", len(seen), len(notes))
	}
	if n := len(k.Drop.State().Items); n < 10 {
		t.Errorf("Receive shows %d things", n)
	}
}

// 75: a file of more than 200 MB, and an upload whose phone goes away: a
// message, and nothing of it stays on the Kindle.
func TestOddReceiveHuge(t *testing.T) {
	k, base, c := dropRig(t)
	signIn(t, k, base, c)
	c.Timeout = 60 * time.Second
	send := func(size int64, cut bool) (int, string, error) {
		pr, pw := io.Pipe()
		mw := multipart.NewWriter(pw)
		go func() {
			fw, _ := mw.CreateFormFile("file", "huge.epub")
			block := make([]byte, 1<<20)
			for left := size; left > 0; left -= int64(len(block)) {
				if _, err := fw.Write(block); err != nil {
					return
				}
			}
			if cut {
				_ = pw.CloseWithError(io.ErrClosedPipe)
				return
			}
			_ = mw.Close()
			_ = pw.Close()
		}()
		req, _ := http.NewRequest("POST", base+"/drop/file", pr)
		req.Header.Set("Content-Type", mw.FormDataContentType())
		req.Header.Set("X-Drop", "1")
		resp, err := c.Do(req)
		if err != nil {
			return 0, "", err
		}
		defer resp.Body.Close()
		b, _ := io.ReadAll(resp.Body)
		return resp.StatusCode, string(b), nil
	}
	// KindleOS ended in the middle of an upload some day: the half of it goes
	// when it starts again
	half := filepath.Join(k.userRoot(), "documents", ".kos-drop-123.part")
	oddWrite(t, half, "half a book")
	k2, err := NewKernel(k.Root, true)
	if err != nil {
		t.Fatal(err)
	}
	k2.Drop.listenAddr = func() (string, error) { return "127.0.0.1:0", nil }
	k2.Drop.Start()
	k2.Drop.Stop("")
	if _, err := os.Stat(half); err == nil {
		t.Error("half an upload from before a restart stays in the books’ folder for good, hidden")
	}
	_ = os.Remove(half)
	left := func() (out []string) {
		for f := range oddTree(filepath.Join(k.userRoot(), "documents")) {
			if strings.Contains(f, "huge") || strings.Contains(f, ".part") {
				out = append(out, f)
			}
		}
		return out
	}
	if _, _, err := send(3<<20, true); err == nil {
		t.Error("the phone went away, and it has an answer")
	}
	for i := 0; i < 250 && len(left()) > 0; i++ {
		time.Sleep(20 * time.Millisecond)
	}
	if l := left(); len(l) > 0 {
		// (Windows doesn't delete a file that something, a virus scanner, has
		// open: seen on a busy computer, with the file closed by KindleOS. On
		// the Kindle that can't happen, so there it is no fault of Receive's.)
		err := os.Remove(filepath.Join(k.userRoot(), "documents", l[0]))
		if runtime.GOOS != "windows" || err != nil {
			t.Errorf("the phone went away in the middle: %v is left (%v)", l, err)
		} else {
			t.Logf("the phone went away in the middle: Windows kept %v from being deleted for a moment", l)
		}
	}
	code, body, err := send(202<<20, false)
	if err == nil && (code < 400 || !strings.Contains(body, "200 MB")) {
		t.Errorf("202 MB: %d %s", code, body)
	} else if err != nil {
		t.Logf("202 MB: the phone sees a broken connection, not the message: %v", err)
	}
	if l := left(); len(l) > 0 {
		t.Errorf("202 MB: %v is left", l)
	}
}
