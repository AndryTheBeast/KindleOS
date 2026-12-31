package main

// News: the sites a person follows (RSS, Atom or JSON feeds), the newest
// articles of all of them together, each one whole and kept on the Kindle, so
// the morning's paper is there with Wi-Fi off.
//
//	GET  /api/news?feed=               {feeds, items (the newest, without their text), updated, busy}
//	POST /api/news/add {url, name}     a feed's address, or a site's: its feed is looked for
//	POST /api/news/feed {id, name, whole}  a new name; whole: fetch the article from its page
//	POST /api/news/remove {id}
//	POST /api/news/refresh             now, in the background (event "news")
//	GET  /api/news/article?id=         one article, cleaned like a page of the Browser
//
// Storage:
//   - kv news/feeds: [{id, name, url, site, whole, count, updated, error, added}];
//   - kv news/read {id: at} and news/kept [{id, …}], the shell's: a kept
//     article stays when its feed has forgotten it;
//   - <root>/cache/news/<feed>.json: what the feed had, at most newsEach;
//   - <root>/cache/news/a/<id>.json: an article, whole.
//
// Feeds are asked every news.hours hours (default 3) while the Kindle is awake
// and online, and the newest articles fetched right after, a few at a time.
// Addresses go through the Browser's transport: never this Kindle itself.

import (
	"bytes"
	"crypto/sha1"
	"encoding/hex"
	"encoding/json"
	"encoding/xml"
	"errors"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/AndryTheBeast/KindleOS/kernel/bookread"
	"golang.org/x/net/html"
	"golang.org/x/net/html/atom"
	"golang.org/x/net/html/charset"
)

const (
	newsEach  = 40      // articles kept of one feed
	newsShown = 200     // articles in the list of all
	newsFeeds = 40      // feeds
	newsMax   = 6 << 20 // a feed's size
	newsAhead = 40      // articles fetched whole after a refresh
	newsText  = 200     // letters of the line under a title
)

type newsFeed struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	URL     string `json:"url"`
	Site    string `json:"site"`
	Whole   bool   `json:"whole"` // the article from its own page when the feed has only its beginning
	Count   int    `json:"count"`
	Updated int64  `json:"updated"`
	Error   string `json:"error,omitempty"`
	Added   int64  `json:"added"`
}

type newsItem struct {
	ID    string `json:"id"`
	Feed  string `json:"feed"`
	Title string `json:"title"`
	Link  string `json:"link,omitempty"`
	By    string `json:"by,omitempty"`
	At    int64  `json:"at"`
	Sum   string `json:"sum,omitempty"`
	Here  bool   `json:"here"` // its article is on the Kindle
	Body  string `json:"body,omitempty"`
}

type newsArticle struct {
	ID    string   `json:"id"`
	Title string   `json:"title"`
	By    string   `json:"by,omitempty"`
	At    int64    `json:"at"`
	Feed  string   `json:"feed"`
	Name  string   `json:"name"` // the feed's
	Link  string   `json:"link,omitempty"`
	Lang  string   `json:"lang,omitempty"`
	Words int      `json:"words"`
	Short bool     `json:"short"` // only what the feed has of it
	Why   string   `json:"why,omitempty"`
	HTML  string   `json:"html"`
	Links []string `json:"links"`
	Pics  []string `json:"pics"`
}

type News struct {
	k    *Kernel
	mu   sync.Mutex // feeds and their files
	run  sync.Mutex // one refresh at a time
	busy bool
	next atomic.Bool // somebody asked for news while a refresh (or the fetching ahead) runs
}

func NewNews(k *Kernel) *News { return &News{k: k} }

func (n *News) dir(sub ...string) string {
	return filepath.Join(append([]string{n.k.Root, "cache", "news"}, sub...)...)
}

func (n *News) feeds() []newsFeed {
	var l []newsFeed
	_ = n.k.KV.GetInto("news", "feeds", &l)
	if l == nil {
		l = []newsFeed{}
	}
	return l
}

func (n *News) saveFeeds(l []newsFeed) {
	b, _ := json.Marshal(l)
	_ = n.k.KV.Put("news", "feeds", b)
	n.k.Events.Publish("kv", map[string]any{"app": "news", "key": "feeds", "by": "kernel"})
}

// change alters one feed in the list as it is stored now.
func (n *News) change(id string, fn func(*newsFeed)) (newsFeed, bool) {
	n.mu.Lock()
	defer n.mu.Unlock()
	l := n.feeds()
	for i := range l {
		if l[i].ID == id {
			fn(&l[i])
			n.saveFeeds(l)
			return l[i], true
		}
	}
	return newsFeed{}, false
}

func (n *News) items(feed string) []newsItem {
	var l []newsItem
	if b, err := os.ReadFile(n.dir(feed + ".json")); err == nil {
		_ = json.Unmarshal(b, &l)
	}
	return l
}

func newsWrite(path string, v any) error {
	b, err := json.Marshal(v)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	tmp := path + ".part"
	if err := os.WriteFile(tmp, b, 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}

// ---------------------------------------------------------------- reading a feed

// newsNode is one element of a feed, whatever its name.
type newsNode struct {
	XMLName xml.Name
	Attrs   []xml.Attr `xml:",any,attr"`
	Text    string     `xml:",chardata"`
	Inner   string     `xml:",innerxml"`
	Kids    []newsNode `xml:",any"`
}

func (e *newsNode) attr(name string) string {
	for _, a := range e.Attrs {
		if a.Name.Local == name {
			return strings.TrimSpace(a.Value)
		}
	}
	return ""
}

// kid is the first child with one of the names, the first name first.
func (e *newsNode) kid(names ...string) *newsNode {
	for _, name := range names {
		for i := range e.Kids {
			if k := &e.Kids[i]; strings.EqualFold(k.XMLName.Local, name) && !strings.Contains(k.XMLName.Space, "mrss") {
				return k
			}
		}
	}
	return nil
}

func (e *newsNode) text(names ...string) string {
	if k := e.kid(names...); k != nil {
		return strings.TrimSpace(k.Text)
	}
	return ""
}

// newsPlain is a title or a line of text: no marks, one space at a time.
func newsPlain(s string) string {
	if strings.ContainsAny(s, "<&") {
		if doc, err := html.Parse(strings.NewReader(s)); err == nil {
			s = bookread.TextOf(doc)
		}
	}
	return strings.Join(strings.Fields(s), " ")
}

var newsDates = []string{time.RFC3339, time.RFC1123Z, time.RFC1123, "Mon, 2 Jan 2006 15:04:05 -0700", "Mon, 2 Jan 2006 15:04:05 MST",
	"2 Jan 2006 15:04:05 -0700", "2 Jan 2006 15:04:05 MST", "Mon, 2 Jan 2006 15:04 -0700", "Mon, 2 Jan 2006 15:04 MST", "2006-01-02T15:04:05", "2006-01-02 15:04:05", "2006-01-02T15:04Z07:00", "2006-01-02"}

func newsDate(s string) int64 {
	s = strings.TrimSpace(s)
	for _, f := range newsDates {
		if t, err := time.Parse(f, s); err == nil && t.Year() > 1990 {
			return t.UnixMilli()
		}
	}
	return 0
}

type newsParsed struct {
	title string
	items []newsItem
}

var errNotFeed = errors.New("That page isn’t a feed, and names none.")

// newsParse reads RSS 0.9 to 2.0, Atom and JSON Feed.
func newsParse(b []byte, base *url.URL) (*newsParsed, error) {
	b = bytes.TrimSpace(bytes.TrimPrefix(b, []byte("\ufeff")))
	if len(b) > 0 && b[0] == '{' {
		return newsJSON(b, base)
	}
	d := xml.NewDecoder(bytes.NewReader(b))
	d.Strict, d.Entity, d.CharsetReader = false, xml.HTMLEntity, charset.NewReaderLabel
	out := &newsParsed{}
	kind := ""
	for {
		t, err := d.Token()
		if err != nil {
			break // the end, or broken there: what came before counts
		}
		s, ok := t.(xml.StartElement)
		if !ok {
			continue
		}
		name := strings.ToLower(s.Name.Local)
		switch {
		case kind == "":
			if name != "rss" && name != "feed" && name != "rdf" {
				return nil, errNotFeed
			}
			kind = name
		case name == "item" || name == "entry":
			var e newsNode
			if d.DecodeElement(&e, &s) != nil {
				continue
			}
			if it, ok := newsEntry(&e, base); ok && len(out.items) < newsEach*3 {
				out.items = append(out.items, it)
			}
		case name == "title" && out.title == "":
			var e newsNode
			if d.DecodeElement(&e, &s) == nil {
				out.title = bookread.Clip(newsPlain(e.Text), 80)
			}
		case name == "image" || name == "textinput":
			_ = d.Skip() // it has a title of its own
		}
	}
	if kind == "" {
		return nil, errNotFeed
	}
	return out, nil
}

func newsEntry(e *newsNode, base *url.URL) (newsItem, bool) {
	it := newsItem{Title: newsPlain(e.text("title"))}
	for i := range e.Kids {
		k := &e.Kids[i]
		if !strings.EqualFold(k.XMLName.Local, "link") {
			continue
		}
		to, rel := k.attr("href"), k.attr("rel")
		if to == "" {
			to = strings.TrimSpace(k.Text)
		}
		if to != "" && (it.Link == "" || rel == "alternate") && rel != "self" && rel != "enclosure" && rel != "replies" && rel != "edit" {
			it.Link = to
		}
	}
	guid := e.text("guid", "id")
	if it.Link == "" && strings.HasPrefix(guid, "http") {
		it.Link = guid
	}
	it.Link = newsLink(it.Link, base)
	if a := e.kid("author", "creator"); a != nil {
		if it.By = a.text("name"); it.By == "" {
			it.By = strings.TrimSpace(a.Text)
		}
		it.By = bookread.Clip(newsPlain(it.By), 80)
	}
	if e := strings.Index(it.By, "@"); e > 0 { // "ada@example.org (Ada Finch)"
		if i, j := strings.Index(it.By, "("), strings.LastIndex(it.By, ")"); i > 0 && j > i {
			it.By = it.By[i+1 : j]
		} else {
			it.By = ""
		}
	}
	it.At = newsDate(e.text("pubDate", "published", "date", "updated", "issued", "modified"))
	body := ""
	for _, name := range []string{"encoded", "content", "description", "summary"} {
		k := e.kid(name)
		if k == nil {
			continue
		}
		s := strings.TrimSpace(k.Text)
		if t := strings.ToLower(k.attr("type")); t == "xhtml" || s == "" && strings.Contains(k.Inner, "<") {
			s = k.Inner
		} else if t == "text" {
			s = html.EscapeString(s)
		}
		if len(s) > len(body) {
			body = s
		}
	}
	it.Body = body
	return newsFinish(it, guid)
}

func newsFinish(it newsItem, guid string) (newsItem, bool) {
	text := newsPlain(it.Body)
	if it.Title == "" {
		it.Title = bookread.Clip(text, 80)
	}
	if it.Title == "" {
		return it, false
	}
	it.Title = bookread.Clip(it.Title, 300)
	if it.Sum = bookread.Clip(text, newsText); strings.HasPrefix(it.Title, it.Sum) {
		it.Sum = ""
	}
	if guid == "" {
		guid = it.Link + it.Title
	}
	h := sha1.Sum([]byte(guid))
	it.ID = hex.EncodeToString(h[:8])
	return it, true
}

func newsLink(s string, base *url.URL) string {
	u, err := url.Parse(strings.TrimSpace(s))
	if err != nil || s == "" {
		return ""
	}
	if base != nil {
		u = base.ResolveReference(u)
	}
	if u.Scheme != "http" && u.Scheme != "https" {
		return ""
	}
	return u.String()
}

func newsJSON(b []byte, base *url.URL) (*newsParsed, error) {
	var f struct {
		Version string `json:"version"`
		Title   string `json:"title"`
		Items   []struct {
			ID        any    `json:"id"`
			URL       string `json:"url"`
			Title     string `json:"title"`
			HTML      string `json:"content_html"`
			Text      string `json:"content_text"`
			Summary   string `json:"summary"`
			Published string `json:"date_published"`
			Author    struct {
				Name string `json:"name"`
			} `json:"author"`
			Authors []struct {
				Name string `json:"name"`
			} `json:"authors"`
		} `json:"items"`
	}
	if json.Unmarshal(b, &f) != nil || !strings.Contains(f.Version, "jsonfeed") {
		return nil, errNotFeed
	}
	out := &newsParsed{title: bookread.Clip(newsPlain(f.Title), 80)}
	for _, e := range f.Items {
		it := newsItem{Title: newsPlain(e.Title), Link: newsLink(e.URL, base), At: newsDate(e.Published), Body: e.HTML, By: e.Author.Name}
		if len(e.Authors) > 0 && it.By == "" {
			it.By = e.Authors[0].Name
		}
		if it.Body == "" {
			it.Body = html.EscapeString(e.Text)
		}
		if it.Body == "" {
			it.Body = html.EscapeString(e.Summary)
		}
		id, _ := e.ID.(string)
		if it, ok := newsFinish(it, id); ok && len(out.items) < newsEach*3 {
			out.items = append(out.items, it)
		}
	}
	return out, nil
}

// ---------------------------------------------------------------- the network

func (n *News) get(addr, accept string) (*bookread.WebAnswer, error) {
	u, err := webURL(addr)
	if err != nil {
		return nil, errors.New("That isn’t a web address.")
	}
	req, err := http.NewRequest(http.MethodGet, u.String(), nil)
	if err != nil {
		return nil, errors.New("That isn’t a web address.")
	}
	a, _, err := n.k.Web.do(req, accept, newsMax)
	if err != nil {
		return nil, newsSay(err)
	}
	if a.Status >= 400 {
		return nil, saidNo{u.Hostname(), a.Status}
	}
	if a.Cut { // half a list, or half an article, would be kept for the whole of it
		return nil, errCutOff
	}
	return a, nil
}

// newsSay is an error of the Browser's as a sentence.
func newsSay(err error) error {
	s := err.Error()
	if s == "" {
		return err
	}
	s = strings.ToUpper(s[:1]) + s[1:]
	if !strings.HasSuffix(s, ".") && !strings.HasSuffix(s, "?") {
		s += "."
	}
	return errors.New(s)
}

const newsAccept = "application/rss+xml,application/atom+xml,application/feed+json,application/xml;q=0.9,text/xml;q=0.9,text/html;q=0.8,*/*;q=0.5"

// find gives the feed at an address, or the one a site's page names.
func (n *News) find(addr string) (*newsParsed, string, error) {
	a, err := n.get(addr, newsAccept)
	if err != nil {
		return nil, "", err
	}
	if p, err := newsParse(a.Body, a.URL); err == nil {
		return p, a.URL.String(), nil
	}
	doc, err := html.Parse(bytes.NewReader(a.Body))
	if err != nil {
		return nil, "", errNotFeed
	}
	var to []string
	for _, l := range bookread.Find(doc, atom.Link) {
		t := strings.ToLower(bookread.Attr(l, "type"))
		if strings.Contains(strings.ToLower(bookread.Attr(l, "rel")), "alternate") && (strings.Contains(t, "rss") || strings.Contains(t, "atom") || strings.Contains(t, "feed+json")) {
			if at := newsLink(bookread.Attr(l, "href"), a.URL); at != "" && !strings.Contains(strings.ToLower(bookread.Attr(l, "title")), "comment") {
				to = append(to, at)
			}
		}
	}
	if len(to) == 0 { // the places most sites have it
		for _, p := range []string{"/feed", "/rss", "/feed.xml", "/rss.xml", "/atom.xml"} {
			to = append(to, newsLink(p, a.URL))
		}
	}
	for _, at := range to[:min(len(to), 5)] {
		if a, err := n.get(at, newsAccept); err == nil {
			if p, err := newsParse(a.Body, a.URL); err == nil && len(p.items) > 0 {
				return p, a.URL.String(), nil
			}
		}
	}
	return nil, "", errNotFeed
}

// ---------------------------------------------------------------- feeds

func (n *News) Add(raw, name string) (newsFeed, error) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return newsFeed{}, errors.New("Type the address of a site or of its feed.")
	}
	if !strings.Contains(raw, "://") {
		raw = "https://" + raw
	}
	has := func(at string) bool {
		for _, f := range n.feeds() {
			if f.URL == at {
				return true
			}
		}
		return false
	}
	if has(raw) {
		return newsFeed{}, errors.New("You follow this one already.")
	}
	if len(n.feeds()) >= newsFeeds {
		return newsFeed{}, errors.New("Forty feeds are the most. Remove one first.")
	}
	p, at, err := n.find(raw)
	if err != nil {
		return newsFeed{}, err
	}
	if has(at) {
		return newsFeed{}, errors.New("You follow this one already.")
	}
	u, _ := url.Parse(at)
	now := time.Now().UnixMilli()
	f := newsFeed{ID: randomHex(4), URL: at, Site: strings.TrimPrefix(u.Hostname(), "www."), Whole: true, Added: now, Updated: now}
	if f.Name = bookread.Clip(strings.TrimSpace(name), 60); f.Name == "" {
		f.Name = p.title
	}
	if f.Name == "" {
		f.Name = f.Site
	}
	n.mu.Lock()
	defer n.mu.Unlock()
	f.Count = n.store(f, p.items)
	n.saveFeeds(append(n.feeds(), f))
	return f, nil
}

func (n *News) Remove(id string) error {
	n.mu.Lock()
	defer n.mu.Unlock()
	var out []newsFeed
	for _, f := range n.feeds() {
		if f.ID != id {
			out = append(out, f)
		}
	}
	if len(out) == len(n.feeds()) {
		return errors.New("There is no such feed.")
	}
	if out == nil {
		out = []newsFeed{}
	}
	n.saveFeeds(out)
	_ = os.Remove(n.dir(id + ".json"))
	n.trim()
	return nil
}

// store keeps a feed's articles: the new ones, and the old ones it has
// dropped while there is room. The caller holds mu.
func (n *News) store(f newsFeed, l []newsItem) int {
	now, old, seen := time.Now().UnixMilli(), map[string]newsItem{}, map[string]bool{}
	before := n.items(f.ID)
	for _, it := range before {
		old[it.ID] = it
	}
	var out []newsItem
	for i, it := range l {
		if seen[it.ID] {
			continue
		}
		seen[it.ID] = true
		it.Feed = f.ID
		if it.At == 0 || it.At > now { // no date, or one to come: when it was first seen, in the feed's order
			if it.At = now - int64(i)*1000; old[it.ID].At > 0 {
				it.At = old[it.ID].At
			}
		}
		out = append(out, it)
	}
	for _, it := range before {
		if !seen[it.ID] {
			out = append(out, it)
		}
	}
	sort.SliceStable(out, func(i, j int) bool { return out[i].At > out[j].At })
	if len(out) > newsEach {
		out = out[:newsEach]
	}
	_ = newsWrite(n.dir(f.ID+".json"), out)
	return len(out)
}

// all is every feed's articles (or one's), the newest first, without their text.
func (n *News) all(most int, only string) []newsItem {
	out := []newsItem{}
	for _, f := range n.feeds() {
		if only != "" && f.ID != only {
			continue
		}
		for _, it := range n.items(f.ID) {
			_, err := os.Stat(n.dir("a", it.ID+".json"))
			it.Body, it.Here = "", err == nil
			out = append(out, it)
		}
	}
	sort.SliceStable(out, func(i, j int) bool { return out[i].At > out[j].At })
	if most > 0 && len(out) > most {
		out = out[:most]
	}
	return out
}

func (n *News) kept() map[string]bool {
	var l []struct {
		ID string `json:"id"`
	}
	_ = n.k.KV.GetInto("news", "kept", &l)
	out := map[string]bool{}
	for _, x := range l {
		out[x.ID] = true
	}
	return out
}

// trim forgets the articles no feed has any more, unless kept.
func (n *News) trim() {
	stay := n.kept()
	for _, f := range n.feeds() {
		for _, it := range n.items(f.ID) {
			stay[it.ID] = true
		}
	}
	l, _ := os.ReadDir(n.dir("a"))
	for _, e := range l {
		if id := strings.TrimSuffix(e.Name(), ".json"); !stay[id] {
			_ = os.Remove(n.dir("a", e.Name()))
		}
	}
}

// ---------------------------------------------------------------- an article

var newsID = regexp.MustCompile(`^[0-9a-f]{16}$`)

func (n *News) Article(id string) (*newsArticle, error) {
	if !newsID.MatchString(id) {
		return nil, errors.New("There is no such article.")
	}
	var a newsArticle
	b, err := os.ReadFile(n.dir("a", id+".json"))
	if err == nil && json.Unmarshal(b, &a) == nil && !a.Short {
		return &a, nil
	}
	for _, f := range n.feeds() {
		for _, it := range n.items(f.ID) {
			if it.ID == id {
				return n.make(f, it), nil
			}
		}
	}
	if err == nil && a.ID != "" {
		return &a, nil
	}
	return nil, errors.New("This article has left the Kindle: its feed has forgotten it.")
}

// make sets an article: from its own page when the feed has only a part of
// it, or else what the feed has.
func (n *News) make(f newsFeed, it newsItem) *newsArticle {
	a := &newsArticle{ID: it.ID, Title: it.Title, By: it.By, At: it.At, Feed: f.ID, Name: f.Name, Link: it.Link}
	base, _ := url.Parse(it.Link)
	if base == nil || base.Host == "" {
		base, _ = url.Parse(f.URL)
	}
	own := bookread.WebRead(&bookread.WebAnswer{URL: base, Status: 200, Type: "text/html; charset=utf-8", Body: []byte("<html><body>" + it.Body + "</body></html>")}, true)
	words := func(p *bookread.WebPage) int { return len(strings.Fields(newsPlain(strings.Join(p.Pieces, " ")))) }
	best, count := own, words(own)
	a.Short = f.Whole && it.Link != "" && count < 400
	if a.Short {
		ans, err := n.get(it.Link, webAccept)
		if err != nil {
			a.Why = err.Error()
		} else if p := bookread.WebRead(ans, true); p.Article && words(p) > count {
			best, count, a.Short = p, words(p), false
		} else {
			a.Short = false // there is no more of it
		}
	}
	best.Pieces[0] = newsNoTitle(best.Pieces[0])
	a.HTML, a.Links, a.Pics, a.Lang, a.Words = strings.Join(best.Pieces, ""), best.Links, best.Pics, best.Lang, count
	if count > 0 && (!a.Short || a.Why == "") {
		_ = newsWrite(n.dir("a", it.ID+".json"), a)
	}
	return a
}

var newsH1 = regexp.MustCompile(`(?s)^(\s*(?:<a id="[^"]*"></a>\s*)*)<h1[^>]*>(.*?)</h1>`)

// newsNoTitle takes the article's own title off its top: the page has it.
func newsNoTitle(s string) string {
	m := newsH1.FindStringSubmatchIndex(s)
	if m == nil {
		return s
	}
	return s[:m[3]] + s[m[1]:]
}

// ---------------------------------------------------------------- refreshing

// Refresh asks every feed that is due (or all), then fetches the newest
// articles whole. One at a time: while one runs, or a new site's articles are
// being fetched, the clock's own does nothing, and one somebody asked for
// (force) waits its turn, which is soon: the fetching ahead stops for it.
func (n *News) Refresh(force bool) {
	if !n.run.TryLock() {
		if !force || !n.next.CompareAndSwap(false, true) {
			return
		}
		n.run.Lock()
		n.next.Store(false)
	}
	defer n.run.Unlock()
	hours := n.k.Settings.Float("news.hours")
	if hours <= 0 {
		hours = 3
	}
	every, due := time.Duration(hours*float64(time.Hour)), []newsFeed{}
	for _, f := range n.feeds() {
		if force || ageOf(time.UnixMilli(f.Updated)) >= every {
			due = append(due, f)
		}
	}
	if len(due) == 0 || !force && !n.k.Dev.Status().Online {
		return
	}
	say := func(done, total int, busy bool) {
		n.mu.Lock()
		n.busy = busy
		n.mu.Unlock()
		n.k.Events.Publish("news", map[string]any{"busy": busy, "done": done, "total": total})
	}
	say(0, len(due), true)
	fresh := map[string]bool{}
	for i, f := range due {
		a, err := n.get(f.URL, newsAccept)
		var p *newsParsed
		if err == nil {
			p, err = newsParse(a.Body, a.URL)
		}
		had := map[string]bool{}
		for _, it := range n.items(f.ID) {
			had[it.ID] = true
		}
		n.change(f.ID, func(f *newsFeed) {
			if err != nil {
				f.Error = err.Error()
				return
			}
			f.Error, f.Updated = "", time.Now().UnixMilli()
			f.Count = n.store(*f, p.items)
		})
		if err == nil {
			for _, it := range p.items {
				if !had[it.ID] {
					fresh[it.ID] = true
				}
			}
		}
		if i%3 == 2 {
			say(i+1, len(due), true)
		}
	}
	n.mu.Lock()
	n.trim()
	n.mu.Unlock()
	n.ahead()
	say(len(due), len(due), false)
}

// ahead fetches the newest articles not here yet, so they open with Wi-Fi off.
func (n *News) ahead() {
	// (asked for by Get, which knows no dots, the switch in Settings did nothing until 31 Dec 2026)
	if !n.k.Settings.Bool("news.ahead", true) {
		return
	}
	feeds := map[string]newsFeed{}
	for _, f := range n.feeds() {
		feeds[f.ID] = f
	}
	bad := map[string]int{} // a site that doesn't answer isn't asked forty times
	for _, it := range n.all(newsAhead, "") {
		if n.next.Load() {
			return // the refresh that waits fetches them after
		}
		if f := feeds[it.Feed]; !it.Here && bad[f.ID] < 2 {
			for _, whole := range n.items(f.ID) {
				if whole.ID == it.ID {
					if a := n.make(f, whole); a.Why != "" {
						bad[f.ID]++
					}
					time.Sleep(150 * time.Millisecond)
				}
			}
		}
	}
}

func (n *News) Run() {
	time.Sleep(40 * time.Second)
	for {
		if len(n.feeds()) > 0 {
			n.Refresh(false)
		}
		time.Sleep(10 * time.Minute)
	}
}

// ---------------------------------------------------------------- routes

func (n *News) routes(mux *routeMux) {
	post := func(path string, fn func(w http.ResponseWriter, in newsAsk)) {
		mux.HandleFunc(path, func(w http.ResponseWriter, r *http.Request) {
			var in newsAsk
			if r.Method != http.MethodPost {
				writeErr(w, 405, errors.New("POST only"))
				return
			}
			if err := json.NewDecoder(io.LimitReader(r.Body, 64<<10)).Decode(&in); err != nil && err != io.EOF {
				writeErr(w, 400, errors.New("bad request"))
				return
			}
			fn(w, in)
		})
	}
	mux.HandleFunc("/api/news", func(w http.ResponseWriter, r *http.Request) {
		n.mu.Lock()
		busy := n.busy
		n.mu.Unlock()
		feeds, newest := n.feeds(), int64(0)
		for _, f := range feeds {
			newest = max(newest, f.Updated)
		}
		writeJSON(w, map[string]any{"feeds": feeds, "items": n.all(newsShown, r.URL.Query().Get("feed")), "updated": newest, "busy": busy})
	})
	post("/api/news/add", func(w http.ResponseWriter, in newsAsk) {
		f, err := n.Add(in.URL, in.Name)
		if err != nil {
			writeErr(w, 400, err)
			return
		}
		go func() { // its articles, whole
			n.run.Lock()
			defer n.run.Unlock()
			n.ahead()
			n.k.Events.Publish("news", map[string]any{"busy": false})
		}()
		writeJSON(w, f)
	})
	post("/api/news/feed", func(w http.ResponseWriter, in newsAsk) {
		f, ok := n.change(in.ID, func(f *newsFeed) {
			if s := bookread.Clip(strings.TrimSpace(in.Name), 60); s != "" {
				f.Name = s
			}
			if in.Whole != nil {
				f.Whole = *in.Whole
			}
		})
		if !ok {
			writeErr(w, 404, errors.New("There is no such feed."))
			return
		}
		writeJSON(w, f)
	})
	post("/api/news/remove", func(w http.ResponseWriter, in newsAsk) {
		if err := n.Remove(in.ID); err != nil {
			writeErr(w, 404, err)
			return
		}
		writeJSON(w, map[string]any{"ok": true})
	})
	post("/api/news/refresh", func(w http.ResponseWriter, in newsAsk) {
		if len(n.feeds()) == 0 {
			writeErr(w, 400, errors.New("Follow a site first."))
			return
		}
		if !n.k.Dev.Status().Online {
			writeErr(w, 503, errors.New("The Kindle is offline."))
			return
		}
		go n.Refresh(true)
		writeJSON(w, map[string]any{"ok": true})
	})
	mux.HandleFunc("/api/news/article", func(w http.ResponseWriter, r *http.Request) {
		a, err := n.Article(r.URL.Query().Get("id"))
		if err != nil {
			writeErr(w, 404, err)
			return
		}
		writeJSON(w, a)
	})
}

type newsAsk struct {
	ID    string `json:"id"`
	URL   string `json:"url"`
	Name  string `json:"name"`
	Whole *bool  `json:"whole"`
}
