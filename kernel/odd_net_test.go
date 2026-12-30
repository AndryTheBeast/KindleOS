package main

// Odd things with Wi-Fi and the outside (docs/BREAK-IT.md, 44 to 50): the
// connection that goes in the middle, a hotel's sign-in page instead of the
// answer, servers that answer rubbish, errors, nothing or far too much,
// addresses with mistakes in them and the Kindle's own, Refresh pressed again
// and again, and strangers on the same Wi-Fi. Every place of KindleOS that
// asks the outside is in one list (oddPlaces), and each goes through all of it.

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

const oddHotelPage = `<!DOCTYPE html><html><head><title>Hotel Sea View</title></head><body><h1>Welcome</h1><form action="/login"><p>Room number</p><input name="room"><button>Connect</button></form></body></html>`

// oddOutside stands for every server there is. It answers as mode says.
type oddOutside struct {
	*httptest.Server
	mode  atomic.Value // string
	sent  atomic.Int64 // bytes of a huge answer that were taken
	asked atomic.Int32
	now   atomic.Int32 // questions being answered
	most  atomic.Int32 // the most of them at once
	good  func(w http.ResponseWriter, r *http.Request)
}

func newOddOutside(t *testing.T) *oddOutside {
	o := &oddOutside{}
	o.mode.Store("hotel")
	o.Server = httptest.NewServer(http.HandlerFunc(o.answer))
	t.Cleanup(func() { o.CloseClientConnections(); o.Close() })
	return o
}

func (o *oddOutside) answer(w http.ResponseWriter, r *http.Request) {
	o.asked.Add(1)
	n := o.now.Add(1)
	defer o.now.Add(-1)
	for m := o.most.Load(); n > m && !o.most.CompareAndSwap(m, n); m = o.most.Load() {
	}
	html := func(s string) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		_, _ = io.WriteString(w, s)
	}
	switch mode := o.mode.Load().(string); mode {
	case "good", "slow":
		if mode == "slow" {
			time.Sleep(150 * time.Millisecond)
		}
		o.good(w, r)
	case "hotel":
		html(oddHotelPage)
	case "sent on to the hotel":
		if r.URL.Path == "/login" {
			html(oddHotelPage)
			return
		}
		http.Redirect(w, r, "/login?from=x", http.StatusFound)
	case "nothing":
	case "rubbish":
		w.Header().Set("Content-Type", "application/octet-stream")
		_, _ = io.WriteString(w, strings.Repeat("\x00\x13\xff\xfe{[<", 500))
	case "other JSON":
		w.Header().Set("Content-Type", "application/json")
		_, _ = io.WriteString(w, `{"hello":[1,2,{"x":null}]}`)
	case "404", "429", "500", "503":
		w.Header().Set("Content-Type", "text/plain")
		var c int
		_, _ = fmt.Sscan(mode, &c)
		w.WriteHeader(c)
		_, _ = io.WriteString(w, "no")
	case "cut":
		// the good answer, cut in its middle
		rec := httptest.NewRecorder()
		o.good(rec, r)
		b := rec.Body.Bytes()
		for k, v := range rec.Header() {
			w.Header()[k] = v
		}
		w.Header().Set("Content-Length", fmt.Sprint(len(b)))
		w.WriteHeader(rec.Code)
		_, _ = w.Write(b[:len(b)*2/3])
		if f, ok := w.(http.Flusher); ok {
			f.Flush()
		}
		if h, ok := w.(http.Hijacker); ok {
			if c, _, err := h.Hijack(); err == nil {
				_ = c.Close()
			}
		}
	case "huge":
		// a good beginning, then text without end (200 MB of it)
		rec := httptest.NewRecorder()
		o.good(rec, r)
		b := rec.Body.Bytes()
		for k, v := range rec.Header() {
			w.Header()[k] = v
		}
		_, _ = w.Write(b[:len(b)/2])
		if strings.Contains(rec.Header().Get("Content-Type"), "json") {
			_, _ = io.WriteString(w, `","x":"`)
		}
		block := []byte(strings.Repeat("aaaa aaaa aaaa aaaa ", 1<<16/20))
		for i := 0; i < 200<<20/len(block); i++ {
			n, err := w.Write(block)
			o.sent.Add(int64(n))
			if err != nil {
				return
			}
		}
	case "silent":
		select {
		case <-r.Context().Done():
		case <-time.After(5 * time.Second):
		}
	}
}

// oddWorld is a kernel whose every service is that server.
type oddWorld struct {
	k     *Kernel
	h     http.Handler
	o     *oddOutside
	base  string // Receive's page
	phone *http.Client
}

func newOddWorld(t *testing.T) *oddWorld {
	t.Helper()
	k, base, phone := dropRig(t)
	x := &oddWorld{k: k, o: newOddOutside(t), base: base, phone: phone}
	signIn(t, k, base, phone)
	k.ext = map[string]string{}
	for _, s := range []string{"meteo", "geocode", "rates", "ratesecb", "github", "gemini", "wikipedia", "wikifeed", "wiktionary"} {
		k.ext[s] = x.o.URL
	}
	k.Drop.client = &http.Client{Timeout: 5 * time.Second, Transport: safeTransport(true)}
	k.Web.client = &http.Client{Timeout: 5 * time.Second, Transport: safeTransport(true)}
	_ = k.Settings.Merge(map[string]any{"location": map[string]any{"lat": 38.0, "lon": 23.7, "name": "Home"},
		"store": map[string]any{"registry": x.o.URL + "/registry.json"}, "ha": map[string]any{"url": x.o.URL},
		"claude": map[string]any{"bridge": x.o.URL}, "news": map[string]any{"ahead": false},
		"backupPush": map[string]any{"target": "webdav", "url": x.o.URL + "/dav", "user": "u"}})
	for _, s := range []string{haSecret, "gemini", bridgeSecret} {
		_ = k.Secrets.Set(s, "0123456789")
	}
	x.o.good = func(w http.ResponseWriter, r *http.Request) {
		js := func(s string) {
			w.Header().Set("Content-Type", "application/json")
			_, _ = io.WriteString(w, s)
		}
		p := r.URL.Path
		switch {
		case r.Method == "PUT" || r.Method == "MKCOL":
			w.WriteHeader(201)
		case p == "/v1/forecast":
			js(`{"current":{"temperature_2m":12.5,"weather_code":3,"is_day":1},"hourly":{"time":["2026-12-24T10:00"],"temperature_2m":[12],"weather_code":[3]},"daily":{"time":["2026-12-24","2026-12-25"],"weather_code":[3,3],"temperature_2m_max":[14,15],"temperature_2m_min":[5,6],"sunrise":["2026-12-24T07:30","2026-12-25T07:30"],"sunset":["2026-12-24T17:10","2026-12-25T17:10"]}}`)
		case p == "/v1/search":
			js(`{"results":[{"name":"Lisbon","country":"Portugal","latitude":38.7,"longitude":-9.1,"timezone":"Europe/Lisbon"}]}`)
		case strings.HasPrefix(p, "/v6/latest"):
			js(`{"result":"success","time_last_update_unix":1766534400,"base_code":"EUR","rates":{"EUR":1,"USD":1.1,"GBP":0.9,"CHF":0.9,"JPY":160,"SEK":11,"NOK":11,"DKK":7,"PLN":4,"CZK":25,"HUF":400}}`)
		case p == "/registry.json":
			js(`{"version":1,"name":"R","apps":[{"id":"org.odd.app","name":"Odd","version":"2","download":"` + x.o.URL + `/app.zip"}],"categories":[]}`)
		case p == "/book.epub":
			w.Header().Set("Content-Type", "application/epub+zip")
			_, _ = w.Write(oddEpub(t, "Good", strings.Repeat("words ", 500)))
		case p == "/feed.xml":
			w.Header().Set("Content-Type", "application/rss+xml")
			_, _ = io.WriteString(w, `<?xml version="1.0"?><rss version="2.0"><channel><title>Feed</title>`+newsRSS("1", 1, "One")+newsRSS("2", 2, "Two")+`</channel></rss>`)
		case strings.HasPrefix(p, "/a/"):
			w.Header().Set("Content-Type", "text/html")
			_, _ = io.WriteString(w, `<html><body><article><h1>Its title</h1>`+strings.Repeat(newsPara, 25)+`<p>The very end.</p></article></body></html>`)
		case p == "/cal.ics":
			w.Header().Set("Content-Type", "text/calendar")
			_, _ = io.WriteString(w, ics("BEGIN:VEVENT\nUID:1\nSUMMARY:X\nDTSTART;VALUE=DATE:20260310\nEND:VEVENT\nBEGIN:VEVENT\nUID:2\nSUMMARY:Y\nDTSTART;VALUE=DATE:20260311\nEND:VEVENT"))
		case p == "/recipe":
			w.Header().Set("Content-Type", "text/html")
			_, _ = io.WriteString(w, `<html><head><script type="application/ld+json">{"@context":"https://schema.org","@type":"Recipe","name":"Soup","recipeIngredient":["water","salt"],"recipeInstructions":["Boil the water.","Add the salt."]}</script></head><body><h1>Soup</h1>`+strings.Repeat("<p>All about this soup.</p>", 50)+`</body></html>`)
		case strings.Contains(p, "streamGenerateContent"):
			w.Header().Set("Content-Type", "text/event-stream")
			for _, s := range []string{"One ", "two ", "three"} {
				_, _ = io.WriteString(w, `data: {"candidates":[{"content":{"parts":[{"text":"`+s+`"}]}}]}`+"\n\n")
			}
			_, _ = io.WriteString(w, `data: {"candidates":[{"content":{"parts":[{"text":"."}]},"finishReason":"STOP"}]}`+"\n\n")
		case strings.HasPrefix(p, "/api/rest_v1/page/definition/"):
			js(`{"en":[{"partOfSpeech":"Noun","language":"English","definitions":[{"definition":"A small house."}]}]}`)
		case p == "/api/states":
			js(`[{"entity_id":"light.x","state":"on","attributes":{"friendly_name":"Lamp"}}]`)
		case p == "/state":
			js(`{"online":true,"messages":[],"tasks":[]}`)
		default:
			w.WriteHeader(404)
		}
	}
	x.h = k.Routes()
	return x
}

func (x *oddWorld) ask(t *testing.T, method, path, body string) (int, string) {
	return askKernelHere(t, x.h, method, path, body)
}

func (x *oddWorld) receive(t *testing.T, addr string) (int, string) {
	code, out := dropPost(t, x.phone, x.base+"/drop/link", map[string]string{"url": addr}, true)
	b, _ := json.Marshal(out)
	return code, string(b)
}

// gemini asks a question and waits for the end of its answer.
func (x *oddWorld) gemini(t *testing.T) (int, string) {
	code, body := x.ask(t, "POST", "/api/ai/chat", `{"provider":"gemini","model":"m","messages":[{"role":"user","text":"Hello"}]}`)
	var j struct{ ID string }
	if code != 200 || json.Unmarshal([]byte(body), &j) != nil {
		return code, body
	}
	for i := 0; i < 400; i++ {
		_, body = x.ask(t, "GET", "/api/ai/jobs/"+j.ID, "")
		var s struct {
			Done        bool
			Text, Error string
		}
		_ = json.Unmarshal([]byte(body), &s)
		if s.Done && s.Error != "" {
			return 502, `{"error":` + mustJSON(s.Error) + `}`
		}
		if s.Done {
			return 200, body
		}
		time.Sleep(10 * time.Millisecond)
	}
	return 504, `{"error":"it never ends"}`
}

// oddPlace is one thing in KindleOS that asks the outside. fine: modes whose
// answer is right as it is (a browser shows the hotel's page: that is how one
// signs in).
type oddPlace struct {
	name string
	do   func(t *testing.T, x *oddWorld) (int, string)
	fine string
	max  int64  // MB of a huge answer it may take
	well string // in the right answer
}

var oddPlaces = []oddPlace{
	{"Weather", func(t *testing.T, x *oddWorld) (int, string) {
		return x.ask(t, "GET", "/api/weather?lat=1.5&lon=2.5&name=X", "")
	}, "", 8, `"temp":12.5`},
	{"Weather: a city", func(t *testing.T, x *oddWorld) (int, string) { return x.ask(t, "GET", "/api/geocode?q=Lisbon", "") }, "other JSON", 8, "Portugal"},
	{"Currency", func(t *testing.T, x *oddWorld) (int, string) { return x.ask(t, "GET", "/api/rates?fresh=1", "") }, "", 8, ""},
	{"Store: its list", func(t *testing.T, x *oddWorld) (int, string) {
		return x.ask(t, "GET", "/api/store/catalog?refresh=1", "")
	}, "", 8, ""},
	{"Dictionary: Wiktionary", func(t *testing.T, x *oddWorld) (int, string) {
		return x.ask(t, "GET", "/api/dict/online?q=cottage", "")
	}, "404", 8, ""},
	{"Wikipedia: search", func(t *testing.T, x *oddWorld) (int, string) {
		return x.ask(t, "GET", "/api/wiki/search?q=harbour&lang=en", "")
	}, "", 16, ""},
	{"Wikipedia: an article", func(t *testing.T, x *oddWorld) (int, string) {
		return x.ask(t, "GET", "/api/wiki/article?title=Harbour&lang=en", "")
	}, "", 16, ""},
	{"Wikipedia: random", func(t *testing.T, x *oddWorld) (int, string) { return x.ask(t, "GET", "/api/wiki/random?lang=en", "") }, "", 16, ""},
	{"News: follow a site", func(t *testing.T, x *oddWorld) (int, string) {
		return x.ask(t, "POST", "/api/news/add", `{"url":"`+x.o.URL+`/feed.xml"}`)
	}, "", 16, ""},
	{"Calendar: subscribe", func(t *testing.T, x *oddWorld) (int, string) {
		return x.ask(t, "POST", "/api/calendar/feeds", `{"url":"`+x.o.URL+`/cal.ics"}`)
	}, "", 16, ""},
	{"Cooking: from a link", func(t *testing.T, x *oddWorld) (int, string) {
		return x.ask(t, "POST", "/api/cook/fetch", `{"url":"`+x.o.URL+`/recipe"}`)
	}, "", 16, ""},
	{"Receive: a link to an article", func(t *testing.T, x *oddWorld) (int, string) { return x.receive(t, x.o.URL+"/a/1") }, "", 16, ""},
	{"Receive: a link to a book", func(t *testing.T, x *oddWorld) (int, string) { return x.receive(t, x.o.URL+"/book.epub") }, "", 210, ""},
	{"Gemini", func(t *testing.T, x *oddWorld) (int, string) { return x.gemini(t) }, "", 16, ""},
	{"Home Assistant", func(t *testing.T, x *oddWorld) (int, string) {
		return x.ask(t, "GET", "/api/ha/states?ids=light.x", "")
	}, "", 16, ""},
	{"The backup copied to a server", func(t *testing.T, x *oddWorld) (int, string) {
		if len(x.k.listBackups()) == 0 {
			if _, err := x.k.writeBackup("manual"); err != nil {
				t.Fatal(err)
			}
		}
		return x.ask(t, "POST", "/api/backups/push", "{}")
	}, "other JSON nothing rubbish cut", 8, ""}, // (a server may say anything after it took the file)
	{"Browser: a page", func(t *testing.T, x *oddWorld) (int, string) {
		return x.ask(t, "GET", "/api/web?url="+url.QueryEscape(x.o.URL+"/a/1"), "")
	}, "hotel, sent on to the hotel, nothing, rubbish, other JSON, 404, 429, 500, cut", 16, ""},
	{"Claude’s bridge", func(t *testing.T, x *oddWorld) (int, string) { return x.ask(t, "GET", "/api/claude/b/state", "") }, "other JSON, nothing", 8, ""},
}

var oddNetRaw = regexp.MustCompile(`(?i)dial tcp|context deadline|Client\.Timeout|connectex|wsarecv|\bEOF\b|(Get|Post) "http|looking for beginning|malformed`)

func (x *oddWorld) kept() map[string]string {
	m := oddTree(filepath.Join(x.k.Root, "data"))
	for f := range m {
		if strings.HasPrefix(f, "gemini/") { // how often it was asked today
			delete(m, f)
		}
	}
	for f, s := range oddTree(filepath.Join(x.k.Root, "devroot")) {
		m["documents: "+f] = s
	}
	for f, s := range oddTree(filepath.Join(x.k.Root, "apps")) {
		m["apps: "+f] = s
	}
	return m
}

// oddJudge says what is wrong with the answer to a page when the outside
// gave none: "" for a message a person can read.
func oddJudge(code int, body string) string {
	var b struct {
		OK    *bool
		Error string
	}
	if code == 200 && json.Unmarshal([]byte(body), &b) == nil && b.OK != nil && !*b.OK && b.Error != "" {
		code = 502 // (said inside the answer)
	}
	if code < 400 {
		return fmt.Sprintf("taken for an answer: %d %.140s", code, body)
	}
	if m := oddMessage(body); m != "" {
		return m
	}
	if oddNetRaw.MatchString(body) {
		return "not a message for a person: " + body
	}
	return ""
}

// 44, 45, 46: every place, and every answer that is none: a message a person
// can read, and nothing of it kept or taken for data.
func TestOddAnswers(t *testing.T) {
	for part := 0; part < 3; part++ {
		t.Run(fmt.Sprint("part ", part+1), func(t *testing.T) { oddAnswers(t, oddPlaces[part*len(oddPlaces)/3:(part+1)*len(oddPlaces)/3]) })
	}
}

func oddAnswers(t *testing.T, places []oddPlace) {
	t.Parallel()
	x := newOddWorld(t)
	for _, p := range places {
		for _, mode := range []string{"hotel", "sent on to the hotel", "nothing", "rubbish", "404", "429", "500", "cut", "other JSON"} {
			if strings.Contains(p.fine, mode) && (mode != "hotel" || strings.HasPrefix(p.fine, "hotel")) {
				continue
			}
			if mode == "cut" && strings.HasPrefix(p.name, "Wikipedia") {
				continue // (this world has no good Wikipedia to cut: TestOddCutWikipedia)
			}
			x.o.mode.Store(mode)
			before := x.kept()
			code, body := p.do(t, x)
			if d := oddDiff(before, x.kept()); d != "" {
				t.Errorf("%s, %s: answered %d %.100s; it kept: %.200s", p.name, mode, code, body, d)
				for f := range x.kept() { // and clear it away for the next one
					if _, had := before[f]; !had {
						if rel, ok := strings.CutPrefix(f, "documents: "); ok {
							_ = os.Remove(filepath.Join(x.k.Root, "devroot", filepath.FromSlash(rel)))
						}
					}
				}
				x.forget()
			} else if m := oddJudge(code, body); m != "" {
				t.Errorf("%s, %s: %.260s", p.name, mode, m)
			}
		}
		// and then the right answer comes (Try again)
		x.o.mode.Store("good")
		if strings.HasPrefix(p.name, "Wikipedia") {
			continue
		}
		if code, body := p.do(t, x); code != 200 {
			t.Errorf("%s, once the server is well again: %d %.200s", p.name, code, body)
		} else if p.well != "" && !strings.Contains(body, p.well) {
			t.Errorf("%s, once the server is well again: still %.200s", p.name, body)
		}
		x.forget()
	}
}

// forget takes away what was followed and fetched.
func (x *oddWorld) forget() {
	for _, f := range x.k.News.feeds() {
		_ = x.k.News.Remove(f.ID)
	}
	for _, f := range x.k.Feeds.list() {
		_ = x.k.Feeds.Remove(f.ID)
	}
	_ = x.k.KV.Delete("cook", "recipes")
	_ = os.Remove(x.k.ratesFile())
}

// 45, 46: the Browser shows a sign-in page, an error or half a page, as any
// browser does. Opened again when the connection is well, it is the page.
func TestOddBrowserRemembers(t *testing.T) {
	x := newOddWorld(t)
	for i, mode := range []string{"hotel", "nothing", "500", "503", "cut"} {
		at := "/api/web?url=" + url.QueryEscape(fmt.Sprintf("%s/a/%d", x.o.URL, i))
		x.o.mode.Store(mode)
		_, _ = x.ask(t, "GET", at, "")
		x.o.mode.Store("good")
		if code, body := x.ask(t, "GET", at, ""); code != 200 || !strings.Contains(body, "The very end.") {
			t.Errorf("after %q the same address gives, with the server well again: %d %.160s", mode, code, body)
		}
	}
}

// 46: 200 MB instead of an answer: it stops reading long before the Kindle's
// memory is full.
func TestOddHugeAnswers(t *testing.T) {
	x := newOddWorld(t)
	x.o.mode.Store("huge")
	for _, p := range oddPlaces {
		if p.max > 100 || strings.HasPrefix(p.name, "Wikipedia") || p.name == "The backup copied to a server" {
			continue // (a book goes to the disk, not into memory: TestOddReceive)
		}
		x.o.sent.Store(0)
		start := time.Now()
		code, body := p.do(t, x)
		// what is under way in the two sockets is not in the Kindle's memory
		if mb := x.o.sent.Load() >> 20; mb > p.max+8 {
			t.Errorf("%s: it read %d MB of an answer without end (%d %.80s)", p.name, mb, code, body)
		}
		if d := time.Since(start); d > 6*time.Second {
			t.Errorf("%s: it took %v", p.name, d)
		}
	}
}

// 46: a server that takes the question and never answers. With the waits cut
// short here, every place says so; how long each really waits is below.
func TestOddSilentServers(t *testing.T) {
	x := newOddWorld(t)
	x.o.mode.Store("silent")
	short := func(c *http.Client) { c.Timeout = 250 * time.Millisecond }
	short(x.k.Drop.client)
	short(x.k.Web.client)
	short(x.k.Feeds.client)
	short(x.k.Weather.client)
	short(x.k.Store.client)
	short(x.k.HA.client)
	short(x.k.Pusher.client)
	short(x.k.AI.http)
	was := bridgeClient.Timeout
	short(bridgeClient)
	defer func() { bridgeClient.Timeout = was }()
	for _, p := range oddPlaces {
		before := x.kept()
		start := time.Now()
		code, body := p.do(t, x)
		if d := time.Since(start); d > 8*time.Second { // (some ask twice, in other ways)
			t.Errorf("%s: %v", p.name, d)
		}
		if m := oddJudge(code, body); m != "" {
			t.Errorf("%s: %.260s", p.name, m)
		}
		if d := oddDiff(before, x.kept()); d != "" {
			t.Errorf("%s: it kept %s", p.name, d)
		}
	}
}

// 46: how long each place waits for a server that says nothing: a minute at
// most (the bridge holds a question for 60 s on purpose: some more for it).
func TestOddWaitsAMinute(t *testing.T) {
	k := newTestKernel(t)
	head := func(c *http.Client) time.Duration {
		d := c.Timeout
		if tr, ok := c.Transport.(*http.Transport); ok && tr.ResponseHeaderTimeout > 0 && (d == 0 || tr.ResponseHeaderTimeout < d) {
			d = tr.ResponseHeaderTimeout
		}
		return d
	}
	for _, x := range []struct {
		name string
		c    *http.Client
		most time.Duration
	}{
		{"Receive, Wikipedia, Currency, Wiktionary, Cooking", k.Drop.client, time.Minute}, {"Browser, News", k.Web.client, time.Minute}, {"Calendar", k.Feeds.client, time.Minute},
		{"Weather", k.Weather.client, time.Minute}, {"Store", k.Store.client, time.Minute}, {"Home Assistant", k.HA.client, time.Minute},
		{"Gemini", k.AI.http, 2 * time.Minute}, {"the backup’s copy", k.Pusher.client, 90 * time.Second}, {"Claude’s bridge", bridgeClient, 75 * time.Second},
		{"packs", packClient(), time.Minute}, {"the folder on the computer", k.Folder.client, 80 * time.Second},
	} {
		if d := head(x.c); d == 0 || d > x.most {
			t.Errorf("%s: a server that says nothing is waited for %v", x.name, d)
		}
	}
}

// 44: Wi-Fi goes while something comes that would be kept: no half of it is,
// and what was there stays.
func TestOddHalfKept(t *testing.T) {
	x := newOddWorld(t)
	k := x.k
	// an article of the news, from its own page
	x.o.mode.Store("good")
	if code, body := x.ask(t, "POST", "/api/news/add", `{"url":"`+x.o.URL+`/feed.xml"}`); code != 200 {
		t.Fatalf("%d %s", code, body)
	}
	k.News.run.Lock() // (what it fetches ahead is over)
	k.News.run.Unlock()
	items := k.News.all(0, "")
	if len(items) != 2 {
		t.Fatalf("%d articles", len(items))
	}
	k.News.change(items[0].Feed, func(f *newsFeed) { f.Whole = true })
	x.o.mode.Store("cut")
	_, _ = x.ask(t, "GET", "/api/news/article?id="+items[0].ID, "")
	x.o.mode.Store("good")
	if _, body := x.ask(t, "GET", "/api/news/article?id="+items[0].ID, ""); !strings.Contains(body, "The very end.") {
		t.Errorf("News: the half of an article that came is kept for the whole of it")
	}
	// the list of a site that was followed, and a calendar's days
	old := len(k.News.items(items[0].Feed))
	if code, body := x.ask(t, "POST", "/api/calendar/feeds", `{"url":"`+x.o.URL+`/cal.ics"}`); code != 200 {
		t.Fatalf("%d %s", code, body)
	}
	cal, _ := k.KV.Get("calendar", "feedEvents")
	x.o.mode.Store("cut")
	k.News.Refresh(true)
	k.Feeds.Refresh(true)
	if n := len(k.News.items(items[0].Feed)); n != old {
		t.Errorf("News: %d articles of %d are left after half a list came", n, old)
	}
	if now, _ := k.KV.Get("calendar", "feedEvents"); string(now) != string(cal) {
		t.Errorf("Calendar: after half a calendar came: %.200s", now)
	}
	if l := k.Feeds.list(); len(l) != 1 || l[0].Error == "" {
		t.Errorf("Calendar: nothing is said of the half: %+v", l)
	} else if oddNetRaw.MatchString(l[0].Error) || oddRaw.MatchString(l[0].Error) {
		t.Errorf("Calendar: not a message for a person: %s", l[0].Error)
	}
	// an app's update: the old one stays, whole
	oddWrite(t, filepath.Join(k.Root, "apps", "org.odd.app", "manifest.json"), `{"id":"org.odd.app","name":"Odd","version":"1"}`)
	oddWrite(t, filepath.Join(k.Root, "apps", "org.odd.app", "index.html"), "one")
	apps := oddTree(filepath.Join(k.Root, "apps"))
	x.o.mode.Store("good")
	if _, err := k.Store.Catalog(true); err != nil {
		t.Fatal(err)
	}
	app := x.o.good
	x.o.good = func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/app.zip" {
			w.Header().Set("Content-Type", "application/zip")
			_, _ = w.Write(oddZip(t, map[string]string{"manifest.json": `{"id":"org.odd.app","name":"Odd","version":"2"}`, "index.html": strings.Repeat("two ", 2000)}))
			return
		}
		app(w, r)
	}
	for _, mode := range []string{"cut", "hotel", "500", "nothing", "rubbish"} {
		x.o.mode.Store(mode)
		code, body := x.ask(t, "POST", "/api/store/install", `{"id":"org.odd.app"}`)
		if code < 400 {
			t.Errorf("Store: an update, %s: %d %s", mode, code, body)
		} else if m := oddMessage(body); m != "" || oddNetRaw.MatchString(body) {
			t.Errorf("Store: an update, %s: not a message for a person: %s", mode, body)
		}
		if d := oddDiff(apps, oddTree(filepath.Join(k.Root, "apps"))); d != "" {
			t.Errorf("Store: an update, %s: %s", mode, d)
		}
	}
	x.o.mode.Store("good")
	if code, body := x.ask(t, "POST", "/api/store/install", `{"id":"org.odd.app"}`); code != 200 || !strings.HasPrefix(oddRead(filepath.Join(k.Root, "apps", "org.odd.app", "index.html")), "two") {
		t.Errorf("Store: the update, once the connection is back: %d %s", code, body)
	}
}

// 44, 72: the answer of Gemini stops in its middle: the words so far stay,
// and it says that it isn't all of it.
func TestOddGeminiCut(t *testing.T) {
	x := newOddWorld(t)
	x.o.mode.Store("cut")
	code, body := x.ask(t, "POST", "/api/ai/chat", `{"provider":"gemini","model":"m","messages":[{"role":"user","text":"Hello"}]}`)
	var j struct{ ID string }
	_ = json.Unmarshal([]byte(body), &j)
	if code != 200 || j.ID == "" {
		t.Fatalf("%d %s", code, body)
	}
	var s struct {
		Done              bool
		Text, Error, Stop string
	}
	for i := 0; i < 300 && !s.Done; i++ {
		time.Sleep(10 * time.Millisecond)
		_, body = x.ask(t, "GET", "/api/ai/jobs/"+j.ID, "")
		_ = json.Unmarshal([]byte(body), &s)
	}
	if !s.Done || !strings.HasPrefix(s.Text, "One ") {
		t.Errorf("the words so far: %s", body)
	}
	if s.Error == "" {
		t.Errorf("half an answer, and nothing says so: %s", body)
	} else if oddNetRaw.MatchString(s.Error) {
		t.Errorf("not a message for a person: %s", s.Error)
	}
}

// 48: addresses with mistakes, of other kinds, and the Kindle's own, in every
// place that takes one: a plain message, and nobody reads the Kindle's own
// pages or files.
func TestOddAddresses(t *testing.T) {
	x := newOddWorld(t)
	k := x.k
	var asked atomic.Int32
	own := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		asked.Add(1)
		t.Logf("asked by %s %s", r.UserAgent(), r.URL.Path)
		_, _ = io.WriteString(w, "secrets")
	}))
	defer own.Close()
	port := own.URL[strings.LastIndex(own.URL, ":")+1:]
	token := filepath.Join(k.Root, "config", "secrets.json")
	places := []struct {
		name string
		do   func(a string) (int, string)
	}{
		{"Receive", func(a string) (int, string) { return x.receive(t, a) }},
		{"Browser", func(a string) (int, string) { return x.ask(t, "GET", "/api/web?url="+url.QueryEscape(a), "") }},
		{"News", func(a string) (int, string) { return x.ask(t, "POST", "/api/news/add", `{"url":`+mustJSON(a)+`}`) }},
		{"Calendar", func(a string) (int, string) {
			return x.ask(t, "POST", "/api/calendar/feeds", `{"url":`+mustJSON(a)+`}`)
		}},
		{"Cooking", func(a string) (int, string) { return x.ask(t, "POST", "/api/cook/fetch", `{"url":`+mustJSON(a)+`}`) }},
		{"An app’s question", func(a string) (int, string) { return x.ask(t, "POST", "/api/net/fetch", `{"url":`+mustJSON(a)+`}`) }},
	}
	check := func(place, a string, code int, body string) {
		t.Helper()
		if code < 400 {
			t.Errorf("%s, %.60q: %d %.120s", place, a, code, body)
		} else if m := oddMessage(body); m != "" || oddNetRaw.MatchString(body) {
			t.Errorf("%s, %.60q: not a message for a person: %.200s", place, a, body)
		}
		if strings.Contains(body, "secrets") {
			t.Errorf("%s, %.60q: the Kindle’s own page: %.120s", place, a, body)
		}
	}
	// the Kindle's own addresses, with the guard as it is on the Kindle
	k.Drop.client = &http.Client{Timeout: 3 * time.Second, Transport: safeTransport(false)}
	k.Web.client = &http.Client{Timeout: 3 * time.Second, Transport: safeTransport(false)}
	k.Feeds.client = &http.Client{Timeout: 3 * time.Second, Transport: safeTransport(false)}
	before := x.kept()
	for _, a := range []string{own.URL, own.URL + "/api/settings", "http://localhost:" + port, "http://LOCALHOST:" + port + "/", "http://localhost.:" + port, "http://[::1]:" + port, "http://0.0.0.0:" + port,
		"http://[::ffff:127.0.0.1]:" + port, "http://127.0.0.2:" + port, "127.0.0.1:" + port, "http://user:pass@127.0.0.1:" + port, "http://169.254.169.254/latest",
		"file:///mnt/us/kindleos/config/token", "file://" + filepath.ToSlash(token), "file:///" + filepath.ToSlash(token), token, "/mnt/us/kindleos/config/token"} {
		for _, p := range places {
			code, body := p.do(a)
			check(p.name, a, code, body)
		}
	}
	if n := asked.Load(); n != 0 {
		t.Errorf("the Kindle’s own port was asked %d times", n)
	}
	// a site outside that sends on to the Kindle's own address
	away := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, own.URL+"/api/settings", http.StatusFound)
	}))
	defer away.Close()
	// (it is here too, so the first step is let through by its port)
	guard := safeTransport(false)
	first := &http.Transport{DialContext: func(ctx context.Context, network, addr string) (net.Conn, error) {
		if "http://"+addr == away.URL {
			return (&net.Dialer{}).DialContext(ctx, network, addr)
		}
		return guard.DialContext(ctx, network, addr)
	}}
	k.Drop.client = &http.Client{Timeout: 3 * time.Second, Transport: first}
	k.Web.client = &http.Client{Timeout: 3 * time.Second, Transport: first}
	k.Feeds.client = k.Web.client
	for _, p := range places[:5] {
		code, body := p.do(away.URL + "/x")
		check(p.name, "a site that sends on to the Kindle", code, body)
	}
	if n := asked.Load(); n != 0 {
		t.Errorf("sent on from outside, the Kindle’s own port was asked %d times", n)
	}
	// mistakes; a name nobody has (the network itself is not asked here)
	none := &http.Transport{DialContext: func(_ context.Context, _, addr string) (net.Conn, error) {
		h, _, _ := net.SplitHostPort(addr)
		return nil, &net.OpError{Op: "dial", Net: "tcp", Err: &net.DNSError{Err: "no such host", Name: h, IsNotFound: true}}
	}}
	k.Drop.client = &http.Client{Timeout: 3 * time.Second, Transport: none}
	k.Web.client = &http.Client{Timeout: 3 * time.Second, Transport: none}
	k.Feeds.client = k.Web.client
	for _, a := range []string{"", " ", "exmaple.invalid", "https://exmaple.invalid/a b", "http//example.invalid", "htps://example.invalid", "http:/example.invalid", "http://", "https://?q=1", "http://[", "http://a:b:c/", "http://example.invalid:99999/",
		"ftp://example.invalid/x", "javascript:alert(1)", "data:text/html,<p>x", "about:blank", "mailto:x@example.invalid", "a b c", "\x00", "http://" + strings.Repeat("a", 9000) + ".invalid", "ελλάδα.invalid", "http://%zz.invalid"} {
		for _, p := range places {
			if p.name == "An app’s question" {
				continue // (it has a client of its own, which would ask the network; see the report)
			}
			code, body := p.do(a)
			check(p.name, a, code, body)
		}
	}
	if d := oddDiff(before, x.kept()); d != "" {
		t.Errorf("after all of them: %.300s", d)
	}
}

// 49: Refresh pressed eight times while the first answer is still coming: one
// question at a time.
func TestOddRefreshAgainAndAgain(t *testing.T) {
	x := newOddWorld(t)
	k := x.k
	x.o.mode.Store("good")
	for _, s := range []string{`/api/news/add {"url":"` + x.o.URL + `/feed.xml"}`, `/api/calendar/feeds {"url":"` + x.o.URL + `/cal.ics"}`} {
		p, b, _ := strings.Cut(s, " ")
		if code, body := x.ask(t, "POST", p, b); code != 200 {
			t.Fatalf("%s: %d %s", p, code, body)
		}
	}
	k.News.run.Lock()
	k.News.run.Unlock()
	if _, err := k.writeBackup("manual"); err != nil {
		t.Fatal(err)
	}
	_ = k.Settings.Set("location", map[string]any{"lat": 10.5, "lon": 20.5, "name": "Home"})
	x.o.mode.Store("slow")
	for _, p := range []struct{ name, method, path string }{
		{"Weather", "GET", "/api/weather"}, {"Currency", "GET", "/api/rates?fresh=1"}, {"Store", "GET", "/api/store/catalog?refresh=1"},
		{"Calendar", "POST", "/api/calendar/feeds/refresh"}, {"News", "POST", "/api/news/refresh"}, {"The backup’s copy", "POST", "/api/backups/push"},
	} {
		x.o.asked.Store(0)
		x.o.most.Store(0)
		var wg sync.WaitGroup
		for i := 0; i < 8; i++ {
			wg.Add(1)
			go func() {
				defer wg.Done()
				if code, body := x.ask(t, p.method, p.path, "{}"); code != 200 {
					t.Errorf("%s: %d %.120s", p.name, code, body)
				}
			}()
			time.Sleep(5 * time.Millisecond)
		}
		wg.Wait()
		// News goes on by itself. (Waited for 3 s, one of its questions once fell into the next one's count
		// on a busy computer: 17 where 16 were asked.)
		for i := 0; i < 3000; i++ {
			k.News.mu.Lock()
			busy := k.News.busy
			k.News.mu.Unlock()
			if !busy && !k.News.next.Load() && x.o.now.Load() == 0 {
				break
			}
			time.Sleep(10 * time.Millisecond)
		}
		if n := x.o.most.Load(); n > 1 {
			t.Errorf("%s: 8 presses, %d questions at the same moment (%d in all)", p.name, n, x.o.asked.Load())
		}
	}
}

// 47: the page is left before the answer comes: the kernel gives it up, or
// keeps it for the next time, and nothing breaks.
func TestOddLeftBeforeTheAnswer(t *testing.T) {
	x := newOddWorld(t)
	x.o.mode.Store("silent")
	srv := httptest.NewServer(x.h)
	defer func() { srv.CloseClientConnections(); x.o.CloseClientConnections(); go srv.Close() }() // (the events’ question is held for 25 s)
	var ev struct {
		Last int64 `json:"last"`
	}
	_, body := x.ask(t, "GET", "/api/events?since=99999999999999", "") // ahead of all there is: answered at once, with where it is
	if err := json.Unmarshal([]byte(body), &ev); err != nil {
		t.Fatalf("events: %v %s", err, body)
	}
	for _, p := range []string{"/api/weather", "/api/rates?fresh=1", "/api/wiki/article?title=Harbour&lang=en", "/api/claude/b/state", fmt.Sprintf("/api/events?since=%d", ev.Last)} {
		ctx, stop := context.WithTimeout(context.Background(), 100*time.Millisecond)
		req, _ := http.NewRequestWithContext(ctx, "GET", srv.URL+p, nil)
		if resp, err := http.DefaultClient.Do(req); err == nil {
			_ = resp.Body.Close()
			t.Errorf("%s answered", p)
		}
		stop()
	}
	x.o.mode.Store("good")
	resp, err := http.Get(srv.URL + "/api/system")
	if err != nil || resp.StatusCode != 200 {
		t.Fatalf("after pages that were left: %v", err)
	}
	_ = resp.Body.Close()
}

// 50: somebody else on the same Wi-Fi asks the kernel's own port. (It listens
// on the Kindle itself only; this is the second lock.) Without the key every
// address of the interface is closed, and the key is nowhere to be read.
func TestOddStrangers(t *testing.T) {
	k := newTestKernel(t)
	k.Token = strings.Repeat("k", 36)
	_ = k.Secrets.Set("gemini", "a-secret-key")
	h := k.Routes()
	open := 0
	for _, p := range k.routePaths {
		for _, tok := range []string{"", "wrong", strings.Repeat("k", 35), strings.Repeat("k", 37)} {
			for _, m := range []string{"GET", "POST", "PUT", "DELETE"} {
				req := httptest.NewRequest(m, strings.TrimSuffix(p, "/")+"/x", strings.NewReader("{}"))
				if !strings.HasSuffix(p, "/") {
					req = httptest.NewRequest(m, p, strings.NewReader("{}"))
				}
				req.RemoteAddr = "192.168.1.66:4000"
				req.Header.Set("Origin", "http://evil.invalid")
				if tok != "" {
					req.Header.Set("X-KOS-Token", tok)
				}
				if !strings.HasPrefix(p, "/api/") || p == "/api/ping" {
					continue
				}
				w := httptest.NewRecorder()
				h.ServeHTTP(w, req)
				open++
				if w.Code != 401 {
					t.Errorf("%s %s with the key %q: %d %.80s", m, p, tok, w.Code, w.Body.String())
				}
			}
		}
	}
	if open < 1000 {
		t.Errorf("only %d questions", open)
	}
	for _, p := range []string{"/", "/token.js", "/config/token", "/../config/token", "/apps/../config/token", "/apps/%2e%2e/config/secrets.json", "/apps/..%5cconfig%5csecrets.json", "/data/notes/items.json"} {
		req := httptest.NewRequest("GET", "http://x/", nil)
		req.URL = &url.URL{Path: p}
		if u, err := url.PathUnescape(p); err == nil {
			req.URL.Path = u
		}
		w := httptest.NewRecorder()
		h.ServeHTTP(w, req)
		if s := w.Body.String(); strings.Contains(s, k.Token) || strings.Contains(s, "a-secret-key") {
			t.Errorf("%s gives a secret away", p)
		}
	}
}

// 50: the address the kernel listens on, when nobody says another.
func TestOddListensAtHomeOnly(t *testing.T) {
	b, err := os.ReadFile("main.go")
	if err != nil {
		t.Fatal(err)
	}
	if !regexp.MustCompile(`flag\.String\("addr", "127\.0\.0\.1:\d+"`).Match(b) {
		t.Error("kosd listens for others too")
	}
	start, err := os.ReadFile(filepath.Join("..", "device", "kindleos", "bin", "start.sh"))
	if err != nil {
		t.Fatal(err)
	}
	if m := regexp.MustCompile(`-addr\s+\S+`).FindAll(start, -1); len(m) > 0 {
		for _, a := range m {
			if !strings.Contains(string(a), "127.0.0.1") {
				t.Errorf("start.sh: %s", a)
			}
		}
	}
}

// 44: the Wi-Fi goes in the middle of a Wikipedia article: a message, and
// half an article is never kept as the article.
func TestOddCutWikipedia(t *testing.T) {
	x := newOddWorld(t)
	whole, _ := json.Marshal(map[string]any{"parse": map[string]any{"title": "Odd", "text": "<p>" + strings.Repeat("The words of the article. ", 400) + "</p><h2>Later</h2><p>The end.</p>", "properties": map[string]string{}}})
	var cutAt atomic.Int64
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Content-Length", fmt.Sprint(len(whole)))
		_, _ = w.Write(whole[:cutAt.Load()])
		w.(http.Flusher).Flush()
	}))
	defer srv.Close()
	x.k.ext["wikipedia"] = srv.URL
	for _, n := range []int{0, 1, len(whole) / 3, len(whole) / 2, len(whole) - 1} {
		cutAt.Store(int64(n))
		for _, q := range []string{"&first=1", ""} {
			code, body := askKernelHere(t, x.h, "GET", "/api/wiki/article?title=Odd"+q, "")
			if code < 400 || oddMessage(body) != "" || oddNetRaw.MatchString(body) {
				t.Errorf("cut after %d of %d bytes%s: %d %.200s", n, len(whole), q, code, body)
			}
		}
	}
	time.Sleep(50 * time.Millisecond)
	if a := x.k.wikiCached("en", "Odd"); a != nil {
		t.Error("half an article is kept as the article")
	}
	cutAt.Store(int64(len(whole)))
	if code, body := askKernelHere(t, x.h, "GET", "/api/wiki/article?title=Odd", ""); code != 200 || !strings.Contains(body, "The end.") {
		t.Errorf("online again: %d %.200s", code, body)
	}
	landed(t, x.k)
}
