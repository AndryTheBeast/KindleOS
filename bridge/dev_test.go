package main

import (
	"bytes"
	"encoding/json"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestDevServesAFolder(t *testing.T) {
	t.Setenv("KOSBRIDGE_HOME", t.TempDir())
	app := t.TempDir()
	write := func(name, body string) {
		p := filepath.Join(app, name)
		_ = os.MkdirAll(filepath.Dir(p), 0o755)
		if err := os.WriteFile(p, []byte(body), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	write("manifest.json", `{"id":"com.example.hello","name":"Hello"}`)
	write("index.html", "<p>one</p>")
	write("js/app.js", "console.log(1)")
	write(".git/HEAD", "ref")
	write("node_modules/x/y.js", "big")

	cfg := defaultConfig()
	cfg.Token = "tok"
	s := &server{hub: &Hub{changed: make(chan struct{}), cfg: cfg, sessions: map[string]*Session{}, usage: map[string]int{}}, cfg: cfg}
	h := s.routes()
	call := func(method, path, body string) (int, map[string]any) {
		req := httptest.NewRequest(method, path, strings.NewReader(body))
		req.Header.Set("X-Bridge-Token", "tok")
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		var out map[string]any
		_ = json.Unmarshal(rec.Body.Bytes(), &out)
		return rec.Code, out
	}

	if c, _ := call("GET", "/dev/app", ""); c != 404 {
		t.Fatalf("nothing served yet: %d", c)
	}
	// the token guards it
	req := httptest.NewRequest("GET", "/dev/app", nil)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != 401 {
		t.Fatalf("no token: %d", rec.Code)
	}

	// kosbridge dev <folder>, stopped at the end
	stop := make(chan os.Signal, 1)
	var out bytes.Buffer
	done := make(chan error, 1)
	go func() { done <- cmdDev(app, &out, stop) }()
	deadline := time.Now().Add(3 * time.Second)
	for loadDevState() == nil && time.Now().Before(deadline) {
		time.Sleep(20 * time.Millisecond)
	}

	c, pkg := call("GET", "/dev/app", "")
	if c != 200 || pkg["id"] != "com.example.hello" || pkg["name"] != "Hello" {
		t.Fatalf("app: %d %v", c, pkg)
	}
	files, _ := pkg["files"].(map[string]any)
	if len(files) != 3 || files["js/app.js"] == nil || files[".git/HEAD"] != nil {
		t.Fatalf("files: %v", files)
	}
	hash, _ := pkg["hash"].(string)
	if c, same := call("GET", "/dev/app?have="+hash, ""); c != 200 || same["same"] != true || same["files"] != nil {
		t.Fatalf("the same: %v", same)
	}
	write("index.html", "<p>two</p>")
	if _, changed := call("GET", "/dev/app?have="+hash, ""); changed["hash"] == hash || changed["files"] == nil {
		t.Fatalf("a save: %v", changed)
	}

	// the console reaches `kosbridge dev`
	if c, _ := call("POST", "/dev/log", `{"app":"com.example.hello","level":"error","text":"boom\n"}`); c != 200 {
		t.Fatalf("log: %d", c)
	}
	deadline = time.Now().Add(3 * time.Second)
	for !strings.Contains(out.String(), "error boom") && time.Now().Before(deadline) {
		time.Sleep(50 * time.Millisecond)
	}
	stop <- os.Interrupt
	if err := <-done; err != nil {
		t.Fatal(err)
	}
	o := out.String()
	for _, want := range []string{"Serving Hello (com.example.hello)", "3 files", "saved: the Kindle picks it up", "error boom", "Stopped serving."} {
		if !strings.Contains(o, want) {
			t.Errorf("the output lacks %q:\n%s", want, o)
		}
	}
	if loadDevState() != nil {
		t.Error("still served after Ctrl+C")
	}

	// a folder that isn't an app
	write("manifest.json", `{"id":"Not An Id"}`)
	if err := cmdDev(app, &out, stop); err == nil || !strings.Contains(err.Error(), "com.you.app") {
		t.Errorf("a bad id: %v", err)
	}
	if err := cmdDev(t.TempDir(), &out, stop); err == nil || !strings.Contains(err.Error(), "no manifest.json") {
		t.Errorf("no manifest: %v", err)
	}
}
