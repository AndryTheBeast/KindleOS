package main

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/AndryTheBeast/KindleOS/kernel/bookread"
)

// webTo is the Browser's kernel half over a made-up site.
func webTo(t *testing.T, site http.Handler) (*Web, *httptest.Server) {
	t.Helper()
	srv := httptest.NewServer(site)
	t.Cleanup(srv.Close)
	w := NewWeb(&Kernel{})
	w.client = &http.Client{Timeout: 5 * time.Second, Transport: safeTransport(true)}
	w.Clear()
	return w, srv
}

func webGet(t *testing.T, w *Web, addr string, reader bool) *bookread.WebPage {
	t.Helper()
	u, err := webURL(addr)
	if err != nil {
		t.Fatal(err)
	}
	p, err := w.open(u, reader, false)
	if err != nil {
		t.Fatal(err)
	}
	return p
}

func page(html string) http.HandlerFunc {
	return func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		_, _ = io.WriteString(w, html)
	}
}

func TestWebPage(t *testing.T) {
	long := strings.Repeat("<p>The harbour was quiet, and the old captain counted the steps to the bridge and back again.</p>", 12)
	w, srv := webTo(t, page(`<!doctype html><html><head><title>The &amp; Harbour</title><style>p{color:red}</style><script>alert(1)</script></head><body onload="x()">
<a class="skip-link" href="#main">Skip to content</a>
<header><nav><ul><li><a href="/a">News</a></li><li><a href="/b">Sport</a></li><li><a href="/c">Weather</a></li><li><a href="/d">Boats</a></li></ul></nav></header>
<div class="cookie-banner">We value your privacy <button>Accept</button></div>
<main><article><h1 id="top">Harbour <em>news</em></h1>`+long+`<p>See <a href="other.html?x=1&y=2#z">the other page</a>, <a href="#top">the top</a>, <a href="javascript:alert(1)">this</a> and <a href="mailto:a@b.c">that</a>.</p>
<a href="/card"><h2>A card</h2><p>All of it is the link</p></a>
<img src="data:image/gif;base64,AAAA" data-src="/pic.jpg" width="640" height="480" alt="A boat"><noscript><img src="/pic.jpg"></noscript><img src="/dot.gif" width=1 height=1>
<table><tr><th>Boat</th><th>In</th></tr><tr><td>Aurora</td><td>6:10</td></tr></table></article></main>
<table border="0"><tr><td>1.</td><td><a href="/s">A story</a></td></tr></table>
<iframe src="https://ads.example"></iframe><button onclick="x()">Load more</button></body></html>`))
	p := webGet(t, w, srv.URL+"/dir/index.html", false)
	h := p.Pieces[0]
	for _, want := range []string{
		`<div class="fold"><p class="ft">Menu · 4 links</p><div class="fb"><ul><li><a class="ln" data-u="0">News</a></li>`,
		`<h1><a id="b-top"></a>Harbour <i>news</i></h1>`, `<a class="ln" data-u="4">the other page</a>`, `<a class="ln" data-i="top">the top</a>`, `, this and that.`,
		`<h2><a class="ln" data-u="5">A card</a></h2><p><a class="ln" data-u="5">All of it is the link</a></p>`,
		`<img data-f="0" data-w="640" data-h="480" alt="A boat">`, `<table><tr><th>Boat</th><th>In</th></tr><tr><td>Aurora</td><td>6:10</td></tr></table>`,
		`<p>1. <a class="ln" data-u="6">A story</a> </p>`,
	} {
		if !strings.Contains(h, want) {
			t.Errorf("no %s", want)
		}
	}
	for _, bad := range []string{"script", "onload", "Skip to", "privacy", "Load more", "iframe", "javascript", "mailto", "red"} {
		if strings.Contains(h, bad) {
			t.Errorf("%q is still there", bad)
		}
	}
	if p.Title != "The & Harbour" || !p.Article || p.Links[4] != srv.URL+"/dir/other.html?x=1&y=2#z" || len(p.Pics) != 1 || p.Pics[0] != srv.URL+"/pic.jpg" {
		t.Errorf("%q %v %v %v", p.Title, p.Article, p.Links, p.Pics)
	}
	if t.Failed() {
		t.Log(h)
	}
	r := webGet(t, w, srv.URL+"/dir/index.html", true)
	if h := r.Pieces[0]; !r.Reader || strings.Contains(h, "News</a>") || strings.Contains(h, "A story") || !strings.Contains(h, "A card") {
		t.Error("the article alone:", h)
	}
}

func TestWebTidy(t *testing.T) {
	w, srv := webTo(t, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html")
		_, _ = w.Write([]byte(`<body><div id="top"><a href="/"><svg></svg></a></div><p>One</p>
<ul><li><a href="/bell" aria-label="Notifications"><svg></svg></a></li><li><a href="/x"><svg></svg></a></li><li><ul><li> </li></ul></li><li>Two</li></ul><ul><li></li></ul></body>`))
	}))
	p := webGet(t, w, srv.URL+"/", false)
	want := `<p><a id="b-top"></a>One</p><ul><li><a class="ln" data-u="0">Notifications</a></li><li>Two</li></ul>`
	if p.Pieces[0] != want {
		t.Errorf("got  %s\nwant %s", p.Pieces[0], want)
	}
}

func TestWebForms(t *testing.T) {
	var got url.Values
	var how, kind string
	mux := http.NewServeMux()
	mux.HandleFunc("/", page(`<form action="/find"><label>Find <input name="q" placeholder="Words"></label><input type="hidden" name="h" value="7"><button>Go</button></form>
<form action="/in" method="POST" enctype="multipart/form-data"><input name="who" value="Ada"><input type="password" name="pw"><textarea name="t">
Two
lines</textarea><select name="s"><option value="1">One</option><option selected>Two</option></select><input type="checkbox" name="c" checked> Keep me<input type="radio" name="r" value="a"><input type="file" name="f"><input type="submit" value="Sign in"><input name="no" disabled></form><input name="lost">`))
	rec := func(w http.ResponseWriter, r *http.Request) {
		_ = r.ParseMultipartForm(1 << 20)
		got, how, kind = r.Form, r.Method, r.Header.Get("Content-Type")
		http.SetCookie(w, &http.Cookie{Name: "seen", Value: "yes", Path: "/"})
		http.Redirect(w, r, "/done", http.StatusSeeOther)
	}
	mux.HandleFunc("/find", rec)
	mux.HandleFunc("/in", rec)
	mux.HandleFunc("/done", func(w http.ResponseWriter, r *http.Request) {
		c, _ := r.Cookie("seen")
		page(fmt.Sprintf("<title>Done</title><p>Cookie: %v</p>", c != nil && c.Value == "yes"))(w, r)
	})
	w, srv := webTo(t, mux)
	p := webGet(t, w, srv.URL, false)
	b, _ := json.Marshal(p.Fields)
	want := `[{"form":0,"kind":"text","name":"q","value":"","hint":"Words"},{"form":0,"kind":"hidden","name":"h","value":"7"},{"form":0,"kind":"button","name":"","value":"","hint":"Go"},` +
		`{"form":1,"kind":"text","name":"who","value":"Ada"},{"form":1,"kind":"password","name":"pw","value":""},{"form":1,"kind":"area","name":"t","value":"Two\nlines"},` +
		`{"form":1,"kind":"select","name":"s","value":"Two","options":[{"value":"1","text":"One"},{"value":"Two","text":"Two"}]},{"form":1,"kind":"check","name":"c","value":"on","on":true},` +
		`{"form":1,"kind":"radio","name":"r","value":"a"},{"form":1,"kind":"button","name":"","value":"Sign in","hint":"Sign in"}]`
	if string(b) != want {
		t.Errorf("fields\n%s\n%s", b, want)
	}
	if len(p.Forms) != 2 || p.Forms[0].Method != "get" || p.Forms[1].Method != "post" || p.Forms[1].Action != srv.URL+"/in" || strings.Count(p.Pieces[0], `class="wf"`) != 9 {
		t.Errorf("%+v %s", p.Forms, p.Pieces[0])
	}
	for i, f := range p.Forms {
		u, _ := webURL(f.Action)
		d, err := w.send(u, f.Method, f.Enc, [][2]string{{"q", "a b&c"}, {"q", "2"}})
		if err != nil || d.Title != "Done" || !strings.Contains(d.Pieces[0], "Cookie: true") || got["q"][0] != "a b&c" || len(got["q"]) != 2 {
			t.Errorf("form %d: %v %+v %v", i, err, d, got)
		}
		if i == 0 && how != "GET" || i == 1 && (how != "POST" || !strings.HasPrefix(kind, "multipart/")) {
			t.Error(i, how, kind)
		}
	}
	w.Clear()
	if d := webGet(t, w, srv.URL+"/done", false); !strings.Contains(d.Pieces[0], "Cookie: false") {
		t.Error("the cookies are still there")
	}
}

// A page is somebody else's: nothing in it runs, leads into the Kindle, or
// brings it down.
func TestWebHostile(t *testing.T) {
	loop := 0
	mux := http.NewServeMux()
	mux.HandleFunc("/deep", page(strings.Repeat("<div><a href=/x><table><tr><td>", 3000)+"end"))
	mux.HandleFunc("/quote", page(`<p><a href='/x"><script>alert(1)</script>'>"q"</a><img src='/p"onerror="x' alt='"><b>'><a href="#a&quot;b">h</a></p><p id='"><script>'>x</p>`))
	mux.HandleFunc("/many", page(strings.Repeat("<p>word <a href=/1>one</a></p>", 60000)))
	mux.HandleFunc("/round", func(w http.ResponseWriter, r *http.Request) {
		loop++
		page(fmt.Sprintf(`<meta http-equiv="refresh" content="0;url=/round?%d"><p>round</p>`, loop))(w, r)
	})
	mux.HandleFunc("/home", func(w http.ResponseWriter, r *http.Request) { http.Redirect(w, r, "file:///etc/passwd", 302) })
	mux.HandleFunc("/bin", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/zip")
		w.Header().Set("Content-Disposition", `attachment; filename="../../x.zip"`)
		_, _ = w.Write(make([]byte, 9))
	})
	mux.HandleFunc("/gone", func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(404)
		_, _ = io.WriteString(w, "<p>No such page</p>")
	})
	mux.HandleFunc("/text", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/plain")
		_, _ = io.WriteString(w, "<b>not bold</b>\n"+strings.Repeat("a line of text\n", 8000))
	})
	w, srv := webTo(t, mux)
	tag := regexp.MustCompile(`^(<(/?(p|a|b|i|h[1-6]|ul|li|table|tr|td|div|br|pre)|a class="ln" data-(u|i)="[^"<>]*"|a id="b-[^"<>]*"|img data-f="\d+" data-w="\d+" data-h="\d+" alt="[^"<>]*"|div class="f(old|b)"|p class="ft")>|[^<>])*$`)
	for _, at := range []string{"/deep", "/quote", "/round"} {
		from := time.Now()
		p := webGet(t, w, srv.URL+at, false)
		if d := time.Since(from); d > 5*time.Second { // under 0.2 s on a PC with nothing else to do; the Kindle needs some twenty times as long
			t.Errorf("%s took %v", at, d)
		}
		if at == "/deep" && !strings.Contains(strings.Join(p.Pieces, ""), "end") {
			t.Error("the deep page lost its text")
		}
		for _, h := range p.Pieces {
			if !tag.MatchString(h) {
				t.Errorf("%s: %s", at, h[:min(len(h), 600)])
			}
		}
	}
	if loop > 4 {
		t.Errorf("went round %d times", loop)
	}
	from := time.Now()
	defer func() { t.Log("the long page and all after it:", time.Since(from)) }()
	if p := webGet(t, w, srv.URL+"/many", false); len(p.Pieces) < 20 || len(p.Pieces) > bookread.WebMaxParts || len(p.Links) != 1 {
		t.Error("the long page:", len(p.Pieces), "parts", len(p.Links), "links")
	}
	if p := webGet(t, w, srv.URL+"/bin", false); p.File == nil || strings.ContainsAny(p.File.Name, `/\`) || p.File.Book {
		t.Errorf("the file: %+v", p.File)
	}
	if p := webGet(t, w, srv.URL+"/gone", false); p.Status != 404 || !strings.Contains(p.Pieces[0], "No such page") {
		t.Errorf("%+v", p)
	}
	if p := webGet(t, w, srv.URL+"/text", false); len(p.Pieces) != 3 || !strings.HasPrefix(p.Pieces[0], "<pre>&lt;b&gt;not bold") {
		t.Error("the text:", len(p.Pieces), p.Pieces[0][:60])
	}
	u, _ := webURL(srv.URL + "/home")
	if p, err := w.open(u, false, false); err == nil {
		t.Error("followed to a file:", p.URL)
	}
	for _, bad := range []string{"", "file:///etc/passwd", "ftp://a.b/", "javascript:alert(1)", "https://", "//a.b", "about:blank"} {
		if _, err := webURL(bad); err == nil {
			t.Errorf("%q is a web address", bad)
		}
	}
	// the real one doesn't reach this machine
	w.client = &http.Client{Timeout: 5 * time.Second, Transport: safeTransport(false)}
	if _, err := w.open(mustURL(srv.URL+"/deep"), false, true); err != errWebHere {
		t.Error("reached the Kindle itself:", err)
	}
}

func mustURL(s string) *url.URL { u, _ := url.Parse(s); return u }

func TestWebSearch(t *testing.T) {
	answer := `<div class="result results_links result--ad"><a class="result__a" href="https://ad.example/">Buy</a></div>
<div class="result results_links web-result"><h2><a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fwww.example.org%2Fa%3Fb%3D1&amp;rut=1">E-<b>Ink</b> paper</a></h2><a class="result__snippet" href="x">What it <b>is</b></a></div>
<div class="result"><a class="result__a" href="//duckduckgo.com/l/?uddg=javascript%3Aalert(1)">Bad</a></div>`
	w, srv := webTo(t, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { page(answer)(w, r) }))
	w.search = srv.URL + "/html/"
	got, err := w.find("e-ink & paper")
	if err != nil || len(got) != 1 || got[0] != (webHit{"E-Ink paper", "https://www.example.org/a?b=1", "example.org", "What it is"}) {
		t.Errorf("%v %+v", err, got)
	}
	answer = `<div class="anomaly-modal">Select all ducks</div>`
	if _, err := w.find("x"); err == nil || !strings.Contains(err.Error(), "person") {
		t.Error("the check for people:", err)
	}
	answer = `<p>No results.</p>`
	if got, err := w.find("x"); err != nil || got == nil || len(got) != 0 {
		t.Error(got, err)
	}
}
