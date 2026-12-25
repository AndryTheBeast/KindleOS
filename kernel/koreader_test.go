package main

import (
	"errors"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestKOReader(t *testing.T) {
	k := newTestKernel(t)
	mux := newRouteMux()
	k.KO.routes(mux)
	call := func(method, path, body string) (int, string) {
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest(method, path, strings.NewReader(body)))
		return w.Code, w.Body.String()
	}
	put := func(rel, s string) {
		p := filepath.Join(k.userRoot(), filepath.FromSlash(rel))
		_ = os.MkdirAll(filepath.Dir(p), 0o755)
		if err := os.WriteFile(p, []byte(s), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	if k.KO.There() {
		t.Fatal("KOReader is there without its files")
	}
	if c, b := call("POST", "/api/koreader/open", "{}"); c != 400 || !strings.Contains(b, "isn’t on this Kindle") {
		t.Error(c, b)
	}
	put("koreader/koreader.sh", "#!/bin/sh\n")
	put("koreader/git-rev", "v2024.11-3-gabc_2024-12-01\n")
	if c, b := call("GET", "/api/koreader", ""); c != 200 || !strings.Contains(b, `"there":true`) || !strings.Contains(b, `"open":false`) ||
		!strings.Contains(b, `"version":"2024.11-3-gabc"`) || !strings.Contains(b, `"ours":false`) {
		t.Error(c, b)
	}
	got, end := make(chan string, 1), make(chan error)
	k.KO.run = func(script string) error { got <- script; return <-end }
	if c, _ := call("GET", "/api/koreader/open", ""); c != 405 {
		t.Error("GET opens it:", c)
	}
	if k.KO.Open() {
		t.Fatal("a refused start left it open")
	}
	if c, b := call("POST", "/api/koreader/open", "{}"); c != 200 {
		t.Fatal(c, b)
	}
	if g := <-got; g != filepath.Join(k.userRoot(), "koreader", "koreader.sh") {
		t.Error(g)
	}
	if !k.KO.Open() {
		t.Error("open, and it doesn't say so")
	}
	if c, _ := call("POST", "/api/koreader/open", "{}"); c != 409 {
		t.Error("a second one:", c)
	}
	for _, p := range []string{"install", "remove"} {
		if c, b := call("POST", "/api/koreader/"+p, "{}"); c != 400 || !strings.Contains(b, "Close KOReader first") {
			t.Error(p, "while it is open:", c, b)
		}
	}
	end <- errors.New("exit status 1")
	for i := 0; k.KO.Open() && i < 100; i++ {
		time.Sleep(20 * time.Millisecond)
	}
	if k.KO.Open() {
		t.Error("closed, and it still says open")
	}
	var none *KOReader
	if none.Open() {
		t.Error("no KOReader, open")
	}
}

// KOReader's script asks for Amazon's Home when it closes: that one request is
// left out while kosd runs, and everything else reaches the Kindle word for word.
func TestKOReaderSkipsHome(t *testing.T) {
	sh, err := exec.LookPath("sh")
	if err != nil {
		t.Skip("no sh here")
	}
	dir := t.TempDir()
	put := func(name, s string) string {
		p := filepath.Join(dir, name)
		if err := os.WriteFile(p, []byte(s), 0o755); err != nil {
			t.Fatal(err)
		}
		return filepath.ToSlash(p)
	}
	log := filepath.ToSlash(filepath.Join(dir, "log"))
	shim := put("shim", koShim(put("real", "#!/bin/sh\nfor a in \"$@\"; do printf '[%s]' \"$a\" >> '"+log+"'; done\nexit 7\n")))
	pidof := func(code string) { put("pidof", "#!/bin/sh\nexit "+code+"\n") }
	run := func(args ...string) (string, int) {
		_ = os.Remove(log)
		cmd := exec.Command(sh, append([]string{"-c", `PATH="$(cd "$(dirname "$0")" && pwd):$PATH"; . "$0"`, shim}, args...)...)
		_ = cmd.Run()
		b, _ := os.ReadFile(log)
		return string(b), cmd.ProcessState.ExitCode()
	}
	home := strings.Fields(koHome)
	pidof("0")
	if got, code := run(home...); got != "" || code != 0 {
		t.Errorf("Home was asked for: %q, %d", got, code)
	}
	for _, args := range [][]string{
		{"com.lab126.pillow", "disableEnablePillow", "enable"},
		{"com.lab126.pillow", "interrogatePillow", `{"pillowId": "default_status_bar", "function": "nativeBridge.showMe();"}`},
		{"-i", "com.lab126.powerd", "preventScreenSaver", "1"},
		{"com.lab126.appmgrd", "start", "app://com.lab126.booklet.reader/mnt/us/documents/a b.kfx"},
	} {
		if got, code := run(args...); got != "["+strings.Join(args, "][")+"]" || code != 7 {
			t.Errorf("%q came through as %q, %d", args, got, code)
		}
	}
	pidof("1") // kosd is gone: nothing would bring KindleOS back
	if got, _ := run(home...); got != "["+strings.Join(home, "][")+"]" {
		t.Errorf("without kosd: %q", got)
	}
}
