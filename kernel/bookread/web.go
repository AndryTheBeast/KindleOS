package bookread

import (
	"bytes"
	"fmt"
	"net/url"
	"path"
	"regexp"
	"strconv"
	"strings"
	"time"

	"golang.org/x/net/html"
	"golang.org/x/net/html/atom"
	"golang.org/x/net/html/charset"
)

// A web page, cleaned by the same hands as a book's (clean.go), with what
// only a page has: links and pictures anywhere (by number, in Links and Pics),
// forms, menus folded away, and tables that are only there to place things.
//
// What comes out, on top of a book's:
//
//	<a class="ln" data-u="3">       a link: Links[3]
//	<a class="ln" data-i="top">     a place in this page: <a id="b-top">
//	<img data-f="2" data-w data-h>  a picture: Pics[2]
//	<span class="wf" data-c="4">    a form's field or button: Fields[4]
//	<div class="fold"><p class="ft">Menu · 12 links</p><div class="fb">…</div></div>

type webForm struct {
	Action string `json:"action"`
	Method string `json:"method"`
	Enc    string `json:"enc,omitempty"`
}

type webOption struct {
	Value string `json:"value"`
	Text  string `json:"text"`
}

type webField struct {
	Form    int         `json:"form"`
	Kind    string      `json:"kind"` // text, password, area, select, check, radio, button, hidden
	Name    string      `json:"name"`
	Value   string      `json:"value"`
	Hint    string      `json:"hint,omitempty"`
	On      bool        `json:"on,omitempty"`
	Options []webOption `json:"options,omitempty"`
}

type webClean struct {
	page   *WebPage
	base   *url.URL
	links  map[string]int
	pics   map[string]int
	form   int    // the form we are in, or -1
	began  bool   // past the top of the page: its text has begun
	fold   bool   // in a folded menu
	data   int    // in a table that is one
	curTag string // the link around the blocks we are in
	inA    bool   // a link is open now
	looseA bool   // and it is that one, in a paragraph of our own
}

var (
	webGone    = regexp.MustCompile(`(?i)(^|[\s_-])(visually-?hidden|sr-only|screen-?reader(-text)?|skip-?(link|to|nav)[\w-]*|cookies?-?(banner|consent|notice|bar|law|popup|message|wall|alert|disclaimer|overlay|modal)[\w-]*|consent-?(banner|bar|popup|modal|overlay|manager)[\w-]*|gdpr[\w-]*)([\s_-]|$)`)
	webMenu    = regexp.MustCompile(`(?i)(^|[\s_-])(menu|nav|navbar|navigation|breadcrumbs?|sidebar)([\s_-]|$)`)
	webNoLink  = regexp.MustCompile(`<a class="ln" data-[ui]="[^"]*">\s*</a>`)
	webNoText  = regexp.MustCompile(`<(?:p|h[1-6])(?: class="[^"]*")?>\s*((?:<a id="[^"]*"></a>\s*)*)</(?:p|h[1-6])>`)
	webNoItem  = regexp.MustCompile(`<li(?: class="[^"]*")?>\s*(?:<a id="[^"]*"></a>\s*)*</li>|<[uo]l[^<>]*>\s*</[uo]l>`)
	webSpacer  = regexp.MustCompile(`(?i)placeholder|spacer|(^|[_-])(blank|pixel|clear|transparent|1x1)\.`)
	webLangRe  = regexp.MustCompile(`^[A-Za-z]{2,3}`)
	webRefreRe = regexp.MustCompile(`(?i)^\s*([0-9.]+)\s*[;,]\s*(?:url\s*=\s*)?['"]?([^'"]+)`)
)

const (
	WebMaxParts = 60
	webMaxLinks = 5000
)

func WebRead(a *WebAnswer, reader bool) *WebPage {
	p := WebEmpty(a)
	p.Raw, p.Reader = a, reader
	b := a.Body
	if r, err := charset.NewReader(bytes.NewReader(b), a.Type); err == nil {
		var u bytes.Buffer
		if _, err := u.ReadFrom(r); err == nil {
			b = u.Bytes()
		}
	}
	// without scripts, so what a page says to those who have none is part of it
	doc, err := html.ParseWithOptions(bytes.NewReader(b), html.ParseOptionEnableScripting(false))
	if err != nil {
		p.Pieces = []string{""}
		return p
	}
	PlainMath(doc, mathBreaks)
	w := &webClean{page: p, base: a.URL, links: map[string]int{}, pics: map[string]int{}, form: -1}
	if l := Find(doc, atom.Base); len(l) > 0 {
		if u, err := a.URL.Parse(Attr(l[0], "href")); err == nil && (u.Scheme == "http" || u.Scheme == "https") {
			w.base = u
		}
	}
	if l := Find(doc, atom.Title); len(l) > 0 && TextOf(l[0]) != "" {
		p.Title = Clip(TextOf(l[0]), 300)
	} else if l := Find(doc, atom.H1); len(l) > 0 && TextOf(l[0]) != "" {
		p.Title = Clip(TextOf(l[0]), 300)
	}
	if l := Find(doc, atom.Html); len(l) > 0 {
		if m := webLangRe.FindString(Attr(l[0], "lang")); m != "" {
			p.Lang = strings.ToLower(m)
		}
	}
	webShallow(doc, webMaxDeep)
	webIconNames(doc)
	from := doc
	if m := mainNode(doc); m != nil && m.DataAtom != atom.Body && m.DataAtom != atom.Html && len(TextOf(m)) >= 800 {
		p.Article = true
		if reader {
			from = m
		}
	}
	c := &bookCleaner{b: &Book{}, css: &bookStyles{}, ids: map[string]int{}, space: true, web: w}
	if reader && from != doc {
		if t := Find(from, atom.H1); len(t) == 0 {
			name := cleanTitle(p.Title, p.Site)
			if l := Find(doc, atom.H1); len(l) > 0 && TextOf(l[0]) != "" {
				name = Clip(TextOf(l[0]), 300) // the page's own, outside the article
			}
			c.out.WriteString("<h1>" + html.EscapeString(name) + "</h1>")
		}
	}
	c.walk(from, true)
	c.endLoose()
	if c.out.Len() > 0 || len(c.parts) == 0 {
		c.parts = append(c.parts, c.out.String())
	}
	if len(c.parts) > WebMaxParts {
		c.parts = c.parts[:WebMaxParts]
	}
	p.Pieces = c.parts
	for i := range p.Pieces {
		p.Pieces[i] = webTidy(p.Pieces[i])
	}
	return p
}

const webMaxDeep = 150 // boxes in boxes; a real page has some thirty, and the cleaner stops at 200

// webShallow turns what lies deeper into plain text. Only a page made to stall
// its reader has that, and every look into a box would cost it a walk down.
func webShallow(n *html.Node, deep int) {
	switch n.DataAtom { // text stands in a cell or an item, not in these
	case atom.Table, atom.Tbody, atom.Thead, atom.Tfoot, atom.Tr, atom.Ul, atom.Ol, atom.Dl, atom.Select:
		deep = max(deep, 1)
	}
	if deep > 0 {
		for k := n.FirstChild; k != nil; k = k.NextSibling {
			webShallow(k, deep-1)
		}
		return
	}
	if n.Type != html.ElementNode {
		return
	}
	t := TextOf(n)
	for n.FirstChild != nil {
		n.RemoveChild(n.FirstChild)
	}
	n.AppendChild(&html.Node{Type: html.TextNode, Data: t})
}

// webIconNames: a link that is only a drawing (an svg, a background) says what
// the site calls it for those who can't see it.
func webIconNames(doc *html.Node) {
	for _, a := range Find(doc, atom.A) {
		if Attr(a, "href") == "" || Attr(a, "aria-hidden") == "true" || webAny(a) {
			continue
		}
		name := strings.Join(strings.Fields(Attr(a, "aria-label")), " ")
		if name == "" {
			name = strings.Join(strings.Fields(Attr(a, "title")), " ")
		}
		if name != "" {
			a.AppendChild(&html.Node{Type: html.TextNode, Data: Clip(name, 80)})
		}
	}
}

// webTidy takes out what ended up empty: links, list items and paragraphs with
// nothing in them would still take their room on the page. A paragraph that
// only holds places to jump to leaves the places.
func webTidy(s string) string {
	for i := 0; i < 6; i++ { // an empty list in an empty item in an empty list
		n := len(s)
		s = webNoLink.ReplaceAllString(s, "")
		s = webNoText.ReplaceAllString(s, "$1")
		s = webNoItem.ReplaceAllString(s, "")
		if len(s) == n {
			break
		}
	}
	return s
}

// WebRefresh is where a page sends its reader by itself, or nil.
func WebRefresh(p *WebPage) *url.URL {
	if p.Raw == nil || len(p.Raw.Body) > 64<<10 || !bytes.Contains(bytes.ToLower(p.Raw.Body), []byte("http-equiv")) {
		return nil
	}
	doc, err := html.ParseWithOptions(bytes.NewReader(p.Raw.Body), html.ParseOptionEnableScripting(false))
	if err != nil {
		return nil
	}
	for _, m := range Find(doc, atom.Meta) {
		if !strings.EqualFold(Attr(m, "http-equiv"), "refresh") {
			continue
		}
		if f := webRefreRe.FindStringSubmatch(Attr(m, "content")); f != nil {
			if s, err := strconv.ParseFloat(f[1], 64); err == nil && s <= 5 {
				if u, err := p.Raw.URL.Parse(strings.TrimSpace(f[2])); err == nil && (u.Scheme == "http" || u.Scheme == "https") && u.String() != p.URL {
					return u
				}
			}
		}
	}
	return nil
}

func (w *webClean) abs(ref string) *url.URL {
	ref = strings.TrimSpace(ref)
	if ref == "" || len(ref) > 4000 {
		return nil
	}
	u, err := w.base.Parse(ref)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Hostname() == "" {
		return nil
	}
	return u
}

// link is the opening tag of a link, or "" when it leads nowhere we can go.
func (w *webClean) link(n *html.Node) string {
	href := strings.TrimSpace(Attr(n, "href"))
	u := w.abs(href)
	if u == nil {
		return ""
	}
	if u.Fragment != "" {
		here, there := *w.page.Raw.URL, *u
		here.Fragment, there.Fragment = "", ""
		if here.String() == there.String() {
			return `<a class="ln" data-i="` + html.EscapeString(u.Fragment) + `">`
		}
	} else if href == "#" {
		return ""
	}
	s := u.String()
	i, ok := w.links[s]
	if !ok {
		if i = len(w.page.Links); i >= webMaxLinks {
			return ""
		}
		w.links[s] = i
		w.page.Links = append(w.page.Links, s)
	}
	return fmt.Sprintf(`<a class="ln" data-u="%d">`, i)
}

// countLinks: how many links are in n, and how many letters in them.
func countLinks(n *html.Node) (links, chars int) {
	var walk func(n *html.Node, in bool)
	walk = func(n *html.Node, in bool) {
		if n.Type == html.TextNode && in {
			chars += len(strings.TrimSpace(n.Data))
		}
		if n.DataAtom == atom.A && Attr(n, "href") != "" {
			links, in = links+1, true
		}
		for k := n.FirstChild; k != nil; k = k.NextSibling {
			walk(k, in)
		}
	}
	walk(n, false)
	return links, chars
}

// take handles what only a web page has; true: done with n.
func (w *webClean) take(c *bookCleaner, n *html.Node, split bool) bool {
	if n.DataAtom == atom.Body || n.DataAtom == atom.Html {
		return false
	}
	names := Attr(n, "class") + " " + Attr(n, "id")
	for _, a := range n.Attr {
		if a.Key == "hidden" || a.Key == "aria-hidden" && a.Val == "true" {
			return true
		}
	}
	if webGone.MatchString(names) && len(TextOf(n)) < 4000 {
		return true
	}
	switch n.DataAtom {
	case atom.Noscript: // for those without scripts: us
		if len(TextOf(n)) > 0 || len(Find(n, atom.Img)) > 0 {
			c.kids(n, false)
		}
		return true
	case atom.Table:
		if w.data > 0 || webTable(n) {
			w.data++
			c.block(n, "table", c.css.of(n), false)
			w.data--
			return true
		}
		c.endLoose()
		center := c.center // <center> round it places the boxes, not their words
		c.center = 0
		c.kids(n, split)
		c.endLoose()
		c.center = center
		return true
	case atom.Tr:
		if w.data > 0 {
			return false
		}
		return w.row(c, n, split)
	case atom.Td, atom.Th:
		if w.data > 0 {
			return false
		}
		c.endLoose()
		c.kids(n, split)
		c.endLoose()
		return true
	case atom.Form:
		if w.form >= 0 {
			return false
		}
		u := w.abs(Attr(n, "action"))
		if u == nil {
			u = w.base
			if Attr(n, "action") == "" {
				u = w.page.Raw.URL
			}
		}
		m := strings.ToLower(Attr(n, "method"))
		if m != "post" {
			m = "get"
		}
		w.page.Forms = append(w.page.Forms, webForm{Action: u.String(), Method: m, Enc: strings.ToLower(Attr(n, "enctype"))})
		w.form = len(w.page.Forms) - 1
		c.endLoose()
		c.kids(n, false)
		c.endLoose()
		w.form = -1
		return true
	case atom.Input, atom.Button, atom.Select, atom.Textarea:
		w.field(c, n)
		return true
	case atom.H1, atom.H2, atom.Article, atom.Main:
		w.began = true
	case atom.P:
		w.began = w.began || len(TextOf(n)) > 120
	case atom.Nav, atom.Footer, atom.Aside, atom.Ul, atom.Ol, atom.Div, atom.Section:
		return w.menu(c, n, names)
	}
	return false
}

// menu folds what goes round a page on every page of a site.
func (w *webClean) menu(c *bookCleaner, n *html.Node, names string) bool {
	if w.fold || len(c.open) > 0 || w.form >= 0 {
		return false
	}
	role, title := Attr(n, "role"), ""
	if w.page.Reader { // the article alone goes without them
		named := n.DataAtom == atom.Nav || n.DataAtom == atom.Aside || role == "navigation" || role == "complementary" || webMenu.MatchString(names)
		if !named || len(TextOf(n)) > 4000 {
			return false
		}
		links, chars := countLinks(n)
		return links > 0 && chars*10 >= len(TextOf(n))*4
	}
	switch {
	case n.DataAtom == atom.Nav || role == "navigation":
		title = "Menu"
	case n.DataAtom == atom.Footer || role == "contentinfo":
		title = "Foot of the page"
	case n.DataAtom == atom.Aside || role == "complementary":
		title = "Beside the page"
	case webMenu.MatchString(names):
		title = "Menu"
	case !w.began && n.DataAtom != atom.Section:
		// the links at the top of a page that nothing calls a menu
		if textUpTo(n, 6000) >= 6000 { // the page itself
			return false
		}
		if l, ch := countLinks(n); l < 6 || ch > l*24 || ch*20 < len(TextOf(n))*17 {
			return false
		}
		title = "Menu"
	default:
		return false
	}
	links, chars := countLinks(n)
	all, from := len(TextOf(n)), 0
	if links < 4 || title == "Menu" && chars*10 < all*7 { // a few links, or text that isn't links: shown
		return false
	}
	c.endLoose()
	from = c.out.Len()
	fmt.Fprintf(&c.out, `<div class="fold"><p class="ft">%s · %d links</p><div class="fb">`, title, links)
	w.fold = true
	inside := c.out.Len()
	if n.DataAtom == atom.Ul || n.DataAtom == atom.Ol {
		c.block(n, "ul", c.css.of(n), false)
	} else {
		c.kids(n, false)
	}
	c.endLoose()
	w.fold = false
	if c.out.Len() == inside { // boxes in boxes, and nothing in them
		s := c.out.String()[:from]
		c.out.Reset()
		c.out.WriteString(s)
		return true
	}
	c.out.WriteString("</div></div>")
	return true
}

// webAny: is there anything in it to show?
func webAny(n *html.Node) bool {
	switch n.DataAtom {
	case atom.Img, atom.Input, atom.Select, atom.Textarea, atom.Button:
		return true
	}
	if n.Type == html.TextNode && strings.TrimSpace(n.Data) != "" {
		return true
	}
	for k := n.FirstChild; k != nil; k = k.NextSibling {
		if webAny(k) {
			return true
		}
	}
	return false
}

// textUpTo counts the letters in n, and stops at most.
func textUpTo(n *html.Node, most int) int {
	if n.Type == html.TextNode {
		return len(strings.TrimSpace(n.Data))
	}
	sum := 0
	for k := n.FirstChild; k != nil && sum < most; k = k.NextSibling {
		sum += textUpTo(k, most-sum)
	}
	return sum
}

// webTable: does this table hold facts, or does it only place things?
func webTable(n *html.Node) bool {
	if Attr(n, "role") == "presentation" || len(Find(n, atom.Table)) > 1 {
		return false
	}
	rows, cells, long := 0, 0, 0
	for _, r := range Find(n, atom.Tr) {
		k := 0
		for c := r.FirstChild; c != nil; c = c.NextSibling {
			if c.DataAtom == atom.Td || c.DataAtom == atom.Th {
				k++
				if len(TextOf(c)) > 300 || len(Find(c, atom.Form)) > 0 {
					long++
				}
			}
		}
		if k > 1 {
			rows++
		}
		cells = max(cells, k)
	}
	if len(Find(n, atom.Th)) > 0 {
		return rows > 0 && long == 0
	}
	return rows > 1 && cells > 1 && long == 0 && Attr(n, "border") != "0" && Attr(n, "cellpadding") != "0"
}

// row is a row of a table that only places things: one line when its cells are.
func (w *webClean) row(c *bookCleaner, n *html.Node, split bool) bool {
	c.endLoose()
	line := true
	for k := n.FirstChild; k != nil; k = k.NextSibling {
		line = line && (k.Type != html.ElementNode || TextOf(k) == "" || !hasBlock(k) && len(TextOf(k)) < 300)
	}
	for k := n.FirstChild; k != nil; k = k.NextSibling {
		if k.Type == html.ElementNode && (!line || webAny(k)) {
			c.kids(k, split && !line)
			if !line {
				c.endLoose()
			} else {
				c.write(" ")
			}
		}
	}
	c.endLoose()
	return true
}

func (w *webClean) field(c *bookCleaner, n *html.Node) {
	if w.form < 0 || len(w.page.Fields) > 1000 { // without scripts it does nothing
		return
	}
	for _, a := range n.Attr {
		if a.Key == "disabled" {
			return
		}
	}
	f := webField{Form: w.form, Name: Clip(Attr(n, "name"), 300), Value: Attr(n, "value")}
	for _, k := range []string{"placeholder", "aria-label", "title"} {
		if f.Hint == "" {
			f.Hint = Clip(strings.Join(strings.Fields(Attr(n, k)), " "), 80)
		}
	}
	has := func(n *html.Node, k string) bool {
		for _, a := range n.Attr {
			if a.Key == k {
				return true
			}
		}
		return false
	}
	switch n.DataAtom {
	case atom.Textarea:
		f.Kind, f.Value = "area", strings.TrimPrefix(rawText(n), "\n")
	case atom.Select:
		f.Kind = "select"
		for i, o := range Find(n, atom.Option) {
			if i >= 500 || has(o, "disabled") {
				continue
			}
			v := webOption{Value: Attr(o, "value"), Text: Clip(TextOf(o), 120)}
			if !has(o, "value") {
				v.Value = TextOf(o)
			}
			if has(o, "selected") || len(f.Options) == 0 {
				f.Value = v.Value
			}
			f.Options = append(f.Options, v)
		}
		if len(f.Options) == 0 {
			return
		}
	case atom.Button:
		if t := strings.ToLower(Attr(n, "type")); t != "" && t != "submit" {
			return
		}
		f.Kind = "button"
		if t := TextOf(n); t != "" {
			f.Hint = Clip(t, 60)
		}
	default:
		switch t := strings.ToLower(Attr(n, "type")); t {
		case "hidden", "password":
			f.Kind = t
		case "checkbox", "radio":
			f.Kind, f.On = map[string]string{"checkbox": "check", "radio": "radio"}[t], has(n, "checked")
			if !has(n, "value") {
				f.Value = "on"
			}
		case "submit", "image":
			f.Kind = "button"
			if f.Value != "" {
				f.Hint = Clip(f.Value, 60)
			} else if a := Attr(n, "alt"); a != "" {
				f.Hint = Clip(a, 60)
			}
		case "button", "reset", "file", "range", "color":
			return
		default:
			f.Kind = "text"
		}
	}
	if f.Kind == "button" && f.Hint == "" {
		f.Hint = "Send"
	}
	w.page.Fields = append(w.page.Fields, f)
	if f.Kind == "hidden" {
		return
	}
	c.inText()
	fmt.Fprintf(&c.out, `<span class="wf" data-c="%d"></span>`, len(w.page.Fields)-1)
	c.space = true
}

func rawText(n *html.Node) string {
	var b strings.Builder
	for k := n.FirstChild; k != nil; k = k.NextSibling {
		if k.Type == html.TextNode {
			b.WriteString(k.Data)
		}
	}
	return b.String()
}

// picture: where it is said to be, also when the page would only load it with
// a script. Spots, spacers and logos drawn as code are left out.
func (w *webClean) picture(c *bookCleaner, n *html.Node) {
	src := ""
	for _, k := range []string{"data-src", "data-original", "data-lazy-src", "src"} {
		if v := Attr(n, k); v != "" && !strings.HasPrefix(v, "data:") {
			src = v
			break
		}
	}
	if set := Attr(n, "srcset"); src == "" && set == "" {
		set = Attr(n, "data-srcset")
		if f := strings.Fields(set); len(f) > 0 {
			src = f[0]
		}
	} else if f := strings.Fields(set); src == "" && len(f) > 0 {
		src = f[0]
	}
	u := w.abs(src)
	size := func(k string) int {
		v, _ := strconv.Atoi(strings.TrimSuffix(Attr(n, k), "px"))
		return min(max(v, 0), 20000)
	}
	wd, ht := size("width"), size("height")
	alt := Clip(strings.Join(strings.Fields(Attr(n, "alt")), " "), 200)
	if u == nil || wd > 0 && ht > 0 && (wd <= 32 && ht <= 32 || wd < 4 || ht < 4) {
		return
	}
	if webSpacer.MatchString(path.Base(u.Path)) {
		return
	}
	if strings.HasSuffix(strings.ToLower(u.Path), ".svg") {
		if alt != "" {
			c.write(alt)
		}
		return
	}
	s := u.String()
	if _, twice := w.pics[s]; twice { // again for those without scripts
		return
	}
	w.pics[s] = len(w.page.Pics)
	w.page.Pics = append(w.page.Pics, s)
	c.inText()
	fmt.Fprintf(&c.out, `<img data-f="%d" data-w="%d" data-h="%d" alt="%s">`, len(w.page.Pics)-1, wd, ht, html.EscapeString(alt))
	c.space = false
}

type WebFile struct {
	Name string `json:"name"`
	Type string `json:"type"`
	Size int64  `json:"size,omitempty"`
	Book bool   `json:"book"` // the Library can have it
}

type WebPage struct {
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
	File    *WebFile   `json:"file,omitempty"`
	Pieces  []string   `json:"-"` // HTML is one of these
	Raw     *WebAnswer `json:"-"` // as it came, for the reader view
	At      time.Time  `json:"-"` // when it came
	Cut     bool       `json:"-"` // only a part of it came
}

type WebAnswer struct {
	URL    *url.URL
	Status int
	Type   string
	Body   []byte
	Cut    bool // the connection was lost before all of it had come
}

func WebEmpty(a *WebAnswer) *WebPage {
	p := &WebPage{Cut: a.Cut, URL: a.URL.String(), Status: a.Status, Site: strings.TrimPrefix(a.URL.Hostname(), "www."), Links: []string{}, Pics: []string{}, Forms: []webForm{}, Fields: []webField{}}
	if p.Title, _ = url.PathUnescape(path.Base(a.URL.Path)); p.Title == "/" || p.Title == "." || p.Title == "" {
		p.Title = p.Site
	}
	return p
}
