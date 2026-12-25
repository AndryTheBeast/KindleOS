package main

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// call asks a route with a JSON body (nil for none).
func call(t *testing.T, h http.Handler, method, path string, body any) (int, map[string]any) {
	t.Helper()
	s := ""
	if body != nil {
		b, _ := json.Marshal(body)
		s = string(b)
	}
	return kidsCall(t, h, "", method, path, s)
}

// packRig is wikiRig with a Store whose catalog offers the stand-in's pack
// from an HTTP server; serve is what that server answers.
func packRig(t *testing.T) (*Kernel, http.Handler, *wikiStandIn, *[]byte, *StoreApp) {
	k, h, s, _ := wikiRig(t)
	pack, meta := wikiStandInPack()
	serve := pack
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if serve == nil {
			http.Error(w, "gone", 404)
			return
		}
		_, _ = w.Write(serve)
	}))
	t.Cleanup(srv.Close)
	t.Cleanup(func() { k.WikiPacks.Close() }) // Windows won't delete the test's folder under an open file
	sum := sha256.Sum256(pack)
	entry := wikiPackStoreEntry(meta, int64(len(pack)), hex.EncodeToString(sum[:]), srv.URL+"/"+meta.ID+".zip", "English")
	reg := map[string]any{"version": 1, "name": "Test", "apps": []any{entry}}
	b, _ := json.Marshal(reg)
	rp := filepath.Join(k.Root, "registry.json")
	if err := os.WriteFile(rp, b, 0o644); err != nil {
		t.Fatal(err)
	}
	k.Settings.Merge(map[string]any{"store": map[string]any{"registry": fileURL(rp), "sources": []any{}}})
	cat, err := k.Store.Catalog(true)
	if err != nil || len(cat.Apps) != 1 {
		t.Fatalf("catalog: %v %+v", err, cat)
	}
	return k, h, s, &serve, &cat.Apps[0]
}

func TestWikiPackInstallReadRemove(t *testing.T) {
	k, h, s, _, app := packRig(t)
	if app.Kind != wikiPackKind || app.Articles != 4 || app.Lang != "en" || len(app.Sha256) != 64 {
		t.Fatalf("the Store entry: %+v", app)
	}
	events := func() []map[string]any {
		var got []map[string]any
		k.Events.mu.Lock()
		defer k.Events.mu.Unlock()
		for _, e := range k.Events.recent {
			if e.Type == "wikipack" {
				got = append(got, e.Data.(map[string]any))
			}
		}
		return got
	}

	// nothing installed: an article only the pack has is not found
	if code, _ := call(t, h, "GET", "/api/wiki/article?title=Paper", nil); code != 404 {
		t.Fatalf("Paper before the pack: %d", code)
	}
	code, m := call(t, h, "POST", "/api/store/install", map[string]any{"id": wikiStandInPackID})
	if code != 200 || m["kind"] != wikiPackKind || m["version"] != "2026.12.1" {
		t.Fatalf("install: %d %v", code, m)
	}
	if got := events(); len(got) < 2 || got[0]["total"] == nil || got[len(got)-1]["state"] != "installed" {
		t.Fatalf("events: %v", got)
	}
	if _, err := os.Stat(filepath.Join(k.Root, "packs", "wiki", wikiStandInPackID+".zip")); err != nil {
		t.Fatal(err)
	}
	// it is not an app
	if apps := k.Store.Installed(); len(apps) != 0 {
		t.Fatalf("a pack was listed as an app: %+v", apps)
	}
	_, list := call(t, h, "GET", "/api/wiki/packs", nil)
	packs := list["packs"].([]any)
	if p := packs[0].(map[string]any); len(packs) != 1 || p["id"] != wikiStandInPackID || p["articles"].(float64) != 4 || p["size"].(float64) < 1000 || p["date"] != "2026-12-01" {
		t.Fatalf("packs: %v", list)
	}

	// an article of the pack comes from the pack, without asking Wikipedia
	s.down.Store(true)
	code, a := call(t, h, "GET", "/api/wiki/article?title=Paper", nil)
	if code != 200 || a["pack"] != wikiStandInPackID || a["packDate"] != "2026-12-01" || a["title"] != "Paper" || a["offline"] != nil {
		t.Fatalf("Paper from the pack: %d %v", code, a)
	}
	// by another name the pack's links use, and whatever its case
	for _, name := range []string{"Electronic_ink", "lisboa", "E-INK"} {
		if code, a := call(t, h, "GET", "/api/wiki/article?title="+name, nil); code != 200 || a["pack"] == nil {
			t.Fatalf("%s: %d %v", name, code, a["title"])
		}
	}
	// search without a connection: titles first, then other names and descriptions
	_, res := call(t, h, "GET", "/api/wiki/search?q=pap", nil)
	titles := func(m map[string]any) string {
		var out []string
		for _, r := range m["results"].([]any) {
			out = append(out, r.(map[string]any)["title"].(string))
		}
		return strings.Join(out, "|")
	}
	if res["offline"] != true || titles(res) != "Paper|Electronic paper|E-Ink" {
		t.Fatalf("offline search: %v", res)
	}
	if _, res := call(t, h, "GET", "/api/wiki/search?q=lisboa", nil); titles(res) != "Lisbon" {
		t.Fatalf("search by another name: %v", res)
	}
	if _, res := call(t, h, "GET", "/api/wiki/search?q=zzz", nil); res["offline"] != true || titles(res) != "" {
		t.Fatalf("no match offline: %v", res)
	}
	// another language has no pack: the old error
	if code, _ := call(t, h, "GET", "/api/wiki/search?q=carta&lang=it", nil); code != 502 {
		t.Fatalf("Italian search offline: %d", code)
	}
	if code, r := call(t, h, "GET", "/api/wiki/random", nil); code != 200 || r["offline"] != true || r["title"] == "" {
		t.Fatalf("random offline: %d %v", code, r)
	}
	// fresh=1 without a connection: an error; the page keeps the pack's copy it shows
	if code, _ := call(t, h, "GET", "/api/wiki/article?title=Lisbon&fresh=1", nil); code != 502 {
		t.Fatalf("fresh offline: %d", code)
	}

	// with a connection: the pack still answers first; fresh=1 fetches, and
	// the newer copy is then the one that opens
	s.down.Store(false)
	if _, a := call(t, h, "GET", "/api/wiki/article?title=Lisbon", nil); a["pack"] == nil || a["packDate"] == nil {
		t.Fatalf("online, the pack first: %v", a["pack"])
	}
	if _, res := call(t, h, "GET", "/api/wiki/search?q=pap", nil); res["offline"] != nil {
		t.Fatalf("online search came from the pack: %v", res)
	}
	if _, res := call(t, h, "GET", "/api/wiki/search?q=pap&offline=1", nil); res["offline"] != true || !strings.HasPrefix(titles(res), "Paper") {
		t.Fatalf("offline=1: %v", res)
	}
	if _, a := call(t, h, "GET", "/api/wiki/article?title=Lisbon&fresh=1", nil); a["pack"] != nil || a["title"] != "Lisbon" {
		t.Fatalf("fresh: %v", a["pack"])
	}
	if _, a := call(t, h, "GET", "/api/wiki/article?title=Lisbon", nil); a["pack"] != wikiStandInPackID || a["packDate"] != nil || a["offline"] != nil {
		t.Fatalf("the newer copy: pack %v, packDate %v, offline %v", a["pack"], a["packDate"], a["offline"])
	}

	// the pack's page: letters with their counts, one letter's articles, a search
	_, br := call(t, h, "GET", "/api/wiki/pack?id="+wikiStandInPackID, nil)
	lb, _ := json.Marshal(br["letters"])
	if string(lb) != `[{"l":"E","n":2},{"l":"L","n":1},{"l":"P","n":1}]` || br["letter"] != "E" || len(br["articles"].([]any)) != 2 {
		t.Fatalf("browse: %s %v", lb, br["articles"])
	}
	if _, br := call(t, h, "GET", "/api/wiki/pack?id="+wikiStandInPackID+"&letter=P", nil); br["letter"] != "P" || br["articles"].([]any)[0].(map[string]any)["title"] != "Paper" {
		t.Fatalf("letter P: %v", br)
	}
	if _, br := call(t, h, "GET", "/api/wiki/pack?id="+wikiStandInPackID+"&q=capital", nil); len(br["articles"].([]any)) != 1 {
		t.Fatalf("search in the pack: %v", br)
	}
	if code, _ := call(t, h, "GET", "/api/wiki/pack?id=nope", nil); code != 404 {
		t.Fatalf("an unknown pack: %d", code)
	}

	// a restart finds it again
	k.WikiPacks.Close()
	k.WikiPacks = NewWikiPacks(k)
	if !k.WikiPacks.Has(wikiStandInPackID) {
		t.Fatal("the pack was not found after a restart")
	}

	// removed through the Store
	if code, _ := call(t, h, "POST", "/api/store/uninstall", map[string]any{"id": wikiStandInPackID}); code != 200 {
		t.Fatalf("uninstall: %d", code)
	}
	if k.WikiPacks.Has(wikiStandInPackID) {
		t.Fatal("still there")
	}
	if _, err := os.Stat(filepath.Join(k.Root, "packs", "wiki", wikiStandInPackID+".zip")); !os.IsNotExist(err) {
		t.Fatalf("the file stayed: %v", err)
	}
	s.down.Store(true)
	if code, _ := call(t, h, "GET", "/api/wiki/article?title=Paper", nil); code == 200 {
		t.Fatal("Paper after the pack was removed")
	}
}

func TestWikiPackRefusesBadDownloads(t *testing.T) {
	k, h, _, serve, app := packRig(t)
	good := *serve
	fails := func(what, want string) {
		t.Helper()
		code, m := call(t, h, "POST", "/api/store/install", map[string]any{"id": wikiStandInPackID})
		if code == 200 || !strings.Contains(m["error"].(string), want) {
			t.Fatalf("%s: %d %v", what, code, m)
		}
		if k.WikiPacks.Has(wikiStandInPackID) {
			t.Fatalf("%s: installed all the same", what)
		}
		ents, _ := os.ReadDir(filepath.Join(k.Root, "packs", "wiki"))
		if len(ents) != 0 {
			t.Fatalf("%s: left %d files behind", what, len(ents))
		}
	}
	// one byte changed
	bad := append([]byte{}, good...)
	bad[len(bad)/2] ^= 0xff
	*serve = bad
	fails("a changed byte", "checksum")
	// gone from the server
	*serve = nil
	fails("a 404", "answered 404")
	// not a zip (no checksum in the entry, so only the file's own checks stand)
	app.Sha256 = ""
	*serve = []byte("<html>Sign in</html>")
	fails("a web page", "not a zip")
	// a zip that is not a pack
	*serve = zipFiles(map[string][]byte{"manifest.json": []byte(`{"id":"x"}`)})
	fails("an app's zip", "no pack.json")
	// a pack with another id
	other := repack(t, good, func(m *WikiPackMeta) { m.ID = "wikipack.en.other" }, "")
	*serve = other
	fails("another pack", "another pack")
	// a pack of a format from the future
	*serve = repack(t, good, func(m *WikiPackMeta) { m.Format = 9 }, "")
	fails("a future format", "format 9")
	// a pack whose index names an article it doesn't hold
	*serve = repack(t, good, nil, "a/"+wikiKey("Paper")+".json")
	fails("a missing article", "doesn’t hold")
	// too large, by what the Store says
	app.Size = wikiPackMaxSize + 1
	*serve = good
	fails("too large", "larger than")
	app.Size = int64(len(good))

	// and the good one installs after all that; a second install replaces it
	for i := 0; i < 2; i++ {
		if code, m := call(t, h, "POST", "/api/store/install", map[string]any{"id": wikiStandInPackID}); code != 200 {
			t.Fatalf("install %d: %d %v", i, code, m)
		}
	}
	if len(k.WikiPacks.List()) != 1 {
		t.Fatalf("packs: %+v", k.WikiPacks.List())
	}
}

// repack rewrites a pack with its meta changed or one file left out.
func repack(t *testing.T, pack []byte, change func(*WikiPackMeta), drop string) []byte {
	t.Helper()
	zr, err := zip.NewReader(bytes.NewReader(pack), int64(len(pack)))
	if err != nil {
		t.Fatal(err)
	}
	files := map[string][]byte{}
	for _, f := range zr.File {
		if f.Name == drop {
			continue
		}
		rc, _ := f.Open()
		var b bytes.Buffer
		_, _ = b.ReadFrom(rc)
		rc.Close()
		files[f.Name] = b.Bytes()
	}
	if change != nil {
		var m WikiPackMeta
		_ = json.Unmarshal(files["pack.json"], &m)
		change(&m)
		files["pack.json"], _ = json.Marshal(m)
	}
	return zipFiles(files)
}

func TestWikiPackBuilder(t *testing.T) {
	_, _, s, _ := wikiRig(t)
	srv := httptest.NewServer(s)
	defer srv.Close()
	b := newWikiPackBuilder()
	b.gap = 0
	b.logf = t.Logf
	b.base = func(lang string) string { return srv.URL + "/wikipedia/" + lang }
	meta := WikiPackMeta{ID: "wikipack.en.test", Name: "Test", Lang: "en", Date: "2026-12-21", Version: "2026.12.21"}
	// a redirect in the list, a title twice, and one that doesn't exist
	data, meta, err := b.build(meta, []string{"Lisboa", "E-Ink", "Lisbon", "No such article", "Electronic paper"}, 0)
	if err != nil {
		t.Fatal(err)
	}
	if meta.Articles != 3 || meta.Words < 100 {
		t.Fatalf("meta: %+v", meta)
	}
	again, _, _ := b.build(WikiPackMeta{ID: "wikipack.en.test", Name: "Test", Lang: "en", Date: "2026-12-21", Version: "2026.12.21"}, []string{"Electronic paper", "E-Ink", "Lisbon"}, 0)
	if len(again) == 0 {
		t.Fatal("no second pack")
	}
	path := filepath.Join(t.TempDir(), "p.zip")
	if err := os.WriteFile(path, data, 0o644); err != nil {
		t.Fatal(err)
	}
	pk, err := openWikiPack(path)
	if err != nil {
		t.Fatal(err)
	}
	defer pk.zr.Close()
	if len(pk.index) != 3 || pk.index[0].T != "E-Ink" || pk.index[0].D != "Paper-like display" || pk.index[0].W == 0 {
		t.Fatalf("index: %+v", pk.index)
	}
	// "Lisboa" was the list's name for Lisbon; no article links to "Electronic
	// ink", so that name is left out
	if pk.redirects["lisboa"] != "Lisbon" || len(pk.redirects) != 1 {
		t.Fatalf("other names: %v", pk.redirects)
	}
	// a name an article's link uses is kept
	names, err := b.otherNames("en", []*WikiArticle{
		{Title: "E-Ink", Blocks: []WikiBlock{{K: "p", R: []any{"x"}}}},
		{Title: "Paper", Blocks: []WikiBlock{{K: "p", R: []any{"see ", []string{"ink", "Electronic_ink"}}}}},
	})
	if err != nil || names["electronic ink"] != "E-Ink" || len(names) != 1 {
		t.Fatalf("names the links use: %v %v", names, err)
	}
	a := pk.article("lisboa")
	if a == nil || a.Title != "Lisbon" || a.Pack != "wikipack.en.test" || len(a.Sections) != 6 || a.Fetched == 0 {
		t.Fatalf("Lisbon: %+v", a)
	}
	// at most n articles
	if _, m, _ := b.build(WikiPackMeta{ID: "x", Lang: "en", Date: "2026-12-21"}, []string{"Lisbon", "E-Ink", "Electronic paper"}, 2); m.Articles != 2 {
		t.Fatalf("limit: %+v", m)
	}
	// the Store entry
	e := wikiPackStoreEntry(meta, int64(len(data)), "abc", "https://example.com/p.zip", "English")
	if e["kind"] != wikiPackKind || e["articles"] != 3 || !strings.Contains(e["description"].(string), "December 2026") {
		t.Fatalf("entry: %v", e)
	}
}

func TestWikiPackLettersAndFolding(t *testing.T) {
	for title, want := range map[string]string{"Égypte": "E", "Άγιο Όρος": "Α", "1984": "#", "(disambiguation)": "#", "zebra": "Z", "": "#"} {
		if got := wikiPackLetter(title); got != want {
			t.Errorf("%q: %q, want %q", title, got, want)
		}
	}
	if wikiPackFold("Ελλάδα São") != "ελλαδα sao" {
		t.Errorf("fold: %q", wikiPackFold("Ελλάδα São"))
	}
}
