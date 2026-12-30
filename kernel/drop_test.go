package main

import (
	"bytes"
	"encoding/json"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/AndryTheBeast/KindleOS/kernel/bookread"
)

// dropRig starts a drop server on a free local port and returns a phone:
// an HTTP client with a cookie jar.
func dropRig(t *testing.T) (*Kernel, string, *http.Client) {
	t.Helper()
	k := newTestKernel(t)
	k.Drop.listenAddr = func() (string, error) { return "127.0.0.1:0", nil }
	k.Drop.failDelay = 0
	s := k.Drop.Start()
	if !s.On || s.Error != "" {
		t.Fatalf("start: %+v", s)
	}
	t.Cleanup(func() { k.Drop.Stop("") })
	jar, _ := cookiejar.New(nil)
	return k, strings.TrimSuffix(s.URL, "/drop"), &http.Client{Jar: jar, Timeout: 10 * time.Second}
}

func dropPost(t *testing.T, c *http.Client, url string, body any, header bool) (int, map[string]any) {
	t.Helper()
	b, _ := json.Marshal(body)
	req, _ := http.NewRequest("POST", url, bytes.NewReader(b))
	req.Header.Set("Content-Type", "application/json")
	if header {
		req.Header.Set("X-Drop", "1")
	}
	resp, err := c.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	out := map[string]any{}
	_ = json.NewDecoder(resp.Body).Decode(&out)
	return resp.StatusCode, out
}

func signIn(t *testing.T, k *Kernel, base string, c *http.Client) {
	t.Helper()
	if code, out := dropPost(t, c, base+"/drop/pin", map[string]string{"pin": k.Drop.State().PIN}, true); code != 200 {
		t.Fatalf("right PIN refused: %d %v", code, out)
	}
}

func upload(t *testing.T, c *http.Client, base, name string, data []byte) (int, map[string]any) {
	t.Helper()
	var b bytes.Buffer
	mw := multipart.NewWriter(&b)
	fw, _ := mw.CreateFormFile("file", name)
	_, _ = fw.Write(data)
	_ = mw.Close()
	req, _ := http.NewRequest("POST", base+"/drop/file", &b)
	req.Header.Set("Content-Type", mw.FormDataContentType())
	req.Header.Set("X-Drop", "1")
	resp, err := c.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	out := map[string]any{}
	_ = json.NewDecoder(resp.Body).Decode(&out)
	return resp.StatusCode, out
}

func TestDropPageAndGuards(t *testing.T) {
	k, base, phone := dropRig(t)
	resp, err := phone.Get(base + "/drop")
	if err != nil {
		t.Fatal(err)
	}
	body, _ := io.ReadAll(resp.Body)
	resp.Body.Close()
	if resp.StatusCode != 200 || !bytes.Contains(body, []byte("Send to Kindle")) {
		t.Fatalf("page: %d", resp.StatusCode)
	}
	if csp := resp.Header.Get("Content-Security-Policy"); !strings.Contains(csp, "frame-ancestors 'none'") {
		t.Errorf("CSP missing: %q", csp)
	}
	// the drop server is not the kernel API
	if r, _ := phone.Get(base + "/api/settings"); r.StatusCode != 404 {
		t.Errorf("/api must not be served on the drop port: %d", r.StatusCode)
	}
	// actions need the PIN first
	if code, _ := dropPost(t, phone, base+"/drop/note", map[string]string{"text": "hi"}, true); code != 401 {
		t.Errorf("note without PIN: %d", code)
	}
	// a DNS-rebinding name for the same address is refused
	req, _ := http.NewRequest("GET", base+"/drop", nil)
	req.Host = "attacker.example:8017"
	if r, _ := phone.Do(req); r.StatusCode != 421 {
		t.Errorf("foreign Host: %d", r.StatusCode)
	}
	// the PIN needs the X-Drop header (a plain cross-site form can't send it)
	if code, _ := dropPost(t, phone, base+"/drop/pin", map[string]string{"pin": k.Drop.State().PIN}, false); code != 400 {
		t.Errorf("PIN without X-Drop: %d", code)
	}
	signIn(t, k, base, phone)
	if code, _ := dropPost(t, phone, base+"/drop/note", map[string]string{"text": "hi"}, false); code != 401 {
		t.Errorf("action without X-Drop: %d", code)
	}
	if k.Drop.State().Phones != 1 {
		t.Error("the signed-in phone isn't counted")
	}
	// another phone without the PIN gets nothing
	other := &http.Client{Timeout: 5 * time.Second}
	if code, _ := dropPost(t, other, base+"/drop/note", map[string]string{"text": "hi"}, true); code != 401 {
		t.Errorf("second phone without PIN: %d", code)
	}
}

func TestDropNeedsWifi(t *testing.T) {
	k := newTestKernel(t)
	_ = k.Dev.SetWifi(false)
	if s := k.Drop.Start(); s.On || !s.Offline || s.Error == "" {
		t.Fatalf("offline start: %+v", s)
	}
}

func TestDropWrongPINsStopIt(t *testing.T) {
	k, base, phone := dropRig(t)
	pin := k.Drop.State().PIN
	wrong := "000000"
	if pin == wrong {
		wrong = "111111"
	}
	for i := 1; i < dropMaxFails; i++ {
		code, out := dropPost(t, phone, base+"/drop/pin", map[string]string{"pin": wrong}, true)
		want := "tries left"
		if i == dropMaxFails-1 {
			want = "1 try left"
		}
		if code != 403 || !strings.Contains(out["error"].(string), want) {
			t.Fatalf("wrong PIN %d: %d %v", i, code, out)
		}
	}
	code, out := dropPost(t, phone, base+"/drop/pin", map[string]string{"pin": wrong}, true)
	if code != 403 || !strings.Contains(out["error"].(string), "Too many") {
		t.Fatalf("fifth wrong PIN: %d %v", code, out)
	}
	for i := 0; i < 50 && k.Drop.State().On; i++ {
		time.Sleep(20 * time.Millisecond)
	}
	s := k.Drop.State()
	if s.On || !strings.Contains(s.Reason, "wrong PINs") || s.PIN != "" {
		t.Fatalf("should have stopped: %+v", s)
	}
	if _, err := phone.Get(base + "/drop"); err == nil {
		t.Error("the listener should be closed")
	}
	// a new start gives a new PIN
	k.Drop.listenAddr = func() (string, error) { return "127.0.0.1:0", nil }
	if s2 := k.Drop.Start(); !s2.On || s2.PIN == "" || s2.Reason != "" {
		t.Errorf("restart: %+v", s2)
	}
}

func TestDropFiles(t *testing.T) {
	k, base, phone := dropRig(t)
	signIn(t, k, base, phone)
	docs := filepath.Join(k.userRoot(), "kindleos", "user", "Books")

	code, out := upload(t, phone, base, `..\..\kindleos\config\Evil: Book?.epub`, []byte("PK epub-1"))
	if code != 200 {
		t.Fatalf("upload: %d %v", code, out)
	}
	if b, err := os.ReadFile(filepath.Join(docs, "Evil Book.epub")); err != nil || string(b) != "PK epub-1" {
		t.Fatalf("saved file: %v %q", err, b)
	}
	if code, _ := upload(t, phone, base, "Evil Book.epub", []byte("PK epub-2")); code != 200 {
		t.Fatal("second upload failed")
	}
	if b, _ := os.ReadFile(filepath.Join(docs, "Evil Book (2).epub")); string(b) != "PK epub-2" {
		t.Error("a second file with the same name must not overwrite the first")
	}
	if code, out := upload(t, phone, base, "setup.sh", []byte("#!/bin/sh")); code != 415 || !strings.Contains(out["error"].(string), "isn’t a book") {
		t.Errorf("a script must be refused: %d %v", code, out)
	}
	ents, _ := os.ReadDir(docs)
	for _, e := range ents {
		if strings.HasSuffix(e.Name(), ".part") || e.Name() == "setup.sh" {
			t.Errorf("left behind: %s", e.Name())
		}
	}
	items := k.Drop.State().Items
	if len(items) != 2 || items[0].Name != "Evil Book (2).epub" || items[0].Path != "kindleos/user/Books/Evil Book (2).epub" || items[0].Kind != "book" {
		t.Errorf("received list: %+v", items)
	}
}

func TestDropNoteKeepsExistingNotes(t *testing.T) {
	k, base, phone := dropRig(t)
	_ = k.KV.Put("notes", "items", json.RawMessage(`[{"id":"n1","title":"Old","body":"keep","pinned":true,"tags":[],"extra":42}]`))
	signIn(t, k, base, phone)
	code, out := dropPost(t, phone, base+"/drop/note", map[string]string{"text": "  Shopping list\r\nmilk\r\neggs  "}, true)
	if code != 200 || out["title"] != "Shopping list" {
		t.Fatalf("note: %d %v", code, out)
	}
	var items []map[string]any
	_ = k.KV.GetInto("notes", "items", &items)
	if len(items) != 2 || items[0]["body"] != "Shopping list\nmilk\neggs" || items[1]["extra"] != float64(42) {
		t.Fatalf("notes: %+v", items)
	}
	if tags := items[0]["tags"].([]any); len(tags) != 1 || tags[0] != "from phone" {
		t.Errorf("tags: %v", tags)
	}
	if code, _ := dropPost(t, phone, base+"/drop/note", map[string]string{"text": "   "}, true); code != 400 {
		t.Error("an empty note must be refused")
	}
}

const articlePage = `<!doctype html><html><head><meta charset="utf-8">
<title>The Quiet Garden | Example Times</title>
<meta property="og:site_name" content="Example Times">
<meta name="author" content="Ann Writer">
<script>var tracking = "nope";</script><style>p{color:red}</style></head>
<body><nav><a href="/">Home</a> <a href="/world">World</a></nav>
<header class="masthead">Example Times — Subscribe now</header>
<div class="layout"><main><article>
<h1>The Quiet Garden</h1>
<p>A garden is a lovely thing, as anyone who has spent a slow afternoon in one will tell you, and this one is quieter than most.</p>
<div class="share-buttons">Share on everything</div>
<p>Its paths wind between old walls, beds of lavender and a pond, where the only sound is the wind in the reeds and, now and then, a frog.</p>
<h2>How it began</h2>
<p>It began, as these things do, with a single packet of seeds, a borrowed spade and far more patience than anyone expected of its gardener.</p>
<ul><li>Lavender, for the bees</li><li>Roses, for the scent</li></ul>
<aside>Related: Ten gardens you must see</aside>
</article></main>
<div id="comments"><p>First! This comment is long enough to look like a paragraph to a naive scorer, sadly.</p></div></div>
<footer>© Example Times. Cookie settings.</footer></body></html>`

func TestDropLinkMakesAnArticle(t *testing.T) {
	k, base, phone := dropRig(t)
	k.Drop.client = &http.Client{Transport: safeTransport(true), Timeout: 10 * time.Second}
	site := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/garden":
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			_, _ = io.WriteString(w, articlePage)
		case "/files/paper.pdf":
			w.Header().Set("Content-Type", "application/pdf")
			_, _ = io.WriteString(w, "%PDF-1.4 fake")
		case "/zip":
			w.Header().Set("Content-Type", "application/zip")
			_, _ = io.WriteString(w, "PK")
		case "/team.ics":
			w.Header().Set("Content-Type", "text/calendar; charset=utf-8")
			_, _ = io.WriteString(w, "BEGIN:VCALENDAR\r\nX-WR-CALNAME:Team\r\nBEGIN:VEVENT\r\nUID:1\r\nSUMMARY:Retro\r\nDTSTART;VALUE=DATE:"+time.Now().AddDate(0, 0, 2).Format("20060102")+"\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n")
		}
	}))
	defer site.Close()
	signIn(t, k, base, phone)

	code, out := dropPost(t, phone, base+"/drop/link", map[string]string{"url": site.URL + "/garden"}, true)
	if code != 200 {
		t.Fatalf("link: %d %v", code, out)
	}
	b, err := os.ReadFile(filepath.Join(k.userRoot(), "kindleos", "user", "Articles", "The Quiet Garden.txt"))
	if err != nil {
		t.Fatal(err)
	}
	text := string(b)
	for _, want := range []string{"The Quiet Garden\n\nExample Times · Ann Writer\nhttp", "A garden is a lovely thing", "How it began", "• Lavender, for the bees", "a frog."} {
		if !strings.Contains(text, want) {
			t.Errorf("article lacks %q:\n%s", want, text)
		}
	}
	for _, junk := range []string{"Subscribe", "Share on everything", "Related:", "First!", "tracking", "Cookie", "World"} {
		if strings.Contains(text, junk) {
			t.Errorf("article has page furniture %q:\n%s", junk, text)
		}
	}
	if strings.Count(text, "The Quiet Garden") != 1 {
		t.Error("the title should appear once, not again as the first heading")
	}
	if it := k.Drop.State().Items[0]; it.Kind != "article" || it.Path != "kindleos/user/Articles/The Quiet Garden.txt" || !strings.Contains(it.Info, "min read · Example Times") {
		t.Errorf("item: %+v", it)
	}

	if code, out := dropPost(t, phone, base+"/drop/link", map[string]string{"url": site.URL + "/files/paper.pdf"}, true); code != 200 {
		t.Fatalf("pdf link: %d %v", code, out)
	}
	if _, err := os.Stat(filepath.Join(k.userRoot(), "kindleos", "user", "Books", "paper.pdf")); err != nil {
		t.Error("a PDF link should be saved as a PDF")
	}
	// a calendar link becomes a subscription, also as webcal://
	if code, out := dropPost(t, phone, base+"/drop/link", map[string]string{"url": "webcal://" + strings.TrimPrefix(site.URL, "http://") + "/team.ics"}, true); code != 400 {
		t.Errorf("webcal on a plain-http test server is tried as https and fails: %d %v", code, out)
	}
	code, out = dropPost(t, phone, base+"/drop/link", map[string]string{"url": site.URL + "/team.ics"}, true)
	if code != 200 || len(k.Feeds.list()) != 1 || k.Feeds.list()[0].Name != "Team" {
		t.Fatalf("calendar link: %d %v %+v", code, out, k.Feeds.list())
	}
	if it := k.Drop.State().Items[0]; it.Kind != "calendar" || it.Info != "Subscribed · 1 upcoming event" {
		t.Errorf("calendar item: %+v", it)
	}
	if code, _ := dropPost(t, phone, base+"/drop/link", map[string]string{"url": site.URL + "/zip"}, true); code != 415 {
		t.Errorf("a zip is neither a page nor a book: %d", code)
	}
	if code, _ := dropPost(t, phone, base+"/drop/link", map[string]string{"url": "javascript:alert(1)"}, true); code != 400 {
		t.Errorf("javascript: URL: %d", code)
	}

	// with the real transport, this device's own addresses are refused
	k.Drop.client = &http.Client{Transport: safeTransport(false), Timeout: 5 * time.Second}
	code, out = dropPost(t, phone, base+"/drop/link", map[string]string{"url": site.URL + "/garden"}, true)
	if code != 400 || !strings.Contains(out["error"].(string), "on this Kindle") {
		t.Errorf("loopback link: %d %v", code, out)
	}
}

func TestSafeTransportRefusesLocalNames(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {}))
	defer srv.Close()
	c := &http.Client{Transport: safeTransport(false), Timeout: 5 * time.Second}
	port := srv.URL[strings.LastIndex(srv.URL, ":"):]
	for _, u := range []string{srv.URL, "http://localhost" + port, "http://[::1]" + port, "http://169.254.169.254/latest/meta-data/"} {
		if _, err := c.Get(u); !isLocalErr(err) {
			t.Errorf("%s: want the local-address error, got %v", u, err)
		}
	}
}

func TestCleanName(t *testing.T) {
	cases := map[string]string{
		"book.epub":                       "book.epub",
		"../../etc/passwd.epub":           "passwd.epub",
		`C:\Users\me\My: Book?.mobi`:      "My Book.mobi",
		".hidden.pdf":                     "hidden.pdf",
		"  spaced   out  .txt":            "spaced out.txt",
		"...":                             "Untitled",
		"Ελληνικά βιβλία.epub":            "Ελληνικά βιβλία.epub",
		"tab\tand\nnewline.pdf":           "tab and newline.pdf",
		strings.Repeat("α", 100) + ".pdf": strings.Repeat("α", 58) + ".pdf",
	}
	for in, want := range cases {
		if got := cleanName(in); got != want {
			t.Errorf("cleanName(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestExtractArticleCharset(t *testing.T) {
	// a Greek page in ISO-8859-7, declared only in a meta tag
	greek := []byte("<html><head><meta http-equiv=\"Content-Type\" content=\"text/html; charset=iso-8859-7\"><title>")
	greek = append(greek, 0xc3, 0xe5, 0xe9, 0xdc) // Γειά
	greek = append(greek, []byte("</title></head><body><div><p>")...)
	for i := 0; i < 6; i++ {
		greek = append(greek, 0xc3, 0xe5, 0xe9, 0xdc, ' ', 0xf3, 0xef, 0xf5, ',', ' ') // Γειά σου,
	}
	greek = append(greek, []byte("and some more words to make a paragraph long enough to count as the article body here, plenty of them.</p><p>")...)
	greek = append(greek, []byte(strings.Repeat("Another sentence of the article body, with a comma. ", 4))...)
	greek = append(greek, []byte("</p></div></body></html>")...)
	u, _ := url.Parse("http://example.gr/a")
	a, err := bookread.ExtractArticle(bytes.NewReader(greek), "text/html", u)
	if err != nil {
		t.Fatal(err)
	}
	if a.Title != "Γειά" || !strings.Contains(a.Blocks[0], "Γειά σου,") {
		t.Errorf("charset: title %q, first %q", a.Title, a.Blocks[0])
	}
	if _, err := bookread.ExtractArticle(strings.NewReader("<html><body><p>Too short.</p></body></html>"), "text/html", u); err != bookread.ErrNoArticle {
		t.Errorf("a page without an article: %v", err)
	}
}

// The shapes of real pages that once went wrong, in miniature.
func TestExtractArticleRealShapes(t *testing.T) {
	long := func(s string) string { return s + strings.Repeat(" More words, to make it a real paragraph.", 3) }
	u, _ := url.Parse("https://en.wikipedia.org/wiki/Paper")

	// a wiki: sections side by side, the biggest one late; citations, edit
	// links, a hatnote, an infobox and a reference tail; no site name
	wiki := `<html><head><title>Paper - Wikipedia</title></head><body><main><div class="mw-parser-output">
<section><div role="note" class="hatnote">For other uses, see Paper (disambiguation).</div>
<table class="infobox"><tr><td>Type: material, flat, used for writing things down</td></tr></table>
<p><b>Paper</b> is a thin sheet material,<sup class="reference">[1]</sup> made of <a href="/wiki/Pulp">pulp</a>. ` + long("It is the lead") + `</p></section>
<section><h2>History<span class="mw-editsection">[edit]</span></h2><p>` + long("Paper was first made long ago[2] in one place") + `</p></section>
<section><h2>Uses</h2><div class="collapsible"><p>` + long("One use") + `</p><p>` + long("Another use") + `</p><p>` + long("A third use, the last one") + `</p></div></section>
<section><h2>See also</h2><ul><li>Cardboard, which is a thicker paper of sorts</li></ul></section>
<section><h2>References</h2><ol class="references"><li>A book about paper, page 12, published somewhere.</li></ol></section>
</div></main></body></html>`
	a, err := bookread.ExtractArticle(strings.NewReader(wiki), "text/html", u)
	if err != nil {
		t.Fatal(err)
	}
	text := a.Text()
	if a.Title != "Paper" || a.Site != "Wikipedia" {
		t.Errorf("title %q, site %q", a.Title, a.Site)
	}
	for _, want := range []string{"Paper is a thin sheet material, made of pulp.", "Paper was first made long ago in one place", "History", "A third use"} {
		if !strings.Contains(text, want) {
			t.Errorf("wiki lacks %q:\n%s", want, text)
		}
	}
	for _, junk := range []string{"[1]", "[2]", "[edit]", "disambiguation", "Type: material", "See also", "Cardboard", "A book about paper"} {
		if strings.Contains(text, junk) {
			t.Errorf("wiki has %q:\n%s", junk, text)
		}
	}

	// an old essay page: no <p>s, paragraphs split by <br><br> inside <font>
	essay := `<html><head><title>On Walking</title></head><body><table><tr><td><img src="t.gif"><br><br><font face="verdana">May 2024<br><br>` +
		long("Walking is good for thinking") + `<br><br>` + long("A second paragraph, about <i>shoes</i>") + `<br><br><br><br>` + long("The end") + `</font></td></tr></table></body></html>`
	a, err = bookread.ExtractArticle(strings.NewReader(essay), "text/html", u)
	if err != nil {
		t.Fatal(err)
	}
	if len(a.Blocks) != 4 || a.Blocks[0] != "May 2024" || !strings.HasPrefix(a.Blocks[2], "A second paragraph, about shoes") || !strings.HasPrefix(a.Blocks[3], "The end") {
		t.Errorf("essay blocks: %q", a.Blocks)
	}

	// a news page: the story, then cards that are whole links; a blog title
	// with the blog's name after it, named by the page's own <h1>
	news := `<html><head><title>Rain Due Tomorrow - The Weather Blog</title></head><body><article><h1>Rain Due Tomorrow</h1>
<p>` + long("Rain is due tomorrow across the north") + `</p><p>` + long("Bring an umbrella") + `</p>
<div class="grid"><div><a href="/x"><div><h2>Another story, entirely a link to somewhere else</h2></div></a></div>
<div><a href="/y">A second card that is only a link to another story on the site</a></div></div></article></body></html>`
	a, err = bookread.ExtractArticle(strings.NewReader(news), "text/html", u)
	if err != nil {
		t.Fatal(err)
	}
	if a.Title != "Rain Due Tomorrow" || a.Site != "The Weather Blog" {
		t.Errorf("news title %q, site %q", a.Title, a.Site)
	}
	if text := a.Text(); strings.Contains(text, "Another story") || strings.Contains(text, "second card") || len(a.Blocks) != 2 {
		t.Errorf("link cards kept:\n%s", text)
	}
}
