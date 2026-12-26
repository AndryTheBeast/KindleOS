package main

import (
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"golang.org/x/net/html"
)

// Files leaves alone what the Kindle and KindleOS look for by name, and a
// rename never replaces another file.
func TestKeptFolders(t *testing.T) {
	for p, want := range map[string]bool{
		"documents": true, "/documents/": true, "Documents": true, "documents/../system": true, "": true, "/": true,
		"kindleos": true, "extensions": true, "documents/KindleOS.sh": true,
		"documents/a.epub": false, "documents/Notes": false, "music": false, "my system": false,
	} {
		if keptPath(p) != want {
			t.Errorf("keptPath(%q) = %v", p, !want)
		}
	}
	k := newTestKernel(t)
	mux := newRouteMux()
	k.fsRoutes(mux)
	post := func(path, body string) (int, string) {
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest("POST", path, strings.NewReader(body)))
		return w.Code, w.Body.String()
	}
	docs := filepath.Join(k.userRoot(), "documents")
	for _, n := range []string{"a.txt", "b.txt"} {
		if err := os.WriteFile(filepath.Join(docs, n), []byte(n), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	if c, b := post("/api/fs/rename", `{"from":"documents","to":"books"}`); c != 403 {
		t.Errorf("documents renamed: %d %s", c, b)
	}
	if c, b := post("/api/fs/delete", `{"path":"documents"}`); c != 403 {
		t.Errorf("documents deleted: %d %s", c, b)
	}
	if c, b := post("/api/fs/rename", `{"from":"documents/a.txt","to":"documents/b.txt"}`); c != 409 {
		t.Errorf("a file replaced: %d %s", c, b)
	}
	if b, _ := os.ReadFile(filepath.Join(docs, "b.txt")); string(b) != "b.txt" {
		t.Errorf("b.txt holds %q", b)
	}
	for _, r := range []string{`{"from":"documents/a.txt","to":"documents/A.txt"}`, `{"from":"documents/A.txt","to":"documents/c.txt"}`} {
		if c, b := post("/api/fs/rename", r); c != 200 {
			t.Errorf("%s: %d %s", r, c, b)
		}
	}
}

// Night by the place's own sunrise and sunset; from 19 to 7 without them.
func TestForecastDark(t *testing.T) {
	f := &Forecast{Daily: []Day{{Date: "2026-06-21", Sunrise: "2026-06-21T05:10", Sunset: "2026-06-21T21:40"}}}
	for at, want := range map[string]bool{
		"2026-06-21T05:09": true, "2026-06-21T05:10": false, "2026-06-21T21:39": false, "2026-06-21T21:40": true,
		"2026-06-22T06:30": true, "2026-06-22T07:00": false, "2026-06-22T18:59": false, "2026-06-22T19:00": true, "": false,
	} {
		if f.dark(at) != want {
			t.Errorf("dark(%q) = %v", at, !want)
		}
	}
}

// The branches drawn before a sub-item in an infobox aren't part of the fact.
func TestFactTree(t *testing.T) {
	for page, want := range map[string]string{
		`<div>Army<br>└ Republican Guard<br>&nbsp;∟Presidential Guard</div>`: "Army · Republican Guard · Presidential Guard",
		// (seen in the sweep: Hernes Church, Tatmadaw, Apollo 8)
		`<div>Elverum Municipality,<br>Innlandet</div>`:                      "Elverum Municipality, Innlandet",
		`<div>Dare to die<br>(lit. 'a motto')</div>`:                         "Dare to die (lit. 'a motto')",
		`<ul><li>(1988) Uganda</li><li>(2005) Congo</li></ul>`:               "(1988) Uganda · (2005) Congo",
		`<ul><li><b>CSM</b>: 28,870 kg</li><li><b>CM:</b>5,621 kg</li></ul>`: "CSM: 28,870 kg · CM: 5,621 kg",
		`<div>12:51:00<br>Launch:<br>21 December</div>`:                      "12:51:00 · Launch: 21 December",
	} {
		n, err := html.Parse(strings.NewReader(page))
		if err != nil {
			t.Fatal(err)
		}
		if got := factText(n.FirstChild); got != want {
			t.Errorf("%s: %q", page, got)
		}
	}
}

// Delete moves to the trash; only what is there can be deleted for good, and
// nothing outside it however the path is written.
func TestTrashForGood(t *testing.T) {
	k := oddLived(t, t.TempDir())
	h, root := k.Routes(), k.userRoot()
	ask := func(m, p, b string) (int, string) { return askKernelHere(t, h, m, p, b) }
	there := func(rel string) bool {
		_, err := os.Lstat(filepath.Join(root, filepath.FromSlash(rel)))
		return err == nil
	}
	held := func() string { _, b := ask("GET", "/api/fs/trash", ""); return strings.TrimSpace(b) }
	if b := held(); b != `{"bytes":0,"files":0}` {
		t.Fatalf("no trash yet: %s", b)
	}
	for f, s := range map[string]string{"a.core": "12345", "documents/b.txt": "abc", "documents/dir/c.txt": "x", "documents/dir/low/d.txt": "yz", "documents/stays.txt": "stays"} {
		oddWrite(t, filepath.Join(root, filepath.FromSlash(f)), s)
	}
	for _, p := range []string{"a.core", "documents/b.txt", "documents/dir"} {
		if c, b := ask("POST", "/api/fs/delete", `{"path":"`+p+`"}`); c != 200 {
			t.Fatalf("delete %s: %d %s", p, c, b)
		}
	}
	if b := held(); b != `{"bytes":11,"files":4}` {
		t.Errorf("four files of 11 bytes in the trash: %s", b)
	}
	// nothing that isn't in it, however it is written
	for _, p := range []string{"", "/", ".", "documents", "documents/stays.txt", ".trash/../documents/stays.txt", "/.trash/x/../../documents", "../documents/stays.txt", ".trashed", ".trash2/x", "documents/.trash", `.trash\\..\\documents\\stays.txt`, ".trash/../../../etc"} {
		if c, b := ask("POST", "/api/fs/erase", `{"path":"`+p+`"}`); c == 200 {
			t.Errorf("erase %q: %d %s", p, c, b)
		}
	}
	if c, _ := ask("POST", "/api/fs/erase", `nonsense`); c != 400 {
		t.Errorf("no JSON: %d", c)
	}
	if c, _ := ask("POST", "/api/fs/erase", `{"path":".trash/nowhere"}`); c != 404 {
		t.Errorf("what isn’t there: %d", c)
	}
	if !there("documents/stays.txt") || !there("documents") {
		t.Fatal("something outside the trash is gone")
	}
	// the trash isn't moved into itself
	if c, b := ask("POST", "/api/fs/delete", `{"path":".trash"}`); c != 400 {
		t.Errorf("delete the trash: %d %s", c, b)
	}
	// one file, and the folder it leaves empty; the others stay
	one, _ := filepath.Glob(filepath.Join(root, trashDir, "*", "a.core"))
	if len(one) != 1 {
		t.Fatalf("a.core in the trash: %v", one)
	}
	rel, _ := filepath.Rel(root, one[0])
	if c, b := ask("POST", "/api/fs/erase", `{"path":"`+filepath.ToSlash(rel)+`"}`); c != 200 {
		t.Fatalf("a.core for good: %d %s", c, b)
	}
	if b := held(); there(filepath.ToSlash(rel)) || b != `{"bytes":6,"files":3}` {
		t.Errorf("after one: %s", b)
	}
	// a link in the trash to a folder outside is no way out (a computer without links skips this)
	link := filepath.Join(root, trashDir, "out")
	if os.Symlink(filepath.Join(root, "documents"), link) == nil {
		if c, _ := ask("POST", "/api/fs/erase", `{"path":".trash/out/stays.txt"}`); c == 200 || !there("documents/stays.txt") {
			t.Errorf("through a link: %d", c)
		}
	}
	// all of it
	if c, b := ask("POST", "/api/fs/erase", `{"path":".trash"}`); c != 200 {
		t.Fatalf("empty it: %d %s", c, b)
	}
	if b := held(); there(trashDir) || b != `{"bytes":0,"files":0}` || !there("documents/stays.txt") {
		t.Errorf("after emptying: %s", b)
	}
	if c, _ := ask("POST", "/api/fs/erase", `{"path":".trash"}`); c != 404 {
		t.Errorf("an empty trash again: %d", c)
	}
}
