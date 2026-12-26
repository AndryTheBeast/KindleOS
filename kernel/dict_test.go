package main

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"
)

// dictRig is a kernel whose list of dictionaries is the stand-in's.
func dictRig(t *testing.T) (*Kernel, http.Handler, *dictStandIn, *httptest.Server) {
	t.Helper()
	k := newTestKernel(t)
	s := &dictStandIn{}
	srv := httptest.NewServer(s)
	t.Cleanup(srv.Close)
	t.Cleanup(k.Dicts.Close)
	k.ext = map[string]string{"wiktionary": srv.URL + "/dict"}
	k.Drop.client = srv.Client()
	k.Settings.Merge(map[string]any{"dict": map[string]any{"catalog": srv.URL + "/dict/dictionaries.json"}})
	return k, k.Routes(), s, srv
}

func dictWait(t *testing.T, what string, ok func() bool) {
	t.Helper()
	for end := time.Now().Add(15 * time.Second); time.Now().Before(end); time.Sleep(10 * time.Millisecond) {
		if ok() {
			return
		}
	}
	t.Fatal("never came: " + what)
}

func dictHeads(rs []DictResult) string {
	var l []string
	for _, r := range rs {
		for _, e := range r.Entries {
			s := r.From + ":" + e.W + "/" + e.P
			if e.Of != "" {
				s += "<" + e.Of
			}
			l = append(l, s)
		}
	}
	return strings.Join(l, " ")
}

func TestDictFold(t *testing.T) {
	for in, want := range map[string]string{
		"Perché": "perche", "  ICE   cream ": "ice cream", "λέξη": "λεξη", "Straße": "strasse", "naïve": "naive", "ΛΌΓΟΣ": dictFold("λόγος"),
		"don’t": "don't", "Işık": dictFold("işik"), "co\u00ADoperate": "cooperate", "ё": "е", "हिन्दी": "हिन्दी", "日本語": "日本語", "": "",
		"שָׁלוֹם": "שלום", "كِتَاب": "كتاب",
	} {
		if got := dictFold(in); got != want {
			t.Errorf("dictFold(%q) = %q, want %q", in, got, want)
		}
	}
	for in, want := range map[string][]string{
		"“House,”": {"house"}, "l’amico": {"l'amico", "amico"}, "the boy's": {"the boy's", "the boy"}, "well-known": {"well-known", "well known", "wellknown"}, "...": {},
	} {
		if got := dictTries(in); len(got) != len(want) || len(want) > 0 && !reflect.DeepEqual(got, want) {
			t.Errorf("dictTries(%q) = %q, want %q", in, got, want)
		}
	}
	for w, want := range map[string]string{"houses": "house", "tried": "try", "bigger": "big", "stopping": "stop", "making": "make", "wolves": "wolf", "quickly": "quick", "boxes": "box"} {
		if !hasStr(dictStems(w), want) {
			t.Errorf("dictStems(%s) = %q has no %s", w, dictStems(w), want)
		}
	}
}

func TestDictLookup(t *testing.T) {
	k, h, _, _ := dictRig(t)
	if got := k.Dicts.Lookup("run", ""); len(got) != 0 {
		t.Fatalf("without a dictionary: %v", got)
	}
	for _, id := range dictStandInIDs() {
		if err := k.Dicts.putStandIn(id, true); err != nil {
			t.Fatal(err)
		}
	}
	k.Settings.Merge(map[string]any{"dict": map[string]any{"order": []any{dictStandInEN, dictStandInIT}}})
	for _, c := range []struct{ q, lang, want string }{
		{"run", "", "en:run/verb en:run/noun"},
		{"Ran,", "en", "en:run/verb<past en:run/noun<past"},
		{"houses", "", "en:house/noun<plural en:house/noun<form"}, // the second has no list of forms
		{"perche", "it", "it:perché/adverb"},
		{"l’amico", "it", "it:amico/noun, masculine"},
		{"leggo", "it", "it:leggere/verb<first-person singular present"},
		{"λεξεις", "", "el:λέξη/noun, feminine<plural"},
		{"turkey", "en", "en:turkey/noun en:Turkey/name"},
		{"Turkey", "en", "en:Turkey/name en:turkey/noun"},
		{"Ice Cream", "", "en:ice cream/noun"},
		{"casa", "en", "it:casa/noun, feminine"}, // nothing in English: the others answer
		{"wordzzc", "", "en:wordzzc/noun"},
		{"zzz", "", ""},
	} {
		if got := dictHeads(k.Dicts.Lookup(c.q, c.lang)); got != c.want {
			t.Errorf("%s (%s): %s, want %s", c.q, c.lang, got, c.want)
		}
	}
	// the order the person chose
	first := func() string { return k.Dicts.Lookup("paper", "")[0].Pack }
	if first() != dictStandInEN {
		t.Error("English should answer first")
	}
	k.Settings.Merge(map[string]any{"dict": map[string]any{"order": []any{dictStandInZZ, dictStandInEN}}})
	if first() != dictStandInZZ {
		t.Error("the large one should answer first now")
	}
	// suggestions
	words := func(q string, n int) string {
		var l []string
		for _, w := range k.Dicts.Suggest(q, n) {
			l = append(l, w.W)
		}
		return strings.Join(l, " ")
	}
	if got := words("lig", 9); got != "light lighthouse" {
		t.Errorf("suggest lig: %s", got)
	}
	if got := words("PERC", 9); got != "perché" {
		t.Errorf("suggest PERC: %s", got)
	}
	if got := words("wordaa", 5); got != "wordaaa wordaab wordaac wordaad wordaae" {
		t.Errorf("suggest wordaa: %s", got)
	}
	// a text without spaces
	for _, c := range []struct {
		q        string
		at, a, b int
	}{{"私は図書館に行く", 3, 2, 5}, {"私は図書館に行く", 2, 2, 5}, {"図書の", 1, 0, 2}, {"私は行く", 1, 1, 1}, {"", 0, 0, 0}, {"図書", 9, 0, 0}, {"😀図書", 3, 2, 4}} {
		if a, b := k.Dicts.WordOver(c.q, c.at, "ja"); a != c.a || b != c.b {
			t.Errorf("word over %s at %d: %d to %d, want %d to %d", c.q, c.at, a, b, c.a, c.b)
		}
	}
	// little of the big one is ever in memory
	if len(k.Dicts.blocks) > dictKeepSome {
		t.Errorf("%d blocks kept", len(k.Dicts.blocks))
	}
	k.Dicts.mu.Lock()
	for _, pk := range k.Dicts.open {
		pk.used = time.Now().Add(-time.Hour)
	}
	k.Dicts.mu.Unlock()
	k.Dicts.idle()
	if len(k.Dicts.open) != 0 || k.Dicts.blocks != nil {
		t.Error("packs nobody asks stay open")
	}
	// over HTTP
	if code, m := call(t, h, "GET", "/api/dict/lookup?q=ran&lang=en-GB", nil); code != 200 || m["q"] != "ran" || len(m["results"].([]any)) != 1 {
		t.Errorf("lookup: %d %v", code, m)
	}
	if code, _ := call(t, h, "GET", "/api/dict/lookup?q=%20..", nil); code != 400 {
		t.Errorf("no word: %d", code)
	}
	if code, m := call(t, h, "GET", "/api/dict/suggest?q=", nil); code != 200 || len(m["words"].([]any)) != 0 {
		t.Errorf("suggest nothing: %d %v", code, m)
	}
	if code, m := call(t, h, "GET", "/api/dict", nil); code != 200 || len(m["packs"].([]any)) != 4 || m["catalog"] != true {
		t.Errorf("list: %d %v", code, m)
	}
}

func TestDictInstall(t *testing.T) {
	k, h, s, _ := dictRig(t)
	code, m := call(t, h, "GET", "/api/dict/catalog", nil)
	if code != 200 || len(m["packs"].([]any)) != 4 {
		t.Fatalf("catalog: %d %v", code, m)
	}
	one := m["packs"].([]any)[0].(map[string]any)
	if one["installed"] != false || one["words"].(float64) != 19 || one["size"].(float64) < 500 || one["date"] != "2026-12-01" {
		t.Errorf("an offer: %v", one)
	}
	// several at once
	for _, id := range dictStandInIDs() {
		if code, m := call(t, h, "POST", "/api/dict/install", map[string]any{"id": id}); code != 200 {
			t.Fatalf("install %s: %d %v", id, code, m)
		}
	}
	dictWait(t, "four dictionaries", func() bool { return len(k.Dicts.List()) == 4 && len(k.Dicts.Jobs()) == 0 })
	if got := dictHeads(k.Dicts.Lookup("ink", "")); got != "en:ink/noun" {
		t.Errorf("after installing: %s", got)
	}
	// a newer one in the list is an update
	s.newer.Store(true)
	o, _ := k.Dicts.Offers(true)
	if len(o.Packs) != 4 || !o.Packs[1].Update || !o.Packs[1].Installed {
		t.Errorf("updates: %+v", o)
	}
	if err := k.Dicts.Install(dictStandInIT); err != nil {
		t.Fatal(err)
	}
	dictWait(t, "the update", func() bool { return len(k.Dicts.Jobs()) == 0 })
	if o, _ = k.Dicts.Offers(false); o.Packs[1].Update || !o.Packs[1].Installed || !o.Packs[0].Update {
		t.Errorf("after the update: %+v", o.Packs[:2])
	}
	// removing
	if code, _ := call(t, h, "POST", "/api/dict/remove", map[string]any{"id": dictStandInIT}); code != 200 || k.Dicts.Has(dictStandInIT) {
		t.Error("not removed")
	}
	if _, err := os.Stat(k.Dicts.file(dictStandInIT)); !os.IsNotExist(err) {
		t.Error("its file is still there")
	}
	if code, m := call(t, h, "POST", "/api/dict/remove", map[string]any{"id": dictStandInIT}); code != 409 {
		t.Errorf("twice: %d %v", code, m)
	}
	// stopping one
	s.slow.Store(true)
	if err := k.Dicts.Install(dictStandInIT); err != nil {
		t.Fatal(err)
	}
	if err := k.Dicts.Install(dictStandInIT); err == nil {
		t.Error("the same download twice at once")
	}
	dictWait(t, "some of it", func() bool { j := k.Dicts.Jobs(); return len(j) == 1 && j[0].State == "getting" && j[0].Done > 0 })
	if code, _ := call(t, h, "POST", "/api/dict/stop", map[string]any{"id": dictStandInIT}); code != 200 {
		t.Error("stop refused")
	}
	dictWait(t, "the stop", func() bool { return len(k.Dicts.Jobs()) == 0 })
	ents, _ := os.ReadDir(k.Dicts.dir())
	for _, e := range ents {
		if strings.HasSuffix(e.Name(), ".part") {
			t.Errorf("left behind: %s", e.Name())
		}
	}
	if k.Dicts.Has(dictStandInIT) {
		t.Error("stopped, and there all the same")
	}
	// what was kept of the list serves without Wi-Fi
	s.down.Store(true)
	k.Dicts.cat = nil
	if c, err := k.Dicts.Catalog(false); err != nil || len(c.Packs) != 4 {
		t.Errorf("offline: %v", err)
	}
	_ = os.Remove(k.Dicts.cache("catalog.json"))
	k.Dicts.cat = nil
	if _, err := k.Dicts.Catalog(true); err == nil || !strings.Contains(err.Error(), "online") {
		t.Errorf("offline, nothing kept: %v", err)
	}
	k.Settings.Merge(map[string]any{"dict": map[string]any{"catalog": ""}})
	ours := dictCatalogURL
	defer func() { dictCatalogURL = ours }()
	if !strings.HasPrefix(k.Dicts.catalogURL(), "https://") || !strings.HasSuffix(ours, "/dictionaries.json") {
		t.Errorf("without a setting, our own list: %s", ours)
	}
	dictCatalogURL = "" // and never the internet from a test
	if code, _ := call(t, h, "GET", "/api/dict/catalog", nil); code != 404 {
		t.Errorf("no list at all: %d", code)
	}
}

func TestDictDownloadCarriesOn(t *testing.T) {
	k, _, _, _ := dictRig(t)
	pack, _ := dictStandInPack(dictStandInEN, dictStandInDate)
	sum := sha256.Sum256(pack)
	asked := []string{}
	body, cutAt := pack, len(pack)/2
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		asked = append(asked, r.Header.Get("Range"))
		if len(asked) == 1 { // the connection drops half way
			w.Header().Set("Content-Length", fmt.Sprint(len(body)))
			_, _ = w.Write(body[:cutAt])
			w.(http.Flusher).Flush()
			c, _, _ := w.(http.Hijacker).Hijack()
			_ = c.Close()
			return
		}
		http.ServeContent(w, r, "x.zip", time.Time{}, bytes.NewReader(body))
	}))
	defer srv.Close()
	list := func(sha string) {
		o := DictOffer{Download: "x.zip", Sha256: sha}
		o.DictMeta = DictMeta{ID: dictStandInEN, Name: "English", From: "en", To: "en", Date: "2026-12-01", Size: int64(len(pack))}
		b, _ := json.Marshal(map[string]any{"packs": []any{o}})
		f := filepath.Join(k.Root, "list.json")
		_ = os.WriteFile(f, b, 0o644)
		var c DictCatalog
		_ = json.Unmarshal(b, &c)
		c.Packs[0].Download = srv.URL + "/x.zip"
		k.Dicts.cat, k.Dicts.catAt = &c, time.Now()
	}
	list(hex.EncodeToString(sum[:]))
	if err := k.Dicts.Install(dictStandInEN); err != nil {
		t.Fatal(err)
	}
	dictWait(t, "the pack after a drop", func() bool { return k.Dicts.Has(dictStandInEN) })
	if len(asked) != 2 || asked[1] != fmt.Sprintf("bytes=%d-", cutAt) {
		t.Errorf("asked: %q", asked)
	}
	// damaged on the way: said, and the old one stays
	asked = []string{"", ""}
	list(strings.Repeat("0", 64))
	_ = k.Dicts.Install(dictStandInEN)
	dictWait(t, "a failure", func() bool { j := k.Dicts.Jobs(); return len(j) == 1 && j[0].State == "failed" })
	if j := k.Dicts.Jobs()[0]; !strings.Contains(j.Error, "damaged") {
		t.Error(j.Error)
	}
	if got := dictHeads(k.Dicts.Lookup("ink", "")); got != "en:ink/noun" {
		t.Errorf("the old one: %q", got)
	}
	if err := k.Dicts.Stop(dictStandInEN); err != nil || len(k.Dicts.Jobs()) != 0 {
		t.Error("a failed download can't be put away")
	}
}

func TestDictRoom(t *testing.T) {
	if err := dictRoom("Big", 100<<20, 0, 151, 6000); err != nil {
		t.Error(err)
	}
	err := dictRoom("Big", 100<<20, 0, 149, 6000)
	if err == nil || !strings.Contains(err.Error(), "needs 100 MB, and only 99 MB") {
		t.Error(err)
	}
	if err := dictRoom("Big", 60<<20, 60<<20, 160, 6000); err == nil {
		t.Error("two downloads that don't fit together")
	}
	if err := dictRoom("Big", 60<<20, 0, 3, 6000); err == nil || !strings.Contains(err.Error(), "only 0 MB") {
		t.Error(err)
	}
	if dictRoom("Big", 60<<20, 0, 0, 0) != nil {
		t.Error("an unknown disk refuses")
	}
}

// remadeDict is a stand-in pack with one of its files changed (nil: left out).
func remadeDict(t *testing.T, id, name string, change func([]byte) []byte) []byte {
	t.Helper()
	b, _ := dictStandInPack(id, dictStandInDate)
	zr, err := zip.NewReader(bytes.NewReader(b), int64(len(b)))
	if err != nil {
		t.Fatal(err)
	}
	var out bytes.Buffer
	zw := zip.NewWriter(&out)
	for _, f := range zr.File {
		rc, _ := f.Open()
		body, _ := io.ReadAll(rc)
		_ = rc.Close()
		if f.Name == name {
			if body = change(body); body == nil {
				continue
			}
		}
		w, _ := zw.Create(f.Name)
		_, _ = w.Write(body)
	}
	_ = zw.Close()
	return out.Bytes()
}

func TestDictRefusesDamagedPacks(t *testing.T) {
	k, _, _, _ := dictRig(t)
	swap := func(a, b string) func([]byte) []byte {
		return func(in []byte) []byte { return bytes.Replace(in, []byte(a), []byte(b), 1) }
	}
	gone := func([]byte) []byte { return nil }
	for what, b := range map[string][]byte{
		"not a zip":        []byte("hello"),
		"no pack.json":     remadeDict(t, dictStandInEN, "pack.json", gone),
		"another kind":     remadeDict(t, dictStandInEN, "pack.json", swap(`"kind":"dict"`, `"kind":"wikipack"`)),
		"a later format":   remadeDict(t, dictStandInEN, "pack.json", swap(`"format":1`, `"format":9`)),
		"a path as its id": remadeDict(t, dictStandInEN, "pack.json", swap(dictStandInEN, "../../x")),
		"no language":      remadeDict(t, dictStandInEN, "pack.json", swap(`"from":"en"`, `"from":"<b>"`)),
		"no keys":          remadeDict(t, dictStandInEN, "keys.json", gone),
		"keys too few":     remadeDict(t, dictStandInZZ, "keys.json", func([]byte) []byte { return []byte(`["a","b","c"]`) }),
		"a block missing":  remadeDict(t, dictStandInZZ, "k/0", gone),
	} {
		f := filepath.Join(t.TempDir(), "x.zip")
		_ = os.WriteFile(f, b, 0o644)
		if pk, err := openDictPack(f); err == nil {
			_ = pk.zr.Close()
			t.Errorf("%s: opened", what)
		}
	}
	// one that is damaged inside opens, and answers nothing rather than fall over
	_ = os.MkdirAll(k.Dicts.dir(), 0o755)
	for what, b := range map[string][]byte{
		"broken lines":      remadeDict(t, dictStandInEN, "d/0", func([]byte) []byte { return []byte("{\n[]\n") }),
		"refs out of range": remadeDict(t, dictStandInEN, "k/0", func([]byte) []byte { return []byte("ink\tzz:zz -1:0 ~:: 0:zzz q\n") }),
		"no tabs":           remadeDict(t, dictStandInEN, "k/0", func([]byte) []byte { return []byte("ink\nink ink\n\t\n") }),
	} {
		k.Dicts.Close()
		if err := os.WriteFile(k.Dicts.file(dictStandInEN), b, 0o644); err != nil {
			t.Fatal(err)
		}
		if got := k.Dicts.Lookup("ink", ""); len(got) != 0 {
			t.Errorf("%s: %s", what, dictHeads(got))
		}
		_ = k.Dicts.Suggest("in", 5)
	}
	// a stranger in the folder is left out, the unfinished download goes
	k.Dicts.Close()
	_ = os.WriteFile(filepath.Join(k.Dicts.dir(), "junk.zip"), []byte("x"), 0o644)
	part := filepath.Join(k.Dicts.dir(), ".a.part")
	_ = os.WriteFile(part, []byte("x"), 0o644)
	if l := k.Dicts.List(); len(l) != 1 {
		t.Errorf("listed: %v", l)
	}
	if _, err := os.Stat(part); err == nil {
		t.Error("the .part stays")
	}
}

func TestDictCatalogRefusesNonsense(t *testing.T) {
	k, _, _, _ := dictRig(t)
	good := func(id string, change func(m map[string]any)) map[string]any {
		m := map[string]any{"id": id, "name": id, "from": "it", "to": "en", "size": 10, "sha256": strings.Repeat("a", 64), "download": id + ".zip", "installed": true}
		if change != nil {
			change(m)
		}
		return m
	}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewEncoder(w).Encode(map[string]any{"packs": []any{
			good("a", nil), good("a", nil), good("../b", nil),
			good("c", func(m map[string]any) { m["download"] = "file:///etc/passwd" }),
			good("d", func(m map[string]any) { m["sha256"] = "" }),
			good("e", func(m map[string]any) { m["size"] = -1 }),
			good("f", func(m map[string]any) { m["from"] = "" }),
		}})
	}))
	defer srv.Close()
	k.Settings.Merge(map[string]any{"dict": map[string]any{"catalog": srv.URL + "/x/dictionaries.json"}})
	c, err := k.Dicts.Offers(true)
	if err != nil || len(c.Packs) != 1 || c.Packs[0].Download != srv.URL+"/x/a.zip" || c.Packs[0].Installed {
		t.Errorf("%v %+v", err, c)
	}
}

func TestDictOnline(t *testing.T) {
	k, h, s, _ := dictRig(t)
	res, err := k.Dicts.Online("Serendipity", "")
	if err != nil || len(res) != 1 || len(res[0].Entries) != 1 {
		t.Fatalf("%v %+v", err, res)
	}
	e := res[0].Entries[0]
	if e.W != "serendipity" || e.P != "noun" || len(e.S) != 2 || e.S[0].L != "uncountable" || e.S[1].G != "An unsought, unintended discovery." ||
		e.S[0].G != "A combination of events which have come together by chance to make a surprisingly good outcome." ||
		e.S[0].X != "The most random serendipity brought the two of us together." {
		t.Errorf("%+v", e)
	}
	// "ran" is "run", its verb first
	res, _ = k.Dicts.Online("ran", "en")
	if got := dictHeads(res); got != "en:run/verb<simple past en:run/noun" {
		t.Errorf("ran: %s", got)
	}
	res, _ = k.Dicts.Online("casa", "")
	if len(res) != 2 || res[0].FromName != "Italian" || res[1].FromName != "Spanish" || res[0].Entries[0].S[0].G != "house, home" {
		t.Errorf("casa: %+v", res)
	}
	if res, _ = k.Dicts.Online("casa", "es"); len(res) != 1 || res[0].From != "es" {
		t.Errorf("casa in Spanish: %+v", res)
	}
	if res, err := k.Dicts.Online("qqqq", ""); err != nil || len(res) != 0 {
		t.Errorf("no such word: %v %v", err, res)
	}
	// what was asked once is there without Wi-Fi
	s.down.Store(true)
	if res, err := k.Dicts.Online("casa", ""); err != nil || len(res) != 2 {
		t.Errorf("kept: %v %v", err, res)
	}
	if code, m := call(t, h, "GET", "/api/dict/online?q=lantern", nil); code != 502 || m["error"] == "" {
		t.Errorf("offline: %d %v", code, m)
	}
	// only the newest are kept
	dir := t.TempDir()
	for i := 0; i < 5; i++ {
		f := filepath.Join(dir, fmt.Sprint(i))
		_ = os.WriteFile(f, nil, 0o644)
		at := time.Now().Add(time.Duration(i) * time.Minute)
		_ = os.Chtimes(f, at, at)
	}
	trimNewest(dir, 2)
	if ents, _ := os.ReadDir(dir); len(ents) != 2 || ents[0].Name() != "3" {
		t.Errorf("kept: %v", ents)
	}
}

// ---------------------------------------------------------------- the builder

func dictBuilt(t *testing.T, args ...string) *dictPack {
	t.Helper()
	out := t.TempDir()
	if err := dictPackMain(append(args, "-date", "2026-12-19", "-out", out)); err != nil {
		t.Fatal(err)
	}
	if err := dictListMain([]string{out}); err != nil {
		t.Fatal(err)
	}
	var c DictCatalog
	b, _ := os.ReadFile(filepath.Join(out, "dictionaries.json"))
	if json.Unmarshal(b, &c) != nil || len(c.Packs) != 1 {
		t.Fatalf("its list: %s", b)
	}
	b, err := os.ReadFile(filepath.Join(out, c.Packs[0].Download))
	sum := sha256.Sum256(b)
	if err != nil || hex.EncodeToString(sum[:]) != c.Packs[0].Sha256 || int64(len(b)) != c.Packs[0].Size {
		t.Fatalf("the list doesn't match the pack: %v", err)
	}
	pk, err := openDictPack(filepath.Join(out, c.Packs[0].Download))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = pk.zr.Close() })
	return pk
}

func dictAll(t *testing.T, pk *dictPack) string {
	t.Helper()
	var l []string
	for _, f := range pk.data {
		b, err := dictRead(f, dictMaxBlock)
		if err != nil {
			t.Fatal(err)
		}
		l = append(l, strings.TrimSpace(string(b)))
	}
	return strings.Join(l, "\n")
}

func dictKeys(t *testing.T, pk *dictPack) string {
	t.Helper()
	b, err := dictRead(pk.keys[0], dictMaxBlock)
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}

func TestDictBuildWiktionary(t *testing.T) {
	src := filepath.Join(t.TempDir(), "x.jsonl")
	_ = os.WriteFile(src, []byte(strings.Join([]string{
		`{"word":"carta","lang_code":"it","pos":"noun","tags":["feminine"],"sounds":[{"audio":"x.ogg"},{"ipa":"/ˈkar.ta/"}],"forms":[{"form":"carte","tags":["plural"]},{"form":"it-decl","tags":["inflection-template"]}],"senses":[{"glosses":["foglio  sottile"],"examples":[{"text":"una carta"}]},{"glosses":["documento"],"topics":["law"],"tags":["archaic"]},{"glosses":["foglio  sottile"]}]}`,
		`{"word":"carte","lang_code":"it","pos":"noun","senses":[{"glosses":["plurale di carta"],"tags":["form-of","plural"],"form_of":[{"word":"carta"}]}]}`,
		`{"word":"andare","lang_code":"it","pos":"verb","forms":[{"form":"vado","tags":["first-person","singular","present"],"source":"conjugation"},{"form":"sarei andato","tags":["conditional"]}],"senses":[{"glosses":["muoversi"]}]}`,
		`{"word":"house","lang_code":"en","pos":"noun","senses":[{"glosses":["casa"]}]}`,
		`{"word":"rotto`,
		`{"word":"a","lang_code":"it","pos":"character","senses":[{"glosses":["la prima lettera"]}]}`,
		`{"word":"vuoto","lang_code":"it","pos":"noun","senses":[{"tags":["no-gloss"]}]}`,
	}, "\n")), 0o644)
	pk := dictBuilt(t, "-type", "wiktionary", "-in", src, "-from", "it", "-to", "it")
	if m := pk.meta; m.ID != "dict.it.it.wiktionary" || m.Name != "Italian" || m.Words != 2 || m.Forms != 2 || m.Date != "2026-12-19" || m.License != "CC BY-SA 4.0" {
		t.Errorf("%+v", m)
	}
	want := `{"w":"andare","p":"verb","s":[{"g":"muoversi"}]}` + "\n" +
		`{"w":"carta","p":"noun, feminine","i":"/ˈkar.ta/","f":"plural carte","s":[{"g":"foglio sottile","x":"una carta"},{"g":"documento","l":"archaic"}]}`
	if got := dictAll(t, pk); got != want {
		t.Errorf("entries:\n%s\nwant\n%s", got, want)
	}
	if got := dictKeys(t, pk); got != "andare\t0:0\ncarta\t0:1\ncarte\t~0:1:plural\nvado\t~0:0:first-person_singular_present\n" {
		t.Errorf("keys:\n%s", got)
	}
}

func TestDictBuildWordNet(t *testing.T) {
	dir := t.TempDir()
	for name, body := range map[string]string{
		"data.noun":  "  1 a licence line | not data\n00000010 06 n 02 house 0 home 1 000 | a building to live in; \"she has a house\"\n00000020 06 n 01 Paris 0 000 | a city\n",
		"index.noun": "  1 licence\nhouse n 1 0 1 0 00000010\nhome n 1 0 1 0 00000010\nparis n 1 0 1 0 00000020\n",
		"data.verb":  "00000030 29 v 01 run 0 000 01 + 01 00 | move fast\n00000040 29 v 01 run 1 000 01 + 01 00 | manage\n",
		"index.verb": "run v 2 0 2 0 00000040 00000030\n",
		"data.adj":   "00000050 00 a 01 big(a) 0 000 | large\n", "index.adj": "big a 1 0 1 0 00000050\n",
		"data.adv": "", "index.adv": "", "verb.exc": "ran run\n",
	} {
		_ = os.WriteFile(filepath.Join(dir, name), []byte(body), 0o644)
	}
	if err := dictPackMain([]string{"-type", "wordnet", "-in", dir, "-from", "en", "-to", "en", "-date", "x"}); err == nil {
		t.Error("built without a date")
	}
	pk := dictBuilt(t, "-type", "wordnet", "-in", dir, "-from", "en", "-to", "en")
	want := `{"w":"big","p":"adjective","s":[{"g":"large"}]}` + "\n" + `{"w":"home","p":"noun","s":[{"g":"a building to live in","x":"she has a house"}]}` + "\n" +
		`{"w":"house","p":"noun","s":[{"g":"a building to live in","x":"she has a house"}]}` + "\n" + `{"w":"Paris","p":"noun","s":[{"g":"a city"}]}` + "\n" +
		`{"w":"run","p":"verb","s":[{"g":"manage"},{"g":"move fast"}]}`
	if got := dictAll(t, pk); got != want {
		t.Errorf("entries:\n%s\nwant\n%s", got, want)
	}
	keys := dictKeys(t, pk)
	for _, k := range []string{"ran\t~", "running\t~0:4:present_participle", "bigger\t~0:0:comparative", "houses\t~0:2:plural", "paris\t0:3"} {
		if !strings.Contains(keys, k) {
			t.Errorf("no %q in\n%s", k, keys)
		}
	}
	for _, c := range []struct{ w, pos, want string }{
		{"stop", "verb", "stops stopped stopping"}, {"try", "verb", "tries tried trying"}, {"make", "verb", "makes maked making"}, {"play", "verb", "plays played playing"},
		{"see", "verb", "sees seed seeing"}, {"box", "noun", "boxes"}, {"happy", "adj", "happier happiest"}, {"open", "verb", "opens opened opening"}, {"beautiful", "adj", ""},
	} {
		var l []string
		for _, f := range englishForms(c.w, c.pos) {
			l = append(l, f[0])
		}
		if got := strings.Join(l, " "); got != c.want {
			t.Errorf("%s: %s, want %s", c.w, got, c.want)
		}
	}
}

func TestDictBuildFreeDict(t *testing.T) {
	src := filepath.Join(t.TempDir(), "x.tei")
	_ = os.WriteFile(src, []byte(`<?xml version="1.0"?><TEI xmlns="http://www.tei-c.org/ns/1.0"><teiHeader/><text><body>
<entry><form><orth>casa</orth><pron>ˈkaːza</pron><form type="infl"><orth>case</orth></form></form><gramGrp><pos>n</pos><gen>f</gen></gramGrp>
 <sense><cit type="trans"><quote>house</quote></cit><cit type="trans"><quote>home</quote></cit><cit type="example"><quote>a casa</quote><cit type="trans"><quote>at home</quote></cit></cit></sense>
 <sense><usg>chess</usg><cit type="trans"><quote>square</quote></cit></sense></entry>
<entry><form><orth>vuoto</orth></form></entry>
<entry><form><orth>r&amp;d</orth></form><sense><def>research</def></sense></entry>
</body></text></TEI>`), 0o644)
	if err := dictPackMain([]string{"-type", "freedict", "-in", src, "-from", "it", "-to", "en", "-date", "2026-12-19", "-out", t.TempDir()}); err == nil || !strings.Contains(err.Error(), "license") {
		t.Errorf("without its licence: %v", err)
	}
	pk := dictBuilt(t, "-type", "freedict", "-in", src, "-from", "it", "-to", "en", "-license", "GPL 3")
	want := `{"w":"casa","p":"noun, feminine","i":"/ˈkaːza/","s":[{"g":"house, home","x":"a casa (at home)"},{"g":"square","l":"chess"}]}` + "\n" + `{"w":"r\u0026d","s":[{"g":"research"}]}`
	if got := dictAll(t, pk); got != want {
		t.Errorf("entries:\n%s\nwant\n%s", got, want)
	}
	if pk.meta.Name != "Italian to English" || !strings.Contains(dictKeys(t, pk), "case\t~0:0\n") {
		t.Errorf("%+v\n%s", pk.meta, dictKeys(t, pk))
	}
}

func TestDictPackIsTheSameTwice(t *testing.T) {
	made := func() []byte {
		b, m := dictStandInWords(dictStandInZZ, dictStandInDate)
		var buf bytes.Buffer
		if err := b.write(&buf, &m); err != nil {
			t.Fatal(err)
		}
		return buf.Bytes()
	}
	a := made()
	if !bytes.Equal(a, made()) {
		t.Error("the same words gave another file")
	}
	if len(a) > 400<<10 {
		t.Errorf("%d KB", len(a)>>10)
	}
}

// A meaning says where it is at home: a reader in Portugal wants to see that
// "trem" is a train in Brazil only.
func TestDictLabels(t *testing.T) {
	for _, c := range []struct {
		tags, raw, topics []string
		want              string
	}{
		{[]string{"Brazil", "Galicia"}, nil, []string{"transport"}, "Brazil, Galicia"},
		{[]string{"Goias", "Minas Gerais", "Northeast-Brazil", "derogatory"}, nil, nil, "Brazil, derogatory"},
		{[]string{"Portugal"}, []string{"Trás-os-Montes", "gíria"}, nil, "Portugal, Trás-os-Montes, slang"},
		{[]string{"popular", "informal"}, []string{"Gíria", "Arcaísmo"}, nil, "colloquial, informal, slang"},
		{nil, []string{"Por extensão"}, []string{"computing-science"}, "computing science"},
		{[]string{"form-of", "UK"}, nil, []string{"law"}, "UK"},
		{nil, nil, nil, ""},
	} {
		if got := senseLabel(c.tags, c.raw, c.topics); got != c.want {
			t.Errorf("%v %v %v: %q, not %q", c.tags, c.raw, c.topics, got, c.want)
		}
	}
}

// "don't" is under "do", "it's" under "it", and "l'amico" still under "amico".
func TestDictTriesApostrophe(t *testing.T) {
	for q, want := range map[string]string{
		"don't": "[don't do]", "Can’t": "[can't can]", "won't": "[won't will]", "shan't": "[shan't shall]", "isn't": "[isn't is]",
		"she'll": "[she'll she]", "we've": "[we've we]", "I'm": "[i'm i]", "dog's": "[dog's dog]",
		"l'amico": "[l'amico amico]", "dell'arte": "[dell'arte arte]", "d'água": "[d'agua agua]",
	} {
		if got := fmt.Sprint(dictTries(q)); got != want {
			t.Errorf("%s: %s, not %s", q, got, want)
		}
	}
}

// A form leads to its own kind of word, and the kind with the most meanings
// comes first: "ran" is no score in baseball.
func TestDictFormsOfOneKind(t *testing.T) {
	b := &dictBuild{}
	one := func(ss ...string) (out []DictSense) {
		for _, s := range ss {
			out = append(out, DictSense{G: s})
		}
		return
	}
	b.add(DictEntry{W: "cão", P: "adjective", S: one("cruel")})
	b.add(DictEntry{W: "cão", P: "noun, masculine", S: one("animal")})
	b.formOf("cães", "cão", "plural", "noun")
	b.formOf("cãezinhos", "cão", "diminutive", "verb") // no such kind: every one of them
	var buf bytes.Buffer
	meta := DictMeta{ID: "dict.pt.pt.t", From: "pt", To: "pt", Date: "2026-12-25"}
	if err := b.write(&buf, &meta); err != nil {
		t.Fatal(err)
	}
	k := newTestKernel(t)
	if err := os.MkdirAll(k.Dicts.dir(), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(k.Dicts.file(meta.ID), buf.Bytes(), 0o644); err != nil {
		t.Fatal(err)
	}
	for q, want := range map[string]string{"cães": "animal", "cãezinhos": "cruel animal", "cão": "cruel animal"} {
		got := []string{}
		for _, r := range k.Dicts.Lookup(q, "") {
			for _, e := range r.Entries {
				got = append(got, e.S[0].G)
			}
		}
		if strings.Join(got, " ") != want {
			t.Errorf("%s: %v, not %s", q, got, want)
		}
	}
}

// "casas" is casa's plural and a form of casar: the word with the most
// meanings first, the noun when they have as many, one word's entries together.
func TestDictFormsLikelierFirst(t *testing.T) {
	b := &dictBuild{}
	many := func(w string, n int) (out []DictSense) {
		for i := 0; i < n; i++ {
			out = append(out, DictSense{G: fmt.Sprint(w, i)})
		}
		return
	}
	for _, e := range []struct {
		w, p string
		n    int
	}{{"casar", "verb", 6}, {"casa", "noun, feminine", 7}, {"portar", "verb", 5}, {"portar", "verb", 1}, {"porta", "noun", 5}, {"ir", "verb", 9}, {"ser", "verb", 3}, {"fui", "noun", 1}} {
		b.add(DictEntry{W: e.w, P: e.p, S: many(e.w, e.n)})
	}
	for f, ws := range map[string][]string{"casas": {"casar", "casa"}, "portas": {"portar", "porta"}, "fui": {"ser", "ir"}} {
		for _, w := range ws {
			b.formOf(f, w, "", "")
		}
	}
	var buf bytes.Buffer
	meta := DictMeta{ID: "dict.pt.pt.t", From: "pt", To: "pt", Date: "2026-12-25"}
	if err := b.write(&buf, &meta); err != nil {
		t.Fatal(err)
	}
	k := newTestKernel(t)
	if err := os.MkdirAll(k.Dicts.dir(), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(k.Dicts.file(meta.ID), buf.Bytes(), 0o644); err != nil {
		t.Fatal(err)
	}
	for q, want := range map[string]string{"casas": "casa casar", "portas": "porta portar portar", "fui": "fui ir ser"} {
		got := []string{}
		for _, r := range k.Dicts.Lookup(q, "") {
			for _, e := range r.Entries {
				got = append(got, e.W)
			}
		}
		if strings.Join(got, " ") != want {
			t.Errorf("%s: %v, not %s", q, got, want)
		}
	}
}
