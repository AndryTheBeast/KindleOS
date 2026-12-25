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
