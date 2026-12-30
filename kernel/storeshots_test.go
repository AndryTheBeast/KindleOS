package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/AndryTheBeast/KindleOS/kernel/bookread"
)

func testPicture(t *testing.T, w, h int, jpg bool) []byte {
	t.Helper()
	m := image.NewRGBA(image.Rect(0, 0, w, h))
	for i := 0; i < w*h; i++ {
		m.Set(i%w, i/w, color.RGBA{uint8(i % 251), 120, uint8(i / w % 251), 255})
	}
	var b bytes.Buffer
	var err error
	if jpg {
		err = jpeg.Encode(&b, m, nil)
	} else {
		err = png.Encode(&b, m)
	}
	if err != nil {
		t.Fatal(err)
	}
	return b.Bytes()
}

// The address a picture is fetched from: always beside its registry, never
// anywhere a catalog could point it to.
func TestShotURL(t *testing.T) {
	good := [][3]string{
		{"https://raw.githubusercontent.com/A/K/main/store/registry.json", "shots/com.a.b/1.png", "https://raw.githubusercontent.com/A/K/main/store/shots/com.a.b/1.png"},
		{"https://example.com/registry.json?x=1#y", "a.jpg", "https://example.com/a.jpg"},
		{"https://example.com", "s/a.jpeg", "https://example.com/s/a.jpeg"},
		{"file:///mnt/us/kindleos/store/registry.json", "shots/a/1.png", "file:///mnt/us/kindleos/store/shots/a/1.png"},
		{"file://C:/x/registry.json", "1.png", "file://C:/x/1.png"},
	}
	for _, g := range good {
		if u, err := shotURL(g[0], g[1]); err != nil || u != g[2] {
			t.Errorf("shotURL(%q, %q) = %q, %v; want %q", g[0], g[1], u, err, g[2])
		}
	}
	for _, f := range []string{"", ".png", "../1.png", "a/../1.png", "a/../../etc/1.png", "/etc/1.png", "//evil.com/1.png", "https://evil.com/1.png",
		"a\\..\\1.png", "a%2f..%2f1.png", "1.svg", "1.html", "1.png?x=.png", "1.png/", ".hidden/1.png", "a/.hidden.png", "a b.png", "1.png\n", "a/b/c/d/e/f/g.png", "a//1.png", "x:1.png"} {
		if u, err := shotURL("https://example.com/s/registry.json", f); err == nil {
			t.Errorf("shotURL took %q → %s", f, u)
		}
	}
	for _, r := range []string{"", "ftp://example.com/registry.json", "registry.json", "javascript:alert(1)//registry.json"} {
		if u, err := shotURL(r, "1.png"); err == nil {
			t.Errorf("shotURL took the registry %q → %s", r, u)
		}
	}
}

// A picture is drawn again in 16 grays, full and small; what isn't one is
// refused.
func TestDrawShot(t *testing.T) {
	for _, c := range []struct{ w, h, fw, fh, sw, sh int }{
		{1072, 1448, 1072, 1448, 480, 648},
		{536, 724, 536, 724, 480, 648},
		{2144, 2000, 1072, 1000, 480, 447},
		{200, 300, 200, 300, 200, 300},
	} {
		for _, jpg := range []bool{false, true} {
			full, small, err := drawShot(testPicture(t, c.w, c.h, jpg))
			if err != nil {
				t.Fatal(err)
			}
			for i, b := range [][]byte{full, small} {
				m, err := png.Decode(bytes.NewReader(b))
				if err != nil {
					t.Fatal(err)
				}
				want := [][2]int{{c.fw, c.fh}, {c.sw, c.sh}}[i]
				if g := m.Bounds(); g.Dx() != want[0] || g.Dy() != want[1] {
					t.Errorf("%d × %d drawn %d × %d, want %v", c.w, c.h, g.Dx(), g.Dy(), want)
				}
				if p, ok := m.(*image.Paletted); !ok || len(p.Palette) > 16 {
					t.Errorf("not in 16 grays: %T", m)
				}
			}
		}
	}
	// the average of what each dot covers
	g := image.NewGray(image.Rect(0, 0, 400, 400))
	for i := range g.Pix {
		if i%2 == 0 {
			g.Pix[i] = 254
		}
	}
	for _, w := range []int{200, 150, 133} {
		for i, v := range bookread.ShrinkGray(g, w, w).Pix {
			if v < 80 || v > 174 {
				t.Fatalf("to %d: dot %d is %d", w, i, v)
			}
		}
	}
	for name, b := range map[string][]byte{"no picture": []byte("<svg onload=alert(1)>"), "empty": nil, "tiny": testPicture(t, 20, 20, false),
		"huge": testPicture(t, 3000, 120, false), "cut off": testPicture(t, 300, 300, false)[:900]} {
		if _, _, err := drawShot(b); err == nil {
			t.Errorf("%s: drawn", name)
		}
	}
}

// A catalog with wrong shapes loses those, not its apps, and can't say where
// its pictures are.
func TestStorePageFields(t *testing.T) {
	var a StoreApp
	if err := json.Unmarshal([]byte(`{"id":"a.b","from":"file:///etc/passwd","screenshots":["1.png",{"file":"2.png","caption":"Two"},7,{"file":"../x.png"},{"file":3}],
		"features":["One"," ",2,"Three"],"functions":["Play",{"title":"Undo","text":"Back"},5,{"text":"no name"}]}`), &a); err != nil {
		t.Fatal(err)
	}
	tidyStorePage(&a, "https://example.com/registry.json")
	b, _ := json.Marshal([]any{a.From, a.Screenshots, a.Features, a.Functions})
	if got, want := string(b), `["https://example.com/registry.json",[{"file":"1.png"},{"file":"2.png","caption":"Two"}],["One","Three"],[{"title":"Play"},{"title":"Undo","text":"Back"}]]`; got != want {
		t.Errorf("got  %s\nwant %s", got, want)
	}
	var many StoreApp
	for i := 0; i < 50; i++ {
		many.Screenshots = append(many.Screenshots, StoreShot{File: fmt.Sprint(i, ".png")})
		many.Features = append(many.Features, "x")
		many.Functions = append(many.Functions, StoreFunction{Title: "x"})
	}
	tidyStorePage(&many, "")
	if len(many.Screenshots) != storeMaxShots || len(many.Features) != storeMaxFeatures || len(many.Functions) != storeMaxFunctions {
		t.Error("too many kept")
	}
	if err := json.Unmarshal([]byte(`{"id":"a.b","features":"x","functions":[]}`), &a); err != nil || a.Features != nil {
		t.Errorf("features as a string: %v %v", a.Features, err)
	}
}

// The route: a picture is fetched once, small and full from the one download;
// a new version fetches again; our own copy is used without the network.
func TestShotRoute(t *testing.T) {
	k := newTestKernel(t)
	asked := map[string]int{}
	version := "1.0.0"
	pics := map[string][]byte{"/s/1.png": testPicture(t, 1072, 1448, true), "/s/big.png": bytes.Repeat([]byte("x"), shotMax+1), "/s/bad.png": []byte("no")}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		asked[r.URL.Path]++
		if r.URL.Path == "/s/registry.json" {
			fmt.Fprintf(w, `{"apps":[{"id":"a.b","version":%q,"screenshots":["1.png","big.png","bad.png","none.png"]}]}`, version)
			return
		}
		if b, ok := pics[r.URL.Path]; ok {
			_, _ = w.Write(b)
			return
		}
		http.NotFound(w, r)
	}))
	defer srv.Close()
	reg := srv.URL + "/s/registry.json"
	k.Settings.Merge(map[string]any{"store": map[string]any{"registry": reg}})
	get := func(q string) *httptest.ResponseRecorder {
		w := httptest.NewRecorder()
		k.Store.shotRoute(w, httptest.NewRequest("GET", "/api/store/shot?"+q, nil))
		return w
	}
	size := func(w *httptest.ResponseRecorder) string {
		c, err := png.DecodeConfig(w.Body)
		if w.Code != 200 || err != nil {
			t.Helper()
			t.Fatalf("%d %v %s", w.Code, err, w.Body)
		}
		return fmt.Sprint(c.Width, "x", c.Height)
	}
	if s := size(get("id=a.b&n=1&small=1")); s != "480x648" {
		t.Error("small:", s)
	}
	if s := size(get("id=a.b&n=1")); s != "1072x1448" {
		t.Error("full:", s)
	}
	if asked["/s/1.png"] != 1 {
		t.Errorf("fetched %d times", asked["/s/1.png"])
	}
	for q, code := range map[string]int{"id=a.b&n=2": 502, "id=a.b&n=3": 502, "id=a.b&n=4": 502, "id=a.b&n=0": 404, "id=a.b&n=5": 404, "id=a.b": 404,
		"id=a.b&n=-1": 404, "id=x.y&n=1": 404, "id=../a.b&n=1": 404, "n=1": 404} {
		if w := get(q); w.Code != code {
			t.Errorf("%s: %d %s", q, w.Code, w.Body)
		}
	}
	version = "1.1.0"
	if _, err := k.Store.Catalog(true); err != nil {
		t.Fatal(err)
	}
	size(get("id=a.b&n=1"))
	if asked["/s/1.png"] != 2 {
		t.Error("a new version keeps the old picture")
	}

	// our own copy: of this version, no download; of another, only without the network
	own := func(v string) {
		if err := writeFileMk(filepath.Join(k.Root, "store", "registry.json"), []byte(fmt.Sprintf(`{"apps":[{"id":"a.b","version":%q}]}`, v))); err != nil {
			t.Fatal(err)
		}
		if err := writeFileMk(filepath.Join(k.Root, "store", "1.png"), testPicture(t, 536, 724, false)); err != nil {
			t.Fatal(err)
		}
		if err := os.RemoveAll(filepath.Join(k.Root, "cache", "shots")); err != nil {
			t.Fatal(err)
		}
	}
	own("1.1.0")
	if s := size(get("id=a.b&n=1")); s != "536x724" || asked["/s/1.png"] != 2 {
		t.Error("our own copy wasn't used:", s, asked["/s/1.png"])
	}
	own("1.0.0")
	if s := size(get("id=a.b&n=1")); s != "1072x1448" {
		t.Error("our own old copy was used:", s)
	}
	own("1.0.0")
	delete(pics, "/s/1.png")
	if s := size(get("id=a.b&n=1")); s != "536x724" {
		t.Error("no picture although we have one:", s)
	}
}

func TestTrimShots(t *testing.T) {
	d := t.TempDir()
	for i := 0; i < 12; i++ {
		f := filepath.Join(d, fmt.Sprintf("%02d.png", i))
		if err := os.WriteFile(f, nil, 0o644); err != nil {
			t.Fatal(err)
		}
		at := time.Now().Add(-time.Duration(i) * time.Hour)
		_ = os.Chtimes(f, at, at)
	}
	trimShots(d, 12)
	if e, _ := os.ReadDir(d); len(e) != 12 {
		t.Error("trimmed too soon")
	}
	trimShots(d, 5)
	names := []string{}
	es, _ := os.ReadDir(d)
	for _, e := range es {
		names = append(names, e.Name())
	}
	if s := strings.Join(names, " "); s != "00.png 01.png 02.png 03.png 04.png" {
		t.Error("kept", s)
	}
}

// The GitHub token goes to GitHub only.
func TestGithubAddress(t *testing.T) {
	for u, want := range map[string]bool{
		"https://raw.githubusercontent.com/A/K/main/store/registry.json": true, "https://codeload.github.com/A/K/zip/main": true,
		"https://github.com/A/K": true, "https://API.GitHub.com/x": true, "http://github.com/A/K": false, "https://example.com/github/registry.json": false,
		"https://github.com.evil.net/x": false, "https://evilgithub.com/x": false, "https://github.com@evil.net/x": false, "https://user@github.com/x": false, "file:///github.com": false,
	} {
		if githubAddress(u) != want {
			t.Errorf("githubAddress(%q) = %v", u, !want)
		}
	}
	// and in a real request
	k := newTestKernel(t)
	_ = k.Secrets.Set("github", "tok-123")
	var got string
	srv := httptest.NewServer(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) { got = r.Header.Get("Authorization") }))
	defer srv.Close()
	if _, err := k.Store.get(srv.URL+"/github/registry.json", 1000); err != nil || got != "" {
		t.Errorf("the token went to %s: %q %v", srv.URL, got, err)
	}
}

// The simulator installs the app of its own store folder, a Kindle never does.
func TestSimulatorInstallsItsOwnStore(t *testing.T) {
	k := newTestKernel(t)
	dir := filepath.Join(k.Root, "store", "apps", "com.x.game")
	if err := os.MkdirAll(filepath.Join(dir, "img"), 0o755); err != nil {
		t.Fatal(err)
	}
	for n, b := range map[string]string{"manifest.json": `{"id":"com.x.game","name":"Game","entry":"index.html"}`, "index.html": "<p>mine</p>", "img/a.svg": "<svg/>"} {
		if err := os.WriteFile(filepath.Join(dir, filepath.FromSlash(n)), []byte(b), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	app := &StoreApp{Repo: "A/K", Path: "store/apps/com.x.game"}
	app.ID = "com.x.game"
	files := k.Store.simFiles(app)
	if len(files) != 3 || string(files["img/a.svg"]) != "<svg/>" || string(files["index.html"]) != "<p>mine</p>" {
		t.Errorf("%d files", len(files))
	}
	for _, p := range []string{"store/apps/com.x.gone", "../com.x.game", "store/apps", ""} {
		if k.Store.simFiles(&StoreApp{Repo: "A/K", Path: p}) != nil {
			t.Errorf("%q: something out of nothing", p)
		}
	}
	if k.Store.simFiles(&StoreApp{Path: "store/apps/com.x.game"}) != nil {
		t.Error("an app with a download of its own")
	}
	kindle, _ := newStandIn(t)
	if err := os.CopyFS(filepath.Join(kindle.Root, "store"), os.DirFS(filepath.Join(k.Root, "store"))); err != nil {
		t.Fatal(err)
	}
	if kindle.Store.simFiles(app) != nil {
		t.Error("a real Kindle takes what lies beside it")
	}
}
