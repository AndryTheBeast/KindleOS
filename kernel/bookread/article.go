package bookread

// Clean articles from web pages, for "send a link to the Kindle": the page's
// main text as plain paragraphs, without menus, ads, share buttons or
// comments. A small readability heuristic:
//
//  1. drop elements that are never content (scripts, navigation, forms…) and
//     those whose class or id says they're page furniture;
//  2. take the <article> when there's one with real text, else the element
//     whose paragraphs hold the most text (each paragraph scores its parent
//     fully and its grandparent by half);
//  3. read its headings, paragraphs, list items, quotes and code in order.

import (
	"bytes"
	"errors"
	"io"
	"net/url"
	"regexp"
	"strings"
	"unicode/utf8"

	"golang.org/x/net/html"
	"golang.org/x/net/html/atom"
	"golang.org/x/net/html/charset"
)

type Article struct {
	Title  string
	Site   string
	Byline string
	URL    string
	Blocks []string // paragraphs; headings and list items included
}

var ErrNoArticle = errors.New("couldn’t find an article on that page")

var (
	junkRe     = regexp.MustCompile(`(?i)comment|share|social|related|promo|sidebar|footer|masthead|navbar|menu|breadcrumb|subscribe|newsletter|advert|sponsor|cookie|consent|banner|popup|modal|paywall|signup|outbrain|taboola|hatnote|infobox|navbox|reflist|references|footnotes|editsection|catlinks|noprint|metadata|\btoc\b|thumb|sistersitebox|ambox|mw-jump|printfooter`)
	citeRe     = regexp.MustCompile(`\s*\[(\d{1,4}|[a-z]|edit|citation needed|note \d+)\]`)
	endRe      = regexp.MustCompile(`(?i)^(see also|references|notes|notes and references|footnotes|citations|sources|bibliography|further reading|external links|related articles|read more|more stories|comments)$`)
	keepRe     = regexp.MustCompile(`(?i)article|content|story|post-body|entry|main|text`)
	titleSepRe = regexp.MustCompile(`\s+[|–—-]\s+[^|–—-]+$`)
)

var dropTags = map[atom.Atom]bool{
	atom.Script: true, atom.Style: true, atom.Noscript: true, atom.Iframe: true, atom.Svg: true,
	atom.Form: true, atom.Nav: true, atom.Header: true, atom.Footer: true, atom.Aside: true,
	atom.Button: true, atom.Input: true, atom.Select: true, atom.Textarea: true, atom.Template: true,
	atom.Figure: true, atom.Object: true, atom.Embed: true, atom.Canvas: true, atom.Dialog: true,
}

func Attr(n *html.Node, key string) string {
	for _, a := range n.Attr {
		if a.Key == key {
			return a.Val
		}
	}
	return ""
}

// inlineTags join their text to their neighbours' as written ("<b>E</b>,"
// stays "E,"); every other element is a break.
var inlineTags = map[atom.Atom]bool{
	atom.A: true, atom.Abbr: true, atom.B: true, atom.Bdi: true, atom.Bdo: true, atom.Cite: true, atom.Code: true,
	atom.Data: true, atom.Dfn: true, atom.Em: true, atom.I: true, atom.Kbd: true, atom.Mark: true, atom.Q: true,
	atom.S: true, atom.Samp: true, atom.Small: true, atom.Span: true, atom.Strong: true, atom.Sub: true,
	atom.Sup: true, atom.Time: true, atom.U: true, atom.Var: true, atom.Wbr: true, atom.Font: true, atom.Del: true, atom.Ins: true,
}

// oneSpace makes one space of every run of white (as `\s+` finds it). By hand: a page's words are gone
// through many times over, and the pattern took more than half of the time a long page needs.
func oneSpace(s string) string {
	white := func(c byte) bool { return c == ' ' || c == '\n' || c == '\t' || c == '\r' || c == '\f' }
	i := 0
	for i < len(s) && (!white(s[i]) || s[i] == ' ' && (i+1 == len(s) || !white(s[i+1]))) {
		i++
	}
	if i == len(s) {
		return s // nothing to do: nothing is copied
	}
	b := make([]byte, i, len(s))
	copy(b, s)
	for ; i < len(s); i++ {
		if !white(s[i]) {
			b = append(b, s[i])
		} else if i == 0 || !white(s[i-1]) {
			b = append(b, ' ')
		}
	}
	return string(b)
}

// TextOf is the node's text with whitespace collapsed.
func TextOf(n *html.Node) string {
	var b strings.Builder
	var walk func(*html.Node)
	walk = func(n *html.Node) {
		if n.Type == html.TextNode {
			b.WriteString(n.Data)
		}
		brk := n.Type == html.ElementNode && !inlineTags[n.DataAtom]
		if brk {
			b.WriteByte(' ')
		}
		for c := n.FirstChild; c != nil; c = c.NextSibling {
			walk(c)
		}
		if brk {
			b.WriteByte(' ')
		}
	}
	walk(n)
	return strings.TrimSpace(oneSpace(b.String()))
}

// furniture reports page parts that aren't the article, by tag or by name.
func furniture(n *html.Node) bool {
	if n.Type != html.ElementNode {
		return false
	}
	if dropTags[n.DataAtom] {
		return true
	}
	if n.DataAtom == atom.Sup && citeRe.MatchString(TextOf(n)) { // [12]
		return true
	}
	if r := Attr(n, "role"); r == "navigation" || r == "banner" || r == "complementary" || r == "contentinfo" || r == "dialog" {
		return true
	}
	if Attr(n, "hidden") != "" || Attr(n, "aria-hidden") == "true" || strings.Contains(strings.ReplaceAll(Attr(n, "style"), " ", ""), "display:none") {
		return true
	}
	name := Attr(n, "class") + " " + Attr(n, "id")
	switch n.DataAtom { // themes put any words on these
	case atom.Html, atom.Head, atom.Body, atom.Article, atom.Main:
		return false
	}
	return junkRe.MatchString(name) && !keepRe.MatchString(name)
}

func prune(n *html.Node) {
	for c := n.FirstChild; c != nil; {
		next := c.NextSibling
		if c.Type == html.CommentNode || furniture(c) {
			n.RemoveChild(c)
		} else {
			prune(c)
		}
		c = next
	}
}

func Find(n *html.Node, a atom.Atom) []*html.Node {
	var out []*html.Node
	var walk func(*html.Node)
	walk = func(n *html.Node) {
		if n.Type == html.ElementNode && n.DataAtom == a {
			out = append(out, n)
		}
		for c := n.FirstChild; c != nil; c = c.NextSibling {
			walk(c)
		}
	}
	walk(n)
	return out
}

func meta(doc *html.Node, keys ...string) string {
	for _, m := range Find(doc, atom.Meta) {
		k := Attr(m, "property")
		if k == "" {
			k = Attr(m, "name")
		}
		for _, want := range keys {
			if strings.EqualFold(k, want) {
				if v := strings.TrimSpace(Attr(m, "content")); v != "" {
					return v
				}
			}
		}
	}
	return ""
}

// mainNode picks the element that holds the article.
func mainNode(doc *html.Node) *html.Node {
	for _, a := range Find(doc, atom.Article) {
		if utf8.RuneCountInString(TextOf(a)) >= 500 {
			return a
		}
	}
	scores := map[*html.Node]float64{}
	var best *html.Node
	for _, p := range Find(doc, atom.P) {
		t := TextOf(p)
		n := utf8.RuneCountInString(t)
		if n < 40 {
			continue
		}
		s := 1 + float64(strings.Count(t, ",")) + float64(n)/100
		if parent := p.Parent; parent != nil {
			scores[parent] += s
			if best == nil || scores[parent] > scores[best] {
				best = parent
			}
			if gp := parent.Parent; gp != nil {
				scores[gp] += s / 2
				if scores[gp] > scores[best] {
					best = gp
				}
			}
		}
	}
	if best == nil {
		if b := Find(doc, atom.Body); len(b) > 0 {
			return b[0]
		}
		return doc
	}
	// Articles split into <section>s (Wikipedia) score one section best:
	// climb while the parent holds clearly more paragraph text and is still
	// mostly paragraphs.
	base := paraText(best)
	for p := best.Parent; p != nil && p.DataAtom != atom.Body && p.DataAtom != atom.Html; p = p.Parent {
		pt, all := paraText(p), utf8.RuneCountInString(TextOf(p))
		if float64(pt) < 0.4*float64(all) {
			break
		}
		if float64(pt) >= 1.25*float64(base) {
			best, base = p, pt
		}
	}
	return best
}

// paraText counts the runes in a node's real paragraphs.
func paraText(n *html.Node) int {
	total := 0
	for _, p := range Find(n, atom.P) {
		if c := utf8.RuneCountInString(TextOf(p)); c >= 40 {
			total += c
		}
	}
	return total
}

// blocks reads the readable blocks under n in order.
func blocks(n *html.Node) []string {
	var out []string
	var walk func(*html.Node)
	walk = func(n *html.Node) {
		if n.Type != html.ElementNode {
			for c := n.FirstChild; c != nil; c = c.NextSibling {
				walk(c)
			}
			return
		}
		if brParagraphs(n, &out) {
			return
		}
		switch n.DataAtom {
		case atom.P, atom.Blockquote, atom.Pre, atom.H1, atom.H2, atom.H3, atom.H4, atom.H5, atom.H6, atom.Li, atom.Dd, atom.Dt:
			t := TextOf(n)
			if t == "" || linkOnly(n, t) {
				return
			}
			if n.DataAtom == atom.Li {
				t = "• " + t
			}
			out = append(out, t)
			return // its text is taken whole
		case atom.Div, atom.Section:
			// a div that holds text directly (no paragraphs) is a paragraph
			hasBlock := false
			for c := n.FirstChild; c != nil; c = c.NextSibling {
				if c.Type == html.ElementNode {
					switch c.DataAtom {
					case atom.P, atom.Div, atom.Section, atom.Ul, atom.Ol, atom.Blockquote, atom.Pre, atom.H1, atom.H2, atom.H3, atom.H4, atom.Table, atom.Dl:
						hasBlock = true
					}
				}
			}
			if !hasBlock {
				if t := TextOf(n); utf8.RuneCountInString(t) >= 40 && !linkOnly(n, t) {
					out = append(out, t)
				}
				return
			}
		}
		for c := n.FirstChild; c != nil; c = c.NextSibling {
			walk(c)
		}
	}
	walk(n)
	return out
}

// linkOnly reports a block that is all link (a "related story" teaser):
// nothing to read on a Kindle, where links can't be followed.
func linkOnly(n *html.Node, text string) bool {
	for p := n.Parent; p != nil; p = p.Parent {
		if p.Type == html.ElementNode && p.DataAtom == atom.A {
			return true // a card: the whole block is one link
		}
	}
	in := 0
	for _, a := range Find(n, atom.A) {
		in += utf8.RuneCountInString(TextOf(a))
	}
	return in > 0 && float64(in) >= 0.9*float64(utf8.RuneCountInString(text))
}

// brParagraphs handles old pages that write paragraphs as text broken by
// <br><br> rather than in <p>s: an element with text of its own and line
// breaks gives one block per run of text between double breaks.
func brParagraphs(n *html.Node, out *[]string) bool {
	if n.DataAtom == atom.P || n.DataAtom == atom.Li || n.DataAtom == atom.Pre {
		return false
	}
	// count breaks and text through inline elements (<font>, <span>…)
	brs, own := 0, 0
	var count func(*html.Node)
	count = func(n *html.Node) {
		for c := n.FirstChild; c != nil; c = c.NextSibling {
			switch {
			case c.Type == html.ElementNode && c.DataAtom == atom.Br:
				brs++
			case c.Type == html.TextNode:
				own += utf8.RuneCountInString(strings.TrimSpace(c.Data))
			case c.Type == html.ElementNode && inlineTags[c.DataAtom]:
				count(c)
			}
		}
	}
	count(n)
	if brs < 2 || own < 200 {
		return false
	}
	var cur strings.Builder
	breaks := 0
	flush := func() {
		if t := strings.TrimSpace(oneSpace(cur.String())); t != "" {
			*out = append(*out, t)
		}
		cur.Reset()
	}
	var walk func(*html.Node)
	walk = func(n *html.Node) {
		for c := n.FirstChild; c != nil; c = c.NextSibling {
			switch {
			case c.Type == html.ElementNode && c.DataAtom == atom.Br:
				if breaks++; breaks == 2 {
					flush()
				}
				cur.WriteByte(' ')
			case c.Type == html.TextNode:
				cur.WriteString(c.Data)
				if strings.TrimSpace(c.Data) != "" {
					breaks = 0
				}
			case c.Type == html.ElementNode && inlineTags[c.DataAtom]:
				walk(c)
			case c.Type == html.ElementNode:
				flush()
				*out = append(*out, blocks(c)...)
				breaks = 0
			}
		}
	}
	walk(n)
	flush()
	return true
}

// cleanTitle drops a " | Site" or " - Site" tail the page title often has.
func cleanTitle(t, site string) string {
	t = strings.TrimSpace(oneSpace(t))
	if site != "" && strings.HasSuffix(strings.ToLower(t), strings.ToLower(site)) {
		if c := titleSepRe.ReplaceAllString(t, ""); c != "" {
			return c
		}
	}
	return t
}

// ExtractArticle reads an HTML page (in any charset the page declares).
func ExtractArticle(r io.Reader, contentType string, page *url.URL) (*Article, error) {
	raw, err := io.ReadAll(io.LimitReader(r, 10<<20))
	if err != nil {
		return nil, err
	}
	utf, err := charset.NewReader(bytes.NewReader(raw), contentType)
	if err != nil {
		utf = bytes.NewReader(raw)
	}
	doc, err := html.Parse(utf)
	if err != nil {
		return nil, err
	}
	PlainMath(doc, mathSpaces)
	RaiseAll(doc)
	a := &Article{URL: page.String()}
	a.Site = meta(doc, "og:site_name", "application-name")
	if a.Site == "" {
		a.Site = strings.TrimPrefix(page.Hostname(), "www.")
	}
	a.Byline = meta(doc, "author", "article:author", "parsely-author")
	if strings.HasPrefix(a.Byline, "http") {
		a.Byline = "" // some sites put a profile URL there
	}
	a.Title = meta(doc, "og:title", "twitter:title")
	if a.Title == "" {
		if t := Find(doc, atom.Title); len(t) > 0 {
			a.Title = TextOf(t[0])
		}
	}
	if host := strings.TrimPrefix(page.Hostname(), "www."); a.Site == host {
		// no site name given: "Title - Wikipedia" on en.wikipedia.org names it
		if m := titleSepRe.FindString(a.Title); m != "" {
			seg := strings.TrimSpace(strings.TrimLeft(strings.TrimSpace(m), "|–—-"))
			key := strings.ToLower(strings.ReplaceAll(seg, " ", ""))
			if key != "" && strings.Contains(strings.ToLower(host), key) {
				a.Site = seg
			}
		}
	}
	a.Title = cleanTitle(a.Title, a.Site)

	prune(doc)
	// "Post - Blog Name": the page's own heading says which part is the title
	if m := titleSepRe.FindString(a.Title); m != "" {
		head := strings.TrimSpace(strings.TrimSuffix(a.Title, m))
		for _, h := range Find(doc, atom.H1) {
			if strings.EqualFold(TextOf(h), head) {
				if a.Site == strings.TrimPrefix(page.Hostname(), "www.") {
					a.Site = strings.TrimSpace(strings.TrimLeft(strings.TrimSpace(m), "|–—-"))
				}
				a.Title = head
				break
			}
		}
	}
	var body []string
	for i, b := range blocks(mainNode(doc)) {
		if i >= 3 && endRe.MatchString(strings.Trim(b, " •:")) {
			break // See also, References and the rest are not the article
		}
		if b = strings.TrimSpace(citeRe.ReplaceAllString(b, "")); b != "" && b != "•" {
			body = append(body, b)
		}
	}
	// the first heading is usually the title again
	for len(body) > 0 && strings.EqualFold(strings.Trim(body[0], " •"), a.Title) {
		body = body[1:]
	}
	if a.Title == "" && len(body) > 0 && utf8.RuneCountInString(body[0]) < 120 {
		a.Title, body = body[0], body[1:]
	}
	if a.Title == "" {
		a.Title = a.Site
	}
	n := 0
	for _, b := range body {
		n += utf8.RuneCountInString(b)
	}
	if n < 200 {
		return nil, ErrNoArticle
	}
	a.Blocks = body
	return a, nil
}

// Words is the article's word count.
func (a *Article) Words() int {
	n := 0
	for _, b := range a.Blocks {
		n += len(strings.Fields(b))
	}
	return n
}

// Text is the article as a plain-text file: the title, where it's from, the
// address, then the paragraphs with blank lines between them.
func (a *Article) Text() string {
	var b strings.Builder
	b.WriteString(a.Title + "\n\n")
	src := a.Site
	if a.Byline != "" {
		src += " · " + a.Byline
	}
	b.WriteString(src + "\n" + a.URL + "\n\n")
	for _, p := range a.Blocks {
		b.WriteString(p + "\n\n")
	}
	return strings.TrimRight(b.String(), "\n") + "\n"
}
