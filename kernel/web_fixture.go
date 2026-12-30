package main

import (
	"fmt"
	"html"
	"net/http"
	"sort"
	"strings"
	"time"

	"github.com/AndryTheBeast/KindleOS/kernel/bookread"
)

// The Browser's made-up web in the self-test (ui/js/selftest/47-web.js): a
// search page as DuckDuckGo's, and a small site with one of everything.

func (f *fixtures) site(w http.ResponseWriter, r *http.Request) {
	p := strings.TrimPrefix(r.URL.Path, "/site")
	_ = r.ParseMultipartForm(1 << 20)
	f.note("site", map[string]any{"path": p, "method": r.Method, "query": r.URL.RawQuery})
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	para := func(n int, s string) string {
		var b strings.Builder
		for i := 1; i <= n; i++ {
			fmt.Fprintf(&b, "<p>%s %d. The harbour was quiet, and the old captain counted the steps to the bridge and back again.</p>", s, i)
		}
		return b.String()
	}
	out := func(title, body string) {
		_, _ = fmt.Fprintf(w, "<!DOCTYPE html><html><head><title>%s</title><script>document.title='no'</script></head><body>%s</body></html>", title, body)
	}
	switch p {
	case "/search":
		q := r.URL.Query().Get("q")
		switch {
		case q == "nothing":
			out("Search", "<p>No results.</p>")
		case q == "ducks":
			out("Search", `<div class="anomaly-modal">Select all ducks</div>`)
		default:
			hit := func(name, at, text string) string {
				return `<div class="result web-result"><a class="result__a" href="//duckduckgo.com/l/?uddg=` + strings.NewReplacer(":", "%3A", "/", "%2F").Replace(f.url+at) + `&amp;rut=1">` + name + `</a><a class="result__snippet" href="#">` + text + `</a></div>`
			}
			out("Search", hit("Harbour Gazette", "/site/", "News of the harbour, for "+html.EscapeString(q)+".")+hit("The long page", "/site/long", "In more than one part.")+
				hit("A program", "/site/program", "Only scripts.")+hit("Harbour maps", "/site/maps.zip", "A file.")+hit("Harbour notes", "/site/notes.txt", "Plain text.")+hit("Sign in", "/site/in", "A form.")+hit("Gone", "/site/gone", "Not there.")+hit("Shut", "/site/shut", "Lets nobody in."))
		}
	case "/":
		out("Harbour Gazette", `<nav><ul><li><a href="/site/story">Story</a></li><li><a href="/site/long">Long</a></li><li><a href="/site/in">Sign in</a></li><li><a href="/site/program">Program</a></li></ul></nav>
<h1>Harbour Gazette</h1><p>Read <a href="/site/story">the storm story</a>, or <a href="/site/story#end">its end</a>. Go <a href="#foot">down</a>.</p>
<img src="/site/pic.png" width="300" height="200" alt="The harbour"><p><img src="/site/pic.png?b" alt="No size given"></p>
<form action="/site/found"><input name="q" placeholder="Search the Gazette"><button>Search</button></form>
<table><tr><th>Boat</th><th>In</th></tr><tr><td>Aurora</td><td>6:10</td></tr></table>`+para(9, "News")+`<h2 id="foot">The foot</h2>`+para(6, "Last"))
	case "/story":
		out("The storm - Harbour Gazette", `<nav><a href="/site/">Home</a> <a href="/site/long">Long</a> <a href="/site/in">In</a> <a href="/site/x">X</a></nav><article><h1>The storm</h1>`+para(14, "Story")+`<h2 id="end">The end</h2>`+para(8, "End")+`</article><footer><a href="/a">A</a> <a href="/b">B</a> <a href="/c">C</a> <a href="/d">D</a></footer>`)
	case "/long":
		out("The long page", `<h1>The long page</h1>`+para(1200, "Line"))
	case "/news": // a front page that names its feed; the feed's three articles are news.go's three kinds
		_, _ = fmt.Fprint(w, `<!DOCTYPE html><html><head><title>Harbour News</title><link rel="alternate" type="application/rss+xml" href="/site/feed.xml"></head><body><p>The front page.</p></body></html>`)
	case "/feed.xml":
		if f.newsDown.Load() {
			w.WriteHeader(503)
			return
		}
		day := func(h int) string { return time.Now().Add(-time.Duration(h) * time.Hour).UTC().Format(time.RFC1123Z) }
		more := ""
		if f.newsMore.Load() {
			more = "<item><title>The lamp is lit again</title><guid>lamp</guid><pubDate>" + day(0) + "</pubDate><description>" + html.EscapeString(para(2, "Lamp")) + "</description></item>"
		}
		w.Header().Set("Content-Type", "application/rss+xml")
		_, _ = fmt.Fprint(w, `<?xml version="1.0"?><rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:dc="http://purl.org/dc/elements/1.1/"><channel><title>Harbour News</title><link>`+f.url+`/site/</link>`+more+
			`<item><title>The storm passes the harbour &amp; the boats are safe</title><link>`+f.url+`/site/story</link><guid>storm</guid><dc:creator>Ada Finch</dc:creator><pubDate>`+day(1)+`</pubDate><description>Only how it begins.</description></item>
<item><title>A year at the lighthouse</title><link>`+f.url+`/site/year</link><guid>year</guid><pubDate>`+day(30)+`</pubDate><content:encoded><![CDATA[<h2>Winter</h2>`+para(30, "Year")+`<p><a href="/site/story">The storm</a></p><img src="/site/pic.png" width="300" height="200" alt="The lighthouse"><script>alert(1)</script>]]></content:encoded></item>
<item><title>The bridge is closed on Friday</title><guid>bridge</guid><pubDate>`+day(400)+`</pubDate><description>From eight to noon.</description></item></channel></rss>`)
	case "/shut":
		w.WriteHeader(403)
	case "/program":
		out("A program", `<div id="app"></div>`)
	case "/in":
		out("Sign in", `<h1>Sign in</h1><form method="post" action="/site/found"><label>Name</label><input name="who" value="Ada" aria-label="Name"><label>Password</label><input type="password" name="pw" aria-label="Password"><select name="lang" aria-label="Language"><option value="en">English</option><option value="it">Italiano</option></select>
<p><input type="checkbox" name="keep" value="yes" aria-label="Keep me signed in"> Keep me signed in</p><p><input type="radio" name="day" value="sat" checked aria-label="Saturday"> Saturday <input type="radio" name="day" value="sun" aria-label="Sunday"> Sunday</p><textarea name="note" placeholder="A note"></textarea><input type="hidden" name="h" value="7"><input type="submit" name="go" value="Sign in"></form>`)
	case "/found":
		var l []string
		for k, v := range r.Form {
			l = append(l, k+"="+strings.Join(v, ","))
		}
		sort.Strings(l)
		out("Received", "<h1>Received</h1><p>"+r.Method+": "+html.EscapeString(strings.Join(l, "; "))+`</p><p><a href="/site/">Back to the Gazette</a></p>`)
	case "/pic.png":
		b, _ := bookread.Gray16PNG(selftestShot(1))
		w.Header().Set("Content-Type", "image/png")
		_, _ = w.Write(b)
	case "/maps.zip":
		w.Header().Set("Content-Type", "application/zip")
		_, _ = w.Write(make([]byte, 3000))
	case "/notes.txt":
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		_, _ = w.Write([]byte("Harbour notes\n<b>as written</b>\n"))
	default:
		w.WriteHeader(404)
		out("Not here", "<h1>Not here</h1><p>The Gazette has no such page.</p>")
	}
}
