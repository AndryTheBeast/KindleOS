package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

// newsRig is a kernel and a made-up site with a feed.
type newsRig struct {
	k     *Kernel
	h     http.Handler
	srv   *httptest.Server
	down  atomic.Bool // the whole site
	shut  atomic.Bool // its articles
	items atomic.Value
	asked atomic.Int32 // how often an article's page was asked
}

const newsPara = "<p>The harbour was quiet, and the old captain counted the steps to the bridge and back again, twenty words long.</p>"

func newNewsRig(t *testing.T) *newsRig {
	t.Helper()
	r := &newsRig{k: newTestKernel(t)}
	r.items.Store("")
	r.srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, q *http.Request) {
		if r.down.Load() {
			w.WriteHeader(503)
			return
		}
		switch {
		case q.URL.Path == "/":
			w.Header().Set("Content-Type", "text/html")
			_, _ = io.WriteString(w, `<html><head><link rel="alternate" type="application/rss+xml" title="Comments" href="/comments.xml"><link rel="alternate" type="application/rss+xml" title="News" href="feed.xml"></head><body>front</body></html>`)
		case q.URL.Path == "/feed.xml":
			w.Header().Set("Content-Type", "application/rss+xml")
			_, _ = io.WriteString(w, `<?xml version="1.0"?><rss version="2.0"><channel><title>The &amp; Harbour</title><image><title>A picture</title></image>`+r.items.Load().(string)+`</channel></rss>`)
		case strings.HasPrefix(q.URL.Path, "/a/"):
			r.asked.Add(1)
			if r.shut.Load() {
				w.WriteHeader(403)
				return
			}
			w.Header().Set("Content-Type", "text/html")
			_, _ = io.WriteString(w, `<html><head><title>x</title></head><body><nav><a href="/">Home</a></nav><article><h1>Its title</h1>`+strings.Repeat(newsPara, 25)+`<p onclick="x()">The end <script>alert(1)</script><a href="javascript:x()">bad</a> <a href="/more">good</a></p></article></body></html>`)
		default:
			w.WriteHeader(404)
		}
	}))
	t.Cleanup(r.srv.Close)
	r.k.Web.client = &http.Client{Timeout: 5 * time.Second, Transport: safeTransport(true)}
	r.h = r.k.Routes()
	return r
}

func newsRSS(id string, hours int, body string) string {
	return fmt.Sprintf(`<item><title>Story %s</title><guid>%s</guid><link>/a/%s</link><pubDate>%s</pubDate><description>%s</description></item>`,
		id, id, id, time.Now().Add(-time.Duration(hours)*time.Hour).UTC().Format(time.RFC1123Z), strings.NewReplacer("&", "&amp;", "<", "&lt;").Replace(body))
}

func (r *newsRig) ask(t *testing.T, method, path string, body any, out any) int {
	t.Helper()
	b, _ := json.Marshal(body)
	req := httptest.NewRequest(method, path, bytes.NewReader(b))
	req.RemoteAddr = "127.0.0.1:5"
	w := httptest.NewRecorder()
	r.h.ServeHTTP(w, req)
	if out != nil {
		_ = json.Unmarshal(w.Body.Bytes(), out)
	}
	return w.Code
}

func (r *newsRig) idOf(t *testing.T, title string) string {
	t.Helper()
	for _, it := range r.k.News.all(0, "") {
		if it.Title == title {
			return it.ID
		}
	}
	t.Fatalf("no article %q", title)
	return ""
}

func TestNewsParse(t *testing.T) {
	base, _ := url.Parse("https://example.org/feed")
	for name, c := range map[string]struct{ in, want string }{
		"rss": {`<rss><channel><title>A <b>B</b></title><item><title>One &amp;amp; two</title><link> /1 </link><author>ada@example.org (Ada Finch)</author><pubDate>Mon, 21 Dec 2020 10:00:00 GMT</pubDate><description>&lt;p&gt;Hello &lt;b&gt;you&lt;/b&gt;&lt;/p&gt;</description></item></channel></rss>`,
			"One & two|https://example.org/1|Ada Finch|2020-12-21|Hello you"},
		"rss 1.0": {`<rdf:RDF xmlns:rdf="r" xmlns="http://purl.org/rss/1.0/" xmlns:dc="d"><channel><title>C</title></channel><item><title>T</title><link>https://x.org/a</link><dc:creator>Bo</dc:creator><dc:date>2020-12-21T10:00:00Z</dc:date></item></rdf:RDF>`,
			"T|https://x.org/a|Bo|2020-12-21|"},
		"atom": {`<feed xmlns="http://www.w3.org/2005/Atom"><title>C</title><entry><title type="html">T &amp;lt;i&amp;gt;</title><id>x</id><link rel="self" href="/self"/><link rel="alternate" href="/alt"/><author><name>Cy</name></author><updated>2020-12-21T10:00:00+02:00</updated><summary>S</summary><content type="xhtml"><div xmlns="http://www.w3.org/1999/xhtml"><p>Whole text</p></div></content></entry></feed>`,
			"T <i>|https://example.org/alt|Cy|2020-12-21|Whole text"},
		"json": {`{"version":"https://jsonfeed.org/version/1.1","title":"J","items":[{"id":"1","url":"https://x.org/j","title":"T","content_text":"a < b","date_published":"2020-12-21T10:00:00Z","authors":[{"name":"Di"}]}]}`,
			"T|https://x.org/j|Di|2020-12-21|a < b"},
		"no title, a bad link": {`<rss><channel><item><link>javascript:alert(1)</link><description>Only words here</description></item></channel></rss>`,
			"Only words here|||1970-01-01|"},
		"broken in the middle": {`<rss><channel><item><title>First</title></item><item><title>Sec`, "First|||1970-01-01|"},
		"latin-1":              {"<?xml version=\"1.0\" encoding=\"ISO-8859-1\"?><rss><channel><item><title>Citt\xe0</title></item></channel></rss>", "Città|||1970-01-01|"},
	} {
		p, err := newsParse([]byte(c.in), base)
		if err != nil || len(p.items) != 1 {
			t.Errorf("%s: %v, %+v", name, err, p)
			continue
		}
		it := p.items[0]
		if got := strings.Join([]string{it.Title, it.Link, it.By, time.UnixMilli(it.At).UTC().Format("2006-01-02"), it.Sum}, "|"); got != c.want {
			t.Errorf("%s: %q, want %q", name, got, c.want)
		}
	}
	for _, s := range []string{"", "<html><body>x</body></html>", `{"a":1}`, "words"} {
		if _, err := newsParse([]byte(s), base); err == nil {
			t.Errorf("%q passed for a feed", s)
		}
	}
}

func TestNewsFollow(t *testing.T) {
	r := newNewsRig(t)
	r.items.Store(newsRSS("short", 2, "Only how it begins.") + newsRSS("long", 1, strings.Repeat(newsPara, 25)+`<script>alert(1)</script>`) + newsRSS("short", 2, "twice"))
	var f newsFeed
	if c := r.ask(t, "POST", "/api/news/add", newsAsk{URL: r.srv.URL}, &f); c != 200 || f.Name != "The & Harbour" || f.URL != r.srv.URL+"/feed.xml" || f.Count != 2 {
		t.Fatalf("%d %+v", c, f)
	}
	var e struct{ Error string }
	for in, want := range map[string]string{r.srv.URL: "already", r.srv.URL + "/feed.xml": "already", "": "Type", "ftp://x.org": "address"} {
		if c := r.ask(t, "POST", "/api/news/add", newsAsk{URL: in}, &e); c != 400 || !strings.Contains(e.Error, want) {
			t.Errorf("add %q: %d %q, want %q", in, c, e.Error, want)
		}
	}
	dictWait(t, "both articles whole", func() bool {
		l := r.k.News.all(0, "")
		return len(l) == 2 && l[0].Here && l[1].Here
	})
	if n := r.asked.Load(); n != 1 {
		t.Errorf("%d pages asked: the whole one needs none", n)
	}
	// without the site: both open, cleaned
	r.down.Store(true)
	for _, title := range []string{"Story short", "Story long"} {
		var a newsArticle
		if c := r.ask(t, "GET", "/api/news/article?id="+r.idOf(t, title), nil, &a); c != 200 || a.Short || a.Words < 400 || a.Title != title {
			t.Errorf("%s: %d, %d words, %+v", title, c, a.Words, a.Short)
		}
		for _, bad := range []string{"<script", "onclick", "javascript:", "alert(1)", "Its title"} {
			if strings.Contains(a.HTML, bad) {
				t.Errorf("%s has %q", title, bad)
			}
		}
	}
	var l struct {
		Feeds []newsFeed
		Items []newsItem
	}
	if r.ask(t, "GET", "/api/news", nil, &l); len(l.Feeds) != 1 || len(l.Items) != 2 || l.Items[0].Title != "Story long" || l.Items[0].Body != "" {
		t.Errorf("%+v", l)
	}
	if r.ask(t, "GET", "/api/news?feed=nobody", nil, &l); len(l.Items) != 0 {
		t.Errorf("another feed's: %+v", l.Items)
	}
}

func TestNewsRefresh(t *testing.T) {
	r := newNewsRig(t)
	r.k.Settings.Merge(map[string]any{"news": map[string]any{"ahead": false}})
	r.items.Store(newsRSS("one", 5, "First.") + newsRSS("two", 4, "Second."))
	f, err := r.k.News.Add(r.srv.URL+"/feed.xml", "Mine")
	if err != nil || f.Name != "Mine" {
		t.Fatal(f, err)
	}
	// an article whose page refuses: what the feed has, and why
	r.shut.Store(true)
	a, err := r.k.News.Article(r.idOf(t, "Story one"))
	if err != nil || !a.Short || a.Why == "" || !strings.Contains(a.HTML, "First.") {
		t.Fatalf("%+v %v", a, err)
	}
	r.shut.Store(false)
	if a, _ = r.k.News.Article(a.ID); a.Short || a.Words < 400 {
		t.Errorf("not asked again: %+v", a)
	}
	// a feed that fails keeps what it had, and says why
	r.down.Store(true)
	r.k.News.Refresh(true)
	if f = r.k.News.feeds()[0]; f.Error == "" || len(r.k.News.all(0, "")) != 2 {
		t.Errorf("%+v", f)
	}
	r.down.Store(false)
	// a new one in, the old ones stay as long as there is room
	one := a.ID
	r.items.Store(newsRSS("three", 1, "Third."))
	r.k.News.Refresh(true)
	if f = r.k.News.feeds()[0]; f.Error != "" || f.Count != 3 || r.k.News.all(1, "")[0].Title != "Story three" {
		t.Errorf("%+v", f)
	}
	var many strings.Builder
	for i := 0; i < newsEach+10; i++ {
		many.WriteString(newsRSS(fmt.Sprintf("n%d", i), 0, "New."))
	}
	r.items.Store(many.String())
	kept, _ := json.Marshal([]map[string]string{{"id": one}})
	_ = r.k.KV.Put("news", "kept", kept)
	two := newsID.FindString(newsHash("two"))
	_ = newsWrite(r.k.News.dir("a", two+".json"), newsArticle{ID: two})
	r.k.News.Refresh(true)
	if n := len(r.k.News.all(0, "")); n != newsEach {
		t.Errorf("%d articles kept", n)
	}
	if a, err := r.k.News.Article(one); err != nil || a.Words < 400 {
		t.Errorf("the kept one is gone: %v", err)
	}
	if _, err := os.Stat(r.k.News.dir("a", two+".json")); err == nil {
		t.Error("a forgotten article stays on the Kindle")
	}
	// renamed, as the site sends it, and no longer followed
	off := false
	if c := r.ask(t, "POST", "/api/news/feed", newsAsk{ID: f.ID, Name: " Paper ", Whole: &off}, &f); c != 200 || f.Name != "Paper" || f.Whole {
		t.Errorf("%d %+v", c, f)
	}
	if c := r.ask(t, "POST", "/api/news/remove", newsAsk{ID: f.ID}, nil); c != 200 || len(r.k.News.feeds()) != 0 || len(r.k.News.all(0, "")) != 0 {
		t.Errorf("%d", c)
	}
	if _, err := r.k.News.Article(one); err != nil {
		t.Error("the kept one went with its site")
	}
	for path, in := range map[string]newsAsk{"/api/news/remove": {ID: "x"}, "/api/news/feed": {ID: "x"}, "/api/news/refresh": {}} {
		if c := r.ask(t, "POST", path, in, nil); c < 400 {
			t.Errorf("%s: %d", path, c)
		}
	}
	if c := r.ask(t, "GET", "/api/news/article?id=../../config", nil, nil); c != 404 {
		t.Errorf("a path as an id: %d", c)
	}
}

// Asked for while another runs (a new site's articles being fetched): it waits
// its turn instead of being lost; asked twice, it runs once more, not twice.
func TestNewsRefreshWaits(t *testing.T) {
	r := newNewsRig(t)
	r.items.Store(newsRSS("one", 5, "First.") + newsRSS("two", 4, "Second."))
	var f newsFeed
	if code := r.ask(t, "POST", "/api/news/add", map[string]any{"url": r.srv.URL + "/"}, &f); code != 200 {
		t.Fatalf("add: %d", code)
	}
	n := r.k.News
	for i := 0; i < 200 && !n.run.TryLock(); i++ {
		time.Sleep(20 * time.Millisecond)
		if i == 199 {
			t.Fatal("the fetching ahead never ended")
		}
	}
	// (held here, as while it fetches)
	n.change(f.ID, func(f *newsFeed) { f.Updated = 1 })
	n.Refresh(false)
	if n.feeds()[0].Updated != 1 {
		t.Fatal("the clock's own refresh ran beside another")
	}
	done := make(chan bool, 2)
	go func() { n.Refresh(true); done <- true }()
	for i := 0; i < 100 && !n.next.Load(); i++ {
		time.Sleep(5 * time.Millisecond)
	}
	n.Refresh(true) // a second tap: one is waiting already
	n.ahead()       // makes room for it
	n.run.Unlock()
	select {
	case <-done:
	case <-time.After(20 * time.Second):
		t.Fatal("the refresh that waited never ran")
	}
	if n.feeds()[0].Updated == 1 || n.next.Load() {
		t.Fatal("asked for while another ran, it was lost")
	}
}

// "Read without Wi-Fi" off: the headlines come, no article is asked for before it
// is opened. (Its switch was read under a name nobody writes, and did nothing.)
func TestNewsAheadIsASwitch(t *testing.T) {
	for _, on := range []bool{false, true} {
		r := newNewsRig(t)
		r.items.Store(newsRSS("one", 5, "First.") + newsRSS("two", 4, "Second."))
		if err := r.k.Settings.Merge(map[string]any{"news": map[string]any{"ahead": on}}); err != nil {
			t.Fatal(err)
		}
		if code := r.ask(t, "POST", "/api/news/add", map[string]any{"url": r.srv.URL + "/"}, nil); code != 200 {
			t.Fatalf("add: %d", code)
		}
		r.k.News.Refresh(true)
		r.k.News.run.Lock() // (what runs behind has ended)
		here := 0
		for _, x := range r.k.News.all(0, "") {
			if x.Here {
				here++
			}
		}
		r.k.News.run.Unlock()
		if want := map[bool]int{true: 2}[on]; here != want || int(r.asked.Load()) != want {
			t.Errorf("on %v: %d articles are here, %d pages were asked", on, here, r.asked.Load())
		}
	}
}

func newsHash(guid string) string {
	it, _ := newsFinish(newsItem{Title: "x"}, guid)
	return it.ID
}
