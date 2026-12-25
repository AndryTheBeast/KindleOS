package main

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"testing"
	"time"
)

// a KOReader package of its own making, and GitHub's answer about it
type koFake struct {
	srv    *httptest.Server
	tag    string
	zip    []byte
	digest string
	status int
	slow   bool
	asked  int
}

func koZip(t *testing.T, files map[string]string) []byte {
	t.Helper()
	var b bytes.Buffer
	z := zip.NewWriter(&b)
	names := []string{}
	for n := range files {
		names = append(names, n)
	}
	sort.Strings(names)
	for _, n := range names {
		w, err := z.Create(n)
		if err != nil {
			t.Fatal(err)
		}
		_, _ = w.Write([]byte(files[n]))
	}
	if err := z.Close(); err != nil {
		t.Fatal(err)
	}
	return b.Bytes()
}

func newKOFake(t *testing.T, k *Kernel) *koFake {
	f := &koFake{status: 200}
	f.srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/latest" {
			f.asked++
			if f.status != 200 {
				w.WriteHeader(f.status)
				return
			}
			fmt.Fprintf(w, `{"tag_name":%q,"published_at":"2026-08-01T11:10:30Z","assets":[
				{"name":"koreader-kobo-%[1]s.zip","size":5,"digest":"sha256:00","browser_download_url":"http://x.invalid/"},
				{"name":"koreader-kindlehf-%[1]s.zip","size":%d,"digest":%q,"browser_download_url":%q}]}`, f.tag, len(f.zip), f.digest, f.srv.URL+"/zip")
			return
		}
		if f.slow {
			w.Header().Set("Content-Length", fmt.Sprint(len(f.zip)))
			_, _ = w.Write(f.zip[:10])
			w.(http.Flusher).Flush()
			<-r.Context().Done()
			return
		}
		_, _ = w.Write(f.zip)
	}))
	t.Cleanup(f.srv.Close)
	k.KO.pkg.source = f.srv.URL + "/latest"
	return f
}

func (f *koFake) set(t *testing.T, tag string, files map[string]string) {
	f.tag, f.zip = tag, koZip(t, files)
	s := sha256.Sum256(f.zip)
	f.digest = "sha256:" + hex.EncodeToString(s[:])
}

func TestKOReaderFromItsReleases(t *testing.T) {
	k := newTestKernel(t)
	k.Sim = true
	p := k.KO.pkg
	f := newKOFake(t, k)
	mux := newRouteMux()
	k.KO.routes(mux)
	call := func(method, path string) (int, string) {
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest(method, path, strings.NewReader("{}")))
		return w.Code, w.Body.String()
	}
	dir := filepath.Join(k.userRoot(), "koreader")
	read := func(rel string) string {
		b, err := os.ReadFile(filepath.Join(dir, filepath.FromSlash(rel)))
		if err != nil {
			return "(none)"
		}
		return string(b)
	}
	get := func() (state, failed string) {
		t.Helper()
		if c, b := call("POST", "/api/koreader/install"); c != 200 {
			t.Fatal(c, b)
		}
		for i := 0; i < 500; i++ {
			p.mu.Lock()
			busy, st, why := p.busy, p.state, p.failed
			p.mu.Unlock()
			if !busy && st != "" && st != "unpacking" {
				return st, why
			}
			time.Sleep(10 * time.Millisecond)
		}
		t.Fatal("the download never ended")
		return
	}
	one := map[string]string{
		"extensions/koreader/menu.json": "kual", "koreader/koreader.sh": "one", "koreader/reader.lua": "one", "koreader/git-rev": "v2026.07",
		"koreader/plugins/old.koplugin/main.lua": "old", "koreader/fonts/noto/a.ttf": "font", "koreader/settings.reader.lua": "theirs?",
	}
	f.set(t, "v2026.07", one)
	if c, b := call("GET", "/api/koreader/release"); c != 200 || !strings.Contains(b, `"version":"2026.07"`) || !strings.Contains(b, `"at":"2026-08-01"`) || !strings.Contains(b, `"newer":false`) {
		t.Fatal(c, b)
	}
	if _, _ = call("GET", "/api/koreader/release"); f.asked != 1 {
		t.Error("asked GitHub again at once:", f.asked)
	}
	if st, why := get(); st != "installed" {
		t.Fatal(st, why)
	}
	if !k.KO.There() || read("reader.lua") != "one" || read("fonts/noto/a.ttf") != "font" || read("settings.reader.lua") != "(none)" {
		t.Error("the package isn't all there, or brought settings")
	}
	if _, err := os.Stat(filepath.Join(k.userRoot(), "extensions")); err == nil {
		t.Error("it wrote into KUAL's extensions")
	}
	if ents, _ := os.ReadDir(filepath.Join(k.Root, "cache", "koreader-new")); len(ents) > 0 {
		t.Error("the download was left behind")
	}

	// an update: the program changes, what the reader wrote stays
	put := func(rel, s string) {
		q := filepath.Join(dir, filepath.FromSlash(rel))
		_ = os.MkdirAll(filepath.Dir(q), 0o755)
		if err := os.WriteFile(q, []byte(s), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	put("settings.reader.lua", "mine")
	put("settings/vocabulary.sqlite3", "mine")
	put("plugins/mine.koplugin/main.lua", "mine")
	f.set(t, "v2026.07.1", map[string]string{"koreader/koreader.sh": "two", "koreader/reader.lua": "two", "koreader/git-rev": "v2026.07.1", "koreader/settings/vocabulary.sqlite3": "bad"})
	if c, b := call("GET", "/api/koreader/release?refresh=1"); c != 200 || !strings.Contains(b, `"newer":true`) {
		t.Error("an update isn't seen:", c, b)
	}
	if st, why := get(); st != "installed" {
		t.Fatal(st, why)
	}
	if read("koreader.sh") != "two" || read("plugins/old.koplugin/main.lua") != "(none)" || read("fonts/noto/a.ttf") != "(none)" {
		t.Error("the old program's files are still there")
	}
	for _, n := range []string{"settings.reader.lua", "settings/vocabulary.sqlite3", "plugins/mine.koplugin/main.lua"} {
		if read(n) != "mine" {
			t.Error("the update changed", n, read(n))
		}
	}

	// bad downloads change nothing
	good := f.digest
	f.digest = "sha256:" + strings.Repeat("0", 64)
	_, _ = call("GET", "/api/koreader/release?refresh=1")
	if st, why := get(); st != "failed" || !strings.Contains(why, "checksum") {
		t.Error(st, why)
	}
	f.digest = ""
	if c, b := call("GET", "/api/koreader/release?refresh=1"); c != 502 || !strings.Contains(b, "no checksum") {
		t.Error(c, b)
	}
	f.digest = good
	for name, files := range map[string]map[string]string{
		"no start script":   {"koreader/reader.lua": "x", "koreader/git-rev": "x"},
		"out of its folder": {"koreader/koreader.sh": "x", "koreader/reader.lua": "x", "koreader/git-rev": "x", "koreader/../../evil": "x"},
		"another program":   {"other/koreader.sh": "x"},
	} {
		f.set(t, "v2026.09", files)
		_, _ = call("GET", "/api/koreader/release?refresh=1")
		if st, why := get(); st != "failed" || !strings.Contains(why, "nothing was changed") {
			t.Error(name, st, why)
		}
	}
	if read("koreader.sh") != "two" {
		t.Error("a bad package changed the program")
	}
	f.status = 403
	if c, b := call("GET", "/api/koreader/release?refresh=1"); c != 502 || !strings.Contains(b, "an hour") {
		t.Error(c, b)
	}
	f.status = 200

	// stopped half-way
	f.set(t, "v2026.09", one)
	f.slow = true
	_, _ = call("GET", "/api/koreader/release?refresh=1")
	go func() {
		time.Sleep(300 * time.Millisecond)
		if c, b := call("POST", "/api/koreader/install"); c != 409 {
			t.Error("two at once:", c, b)
		}
		_, _ = call("POST", "/api/koreader/stop")
	}()
	if st, why := get(); st != "stopped" {
		t.Error(st, why)
	}

	// removed: its own files go, the reader's stay
	if c, b := call("POST", "/api/koreader/remove"); c != 200 {
		t.Fatal(c, b)
	}
	if k.KO.There() || read(koList) != "(none)" || read("settings.reader.lua") != "mine" || read("plugins/mine.koplugin/main.lua") != "mine" {
		t.Error("Remove left its files, or took the reader's")
	}
	// one that somebody else put there isn't ours to remove
	put("koreader.sh", "x")
	if c, b := call("POST", "/api/koreader/remove"); c != 400 || !strings.Contains(b, "didn’t put") {
		t.Error(c, b)
	}
}

func TestVerNewer(t *testing.T) {
	for _, c := range []struct {
		a, b string
		want bool
	}{
		{"2026.07.1", "2026.07", true}, {"2026.07", "2026.07.1", false}, {"v2025.10", "2025.04", true},
		{"2026.07", "2026.07-12-gabc", false}, {"2026.07", "2026.07", false},
	} {
		if got := verNewer(c.a, c.b); got != c.want {
			t.Errorf("%s newer than %s: %v", c.a, c.b, got)
		}
	}
}
