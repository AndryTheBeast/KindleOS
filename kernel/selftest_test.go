package main

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"testing"
)

// The sandbox starts, serves the shell with the runner, passes every kernel
// check, and leaves nothing behind.
func TestSelftestSandbox(t *testing.T) {
	root := t.TempDir()
	// the real shell, so the page and its runner are served
	ui, _ := filepath.Abs(filepath.Join("..", "ui"))
	k, err := NewKernel(root, true)
	if err != nil {
		t.Fatal(err)
	}
	k.uiDir = ui
	srv := httptest.NewServer(k.Routes())
	defer srv.Close()
	defer k.stopSandbox()

	post := func(path string, body any) (int, map[string]any) {
		b, _ := json.Marshal(body)
		resp, err := http.Post(srv.URL+path, "application/json", strings.NewReader(string(b)))
		if err != nil {
			t.Fatal(err)
		}
		defer resp.Body.Close()
		var out map[string]any
		_ = json.NewDecoder(resp.Body).Decode(&out)
		return resp.StatusCode, out
	}
	code, st := post("/api/selftest/start", map[string]any{})
	if code != 200 {
		t.Fatalf("start: %d %v", code, st)
	}
	url := st["url"].(string)
	apps, _ := st["storeApps"].([]any)
	if len(apps) < 1 || apps[0] != selftestAppID {
		t.Errorf("store apps: %v", apps)
	}
	sb := k.sandbox()
	if sb == nil || !strings.HasPrefix(sb.dir, filepath.Join(root, "cache", "selftest")) {
		t.Fatalf("sandbox dir: %+v", sb)
	}

	// the page has the runner before the boot script, and the token
	resp, err := http.Get(url)
	if err != nil {
		t.Fatal(err)
	}
	page, _ := io.ReadAll(resp.Body)
	resp.Body.Close()
	p := string(page)
	if !strings.Contains(p, "window.KOS_SELFTEST") || !strings.Contains(p, "js/selftest/") ||
		strings.Index(p, "js/selftest/") > strings.Index(p, "KOS.shell.boot()") {
		t.Errorf("runner not injected before boot")
	}
	resp, _ = http.Get(url + "token.js")
	tok, _ := io.ReadAll(resp.Body)
	resp.Body.Close()
	if !strings.Contains(string(tok), sb.k.Token) || sb.k.Token == "" {
		t.Errorf("token.js: %s", tok)
	}
	// the sandbox wants its token
	resp, _ = http.Get(url + "api/settings")
	resp.Body.Close()
	if resp.StatusCode != 401 {
		t.Errorf("sandbox without a token: %d", resp.StatusCode)
	}
	// a sandbox can't start another
	req, _ := http.NewRequest("POST", url+"api/selftest/start", strings.NewReader("{}"))
	req.Header.Set("X-KOS-Token", sb.k.Token)
	resp, _ = http.DefaultClient.Do(req)
	resp.Body.Close()
	if resp.StatusCode != 400 {
		t.Errorf("nested sandbox: %d", resp.StatusCode)
	}

	// every kernel check passes against a fresh sandbox
	for _, c := range kernelChecks() {
		if c.run == nil {
			continue
		}
		code, res := post("/api/selftest/kernel/"+c.ID, map[string]any{})
		if code != 200 || res["state"] != "pass" {
			t.Errorf("%s: %v %v", c.ID, res["state"], res["detail"])
		}
	}
	code, res := post("/api/selftest/kernel/fixtures-log", map[string]any{})
	if code != 200 || len(res["data"].([]any)) == 0 {
		t.Errorf("fixtures log: %v", res)
	}

	// coverage lists the sandbox's routes with hit counts
	resp, _ = http.Get(srv.URL + "/api/selftest/coverage")
	var cov struct {
		Routes     []string       `json:"routes"`
		Hits       map[string]int `json:"hits"`
		DropRoutes []string       `json:"dropRoutes"`
		DropHits   map[string]int `json:"dropHits"`
	}
	_ = json.NewDecoder(resp.Body).Decode(&cov)
	resp.Body.Close()
	if len(cov.Routes) < 60 || cov.Hits["/api/settings"] != 0 || len(cov.DropRoutes) != 9 { // with /drop/pair (peers.go)
		t.Errorf("coverage: %d routes, settings hits %d, drop %v", len(cov.Routes), cov.Hits["/api/settings"], cov.DropRoutes)
	}
	if cov.DropHits["/drop/pin"] == 0 || cov.DropHits["/drop/note"] == 0 {
		t.Errorf("drop hits: %v", cov.DropHits)
	}

	// device checks are listed and skipped in the simulator
	code, dc := post("/api/selftest/device/status", map[string]any{})
	if code != 200 || dc["state"] != "skip" {
		t.Errorf("device check in the simulator: %v", dc)
	}

	// a second start while the run is going is refused and keeps its sandbox;
	// the run holds the Kindle awake
	if code, _ := post("/api/selftest/start", map[string]any{}); code != 409 || k.sandbox() != sb {
		t.Errorf("a second start while busy: %d", code)
	}
	if aw := k.awakeBy(); !strings.Contains(strings.Join(aw, ","), "selftest") {
		t.Errorf("the run doesn't hold the Kindle awake: %v", aw)
	}

	post("/api/selftest/stop", map[string]any{})
	if aw := k.awakeBy(); strings.Contains(strings.Join(aw, ","), "selftest") {
		t.Errorf("still held awake after stop: %v", aw)
	}
	if _, err := os.Stat(sb.dir); !os.IsNotExist(err) {
		t.Errorf("sandbox folder left behind: %v", err)
	}
	if _, err := http.Get(url); err == nil {
		t.Errorf("sandbox still answering after stop")
	}
	// the user's data folder was never written by the sandbox
	if b, err := os.ReadFile(filepath.Join(root, "config", "settings.json")); err == nil && strings.Contains(string(b), "Self-test") {
		t.Errorf("the real settings were touched")
	}
}

// Every route of the kernel and of Receive's phone listener has a caller the
// self-test reaches. The run checks this live from the hit counts; this
// catches a new route nothing calls before anyone runs it.
func TestEveryRouteHasASelfTest(t *testing.T) {
	k, err := NewKernel(t.TempDir(), true)
	if err != nil {
		t.Fatal(err)
	}
	k.Routes()
	files, _ := filepath.Glob(filepath.Join("..", "ui", "js", "selftest", "*.js"))
	if len(files) == 0 {
		t.Fatal("no runner files")
	}
	// A route is reached by a suite directly or through the shell, an app,
	// the SDK or the phone page it drives (the run's own counts then prove
	// it really was called); a route nothing calls at all fails here.
	for _, g := range []string{"ui/js/*.js", "ui/js/apps/*.js", "ui/sdk/*.js", "store/apps/*/*.js", "store/apps/*/*.html", "kernel/drop.go", "kernel/selftest_checks.go"} {
		more, _ := filepath.Glob(filepath.Join("..", filepath.FromSlash(g)))
		files = append(files, more...)
	}
	var src strings.Builder
	for _, f := range files {
		b, _ := os.ReadFile(f)
		src.Write(b)
	}
	all := src.String()
	paths := append(append([]string{}, k.routePaths...), (&Drop{}).mux().Paths()...)
	missing := []string{}
	for _, p := range paths {
		if p == "/" || p == "/token.js" {
			continue // the page itself, and the token every load reads
		}
		q := regexp.QuoteMeta(strings.TrimSuffix(p, "/")) // a prefix route is called by its stem
		if !regexp.MustCompile(`['"\x60]` + q).MatchString(all) {
			missing = append(missing, p)
		}
	}
	sort.Strings(missing)
	if len(missing) > 0 {
		t.Errorf("routes the self-test never calls: %v", missing)
	}
	// and every kernel check is run by the Kernel suite
	for _, c := range kernelChecks() {
		if !strings.Contains(all, "'"+c.ID+"'") {
			t.Errorf("kernel check %q is never run by the self-test", c.ID)
		}
	}
}

// Each run has a name of its own, and what another run left in the browser at
// the same port is thrown away before the shell reads anything (31 Dec 2026: a
// run on the Kindle went on from an old one's place and had its results).
func TestSelftestRunIsItsOwn(t *testing.T) {
	k, err := NewKernel(t.TempDir(), true)
	if err != nil {
		t.Fatal(err)
	}
	k.uiDir, _ = filepath.Abs(filepath.Join("..", "ui"))
	defer k.stopSandbox()
	seen := map[string]bool{}
	for i := 0; i < 3; i++ {
		sb, err := k.startSandbox()
		if err != nil {
			t.Fatal(err)
		}
		b, err := sb.page()
		if err != nil {
			t.Fatal(err)
		}
		page := string(b)
		m := regexp.MustCompile(`window\.KOS_SELFTEST = \{fixtures: "[^"]+", run: "(run-\w+)"`).FindStringSubmatch(page)
		if m == nil || seen[m[1]] {
			t.Fatalf("run %d: its name is %v, before it %v", i, m, seen)
		}
		seen[m[1]] = true
		guard, first := strings.Index(page, "KOS_SELFTEST.fresh(window.localStorage"), strings.Index(page, "<script src=")
		if guard < 0 || first < guard {
			t.Fatalf("a script is loaded (%d) before the old run's things are gone (%d)", first, guard)
		}
		if n := strings.Count(page, "window.KOS_SELFTEST = "); n != 1 {
			t.Fatalf("it is named %d times", n)
		}
	}
	if _, err := injectRunner([]byte("<html></html>"), nil, "x", "run-1"); err == nil {
		t.Fatal("a page without a head is taken")
	}
}
