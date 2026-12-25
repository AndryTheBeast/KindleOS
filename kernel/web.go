package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"image"
	"io"
	"mime"
	"mime/multipart"
	"net/http"
	"net/http/cookiejar"
	"net/url"
	"os"
	"path"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	_ "golang.org/x/image/webp"
	"golang.org/x/net/html"
	"golang.org/x/net/html/atom"
	"golang.org/x/net/html/charset"
	"golang.org/x/net/publicsuffix"
)

// The Browser's half in the kernel. Amazon's own browser crashes on this
// Kindle, and KindleOS runs inside the same engine: so a page is never handed
// to it as it is. kosd fetches it, keeps what a page is for (text, titles,
// links, lists, tables, pictures, forms) as plain, safe HTML (webclean.go), and
// the shell shows that in its own look (ui/js/apps/web.js). No scripts run:
// good for reading, searching, news, forums; not for sites that are programs.
//
//	GET  /api/web?url=&part=&reader=1&fresh=1   a page (webPage)
//	POST /api/web          {url, method, enc, fields: [[name, value]]}   a form sent
//	GET  /api/web/search?q=                     {results: [{title, url, site, text}]}
//	GET  /api/web/image?url=                    a picture, in gray, no larger than the screen
//	POST /api/web/save     {url}                into the Library (as Receive does with a link)
//	POST /api/web/clear                         forgets the cookies and the pages kept
//
// The rules:
//   - Only http and https, and never this Kindle itself or a link-local
//     address, also after a redirect or a name that points there (netsafe.go).
//   - Cookies stay in memory: they are gone when KindleOS stops.
//   - Nothing of it in the Kids profile (kids.go).

const (
	webMax      = 4 << 20 // a page's HTML
	webPicMax   = 6 << 20
	webPicDots  = 12e6 // width × height: what is decoded takes 4 bytes a dot
	webKept     = 6    // pages kept in memory, so Back is at once
	webSearchAt = "https://html.duckduckgo.com/html/"
)

type webFile struct {
	Name string `json:"name"`
	Type string `json:"type"`
	Size int64  `json:"size,omitempty"`
	Book bool   `json:"book"` // the Library can have it
}

type webPage struct {
	URL     string     `json:"url"`
	Title   string     `json:"title"`
	Lang    string     `json:"lang"` // "it", when the page says so: for looking its words up
	Site    string     `json:"site"`
	Status  int        `json:"status"`
	Part    int        `json:"part"`
	Parts   int        `json:"parts"`
	HTML    string     `json:"html"`
	Links   []string   `json:"links"`
	Pics    []string   `json:"pics"`
	Forms   []webForm  `json:"forms"`
	Fields  []webField `json:"fields"`
	Article bool       `json:"article"` // there is one article to show alone (reader=1)
	Reader  bool       `json:"reader"`
	File    *webFile   `json:"file,omitempty"`
	parts   []string   // HTML is one of these
	raw     *webAnswer // as it came, for the reader view
	at      time.Time  // when it came
	cut     bool       // only a part of it came
}

type webAnswer struct {
	url    *url.URL
	status int
	ct     string
	body   []byte
	cut    bool // the connection was lost before all of it had come
}

type Web struct {
	k      *Kernel
	client *http.Client
	search string // the search page's address; the self-test has its own

	mu   sync.Mutex
	kept []*webPage // newest last
	pics sync.Mutex // one picture is decoded at a time
}

func NewWeb(k *Kernel) *Web {
	w := &Web{k: k, search: webSearchAt}
	w.client = &http.Client{Timeout: 45 * time.Second, Transport: safeTransport(k.Sim && os.Getenv("KOS_WEB_LOCAL") != "")} // tools/web-pages.js
	w.Clear()
	return w
}

func (s *Web) Clear() {
	jar, _ := cookiejar.New(&cookiejar.Options{PublicSuffixList: publicsuffix.List})
	s.mu.Lock()
	defer s.mu.Unlock()
	s.client.Jar, s.kept = jar, nil
}

var (
	errWebAddr = errors.New("that isn’t a web address")
	errWebHere = errors.New("that address is on this Kindle or a local link; it can’t be opened")
)

func webURL(raw string) (*url.URL, error) {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Hostname() == "" || len(raw) > 8000 {
		return nil, errWebAddr
	}
	return u, nil
}

// do sends a request and reads the answer, up to max bytes.
func (s *Web) do(req *http.Request, accept string, max int64) (*webAnswer, *http.Response, error) {
	req.Header.Set("User-Agent", "Mozilla/5.0 (KindleOS "+Version+"; reader)")
	req.Header.Set("Accept", accept)
	s.mu.Lock()
	c := *s.client
	s.mu.Unlock()
	resp, err := c.Do(req)
	if isLocalErr(err) {
		return nil, nil, errWebHere
	}
	if err != nil {
		var ue *url.Error
		if errors.As(err, &ue) && ue.Timeout() {
			return nil, nil, fmt.Errorf("%s takes too long to answer", req.URL.Hostname())
		}
		return nil, nil, fmt.Errorf("couldn’t reach %s. Is the Kindle online?", req.URL.Hostname())
	}
	defer resp.Body.Close()
	a := &webAnswer{url: resp.Request.URL, status: resp.StatusCode, ct: resp.Header.Get("Content-Type")}
	if max > 0 {
		if a.body, err = io.ReadAll(io.LimitReader(resp.Body, max)); err != nil && len(a.body) == 0 {
			return nil, nil, fmt.Errorf("%s stopped in the middle of its answer", req.URL.Hostname())
		}
		a.cut = err != nil
	}
	return a, resp, nil
}

const webAccept = "text/html,application/xhtml+xml,text/plain;q=0.8,*/*;q=0.5"

// open gives a page, from memory when it is still there and good.
func (s *Web) open(u *url.URL, reader, fresh bool) (*webPage, error) {
	return s.openBack(u, reader, fresh, false)
}

func (s *Web) openBack(u *url.URL, reader, fresh, back bool) (*webPage, error) {
	key := *u
	key.Fragment = ""
	if !fresh {
		if p := s.keptPage(key.String(), reader, back); p != nil {
			return p, nil
		}
	}
	if reader { // the same page, shown another way
		if p := s.keptPage(key.String(), false, true); p != nil && p.raw != nil {
			return s.keep(webRead(p.raw, true)), nil
		}
	}
	for hop := 0; ; hop++ {
		req, err := http.NewRequest(http.MethodGet, key.String(), nil)
		if err != nil {
			return nil, errWebAddr
		}
		p, err := s.answer(req, reader)
		if err != nil {
			return nil, err
		}
		if next := webRefresh(p); next != nil && hop < 3 { // "you'll be taken to…"
			key = *next
			continue
		}
		return s.keep(p), nil
	}
}

func (s *Web) answer(req *http.Request, reader bool) (*webPage, error) {
	a, resp, err := s.do(req, webAccept, webMax)
	if err != nil {
		return nil, err
	}
	kind, _, _ := mime.ParseMediaType(a.ct)
	if kind == "" || kind == "application/octet-stream" && !bytes.ContainsRune(a.body[:min(len(a.body), 512)], 0) {
		kind, _, _ = mime.ParseMediaType(http.DetectContentType(a.body))
	}
	switch {
	case kind == "text/html" || kind == "application/xhtml+xml":
		return webRead(a, reader), nil
	case strings.HasPrefix(kind, "text/") && kind != "text/calendar", kind == "application/json", strings.HasSuffix(kind, "xml"):
		return webPlain(a), nil
	case a.status >= 400:
		return nil, saidNo{a.url.Hostname(), a.status}
	case strings.HasPrefix(kind, "image/") && kind != "image/svg+xml":
		p := webEmpty(a)
		p.Pics, p.parts = []string{a.url.String()}, []string{`<p><img data-f="0" data-w="0" data-h="0" alt=""></p>`}
		return p, nil
	}
	// a file: said what it is, not shown
	p := webEmpty(a)
	f := &webFile{Type: kind, Size: resp.ContentLength}
	if _, v, err := mime.ParseMediaType(resp.Header.Get("Content-Disposition")); err == nil {
		f.Name = v["filename"]
	}
	if f.Name == "" {
		f.Name, _ = url.PathUnescape(path.Base(a.url.Path))
	}
	if f.Name = cleanName(f.Name); f.Name == "" {
		f.Name = a.url.Hostname()
	}
	f.Book = bookMIME[kind] != "" || bookExt[strings.ToLower(path.Ext(a.url.Path))]
	p.File, p.Title, p.parts = f, f.Name, []string{""}
	return p, nil
}

func webEmpty(a *webAnswer) *webPage {
	p := &webPage{cut: a.cut, URL: a.url.String(), Status: a.status, Site: strings.TrimPrefix(a.url.Hostname(), "www."), Links: []string{}, Pics: []string{}, Forms: []webForm{}, Fields: []webField{}}
	if p.Title, _ = url.PathUnescape(path.Base(a.url.Path)); p.Title == "/" || p.Title == "." || p.Title == "" {
		p.Title = p.Site
	}
	return p
}

// webPlain is a page of plain text, in parts cut at line ends.
func webPlain(a *webAnswer) *webPage {
	p := webEmpty(a)
	b := a.body
	if r, err := charset.NewReader(bytes.NewReader(b), a.ct); err == nil {
		if u, err := io.ReadAll(r); err == nil {
			b = u
		}
	}
	t := strings.ToValidUTF8(strings.ReplaceAll(string(b), "\r\n", "\n"), "�")
	for len(t) > 0 && len(p.parts) < 60 {
		n := len(t)
		if n > bookPartMin {
			n = bookPartMin
			if i := strings.LastIndexByte(t[:n], '\n'); i > 0 {
				n = i + 1
			}
			for n < len(t) && !utf8.RuneStart(t[n]) {
				n++
			}
		}
		p.parts = append(p.parts, "<pre>"+html.EscapeString(t[:n])+"</pre>")
		t = t[n:]
	}
	if len(p.parts) == 0 {
		p.parts = []string{""}
	}
	return p
}

// webFresh is how long an article opened again comes from memory.
const webFresh = 30 * time.Minute

// keptPage is the page in memory. Back, another part of it and its reader view
// (back) take it as it is; an address opened anew only when it is an article
// that came whole and not long ago: a hotel's sign-in page, an error or half a
// page would be given again after the connection is well.
func (s *Web) keptPage(addr string, reader, back bool) *webPage {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := len(s.kept) - 1; i >= 0; i-- {
		if p := s.kept[i]; p.URL == addr && p.Reader == reader {
			if !back && (p.cut || p.Status >= 400 || !p.Article && !p.Reader || time.Since(p.at) > webFresh) {
				return nil
			}
			s.kept = append(append(s.kept[:i:i], s.kept[i+1:]...), p)
			return p
		}
	}
	return nil
}

// keep remembers the page; only the newest keeps its raw answer.
func (s *Web) keep(p *webPage) *webPage {
	s.mu.Lock()
	defer s.mu.Unlock()
	p.at = wall()
	var l []*webPage
	for _, o := range s.kept {
		if o.URL == p.URL && o.Reader == p.Reader {
			continue
		}
		if o.raw != nil && o.URL != p.URL {
			c := *o
			c.raw = nil
			o = &c
		}
		l = append(l, o)
	}
	l = append(l, p)
	s.kept = l[max(0, len(l)-webKept):]
	return p
}

// send sends a form.
func (s *Web) send(u *url.URL, method, enc string, fields [][2]string) (*webPage, error) {
	q := url.Values{}
	for _, f := range fields {
		q.Add(f[0], f[1])
	}
	if !strings.EqualFold(method, "post") {
		c := *u
		c.RawQuery, c.Fragment = q.Encode(), ""
		return s.open(&c, false, true)
	}
	body, ct := io.Reader(strings.NewReader(q.Encode())), "application/x-www-form-urlencoded"
	if strings.EqualFold(enc, "multipart/form-data") {
		var b bytes.Buffer
		m := multipart.NewWriter(&b)
		for _, f := range fields {
			_ = m.WriteField(f[0], f[1])
		}
		_ = m.Close()
		body, ct = &b, m.FormDataContentType()
	}
	req, err := http.NewRequest(http.MethodPost, u.String(), body)
	if err != nil {
		return nil, errWebAddr
	}
	req.Header.Set("Content-Type", ct)
	return s.answer(req, false) // an answer to a form isn't kept: it isn't at that address
}

// ---------------------------------------------------------------- search

type webHit struct {
	Title string `json:"title"`
	URL   string `json:"url"`
	Site  string `json:"site"`
	Text  string `json:"text"`
}

func (s *Web) find(q string) ([]webHit, error) {
	req, err := http.NewRequest(http.MethodGet, s.search+"?q="+url.QueryEscape(q), nil)
	if err != nil {
		return nil, err
	}
	a, _, err := s.do(req, webAccept, webMax)
	if err != nil {
		return nil, err
	}
	doc, err := html.Parse(bytes.NewReader(a.body))
	if err != nil || a.status >= 400 {
		return nil, errors.New("DuckDuckGo didn’t answer the search")
	}
	hits := []webHit{}
	var walk func(n *html.Node)
	walk = func(n *html.Node) {
		cl := " " + attr(n, "class") + " "
		if n.DataAtom == atom.Div && strings.Contains(cl, " result ") {
			if h, ok := webHitOf(n, a.url); ok && !strings.Contains(cl, "result--ad") && len(hits) < 30 {
				hits = append(hits, h)
			}
			return
		}
		for c := n.FirstChild; c != nil; c = c.NextSibling {
			walk(c)
		}
	}
	walk(doc)
	if len(hits) == 0 && bytes.Contains(a.body, []byte("anomaly")) {
		return nil, errors.New("DuckDuckGo wants to check that you’re a person, and that can’t be done here. Try again in a few minutes")
	}
	return hits, nil
}

func webHitOf(n *html.Node, base *url.URL) (h webHit, ok bool) {
	for _, a := range find(n, atom.A) {
		cl := " " + attr(a, "class") + " "
		if strings.Contains(cl, " result__a ") && h.URL == "" {
			u, err := base.Parse(attr(a, "href"))
			if err != nil {
				return h, false
			}
			if to := u.Query().Get("uddg"); to != "" { // through their counter: straight there instead
				if u, err = webURL(to); err != nil {
					return h, false
				}
			}
			h.Title, h.URL, h.Site = clip(textOf(a), 200), u.String(), strings.TrimPrefix(u.Hostname(), "www.")
		} else if strings.Contains(cl, " result__snippet ") {
			h.Text = clip(textOf(a), 400)
		}
	}
	return h, h.URL != "" && h.Title != ""
}

// ---------------------------------------------------------------- pictures

// paperPicture is a picture for the page: as it is when it fits, else smaller
// and in gray. nil without an error: too small to be one (an icon, a counter).
func paperPicture(b []byte, dots float64) (out []byte, kind string, err error) {
	bad := errors.New("this picture can't be shown")
	c, format, err := image.DecodeConfig(bytes.NewReader(b))
	if err != nil || c.Width < 1 || c.Height < 1 || float64(c.Width)*float64(c.Height) > dots {
		return nil, "", bad
	}
	if c.Width <= shotW && c.Height <= shotH && format != "webp" {
		return b, "image/" + format, nil
	}
	img, _, err := image.Decode(bytes.NewReader(b))
	if err != nil {
		return nil, "", bad
	}
	k := min(1, float64(shotW)/float64(c.Width), float64(shotH)/float64(c.Height))
	out, err = gray16PNG(shrinkGray(onPaper(img), max(1, int(float64(c.Width)*k)), max(1, int(float64(c.Height)*k))))
	return out, "image/png", err
}

func (s *Web) picture(u *url.URL) ([]byte, string, error) {
	req, err := http.NewRequest(http.MethodGet, u.String(), nil)
	if err != nil {
		return nil, "", errWebAddr
	}
	a, _, err := s.do(req, "image/png,image/jpeg,image/gif,image/webp,*/*;q=0.1", webPicMax)
	if err != nil {
		return nil, "", err
	}
	if a.status >= 400 {
		return nil, "", saidNo{a.url.Hostname(), a.status}
	}
	s.pics.Lock()
	defer s.pics.Unlock()
	return paperPicture(a.body, webPicDots)
}

// ---------------------------------------------------------------- routes

func (s *Web) routes(mux *routeMux) {
	show := func(w http.ResponseWriter, p *webPage, part int, err error) {
		if err != nil {
			code := 502
			if errors.Is(err, errWebAddr) || errors.Is(err, errWebHere) {
				code = 400
			}
			writeErr(w, code, err)
			return
		}
		if part < 0 || part >= len(p.parts) {
			writeErr(w, 404, errors.New("the page has no such part"))
			return
		}
		o := *p
		o.Part, o.Parts, o.HTML = part, len(p.parts), p.parts[part]
		writeJSON(w, &o)
	}
	mux.HandleFunc("/api/web", func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost {
			var in struct {
				URL, Method, Enc string
				Fields           [][2]string
			}
			if err := json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&in); err != nil {
				writeErr(w, 400, errors.New("bad request"))
				return
			}
			u, err := webURL(in.URL)
			if err != nil {
				writeErr(w, 400, err)
				return
			}
			p, err := s.send(u, in.Method, in.Enc, in.Fields)
			show(w, p, 0, err)
			return
		}
		q := r.URL.Query()
		u, err := webURL(q.Get("url"))
		if err != nil {
			writeErr(w, 400, err)
			return
		}
		part, _ := strconv.Atoi(q.Get("part"))
		p, err := s.openBack(u, q.Get("reader") == "1", q.Get("fresh") == "1", part > 0 || q.Get("kept") == "1")
		show(w, p, part, err)
	})
	mux.HandleFunc("/api/web/search", func(w http.ResponseWriter, r *http.Request) {
		q := strings.TrimSpace(r.URL.Query().Get("q"))
		if q == "" || len(q) > 500 {
			writeErr(w, 400, errors.New("nothing to search for"))
			return
		}
		hits, err := s.find(q)
		if err != nil {
			writeErr(w, 502, err)
			return
		}
		writeJSON(w, map[string]any{"results": hits})
	})
	mux.HandleFunc("/api/web/image", func(w http.ResponseWriter, r *http.Request) {
		u, err := webURL(r.URL.Query().Get("url"))
		if err != nil {
			writeErr(w, 400, err)
			return
		}
		b, kind, err := s.picture(u)
		if err != nil {
			writeErr(w, 502, err)
			return
		}
		w.Header().Set("Content-Type", kind)
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Cache-Control", "private, max-age=600")
		_, _ = w.Write(b)
	})
	mux.HandleFunc("/api/web/save", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("POST only"))
			return
		}
		s.k.Drop.linkHandler(w, r)
	})
	mux.HandleFunc("/api/web/clear", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("POST only"))
			return
		}
		s.Clear()
		writeJSON(w, map[string]any{"ok": true})
	})
}
