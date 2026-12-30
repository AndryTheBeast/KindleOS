package bookread

import (
	"bytes"
	"fmt"
	"image"
	"regexp"
	"strconv"
	"strings"
	"unicode/utf8"

	"golang.org/x/net/html"
	"golang.org/x/net/html/atom"
	"golang.org/x/net/html/charset"
)

// A book's text file, made plain: paragraphs, headings, lists, quotes,
// tables, pictures, italics and bold, and links inside the book. Everything
// else goes: scripts, forms, frames, addresses outside, the book's own fonts
// and sizes (those are the reader's to choose). Of the book's styles only what
// carries meaning stays: italic, bold, small capitals, centred, right, no
// indent, set in, hidden.
//
// In the shell's HTML: class c centred, r right, n no indent, q set in, sc
// small capitals; <a data-p data-i> a link to a part and an id in it;
// <img data-f> a picture; ids are "b-" and the book's own.

var (
	bookEmptyTag = regexp.MustCompile(`<([a-zA-Z][a-zA-Z0-9]*)((?:\s[^<>]*?)?)\s*/>`)
	bookVoid     = map[string]bool{"br": true, "hr": true, "img": true, "image": true, "meta": true, "link": true, "col": true, "input": true, "wbr": true, "area": true, "base": true, "embed": true, "source": true, "track": true, "param": true}
	bookXMLEnc   = regexp.MustCompile(`^\s*<\?xml[^>]*encoding\s*=\s*["']([A-Za-z0-9_\-]+)["']`)
	// a title that is only a line of text: "Chapter 3", "CAPITOLO IV: The storm", "Epilogue"
	bookTitle = regexp.MustCompile(`(?i)^((chapter|chapitre|capitolo|cap[ií]tulo|kapitel|part|parte|partie|teil|book|libro|livre|buch)\s+([0-9]{1,3}|[ivxlc]{1,8}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|primo|prima|secondo|seconda|terzo|terza)([.:]?|[.:\s–—-]+\S.{0,60}[^.,;])|prologue|epilogue|prologo|epilogo|prólogo|epílogo|prolog|epilog|foreword|preface|prefazione|introduction|introduzione|afterword|postfazione)$`)
	bookIDOK  = regexp.MustCompile(`^[^\s"'<>&]{1,120}$`)
)

// bookUTF8 is the file in UTF-8, with <p/> and <title/> (XHTML) written the
// way HTML understands: otherwise an empty title swallows the whole chapter.
func bookUTF8(b []byte) []byte {
	b = bytes.TrimPrefix(b, []byte("\xef\xbb\xbf"))
	label := ""
	switch {
	case bytes.HasPrefix(b, []byte("\xff\xfe")):
		label = "utf-16le"
	case bytes.HasPrefix(b, []byte("\xfe\xff")):
		label = "utf-16be"
	case !utf8.Valid(b):
		label = "windows-1252"
		if m := bookXMLEnc.FindSubmatch(b[:min(len(b), 200)]); m != nil && !strings.EqualFold(string(m[1]), "utf-8") {
			label = string(m[1])
		}
	}
	if label != "" {
		if e, _ := charset.Lookup(label); e != nil {
			if u, err := e.NewDecoder().Bytes(b); err == nil {
				b = bytes.TrimPrefix(u, []byte("\xef\xbb\xbf"))
			}
		}
	}
	return bookEmptyTag.ReplaceAllFunc(b, func(m []byte) []byte {
		s := bookEmptyTag.FindSubmatch(m)
		if bookVoid[strings.ToLower(string(s[1]))] {
			return m
		}
		return []byte("<" + string(s[1]) + string(s[2]) + "></" + string(s[1]) + ">")
	})
}

// ---------------------------------------------------------------- styles

type bookStyle struct{ italic, bold, caps, align, indent, set, hide int8 } // 0: not said

const (
	alignC = 1
	alignR = 2
	alignL = 3
	no     = -1
	yes    = 1
)

type bookStyles struct {
	rules map[string]bookStyle // "p", ".note", "p.note"
}

var (
	cssComment = regexp.MustCompile(`(?s)/\*.*?\*/`)
	cssAt      = regexp.MustCompile(`@[a-zA-Z\-]+[^{};]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}`) // @media, @font-face, @page
	cssRule    = regexp.MustCompile(`([^{}]+)\{([^{}]*)\}`)
	cssSimple  = regexp.MustCompile(`^([a-zA-Z][a-zA-Z0-9]*)?(\.[A-Za-z0-9_\-]+)?$`)
	cssLen     = regexp.MustCompile(`^(-?[0-9.]+)(em|rem|ex|px|pt|%)?$`)
)

func (s *bookStyles) add(css string) {
	if s.rules == nil {
		s.rules = map[string]bookStyle{}
	}
	for _, m := range cssRule.FindAllStringSubmatch(cssAt.ReplaceAllString(cssComment.ReplaceAllString(css, ""), ""), -1) {
		var st bookStyle
		st.read(m[2])
		if st == (bookStyle{}) {
			continue
		}
		for _, sel := range strings.Split(m[1], ",") {
			sel = strings.TrimSpace(sel)
			if sel == "" || !cssSimple.MatchString(sel) || len(s.rules) > 5000 {
				continue
			}
			i := strings.IndexByte(sel, '.')
			if i < 0 {
				sel = strings.ToLower(sel)
			} else {
				sel = strings.ToLower(sel[:i]) + sel[i:]
			}
			old := s.rules[sel]
			old.over(st)
			s.rules[sel] = old
		}
	}
}

func (s *bookStyles) copy() *bookStyles {
	n := &bookStyles{rules: make(map[string]bookStyle, len(s.rules))}
	for k, v := range s.rules {
		n.rules[k] = v
	}
	return n
}

func (s *bookStyle) read(decls string) {
	flag := func(on bool) int8 {
		if on {
			return yes
		}
		return no
	}
	size := func(v string) (float64, bool) { // in em
		m := cssLen.FindStringSubmatch(v)
		if m == nil {
			return 0, false
		}
		f, err := strconv.ParseFloat(m[1], 64)
		switch m[2] {
		case "px":
			f /= 16
		case "pt":
			f /= 12
		case "%":
			f /= 3
		}
		return f, err == nil
	}
	for _, d := range strings.Split(decls, ";") {
		k, v, ok := strings.Cut(d, ":")
		if !ok {
			continue
		}
		k = strings.ToLower(strings.TrimSpace(k))
		v = strings.TrimSpace(strings.TrimSuffix(strings.ToLower(strings.TrimSpace(v)), "!important"))
		switch k {
		case "font-style":
			s.italic = flag(v == "italic" || v == "oblique")
		case "font-weight":
			n, _ := strconv.Atoi(v)
			s.bold = flag(v == "bold" || v == "bolder" || n >= 600)
		case "font-variant", "font-variant-caps":
			s.caps = flag(strings.Contains(v, "small-caps"))
		case "text-align":
			s.align = map[string]int8{"center": alignC, "right": alignR, "end": alignR, "left": alignL, "justify": alignL, "start": alignL}[v]
		case "text-indent":
			if f, ok := size(v); ok {
				s.indent = flag(f > 0)
			}
		case "margin-left", "padding-left":
			if f, ok := size(v); ok && f >= 1 {
				s.set = yes
			}
		case "margin":
			if f := strings.Fields(v); len(f) > 1 {
				if n, ok := size(f[len(f)-1]); ok && len(f) != 3 && n >= 1 {
					s.set = yes
				}
			}
		case "display":
			s.hide = flag(v == "none")
		}
	}
}

func (s *bookStyle) over(o bookStyle) {
	put := func(a *int8, b int8) {
		if b != 0 {
			*a = b
		}
	}
	put(&s.italic, o.italic)
	put(&s.bold, o.bold)
	put(&s.caps, o.caps)
	put(&s.align, o.align)
	put(&s.indent, o.indent)
	put(&s.set, o.set)
	put(&s.hide, o.hide)
}

func (s *bookStyles) of(n *html.Node) bookStyle {
	tag := strings.ToLower(n.Data)
	st := s.rules[tag]
	cl := strings.Fields(Attr(n, "class"))
	for _, c := range cl {
		st.over(s.rules["."+c])
	}
	for _, c := range cl {
		st.over(s.rules[tag+"."+c])
	}
	if v := Attr(n, "style"); v != "" {
		st.read(v)
	}
	if a := strings.ToLower(Attr(n, "align")); a == "center" {
		st.align = alignC
	} else if a == "right" {
		st.align = alignR
	}
	return st
}

// ---------------------------------------------------------------- the text

var bookDrop = map[atom.Atom]bool{
	atom.Head: true, atom.Script: true, atom.Style: true, atom.Noscript: true, atom.Iframe: true, atom.Object: true, atom.Embed: true,
	atom.Form: true, atom.Input: true, atom.Button: true, atom.Select: true, atom.Textarea: true, atom.Template: true,
	atom.Audio: true, atom.Video: true, atom.Canvas: true, atom.Title: true, atom.Link: true, atom.Meta: true, atom.Frame: true, atom.Frameset: true,
}

// blocks that hold text themselves, and those that hold other blocks
var bookText = map[atom.Atom]string{
	atom.P: "p", atom.H1: "h1", atom.H2: "h2", atom.H3: "h3", atom.H4: "h4", atom.H5: "h5", atom.H6: "h6",
	atom.Li: "li", atom.Dt: "p", atom.Dd: "p", atom.Pre: "pre", atom.Td: "td", atom.Th: "th", atom.Caption: "p", atom.Figcaption: "p", atom.Address: "p", atom.Summary: "p",
}
var bookHold = map[atom.Atom]string{atom.Ul: "ul", atom.Ol: "ol", atom.Table: "table", atom.Tr: "tr", atom.Blockquote: "blockquote"}

var bookThrough = map[atom.Atom]bool{ // blocks of no meaning: only their insides count
	atom.Body: true, atom.Div: true, atom.Section: true, atom.Article: true, atom.Aside: true, atom.Header: true, atom.Footer: true, atom.Main: true, atom.Nav: true,
	atom.Figure: true, atom.Dl: true, atom.Tbody: true, atom.Thead: true, atom.Tfoot: true, atom.Center: true, atom.Details: true, atom.Hgroup: true, atom.Html: true, atom.Colgroup: true,
}

var bookInline = map[atom.Atom]string{
	atom.B: "b", atom.Strong: "b", atom.I: "i", atom.Em: "i", atom.Cite: "i", atom.Dfn: "i", atom.Var: "i",
	atom.Sup: "sup", atom.Sub: "sub", atom.Small: "small", atom.Code: "code", atom.Tt: "code", atom.Kbd: "code", atom.Samp: "code",
	atom.U: "u", atom.S: "s", atom.Strike: "s", atom.Del: "s",
}

type bookCleaner struct {
	b      *Book
	css    *bookStyles
	z      Box
	web    *webClean // a web page, not a book (web.go)
	name   string
	out    strings.Builder
	links  int // how much of out is links: they are known only once every file was laid
	parts  []string
	ids    map[string]int
	wait   []string // ids for whatever comes next
	open   []string // the blocks open now
	loose  bool     // a <p> of our own is open, for text outside any block
	space  bool     // the text so far ends in a space (or a block just began)
	inPre  int
	deep   int
	center int8 // what a surrounding <div> says of the text in it
	noind  bool
	set    bool
}

// clean gives file i of the book in one piece, or cut between paragraphs when
// it is long, and in which piece each id is.
// shallow leaves out the boxes of a page that has hundreds of them inside one
// another: the parser looks through all that are open at each new one, and a
// file made to do harm (300,000 deep) kept it busy for hours.
func shallow(raw []byte) []byte {
	open := 0
	for i := 0; ; {
		j := bytes.IndexByte(raw[i:], '<')
		if j < 0 {
			return raw
		}
		if i += j + 1; i < len(raw) && raw[i] == '/' {
			open--
		} else if open++; open > 2000 { // (or it only has many <br>)
			break
		}
	}
	const most = 300
	var out bytes.Buffer
	t := html.NewTokenizer(bytes.NewReader(raw))
	var in []atom.Atom
	left := map[atom.Atom]int{}
	for {
		k := t.Next()
		if k == html.ErrorToken {
			return out.Bytes()
		}
		r := append([]byte(nil), t.Raw()...)
		if k == html.StartTagToken || k == html.EndTagToken {
			n, _ := t.TagName()
			switch a := atom.Lookup(n); a {
			case atom.Br, atom.Img, atom.Hr, atom.Meta, atom.Link, atom.Input, atom.Col, atom.Wbr, atom.P, atom.Li, atom.Dd, atom.Dt, atom.Tr, atom.Td, atom.Th:
			default:
				if k == html.StartTagToken {
					if len(in) >= most {
						left[a]++
						continue
					}
					in = append(in, a)
				} else if left[a] > 0 {
					left[a]--
					continue
				} else {
					for i := len(in) - 1; i >= 0 && i > len(in)-20; i-- {
						if in[i] == a {
							in = in[:i]
							break
						}
					}
				}
			}
		}
		out.Write(r)
	}
}

func (b *Book) Clean(z Box, i int) ([]string, map[string]int, error) {
	raw, err := ReadEntry(z, b.names[i], TextMax)
	if err != nil {
		return nil, nil, err
	}
	doc, err := html.Parse(bytes.NewReader(shallow(bookUTF8(raw))))
	if err != nil {
		return nil, nil, ErrBad
	}
	PlainMath(doc, mathBreaks)
	c := &bookCleaner{b: b, z: z, name: b.names[i], ids: map[string]int{}, space: true, css: b.css}
	if own := Find(doc, atom.Style); len(own) > 0 { // the file's own style, on top of the book's
		c.css = b.css.copy()
		for _, s := range own {
			if s.FirstChild != nil {
				c.css.add(s.FirstChild.Data)
			}
		}
	}
	split := len(raw) > bookSplit
	c.walk(doc, split)
	c.endLoose()
	if c.out.Len() > 0 || len(c.parts) == 0 {
		c.parts = append(c.parts, c.out.String())
	}
	if !split {
		c.parts = []string{strings.Join(c.parts, "")}
	}
	for _, id := range c.wait {
		c.ids[id] = len(c.parts) - 1
	}
	return c.parts, c.ids, nil
}

func (c *bookCleaner) text() bool { // is text allowed right here?
	if c.loose || len(c.open) == 0 {
		return c.loose
	}
	switch c.open[len(c.open)-1] {
	case "ul", "ol", "table", "tr", "blockquote":
		return false
	}
	return true
}

func (c *bookCleaner) class(st bookStyle, tag string) string {
	var l []string
	align, noind := st.align, st.indent == no
	if align == 0 {
		align = c.center
	}
	if c.noind && st.indent == 0 {
		noind = true
	}
	switch align {
	case alignC:
		l = append(l, "c")
	case alignR:
		l = append(l, "r")
	}
	if tag == "p" {
		if noind {
			l = append(l, "n")
		}
		if st.set == yes || c.set {
			l = append(l, "q")
		}
	}
	if st.caps == yes {
		l = append(l, "sc")
	}
	if len(l) == 0 {
		return ""
	}
	return ` class="` + strings.Join(l, " ") + `"`
}

func (c *bookCleaner) flushIDs() {
	for _, id := range c.wait {
		c.ids[id] = len(c.parts)
		c.out.WriteString(`<a id="b-` + html.EscapeString(id) + `"></a>`)
	}
	c.wait = c.wait[:0]
}

func (c *bookCleaner) endLoose() {
	if c.loose {
		if c.web != nil && c.web.looseA {
			c.out.WriteString("</a>")
			c.web.looseA, c.web.inA = false, false
		}
		c.out.WriteString("</p>")
		c.loose = false
	}
	c.space = true
}

func (c *bookCleaner) inText() {
	if !c.text() {
		c.out.WriteString("<p" + c.class(bookStyle{}, "p") + ">")
		c.loose, c.space = true, true
		if c.web != nil && c.web.curTag != "" && !c.web.inA {
			c.out.WriteString(c.web.curTag)
			c.web.looseA, c.web.inA = true, true
		}
	}
	c.flushIDs()
}

func (c *bookCleaner) kids(n *html.Node, split bool) {
	for k := n.FirstChild; k != nil; k = k.NextSibling {
		c.walk(k, split)
	}
}

func hasBlock(n *html.Node) bool {
	for k := n.FirstChild; k != nil; k = k.NextSibling {
		if k.Type != html.ElementNode {
			continue
		}
		if bookText[k.DataAtom] != "" || bookHold[k.DataAtom] != "" || bookThrough[k.DataAtom] || k.DataAtom == atom.Hr || hasBlock(k) {
			return true
		}
	}
	return false
}

func (c *bookCleaner) walk(n *html.Node, split bool) {
	if c.deep > 200 { // a page of a thousand boxes in each other
		return
	}
	c.deep++
	defer func() { c.deep-- }()
	switch n.Type {
	case html.DocumentNode:
		c.kids(n, split)
		return
	case html.TextNode:
		c.write(n.Data)
		return
	case html.ElementNode:
	default:
		return
	}
	if c.web != nil && c.web.take(c, n, split) {
		return
	}
	if bookDrop[n.DataAtom] {
		return
	}
	st := c.css.of(n)
	if st.hide == yes {
		return
	}
	id := Attr(n, "id")
	if id == "" && n.DataAtom == atom.A {
		id = Attr(n, "name")
	}
	if bookIDOK.MatchString(id) {
		c.wait = append(c.wait, id)
	}
	tag := bookText[n.DataAtom]
	through := bookThrough[n.DataAtom]
	if through && n.DataAtom != atom.Body && !hasBlock(n) && TextOf(n) != "" {
		tag, through = "p", false // <div>one line</div>
	}
	switch {
	case n.DataAtom == atom.Br:
		if c.text() {
			c.out.WriteString("<br>")
			c.space = true
		}
	case n.DataAtom == atom.Hr:
		c.endLoose()
		c.out.WriteString("<hr>")
	case n.DataAtom == atom.Img || n.Data == "image":
		c.picture(n)
	case through:
		c.endLoose()
		center, noind, set := c.center, c.noind, c.set
		if st.align != 0 {
			c.center = st.align
		}
		if n.DataAtom == atom.Center || n.DataAtom == atom.Figure {
			c.center = alignC
		}
		c.noind = c.noind || st.indent == no
		c.set = c.set || st.set == yes && n.DataAtom != atom.Body
		c.kids(n, split)
		c.endLoose()
		c.center, c.noind, c.set = center, noind, set
	case tag != "" || bookHold[n.DataAtom] != "":
		if tag == "" {
			tag = bookHold[n.DataAtom]
		}
		c.block(n, tag, st, split)
	default:
		c.inline(n, st)
	}
	// Between two paragraphs of a long file: here it can be cut. Where doesn't depend on its links: when
	// the book is opened (lay) those to later files aren't known yet, and when it is read they are. Until
	// 30 Dec 2026 that made a piece more than the book knew of, and the end of such a file never showed.
	if split && len(c.open) == 0 && !c.loose && c.out.Len()-c.links > PartMin {
		c.parts = append(c.parts, c.out.String())
		c.out.Reset()
		c.links = 0
	}
}

func (c *bookCleaner) block(n *html.Node, tag string, st bookStyle, split bool) {
	c.endLoose()
	// a row outside a table, a list item outside a list: as text
	parent := ""
	if len(c.open) > 0 {
		parent = c.open[len(c.open)-1]
	}
	switch {
	case tag == "li" && parent != "ul" && parent != "ol", (tag == "td" || tag == "th") && parent != "tr":
		tag = "p"
	case tag == "tr" && parent != "table":
		c.kids(n, split)
		return
	case tag == "p" && (parent == "p" || strings.HasPrefix(parent, "h")): // no paragraph in a paragraph
		c.kids(n, split)
		return
	}
	if (tag == "p" || tag[0] == 'h') && TextOf(n) == "" && len(Find(n, atom.Img)) == 0 && len(findData(n, "image")) == 0 {
		return // an empty line is the reader's own spacing
	}
	fresh := ""
	if (tag == "p" || tag == "h2") && parent == "" && bookTitle.MatchString(TextOf(n)) {
		linked := false // a line of the book's own contents page isn't a title
		for _, a := range Find(n, atom.A) {
			linked = linked || Attr(a, "href") != ""
		}
		if !linked {
			tag, fresh = "h2", ` data-new="1"` // reader.js begins a page with it
		}
	}
	c.out.WriteString("<" + tag + c.class(st, tag) + fresh)
	if tag == "ol" {
		if v, err := strconv.Atoi(Attr(n, "start")); err == nil && v > 1 && v < 100000 {
			fmt.Fprintf(&c.out, ` start="%d"`, v)
		}
	}
	if v, err := strconv.Atoi(Attr(n, "colspan")); (tag == "td" || tag == "th") && err == nil && v > 1 && v <= 50 {
		fmt.Fprintf(&c.out, ` colspan="%d"`, v)
	}
	c.out.WriteString(">")
	c.open = append(c.open, tag)
	c.space = true
	if c.text() {
		c.flushIDs()
	}
	if tag == "pre" {
		c.inPre++
	}
	// what the paragraph is in only says how it is set, not what is in it
	center, noind, set := c.center, c.noind, c.set
	if tag != "blockquote" {
		c.center = 0
	}
	c.noind, c.set = false, false
	whole := c.web != nil && c.web.curTag != "" && !c.web.inA && c.text() && !hasBlock(n)
	if whole {
		c.out.WriteString(c.web.curTag)
		c.web.inA = true
	}
	c.wrap(st, tag[0] == 'h' || tag == "th", func() { c.kids(n, false) })
	if whole {
		c.out.WriteString("</a>")
		c.web.inA = false
	}
	c.endLoose()
	c.center, c.noind, c.set = center, noind, set
	if tag == "pre" {
		c.inPre--
	}
	c.open = c.open[:len(c.open)-1]
	c.out.WriteString("</" + tag + ">")
	c.space = true
}

// wrap writes <i> and <b> for what a style says.
func (c *bookCleaner) wrap(st bookStyle, bold bool, fn func()) {
	b, i := st.bold == yes && !bold, st.italic == yes
	if (b || i) && !c.text() {
		b, i = false, false
	}
	if b {
		c.out.WriteString("<b>")
	}
	if i {
		c.out.WriteString("<i>")
	}
	fn()
	if i {
		c.out.WriteString("</i>")
	}
	if b {
		c.out.WriteString("</b>")
	}
}

func (c *bookCleaner) inline(n *html.Node, st bookStyle) {
	if hasBlock(n) { // <a><p>…: the blocks matter more
		if c.web != nil && n.DataAtom == atom.A && c.web.curTag == "" {
			c.web.curTag = c.web.link(n) // each block in it is the link
			c.kids(n, false)
			c.endLoose()
			c.web.curTag = ""
			return
		}
		c.kids(n, false)
		return
	}
	if TextOf(n) == "" && len(Find(n, atom.Img)) == 0 && len(findData(n, "image")) == 0 {
		if n.FirstChild != nil {
			c.write(" ")
		}
		return
	}
	c.inText()
	open, end := "", ""
	if t := bookInline[n.DataAtom]; t != "" {
		if !(t == "i" && st.italic == no || t == "b" && st.bold == no) {
			open, end = "<"+t+">", "</"+t+">"
		}
		if t == "i" {
			st.italic = 0
		}
		if t == "b" {
			st.bold = 0
		}
	}
	if st.caps == yes {
		open, end = open+`<span class="sc">`, "</span>"+end
	}
	if n.DataAtom == atom.A && c.web != nil {
		if a := c.web.link(n); a != "" && !c.web.inA {
			open, end = open+a, "</a>"+end
			c.web.inA = true
			defer func() { c.web.inA = false }()
		}
	} else if n.DataAtom == atom.A {
		name, id := bookRef(c.name, Attr(n, "href"))
		if p, ok := c.b.where(name, id); ok && Attr(n, "href") != "" {
			a := fmt.Sprintf(`<a class="ln" data-p="%d" data-i="%s">`, p, html.EscapeString(id))
			c.links += len(a) + len("</a>")
			open += a
			end = "</a>" + end
		}
	}
	c.out.WriteString(open)
	c.wrap(st, false, func() { c.kids(n, false) })
	c.out.WriteString(end)
}

func (c *bookCleaner) write(s string) {
	if c.inPre > 0 {
		c.flushIDs()
		c.out.WriteString(html.EscapeString(strings.ReplaceAll(s, "\r", "")))
		c.space = false
		return
	}
	t := strings.Map(func(r rune) rune {
		switch {
		case r == '\n' || r == '\t' || r == '\r' || r == '\f':
			return ' '
		case r < ' ' || r == 0x7f || r >= 0x202a && r <= 0x202e || r >= 0x2066 && r <= 0x2069 || r == 0xfeff:
			return -1
		}
		return r
	}, s)
	if strings.Trim(t, " ") == "" {
		if t != "" && !c.space && c.text() {
			c.out.WriteByte(' ')
			c.space = true
		}
		return
	}
	c.inText()
	for i := 0; i < len(t); {
		j := strings.IndexByte(t[i:], ' ')
		if j < 0 {
			c.out.WriteString(html.EscapeString(t[i:]))
			c.space = false
			break
		}
		if j > 0 {
			c.out.WriteString(html.EscapeString(t[i : i+j]))
			c.space = false
		}
		if !c.space {
			c.out.WriteByte(' ')
			c.space = true
		}
		i += j + 1
	}
}

func (c *bookCleaner) picture(n *html.Node) {
	if c.web != nil {
		c.web.picture(c, n)
		return
	}
	src := Attr(n, "src")
	if src == "" {
		for _, a := range n.Attr {
			if a.Key == "href" || a.Key == "xlink:href" {
				src = a.Val
			}
		}
	}
	name, _ := bookRef(c.name, src)
	alt := strings.Join(strings.Fields(Attr(n, "alt")), " ")
	if name == "" || c.z.Size(name) < 0 {
		return
	}
	w, h := 0, 0
	if z, ok := c.z.(interface{ picSize(string) (int, int) }); ok { // (a PDF's figures are drawn when they are asked for)
		w, h = z.picSize(name)
	}
	if w < 1 {
		if r, err := c.z.Open(name); err == nil {
			if ic, _, err := image.DecodeConfig(r); err == nil {
				w, h = ic.Width, ic.Height
			}
			r.Close()
		}
	}
	if w < 1 || h < 1 { // SVG and what can't be read: its words
		if alt != "" {
			c.write("[" + Clip(alt, 300) + "]")
		}
		return
	}
	c.inText()
	fmt.Fprintf(&c.out, `<img data-f="%s" data-w="%d" data-h="%d" alt="%s">`, html.EscapeString(name), w, h, html.EscapeString(Clip(alt, 300)))
	c.space = false
}

func findData(n *html.Node, tag string) []*html.Node {
	var out []*html.Node
	for k := n.FirstChild; k != nil; k = k.NextSibling {
		if k.Type == html.ElementNode && k.Data == tag {
			out = append(out, k)
		}
		out = append(out, findData(k, tag)...)
	}
	return out
}
