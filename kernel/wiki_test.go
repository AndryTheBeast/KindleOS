package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestExtractWiki(t *testing.T) {
	blocks, facts, err := ExtractWiki(wikiEInk)
	if err != nil {
		t.Fatal(err)
	}
	var got []string
	for _, b := range blocks {
		got = append(got, fmt.Sprintf("%s%d %s", b.K, b.L, blockText(b)))
	}
	want := []string{
		"p0 E-Ink (electronic ink) is a kind of electronic paper. It needs power only to change the picture: a page stays on the screen with no power at all.",
		"p0 Each pixel holds capsules of black and white particles. In a simple model the shade follows s\u00a0=\u00a0k\u00a0·\u00a0q². The paper tablet uses it too.",
		"h20 History",
		"p0 The idea came from the Media Lab in 1997.",
		"h30 Patents",
		"q0 An electronic analogue of paper.",
		"li0 The first patent, 1997",
		"li1 Microcapsules",
		"li0 The second patent, 1998",
		"h20 See also",
		"li0 Electronic paper",
	}
	if strings.Join(got, "\n") != strings.Join(want, "\n") {
		t.Fatalf("blocks:\n%s\n\nwant:\n%s", strings.Join(got, "\n"), strings.Join(want, "\n"))
	}
	// links: to articles (the fragment dropped); a red link is plain text
	b, _ := json.Marshal(blocks[0].R)
	if string(b) != `["E-Ink (electronic ink) is a kind of ",["electronic paper","Electronic paper"],". It needs power only to change the picture: a page stays on the screen with no power at all."]` {
		t.Fatalf("runs: %s", b)
	}
	if b, _ := json.Marshal(blocks[3].R); !strings.Contains(string(b), `["Media Lab","Media Lab"]`) {
		t.Fatalf("a link with #section: %s", b)
	}
	if b, _ := json.Marshal(blocks[1].R); strings.Contains(string(b), "Paper tablet") {
		t.Fatalf("a red link became a link: %s", b)
	}
	f, _ := json.Marshal(facts)
	if string(f) != `[["Founded","1997"],["Founders","Joseph Jacobson · Barrett Comiskey"],["Headquarters","Billerica, Massachusetts"]]` {
		t.Fatalf("facts: %s", f)
	}
	secs := wikiSections(blocks)
	if len(secs) != 3 || secs[1].Title != "Patents" || secs[1].Level != 3 || secs[1].At != 4 {
		t.Fatalf("sections: %+v", secs)
	}
	// French spacing before : stays; reference sections in other languages go
	blocks, _, _ = ExtractWiki(wikiInchiostro)
	if len(blocks) != 3 || blockText(blocks[2]) != "Nasce nel 1997 : al MIT." {
		t.Fatalf("italian: %+v", blocks)
	}
	if cut("one two three four", 9) != "one two…" || cut("short", 9) != "short" {
		t.Fatal("cut")
	}
}

func TestWikiTidyKeepsParentsOfFullSections(t *testing.T) {
	h := func(k, s string) WikiBlock { return WikiBlock{K: k, R: []any{s}} }
	in := []WikiBlock{h("p", "lead"), h("h2", "A"), h("h3", "A1"), h("p", "text"), h("h2", "Empty"), h("h3", "Also empty"), h("h2", "Notes"), h("p", "a note"), h("h2", "B"), h("p", "b")}
	var got []string
	for _, b := range wikiTidy(in) {
		got = append(got, blockText(b))
	}
	if strings.Join(got, "|") != "lead|A|A1|text|B|b" {
		t.Fatalf("tidy: %v", got)
	}
}

func wikiRig(t *testing.T) (*Kernel, http.Handler, *wikiStandIn, *[]string) {
	k := newTestKernel(t)
	k.Drop.client = &http.Client{Transport: safeTransport(true), Timeout: 10 * time.Second}
	var asked []string
	s := &wikiStandIn{note: func(_ string, d map[string]any) { asked = append(asked, fmt.Sprint(d["path"], " ", d["ua"])) }}
	srv := httptest.NewServer(s)
	t.Cleanup(srv.Close)
	k.ext = map[string]string{"wikipedia": srv.URL + "/wikipedia", "wikifeed": srv.URL}
	return k, k.Routes(), s, &asked
}

func TestWikiRoutes(t *testing.T) {
	k, h, s, asked := wikiRig(t)
	// search
	c, out := kidsCall(t, h, k.Token, "GET", "/api/wiki/search?q=ink", "")
	res, _ := out["results"].([]any)
	first, _ := func() (map[string]any, bool) {
		if len(res) == 0 {
			return nil, false
		}
		m, ok := res[0].(map[string]any)
		return m, ok
	}()
	if c != 200 || out["lang"] != "en" || len(res) != 2 || first["title"] != "E-Ink" || first["description"] != "Paper-like display" || first["excerpt"] != "A page about E-Ink & more" {
		t.Fatalf("search: %d %v", c, out)
	}
	if c, _ := kidsCall(t, h, k.Token, "GET", "/api/wiki/search?q=+", ""); c != 400 {
		t.Fatalf("empty search: %d", c)
	}
	if c, _ := kidsCall(t, h, k.Token, "GET", "/api/wiki/search?q=x&lang=../etc", ""); c != 400 {
		t.Fatalf("bad language: %d", c)
	}
	for _, l := range []string{"simple", "zh-min-nan", "be-tarask"} {
		if got, err := wikiLang(l); err != nil || got != l {
			t.Fatalf("language %q: %q %v", l, got, err)
		}
	}
	for _, l := range []string{"e", "en.", "a-b", "x-y-z-w", "verylongcode"} {
		if _, err := wikiLang(l); err == nil {
			t.Fatalf("language %q was taken", l)
		}
	}
	// the client says who it is, without the owner's details
	if len(*asked) == 0 || !strings.Contains((*asked)[0], "KindleOS/") || !strings.Contains((*asked)[0], "github.com/AndryTheBeast/KindleOS") {
		t.Fatalf("user agent: %v", *asked)
	}
	// an article through a redirect
	c, out = kidsCall(t, h, k.Token, "GET", "/api/wiki/article?title=Electronic_ink", "")
	if c != 200 || out["title"] != "E-Ink" || out["description"] != "Paper-like display" || out["url"] != "https://en.wikipedia.org/wiki/E-Ink" || out["partial"] != nil {
		t.Fatalf("article: %d %v", c, out)
	}
	if n, _ := out["words"].(float64); n < 40 {
		t.Fatalf("words: %v", out["words"])
	}
	if secs, _ := out["sections"].([]any); len(secs) != 3 {
		t.Fatalf("sections: %v", out["sections"])
	}
	// missing
	if c, out := kidsCall(t, h, k.Token, "GET", "/api/wiki/article?title=Nothing+here", ""); c != 404 || !strings.Contains(fmt.Sprint(out), "no article") {
		t.Fatalf("missing: %d %v", c, out)
	}
	// random, and the day's feed (kept for the day)
	if c, out := kidsCall(t, h, k.Token, "GET", "/api/wiki/random", ""); c != 200 || out["title"] != "Electronic paper" {
		t.Fatalf("random: %d %v", c, out)
	}
	c, out = kidsCall(t, h, k.Token, "GET", "/api/wiki/today", "")
	b, _ := json.Marshal(out)
	if c != 200 || !strings.Contains(string(b), `"featured":{"description":"Capital of Portugal","extract":"Lisbon is the capital and largest city of Portugal.","title":"Lisbon"}`) ||
		!strings.Contains(string(b), `{"text":"The company behind E-Ink is founded.","title":"E-Ink","year":1997}`) || out["date"] != k.now().Format("2006-01-02") {
		t.Fatalf("today: %d %s", c, b)
	}
	// a language without a feed: an empty day, not an error
	c, out = kidsCall(t, h, k.Token, "GET", "/api/wiki/today?lang=it", "")
	if ev, ok := out["onthisday"].([]any); c != 200 || out["featured"] != nil || !ok || len(ev) != 0 {
		b, _ := json.Marshal(out)
		t.Fatalf("today in Italian: %d %s", c, b)
	}

	// what was read opens from the copy on the Kindle, connection or not
	landed(t, k)
	s.down.Store(true)
	n := len(*asked)
	c, out = kidsCall(t, h, k.Token, "GET", "/api/wiki/article?title=E-Ink", "")
	if c != 200 || out["title"] != "E-Ink" {
		t.Fatalf("kept copy: %d %v", c, out)
	}
	c, out = kidsCall(t, h, k.Token, "GET", "/api/wiki/article?title=electronic%20ink&first=1", "")
	if c != 200 || out["title"] != "E-Ink" || out["partial"] != nil {
		t.Fatalf("kept copy under the redirect's name: %d %v", c, out)
	}
	if len(*asked) != n {
		t.Fatalf("a kept copy still asked Wikipedia: %v", (*asked)[n:])
	}
	// the newest version was asked for, and can't be had: an error, never the old copy
	if c, out := kidsCall(t, h, k.Token, "GET", "/api/wiki/article?title=E-Ink&fresh=1", ""); c != 502 {
		t.Fatalf("fresh, offline: %d %v", c, out)
	}
	if c, out := kidsCall(t, h, k.Token, "GET", "/api/wiki/article?title=Lisbon", ""); c != 502 || !strings.Contains(fmt.Sprint(out), "Is the Kindle online") {
		t.Fatalf("never read, offline: %d %v", c, out)
	}
	if c, out := kidsCall(t, h, k.Token, "GET", "/api/wiki/search?q=ink", ""); c != 502 || !strings.Contains(fmt.Sprint(out), "Is the Kindle online") || out["refused"] != nil {
		t.Fatalf("search offline: %d %v", c, out)
	}
	if c, out := kidsCall(t, h, k.Token, "GET", "/api/wiki/today", ""); c != 200 || out["featured"] == nil {
		t.Fatalf("today's feed, kept: %d %v", c, out)
	}
	if c, _ := kidsCall(t, h, k.Token, "GET", "/api/wiki/random", ""); c != 502 {
		t.Fatalf("random offline: %d", c)
	}
}

// landed waits until the articles fetched are written to the cache.
func landed(t *testing.T, k *Kernel) {
	t.Helper()
	for i := 0; i < 400; i++ {
		k.wikiFlying.mu.Lock()
		n := len(k.wikiFlying.m)
		k.wikiFlying.mu.Unlock()
		if n == 0 {
			return
		}
		time.Sleep(10 * time.Millisecond)
	}
	t.Fatal("an article is still being fetched")
}

// A big article: its beginning first, then the whole of it, from one fetch;
// the beginning's blocks are the whole article's first ones, so the page
// only adds what follows.
func TestWikiBeginningFirst(t *testing.T) {
	k, h, s, asked := wikiRig(t)
	s.slow.Store(true)
	get := func(q string) *WikiArticle {
		c, out := kidsCall(t, h, k.Token, "GET", "/api/wiki/article?title=Tall+ships"+q, "")
		b, _ := json.Marshal(out)
		var a WikiArticle
		if c != 200 || json.Unmarshal(b, &a) != nil {
			t.Fatalf("%s: %d %s", q, c, b)
		}
		return &a
	}
	start := time.Now()
	first := get("&first=1")
	if !first.Partial || first.Words != 0 || len(first.Blocks) != 1 || len(first.Sections) != 0 || time.Since(start) > 2*time.Second {
		t.Fatalf("beginning after %v: %+v", time.Since(start), first)
	}
	if k.wikiCached("en", "Tall ships") != nil {
		t.Fatal("the beginning was kept as if it were the article")
	}
	whole := get("")
	if whole.Partial || len(whole.Sections) != 48 || whole.Words < 3000 || len(whole.Blocks) != 1+12+36+108 {
		t.Fatalf("whole: %d sections, %d words, %d blocks", len(whole.Sections), whole.Words, len(whole.Blocks))
	}
	a, _ := json.Marshal(first.Blocks[0])
	b, _ := json.Marshal(whole.Blocks[0])
	if string(a) != string(b) {
		t.Fatalf("the beginnings differ: %s, %s", a, b)
	}
	if len(*asked) != 2 {
		t.Fatalf("asked %d times, want 2 (the beginning, the whole)", len(*asked))
	}
	// kept now: at once, and all of it
	landed(t, k)
	if again := get("&first=1"); again.Partial || len(again.Sections) != 48 || len(*asked) != 2 {
		t.Fatalf("again: partial %v, asked %d times", again.Partial, len(*asked))
	}
	// a small one whose whole text comes first is not cut in two
	s.slow.Store(false)
	if c, out := kidsCall(t, h, k.Token, "GET", "/api/wiki/article?title=Nothing+here&first=1", ""); c != 404 {
		t.Fatalf("missing: %d %v", c, out)
	}
}

func TestWikiCacheKeepsSavedArticles(t *testing.T) {
	k, h, _, _ := wikiRig(t)
	if c, _ := kidsCall(t, h, k.Token, "GET", "/api/wiki/article?title=Lisbon", ""); c != 200 {
		t.Fatal("lisbon")
	}
	landed(t, k)
	_ = k.KV.Put("wiki", "saved", json.RawMessage(`[{"title":"Lisbon","lang":"en"}]`))
	// fill the cache past its limit with other articles
	dir := k.wikiDir("en")
	old := time.Now().Add(-time.Hour)
	for i := 0; i < 2*wikiKeepRecent+5; i++ {
		p := filepath.Join(dir, fmt.Sprintf("filler%03d.json", i))
		_ = os.WriteFile(p, []byte(`{"title":"x"}`), 0o644)
		_ = os.Chtimes(p, old, old)
	}
	_ = os.Chtimes(filepath.Join(dir, wikiKey("Lisbon")+".json"), old.Add(-time.Hour), old.Add(-time.Hour))
	kidsCall(t, h, k.Token, "GET", "/api/wiki/article?title=E-Ink", "")
	landed(t, k)
	if k.wikiCached("en", "Lisbon") == nil {
		t.Fatal("the saved article was trimmed")
	}
	if k.wikiCached("en", "E-Ink") == nil {
		t.Fatal("the newest article was trimmed")
	}
	files, _ := os.ReadDir(dir)
	if len(files) > 2*wikiKeepRecent+2 {
		t.Fatalf("the cache wasn't trimmed: %d files", len(files))
	}
}

// A fact's name on two lines is one name; its value on two lines is two things.
// A fact's name stays whole ("Deputy commander-in-chief of defence…" was cut).
func TestWikiFactLongName(t *testing.T) {
	name := "Deputy commander-in-chief of defence services"
	_, facts, err := ExtractWiki(`<table class="infobox"><tbody><tr><th class="infobox-label">` + name + `</th><td class="infobox-data">General Kyaw Swar Lin</td></tr></tbody></table><p>An army.</p>`)
	if err != nil || len(facts) != 1 || facts[0][0] != name {
		t.Errorf("%q %v", facts, err)
	}
}

func TestWikiFactOnTwoLines(t *testing.T) {
	_, facts, err := ExtractWiki(`<table class="infobox"><tbody><tr><th class="infobox-label"><div>Production<br>company</div></th><td class="infobox-data">Rogue Arts<br>Two Boats</td></tr></tbody></table><p>A film.</p>`)
	if err != nil || len(facts) != 1 || facts[0] != [2]string{"Production company", "Rogue Arts · Two Boats"} {
		t.Fatalf("%q %v", facts, err)
	}
}

// A row of several cells is said whole: the club, the games, the goals.
func TestWikiFactOfThreeCells(t *testing.T) {
	row := func(label, a, b, c string) string {
		return `<tr><th class="infobox-label">` + label + `</th><td class="infobox-data infobox-data-a">` + a + `</td><td class="infobox-data infobox-data-b">` + b + `</td><td class="infobox-data infobox-data-c">` + c + `</td></tr>`
	}
	_, facts, err := ExtractWiki(`<table class="infobox"><tbody>` + row("Years", "<b>Team</b>", "<b>Apps</b>", "<b>(Gls)</b>") + row("1982–1989", "<a>Beveren </a>, B", "12", "(0)") + row("1990", "Lommel", "", "") + `</tbody></table><p>A goalkeeper.</p>`)
	want := [][2]string{{"Years", "Team · Apps (Gls)"}, {"1982–1989", "Beveren, B · 12 (0)"}, {"1990", "Lommel"}}
	if err != nil || len(facts) != 3 || facts[0] != want[0] || facts[1] != want[1] || facts[2] != want[2] {
		t.Fatalf("%q %v", facts, err)
	}
}

// What 60 real articles left over (24 Dec 2026): brackets with nothing in them,
// "listen", notes on a source's form, bare link numbers, signs with no width;
// phonetics that were left out; and programs run together in one line.
func TestWikiLeftovers(t *testing.T) {
	button := func(s string) string {
		return `<span class="ext-phonos"><span class="noexcerpt ext-phonos-PhonosButton"><a role="button" href="//up.wikimedia.org/a.mp3"><span class="oo-ui-labelElement-label">` + s + `</span></a></span><sup class="ext-phonos-attribution noexcerpt navigation-not-searchable"><a href="/wiki/File:A">ⓘ</a></sup></span>`
	}
	blocks, _, err := ExtractWiki(`<p>Pi (<span class="IPA nopopups noexcerpt">/paɪ/</span>` + button("") + ` ; also <b>pi</b>), DNA (` + button("pronunciation") + `; D), Greece (` + button("Elláda") + `), Berlin (<span class="navigation-not-searchable">[<span class="IPA">bɛrˈliːn</span>]</span>), a sound (` + button("listen") + `) and a sign, <span typeof="mw:File"><a class="mw-file-description"><img alt="♃"></a></span>, too.​ The .py files. It is 6 %<a class="external autonumber" href="https://example.org">[7]</a> of f().</p>
<div>12,8</div><p>.</p><ul><li><span class="flagicon"><img alt="" width="16"></span><span>&#160;</span>Bronze medal&#160;</li><li>A paper (2006). <span class="cs1-visible-error citation-comment"><code>{{cite journal}}</code>: More than one of |pages=</span></li></ul>
<div class="mw-highlight"><pre><span></span><span>if</span> x <span>&gt;</span> 1:
	print(x)

<span>else</span>:
    pass
</pre></div>`)
	for in, want := range map[string]string{"NLF/ VC": "NLF/VC", "and/ or": "and/or", "3/ 4": "3/ 4", "a / b": "a / b", "Hán: \u00a0越南": "Hán: 越南", "6\u00a0% of": "6\u00a0% of", "a\u00a0 b": "a b"} {
		if got := wikiMend(in); got != want {
			t.Errorf("wikiMend(%q) = %q, want %q", in, got, want)
		}
	}
	var got []string
	for _, b := range blocks {
		got = append(got, b.K+" "+blockText(b))
	}
	want := "p Pi (/paɪ/; also pi), DNA (D), Greece (Elláda), Berlin ([bɛrˈliːn]), a sound and a sign, too. The .py files. It is 6 % of f().|li Bronze medal|li A paper (2006).|c if x > 1:\n    print(x)\n\nelse:\n    pass"
	if s := strings.Join(got, "|"); err != nil || s != want {
		t.Errorf("%v\n%s\nnot\n%s", err, s, want)
	}
}

// The other languages' tables, and those made by hand, don't name their cells;
// the gaps in long numbers are drawn by a style.
func TestWikiFactsUnnamed(t *testing.T) {
	_, facts, err := ExtractWiki(`<table class="infobox sinottico"><tbody><tr><th colspan="2">Roma</th></tr><tr><td><img src="x" width="100"><br>Bandiera</td><td><img src="x" width="100"><br>Stemma</td></tr><tr><th>Stato<br></th><td><img src="x" width="20"> Italia</td></tr>
<tr><td colspan="2"><table><tbody><tr><td>Regno :</td><td>Animalia</td></tr></tbody></table></td></tr>
<tr><th>Simbolo</th><td><img src="a"> and <img src="b"></td></tr><tr><th>Simbolo</th><td><img src="a"></td></tr><tr><td>1</td><td>2</td><td>3</td></tr>
<tr><th>Afelio</th><td><span>152<span style="margin-left:.25em;">097</span><span style="margin-left:.25em;">597</span>&#160;km</span></td></tr></tbody></table><p>Sì.</p>`)
	want := [][2]string{{"Stato", "Italia"}, {"Regno", "Animalia"}, {"Afelio", "152\u00a0097\u00a0597\u00a0km"}}
	if err != nil || len(facts) != 3 || facts[0] != want[0] || facts[1] != want[1] || facts[2] != want[2] {
		t.Errorf("%q %v", facts, err)
	}
}

// A box inside a cell stands on a line of its own; the mark of a note goes.
func TestWikiFactOfBoxes(t *testing.T) {
	_, facts, err := ExtractWiki(`<table class="infobox"><tbody><tr><th class="infobox-label">Capital<div class="ib-country-largest">and largest city</div></th><td class="infobox-data"><a>Belgrade</a></td></tr>` +
		`<tr><th class="infobox-label">Languages</th><td class="infobox-data"><a>Serbo-Croatian</a><style>.x{}</style><sup class="citation nobold"><a>[a]</a></sup></td></tr>` +
		`<tr><th class="infobox-label">Government</th><td class="infobox-data"><div>Monarchy<br/><div>(1918–1929)</div></div><div>Federal monarchy</div><div style="display: inline">(1939)</div></td></tr>` +
		`<tr><th class="infobox-label">Members</th><td class="infobox-data"><div class="plainlist"><ul><li>One</li><li>Two</li></ul></div></td></tr></tbody></table><p>Yes.</p>`)
	want := [][2]string{{"Capital and largest city", "Belgrade"}, {"Languages", "Serbo-Croatian"}, {"Government", "Monarchy (1918–1929) · Federal monarchy (1939)"}, {"Members", "One · Two"}}
	if err != nil || len(facts) != len(want) {
		t.Fatalf("%q %v", facts, err)
	}
	for i := range want {
		if facts[i] != want[i] {
			t.Errorf("%q, not %q", facts[i], want[i])
		}
	}
}

// A server that says no is said in words, and the page is told that the
// Kindle is not offline.
func TestSaidNo(t *testing.T) {
	for status, want := range map[int]string{
		429: "Wiktionary has had too many questions for now. Try again in a few minutes.",
		403: "Wiktionary answered with error 403: it doesn’t let this Kindle in.",
		410: "Wiktionary answered with error 410: there is no such page.",
		503: "Wiktionary answered with error 503. Try again later.",
	} {
		w := httptest.NewRecorder()
		writeErr(w, 502, fmt.Errorf("%w", saidNo{"Wiktionary", status}))
		var m map[string]any
		if err := json.Unmarshal(w.Body.Bytes(), &m); err != nil || m["error"] != want || m["refused"] != float64(status) {
			t.Errorf("%d: %v %v", status, m, err)
		}
	}
	w := httptest.NewRecorder()
	writeErr(w, 502, wikiOffline(errors.New("no such host")))
	if s := w.Body.String(); strings.Contains(s, "refused") || !strings.Contains(s, "Is the Kindle online?") {
		t.Errorf("offline: %s", s)
	}
}
