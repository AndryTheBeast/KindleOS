package main

// Wikipedia: search, articles as clean text, a random article, and the day's
// featured article and "On this day", for the Wikipedia app (ui/js/apps/wiki.js).
//
// The Kindle's browser can't read Wikipedia's pages well (big, scripted,
// laid out for wide screens), so the kernel asks the MediaWiki API for an
// article's HTML and keeps only what reads well on E-Ink: headings,
// paragraphs, list items and quotes, with the links to other articles kept so
// they can be followed, and the infobox's label/value rows as "facts". Tables,
// pictures, references, navigation boxes and edit links are dropped, and so
// are the reference sections (References, External links…).
//
// Every article read is kept in cache/wiki/<lang>/, so it opens again without
// Wi-Fi ("offline": true in the answer). Articles in kv wiki/saved stay there
// for good; of the rest, the 40 read last are kept. The day's feed is kept per
// language too.
//
//   GET /api/wiki/search?q=&lang=      {lang, results: [{title, description, excerpt}]}
//   GET /api/wiki/article?title=&lang= {title, lang, url, description, facts, blocks, sections, words, fetched, offline}
//   GET /api/wiki/random?lang=         {title}
//     An article of an offline pack (wikipack.go) comes from the pack ("pack":
//     its id) unless fresh=1; search and random fall back to the packs when
//     there is no connection ("offline": true), and search?offline=1 asks
//     only them.
//   GET /api/wiki/today?lang=          {date, lang, featured: {title, description, extract} | null, onthisday: [{year, text, title}], offline}

import (
	"crypto/sha1"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/AndryTheBeast/KindleOS/kernel/bookread"
	"golang.org/x/net/html"
	"golang.org/x/net/html/atom"
)

// WikiBlock is one block of an article: k is h2, h3, h4, p, li or q; r its
// text as runs, each a plain string or a [text, article] pair for a link.
type WikiBlock struct {
	K string `json:"k"`
	R []any  `json:"r"`
	L int    `json:"l,omitempty"` // list nesting (0 = top level)
}

type WikiSection struct {
	Title string `json:"title"`
	Level int    `json:"level"` // 2, 3 or 4
	At    int    `json:"at"`    // index of its heading in blocks
}

type WikiArticle struct {
	Title       string        `json:"title"`
	Lang        string        `json:"lang"`
	URL         string        `json:"url"`
	Description string        `json:"description,omitempty"`
	Facts       [][2]string   `json:"facts,omitempty"`
	Blocks      []WikiBlock   `json:"blocks"`
	Sections    []WikiSection `json:"sections"`
	Words       int           `json:"words"`
	Fetched     int64         `json:"fetched"`
	Partial     bool          `json:"partial,omitempty"`  // only its beginning: the rest is on its way
	Pack        string        `json:"pack,omitempty"`     // read from this offline pack (wikipack.go)
	PackDate    string        `json:"packDate,omitempty"` // the day the pack was made
}

const (
	wikiMaxBlocks  = 5000
	wikiMaxFacts   = 12
	wikiMaxFact    = 160
	wikiKeepRecent = 40
	// a copy older than this opens at once too, and a newer one is fetched
	// behind it for the next time
	wikiFreshFor = 24 * time.Hour
)

var (
	// a Wikipedia's code, the first part of its address: en, simple, zh-min-nan
	wikiLangRe   = regexp.MustCompile(`^[a-z]{2,8}(-[a-z]{2,8}){0,2}$`)
	wikiSpaceRe  = regexp.MustCompile(`\s+`)
	wikiTagRe    = regexp.MustCompile(`<[^>]*>`)
	wikiSkipHead = regexp.MustCompile(`(?i)^(references|notes|citations|sources|external links|further reading|bibliography|footnotes|notes and references|references and notes|works cited|cited works|general and cited references|explanatory notes|literature|einzelnachweise|weblinks|literatur|note|bibliografia|collegamenti esterni|altri progetti|références|notes et références|liens externes|bibliographie|referencias|enlaces externos|bibliografía|notas|referências|ligações externas|παραπομπές|εξωτερικοί σύνδεσμοι|βιβλιογραφία)$`)
	// class names of things that are never article text
	wikiJunk = regexp.MustCompile(`(^|\s)(reference|reflist|references|mw-references-wrap|refbegin|navbox|navbox-styles|vertical-navbox|hatnote|dablink|noprint|metadata|ambox|mbox-small|sidebar|thumb|gallery|shortdescription|mw-empty-elt|mw-editsection|toc|sistersitebox|side-box|portalbox|portal-bar|mw-cite-backlink|printfooter|catlinks|authority-control|mw-indicators|stub|geo-nondefault|geo-multi-punct|mwe-math-mathml-inline|mwe-math-mathml-display|mw-kartographer-maplink|infobox|wikitable|mw-file-description|box-More_citations_needed|ext-phonos-attribution|oo-ui-iconElement-icon|autonumber|cs1-visible-error|cs1-hidden-error|cs1-maint)(\s|$)`)
)

// wikiLang checks a language code ("en", "pt", "zh-yue"); the default is English.
func wikiLang(s string) (string, error) {
	s = strings.ToLower(strings.TrimSpace(s))
	if s == "" {
		return "en", nil
	}
	if !wikiLangRe.MatchString(s) {
		return "", errors.New("That isn’t a Wikipedia language code.")
	}
	return s, nil
}

// wikiBase is the site to ask: https://<lang>.wikipedia.org, or the
// self-test's stand-in.
func (k *Kernel) wikiBase(lang string) string {
	if u := k.endpoint("wikipedia", ""); u != "" {
		return u + "/" + lang
	}
	return "https://" + lang + ".wikipedia.org"
}

func (k *Kernel) wikiFeedBase() string {
	return k.endpoint("wikifeed", "https://api.wikimedia.org")
}

// wikiGet asks Wikipedia for JSON. Wikimedia asks clients to say who they are:
// the project's address, never the owner's.
func (k *Kernel) wikiGet(u string, v any) (int, error) {
	req, _ := http.NewRequest(http.MethodGet, u, nil)
	req.Header.Set("User-Agent", "KindleOS/"+Version+" (https://github.com/AndryTheBeast/KindleOS; E-Ink reader)")
	req.Header.Set("Accept", "application/json")
	resp, err := k.Drop.client.Do(req)
	if err != nil {
		return 0, err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 400 {
		_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 1<<16))
		return resp.StatusCode, saidNo{"Wikipedia", resp.StatusCode}
	}
	return resp.StatusCode, jsonAnswer(resp, 12<<20, v)
}

func wikiOffline(err error) error {
	if isLocalErr(err) {
		return errors.New("That address is on this Kindle; it can’t be fetched.")
	}
	var no saidNo
	if errors.As(err, &no) {
		return err
	}
	switch err {
	case errSignIn, errOdd, errCutOff, errTooBig:
		return err
	}
	return errors.New("Couldn’t reach Wikipedia. Is the Kindle online?")
}

// plainText turns a snippet of HTML (a search excerpt, a feed's text) into text.
func plainText(s string) string {
	s = wikiTagRe.ReplaceAllString(s, "")
	return strings.TrimSpace(wikiSpaceRe.ReplaceAllString(html.UnescapeString(s), " "))
}

// ---------------------------------------------------------------- articles from HTML

type wikiReader struct {
	blocks []WikiBlock
	facts  [][2]string
	runs   []any
}

func hasClass(n *html.Node, re *regexp.Regexp) bool {
	c := bookread.Attr(n, "class")
	return c != "" && re.MatchString(c)
}

func hidden(n *html.Node) bool {
	st := strings.ReplaceAll(strings.ToLower(bookread.Attr(n, "style")), " ", "")
	return strings.Contains(st, "display:none")
}

// what a sound or a picture that was left out leaves behind: "(; also known as",
// " ()"
var (
	wikiGapRe   = regexp.MustCompile(`\((?:\s*[,;:](\s|$))+`)
	wikiLooseRe = regexp.MustCompile(`[ \x{a0}]+(?:(\))|([,.])([\s\x{a0}"”’)]|$))`) // " ." but not " .py"
	wikiJoinRe  = regexp.MustCompile(`^(and|or|e|o|et|ou|und|oder|y|και|ή|и|или)?$`)
	wikiGroupRe = regexp.MustCompile(`margin-left: *0?\.\d+em`)
	wikiWideRe  = regexp.MustCompile(`[ \x{a0}]*(?: \x{a0}|\x{a0} |  )[ \x{a0}]*`) // two spaces of different kinds side by side
	wikiSlashRe = regexp.MustCompile(`(\pL)/[ \x{a0}](\pL)`)
	wikiEditRe  = regexp.MustCompile(`\[(編集|edit|modifica|Bearbeiten|modifier|editar|править)\]`)
	wikiEmptyRe = regexp.MustCompile(`(^|\s)\(\s*\)`)
	wikiSoundRe = regexp.MustCompile(`(?i)^(listen|pronunciation|play|audio|ascolta|pronuncia|aussprache|anhören|écouter|prononciation|escuchar|pronunciación|ouvir|pronúncia|ακούστε|слушать|произношение)$`)
	wikiNoWidth = strings.NewReplacer("\u200b", "", "\ufeff", "", "\u2060", "", "\u00ad", "")
)

func wikiMend(s string) string {
	s = wikiLooseRe.ReplaceAllString(wikiEditRe.ReplaceAllString(s, ""), "$1$2$3")
	s = wikiSlashRe.ReplaceAllString(s, "$1/$2") // “NLF/ VC”
	s = strings.NewReplacer("( ", "(", ",,", ",", ", ,", ",", "/ ;", "/;", "/\u00a0;", "/;", ". ;", ".").Replace(s)
	s = wikiWideRe.ReplaceAllString(s, " ")
	return wikiEmptyRe.ReplaceAllString(wikiGapRe.ReplaceAllString(s, "("), "")
}

var wikiInfobox = regexp.MustCompile(`(^|\s)infobox(\s|$)`)

// ExtractWiki reads a parsed Wikipedia article (action=parse) into blocks and facts.
func ExtractWiki(src string) ([]WikiBlock, [][2]string, error) {
	doc, err := html.Parse(strings.NewReader(src))
	if err != nil {
		return nil, nil, err
	}
	dropStyles(doc) // some stand inside a link, whose text is taken whole
	bookread.PlainMath(doc, func(lines []string) []*html.Node {
		return []*html.Node{{Type: html.TextNode, Data: mathFrom + strings.Join(lines, mathTo+mathFrom) + mathTo}}
	})
	bookread.RaiseAll(doc)
	w := &wikiReader{}
	w.walk(doc, 0)
	w.flush("p", 0)
	return wikiTidy(w.blocks), w.facts, nil
}

// preText is the text under n as it stands, lines and spaces with it.
func preText(n *html.Node) string {
	if n.Type == html.TextNode {
		return n.Data
	}
	var b strings.Builder
	if n.DataAtom == atom.Br {
		b.WriteByte('\n')
	}
	for c := n.FirstChild; c != nil; c = c.NextSibling {
		b.WriteString(preText(c))
	}
	return b.String()
}

func dropStyles(n *html.Node) {
	for c := n.FirstChild; c != nil; {
		next := c.NextSibling
		if c.Type == html.ElementNode && (c.DataAtom == atom.Style || c.DataAtom == atom.Script) {
			n.RemoveChild(c)
		} else {
			// "152 097 597 km": the gaps are drawn by a style alone
			if t := c.FirstChild; c.DataAtom == atom.Span && t != nil && t.Type == html.TextNode && t.Data != "" && t.Data[0] >= '0' && t.Data[0] <= '9' && wikiGroupRe.MatchString(bookread.Attr(c, "style")) {
				t.Data = "\u00a0" + t.Data
			}
			dropStyles(c)
		}
		c = next
	}
}

// walk reads block-level elements; inline content goes through inline().
func (w *wikiReader) walk(n *html.Node, depth int) {
	if len(w.blocks) >= wikiMaxBlocks || depth > 60 {
		return
	}
	if n.Type == html.ElementNode {
		if n.DataAtom == atom.Table && hasClass(n, wikiInfobox) && w.facts == nil {
			w.readInfobox(n)
			return
		}
		if w.skip(n) {
			return
		}
		switch n.DataAtom {
		case atom.H2, atom.H3, atom.H4, atom.H5, atom.H6:
			w.flush("p", 0)
			lvl := int(n.Data[1] - '0')
			if lvl > 4 {
				lvl = 4
			}
			w.inline(n)
			w.flush("h"+string(rune('0'+lvl)), 0)
			return
		case atom.P:
			w.flush("p", 0)
			w.inline(n)
			w.flush("p", 0)
			return
		case atom.Ul, atom.Ol:
			w.flush("p", 0)
			w.list(n, 0, depth)
			return
		case atom.Pre: // a program, with its lines and what they are set in by
			w.flush("p", 0)
			if s := strings.Trim(strings.ReplaceAll(preText(n), "\t", "    "), "\r\n"); strings.TrimSpace(s) != "" && len(w.blocks) < wikiMaxBlocks {
				w.blocks = append(w.blocks, WikiBlock{K: "c", R: []any{wikiNoWidth.Replace(s)}})
			}
			return
		case atom.Dl:
			w.flush("p", 0)
			for c := n.FirstChild; c != nil; c = c.NextSibling {
				if c.DataAtom == atom.Dt || c.DataAtom == atom.Dd {
					if w.skip(c) {
						continue
					}
					w.inline(c)
					w.flush("p", 0)
				}
			}
			return
		case atom.Blockquote:
			w.flush("p", 0)
			for c := n.FirstChild; c != nil; c = c.NextSibling {
				if c.Type == html.ElementNode && c.DataAtom == atom.P {
					w.inline(c)
					w.flush("q", 0)
				} else {
					w.inline(c)
				}
			}
			w.flush("q", 0)
			return
		}
	}
	// text and inline elements outside a paragraph (rare): they make one
	if n.Type == html.TextNode {
		if strings.TrimSpace(n.Data) != "" || len(w.runs) > 0 {
			w.add(n.Data, "")
		}
		return
	}
	if n.Type == html.ElementNode && wikiInlineTags[n.DataAtom] {
		w.inline(n)
		return
	}
	// a block that holds others (div, section): a paragraph doesn't run across its edges
	block := n.Type == html.ElementNode && n.DataAtom != atom.Html && n.DataAtom != atom.Body
	if block {
		w.flush("p", 0)
	}
	for c := n.FirstChild; c != nil; c = c.NextSibling {
		w.walk(c, depth+1)
	}
	if block {
		w.flush("p", 0)
	}
}

var wikiInlineTags = map[atom.Atom]bool{
	atom.A: true, atom.Span: true, atom.B: true, atom.I: true, atom.Em: true, atom.Strong: true,
	atom.Sup: true, atom.Sub: true, atom.Small: true, atom.Abbr: true, atom.Code: true, atom.Cite: true,
	atom.Q: true, atom.S: true, atom.U: true, atom.Bdi: true, atom.Time: true, atom.Var: true,
	atom.Kbd: true, atom.Samp: true, atom.Mark: true, atom.Br: true,
}

// skip: elements that are never text
func (w *wikiReader) skip(n *html.Node) bool {
	switch n.DataAtom {
	case atom.Style, atom.Script, atom.Table, atom.Figure, atom.Img, atom.Link, atom.Meta,
		atom.Noscript, atom.Audio, atom.Video, atom.Map, atom.Svg, atom.Math, atom.Caption:
		return true
	}
	// "🔊 listen": a sound can't be played here (its word or its phonetics are read)
	if strings.Contains(bookread.Attr(n, "class"), "ext-phonos-PhonosButton") && wikiSoundRe.MatchString(bookread.TextOf(n)) {
		return true
	}
	return hasClass(n, wikiJunk) || hidden(n)
}

func (w *wikiReader) list(n *html.Node, level, depth int) {
	for c := n.FirstChild; c != nil; c = c.NextSibling {
		if c.Type != html.ElementNode || c.DataAtom != atom.Li || w.skip(c) {
			continue
		}
		var nested []*html.Node
		for g := c.FirstChild; g != nil; g = g.NextSibling {
			if g.Type == html.ElementNode && (g.DataAtom == atom.Ul || g.DataAtom == atom.Ol) {
				nested = append(nested, g)
				continue
			}
			w.inline(g)
		}
		w.flush("li", level)
		for _, g := range nested {
			w.list(g, min(level+1, 2), depth+1)
		}
	}
}

// inline adds the text and links under n to the current block.
func (w *wikiReader) inline(n *html.Node) {
	switch n.Type {
	case html.TextNode:
		w.add(n.Data, "")
		return
	case html.ElementNode:
	default:
		return
	}
	if n.DataAtom == atom.Br {
		w.add(" ", "")
		return
	}
	if n.DataAtom == atom.Sup && strings.Contains(bookread.Attr(n, "class"), "reference") {
		return
	}
	if w.skip(n) {
		return
	}
	if n.DataAtom == atom.A {
		if t := wikiTarget(n); t != "" {
			w.add(mathMarkers.Replace(bookread.TextOf(n)), t)
			return
		}
	}
	for c := n.FirstChild; c != nil; c = c.NextSibling {
		w.inline(c)
	}
}

// wikiTarget is the article a link opens ("" for red links, files, outside sites).
func wikiTarget(a *html.Node) string {
	href := bookread.Attr(a, "href")
	if !strings.HasPrefix(href, "/wiki/") || strings.Contains(bookread.Attr(a, "class"), "new") {
		return ""
	}
	p, err := url.PathUnescape(strings.TrimPrefix(href, "/wiki/"))
	if err != nil {
		return ""
	}
	if i := strings.IndexByte(p, '#'); i >= 0 {
		p = p[:i]
	}
	p = strings.TrimSpace(strings.ReplaceAll(p, "_", " "))
	if p == "" {
		return ""
	}
	return p
}

func (w *wikiReader) add(text, link string) {
	if text = wikiNoWidth.Replace(text); text == "" {
		return
	}
	if link != "" {
		t := strings.TrimSpace(wikiSpaceRe.ReplaceAllString(text, " "))
		if t == "" {
			return
		}
		// keep the spaces around the link as plain text
		if lead := len(text) - len(strings.TrimLeft(text, " \t\n\r")); lead > 0 {
			w.add(" ", "")
		}
		w.runs = append(w.runs, []string{t, link})
		if strings.TrimRight(text, " \t\n\r") != text {
			w.add(" ", "")
		}
		return
	}
	if n := len(w.runs); n > 0 {
		if s, ok := w.runs[n-1].(string); ok {
			w.runs[n-1] = s + text
			return
		}
	}
	w.runs = append(w.runs, text)
}

// Before and after a formula that has a line of its own.
const mathFrom, mathTo = "\x02", "\x03"

var mathMarkers = strings.NewReplacer(mathFrom, " ", mathTo, " ")

// flush ends the current block. A formula on a line of its own is a block of
// kind "f"; the words after it go on in a paragraph.
func (w *wikiReader) flush(kind string, level int) {
	var part []any
	for _, r := range w.runs {
		s, ok := r.(string)
		if !ok {
			part = append(part, r)
			continue
		}
		for strings.Contains(s, mathFrom) {
			before, rest, _ := strings.Cut(s, mathFrom)
			f, after, _ := strings.Cut(rest, mathTo)
			w.flushRuns(append(part, before), kind, level)
			w.flushRuns([]any{f}, "f", 0)
			part, s = nil, after
			if kind == "li" {
				kind, level = "p", 0
			}
		}
		part = append(part, s)
	}
	w.runs = nil
	w.flushRuns(part, kind, level)
}

// flushRuns: whitespace collapsed, empty runs dropped.
func (w *wikiReader) flushRuns(runs []any, kind string, level int) {
	var out []any
	for _, r := range runs {
		switch x := r.(type) {
		case string:
			s := wikiSpaceRe.ReplaceAllString(x, " ")
			if n := len(out); n > 0 {
				if p, ok := out[n-1].(string); ok {
					out[n-1] = p + s
					continue
				}
			}
			out = append(out, s)
		default:
			out = append(out, x)
		}
	}
	// trim the ends (a flag that was left out leaves a space that doesn't break)
	for len(out) > 0 {
		if s, ok := out[0].(string); ok {
			if s = strings.TrimLeft(s, " \u00a0"); s == "" {
				out = out[1:]
				continue
			}
			out[0] = s
		}
		break
	}
	for len(out) > 0 {
		n := len(out) - 1
		if s, ok := out[n].(string); ok {
			if s = strings.TrimRight(s, " \u00a0"); s == "" {
				out = out[:n]
				continue
			}
			out[n] = s
		}
		break
	}
	// a full stop alone: what it ended was left out; figures alone ("12,8")
	// belong to a chart that can't be shown
	if len(out) == 1 && kind != "f" {
		if s, ok := out[0].(string); ok && (strings.Trim(s, " .,;:·•–—-\u00a0") == "" || kind == "p" && !strings.ContainsFunc(s, unicode.IsLetter)) {
			out = nil
		}
	}
	if len(out) == 0 {
		return
	}
	// a space before a comma or full stop left by a dropped reference (not
	// before : or ;, which French writes with a space)
	for i, r := range out {
		if s, ok := r.(string); ok {
			out[i] = wikiMend(s)
		}
	}
	if len(w.blocks) < wikiMaxBlocks {
		w.blocks = append(w.blocks, WikiBlock{K: kind, R: out, L: level})
	}
}

func (w *wikiReader) readInfobox(t *html.Node) {
	w.facts = [][2]string{}
	var rows func(*html.Node)
	rows = func(n *html.Node) {
		if len(w.facts) >= wikiMaxFacts {
			return
		}
		if n.Type == html.ElementNode && n.DataAtom == atom.Tr {
			var label, value string
			var cells []*html.Node
			for c := n.FirstChild; c != nil; c = c.NextSibling {
				if c.Type != html.ElementNode {
					continue
				}
				if c.DataAtom == atom.Th || c.DataAtom == atom.Td {
					cells = append(cells, c)
				}
				cls := bookread.Attr(c, "class")
				if c.DataAtom == atom.Th && strings.Contains(cls, "infobox-label") {
					label = strings.ReplaceAll(factText(c), " · ", " ") // ("Production<br>company" is one name on two lines)
				} else if c.DataAtom == atom.Td && strings.Contains(cls, "infobox-data") {
					// (a footballer's year has three: the club, the games, the goals.
					// The last one alone said "1982–1989 (0)")
					if v := factText(c); v != "" && value == "" {
						value = v
					} else if strings.HasPrefix(v, "(") {
						value += " " + v
					} else if v != "" {
						value += " · " + v
					}
				}
			}
			// the other languages, and English tables made by hand (animals, wars),
			// don't say which cell is which: a row of two is a name and what it is
			if label == "" && value == "" {
				if len(cells) == 2 && len(bookread.Find(n, atom.Table)) == 0 && widest(cells[0]) < 40 && widest(cells[1]) < 60 { // (a flag and a map with their names aren't)
					// (and the two sides of a war, half the table each, aren't either)
					if label = strings.ReplaceAll(factText(cells[0]), " · ", " "); utf8.RuneCountInString(label) > 45 || strings.Contains(bookread.Attr(cells[0], "style"), "50%") {
						return
					}
					value = factText(cells[1])
				} else if len(cells) == 1 {
					rows(cells[0])
					return
				}
			}
			label = strings.TrimSpace(strings.TrimRight(strings.TrimLeft(label, "•·–- "), ": \u00a0"))
			if value == label || wikiJoinRe.MatchString(value) || !strings.ContainsFunc(value, func(r rune) bool { return unicode.IsLetter(r) || unicode.IsDigit(r) }) {
				return // the pictures it held are gone ("Symbol: and")
			}
			if label != "" && value != "" {
				w.facts = append(w.facts, [2]string{cut(label, 100), cut(value, wikiMaxFact)})
			}
			return
		}
		for c := n.FirstChild; c != nil; c = c.NextSibling {
			rows(c)
		}
	}
	rows(t)
}

// factText: an infobox cell as one line (line breaks become " · ")
var factTree = strings.NewReplacer("└", "", "├", "", "│", "", "∟", "", "↳", "", "⤷", "") // the branches drawn before a sub-item

var factColonRe = regexp.MustCompile(`(\p{L}):(\d)`)

// widest is the width of the widest picture under n.
func widest(n *html.Node) int {
	most := 0
	for _, i := range bookread.Find(n, atom.Img) {
		if w, _ := strconv.Atoi(bookread.Attr(i, "width")); w > most {
			most = w
		}
	}
	return most
}

var wikiListRe = regexp.MustCompile(`^(?i:see (?:full )?list|full list|list)\s*[:·]\s*`) // the button that opens a list

func factText(n *html.Node) string {
	var b strings.Builder
	var rec func(*html.Node)
	rec = func(x *html.Node) {
		if x.Type == html.TextNode {
			b.WriteString(factTree.Replace(x.Data))
			return
		}
		if x.Type != html.ElementNode {
			return
		}
		if x.DataAtom == atom.Br {
			b.WriteString(" \x01 ")
		}
		if x.DataAtom == atom.Li {
			b.WriteString(" · ")
		}
		if x.DataAtom == atom.Sup && (strings.Contains(bookread.Attr(x, "class"), "reference") || strings.Contains(bookread.Attr(x, "class"), "citation")) {
			return // "[a]": a mark for a note that isn't here
		}
		// a box begins a line of its own ("Capital" and "and largest city" were
		// one word, 24 Dec 2026), and what follows it another
		if (x.DataAtom == atom.Div || x.DataAtom == atom.P || x.DataAtom == atom.Ul || x.DataAtom == atom.Ol) && !strings.Contains(strings.ReplaceAll(bookread.Attr(x, "style"), " ", ""), "display:inline") && !hidden(x) && !hasClass(x, wikiJunk) {
			b.WriteString(" \x01 ")
			defer b.WriteString(" \x01 ")
		}
		if x.DataAtom == atom.Style || x.DataAtom == atom.Img || hidden(x) || hasClass(x, wikiJunk) {
			return
		}
		for c := x.FirstChild; c != nil; c = c.NextSibling {
			rec(c)
		}
	}
	rec(n)
	s := strings.TrimSpace(wikiSpaceRe.ReplaceAllString(wikiNoWidth.Replace(mathMarkers.Replace(b.String())), " "))
	for strings.Contains(s, "\x01 \x01") {
		s = strings.ReplaceAll(s, "\x01 \x01", "\x01")
	}
	s = strings.NewReplacer("\x01 (", "(", "\x01", "·").Replace(s) // a remark in brackets goes with the line before
	for strings.Contains(s, "· \u00a0") {                          // a sub-item set in by spaces that don't break
		s = strings.ReplaceAll(s, "· \u00a0", "· ")
	}
	s = strings.ReplaceAll(s, " , ", ", ") // ("Paris , France": a space inside the link before it)
	s = strings.Trim(strings.ReplaceAll(s, "·  ·", "·"), " ·")
	for strings.Contains(s, "· ·") {
		s = strings.ReplaceAll(s, "· ·", "·")
	}
	// a line that already ends in its own mark needs no dot; and a line's name
	// set apart by its look alone ("CM:5,621 kg") gets its space back
	s = strings.NewReplacer("\u00a0 ", " ", "– · ", "– ", ", · ", ", ", "; · ", "; ", ": · ", ": ").Replace(s)
	return wikiListRe.ReplaceAllString(strings.TrimSpace(wikiMend(factColonRe.ReplaceAllString(s, "$1: $2"))), "")
}

// cut shortens s to n characters at a word, ending in "…".
func cut(s string, n int) string {
	if utf8.RuneCountInString(s) <= n {
		return s
	}
	r := []rune(s)[:n]
	t := string(r)
	if i := strings.LastIndexByte(t, ' '); i > n/2 {
		t = t[:i]
	}
	return strings.TrimRight(t, " ,;·") + "…"
}

func blockText(b WikiBlock) string {
	var s strings.Builder
	for _, r := range b.R {
		switch x := r.(type) {
		case string:
			s.WriteString(x)
		case []string:
			s.WriteString(x[0])
		}
	}
	return s.String()
}

// wikiTidy drops the reference sections and headings left with nothing under them.
func wikiTidy(in []WikiBlock) []WikiBlock {
	var out []WikiBlock
	skip := 0
	for _, b := range in {
		if lvl := headLevel(b); lvl > 0 {
			if skip > 0 && lvl > skip {
				continue
			}
			skip = 0
			if wikiSkipHead.MatchString(strings.TrimSpace(blockText(b))) {
				skip = lvl
				continue
			}
		} else if skip > 0 {
			continue
		}
		out = append(out, b)
	}
	// a heading is empty when the next heading at its level or higher (or the
	// end) comes before any text
	keep := make([]bool, len(out))
	hasText := map[int]bool{} // level -> text seen since a heading of that level
	for i := len(out) - 1; i >= 0; i-- {
		lvl := headLevel(out[i])
		if lvl == 0 {
			keep[i] = true
			for l := 2; l <= 4; l++ {
				hasText[l] = true
			}
			continue
		}
		keep[i] = hasText[lvl]
		for l := lvl; l <= 4; l++ {
			hasText[l] = false
		}
		if keep[i] {
			for l := 2; l < lvl; l++ {
				hasText[l] = true
			}
		}
	}
	res := out[:0]
	for i, b := range out {
		if keep[i] {
			res = append(res, b)
		}
	}
	return res
}

func headLevel(b WikiBlock) int {
	switch b.K {
	case "h2":
		return 2
	case "h3":
		return 3
	case "h4":
		return 4
	}
	return 0
}

func wikiSections(blocks []WikiBlock) []WikiSection {
	out := []WikiSection{}
	for i, b := range blocks {
		if lvl := headLevel(b); lvl > 0 {
			out = append(out, WikiSection{Title: blockText(b), Level: lvl, At: i})
		}
	}
	return out
}

func wikiWords(blocks []WikiBlock) int {
	n := 0
	for _, b := range blocks {
		n += len(strings.Fields(blockText(b)))
	}
	return n
}

// ---------------------------------------------------------------- the cache

func (k *Kernel) wikiDir(lang string) string { return filepath.Join(k.Root, "cache", "wiki", lang) }

func wikiKey(title string) string {
	h := sha1.Sum([]byte(strings.ToLower(strings.ReplaceAll(strings.TrimSpace(title), "_", " "))))
	return hex.EncodeToString(h[:10])
}

func (k *Kernel) wikiCached(lang, title string) *WikiArticle {
	// one just fetched, on its way to the storage
	k.wikiFlying.mu.Lock()
	f := k.wikiFlying.m[lang+"/"+wikiKey(title)]
	k.wikiFlying.mu.Unlock()
	if f != nil {
		select {
		case <-f.done:
			if f.a != nil {
				c := *f.a
				return &c
			}
		default:
		}
	}
	b, err := os.ReadFile(filepath.Join(k.wikiDir(lang), wikiKey(title)+".json"))
	if err != nil {
		return nil
	}
	var a WikiArticle
	if json.Unmarshal(b, &a) != nil || a.Title == "" {
		return nil
	}
	return &a
}

// wikiKeep writes an article to the cache under the title asked for and its
// real title (a redirect), then trims what isn't saved to the newest few.
func (k *Kernel) wikiKeep(lang string, a *WikiArticle, asked string) {
	dir := k.wikiDir(lang)
	if os.MkdirAll(dir, 0o755) != nil {
		return
	}
	b, err := json.Marshal(a)
	if err != nil {
		return
	}
	for _, t := range []string{a.Title, asked} {
		_ = writeFileAtomic(filepath.Join(dir, wikiKey(t)+".json"), b, 0o644)
	}
	k.wikiTrim()
}

// wikiTrim keeps every saved article and the most recent others.
func (k *Kernel) wikiTrim() {
	var saved []struct{ Title, Lang string }
	_ = k.KV.GetInto("wiki", "saved", &saved)
	pinned := map[string]bool{}
	for _, s := range saved {
		l, err := wikiLang(s.Lang)
		if err != nil {
			continue
		}
		pinned[filepath.Join(l, wikiKey(s.Title)+".json")] = true
	}
	root := filepath.Join(k.Root, "cache", "wiki")
	type f struct {
		rel string
		mod time.Time
	}
	var rest []f
	langs, _ := os.ReadDir(root)
	for _, l := range langs {
		if !l.IsDir() {
			continue
		}
		files, _ := os.ReadDir(filepath.Join(root, l.Name()))
		for _, e := range files {
			rel := filepath.Join(l.Name(), e.Name())
			if e.IsDir() || pinned[rel] || !strings.HasSuffix(e.Name(), ".json") || strings.HasPrefix(e.Name(), "today") {
				continue
			}
			if info, err := e.Info(); err == nil {
				rest = append(rest, f{rel, info.ModTime()})
			}
		}
	}
	sort.Slice(rest, func(i, j int) bool { return rest[i].mod.After(rest[j].mod) })
	// a redirect is kept under two names: count files, keep twice as many
	for i := 2 * wikiKeepRecent; i < len(rest); i++ {
		_ = os.Remove(filepath.Join(root, rest[i].rel))
	}
}

// ---------------------------------------------------------------- asking Wikipedia

// wikiFlight is an article being fetched. Whoever asks for it meanwhile waits
// for the same copy: its beginning is shown while the whole of it comes.
type wikiFlight struct {
	done chan struct{}
	a    *WikiArticle
	err  error
}

type wikiFlights struct {
	mu sync.Mutex
	m  map[string]*wikiFlight
}

// wikiFetch starts fetching a whole article, or joins the one under way. The
// copy is written to the Kindle's storage after the reader has it, not before:
// two slow writes stood between a big article and the screen.
func (k *Kernel) wikiFetch(lang, title string) *wikiFlight {
	key := lang + "/" + wikiKey(title)
	k.wikiFlying.mu.Lock()
	defer k.wikiFlying.mu.Unlock()
	if f := k.wikiFlying.m[key]; f != nil {
		return f
	}
	f := &wikiFlight{done: make(chan struct{})}
	if k.wikiFlying.m == nil {
		k.wikiFlying.m = map[string]*wikiFlight{}
	}
	k.wikiFlying.m[key] = f
	go func() {
		f.a, f.err = wikiFetchArticle(k.wikiGet, k.wikiBase(lang), lang, title, false)
		close(f.done)
		if f.err == nil {
			k.wikiKeep(lang, f.a, title)
		}
		k.wikiFlying.mu.Lock()
		delete(k.wikiFlying.m, key)
		k.wikiFlying.mu.Unlock()
	}()
	return f
}

// wikiBeginning is an article's first section, a twentieth of a big one: it
// can be read seconds before the rest is there. The whole article instead, or
// its error, when that comes first.
func (k *Kernel) wikiBeginning(lang, title string, f *wikiFlight) (*WikiArticle, error) {
	first := make(chan *WikiArticle, 1)
	go func() {
		if a, err := wikiFetchArticle(k.wikiGet, k.wikiBase(lang), lang, title, true); err == nil && a.Words >= 8 {
			a.Partial, a.Words = true, 0
			first <- a
		}
	}()
	select {
	case <-f.done:
	case a := <-first:
		select {
		case <-f.done: // both at once: the whole one
		default:
			return a, nil
		}
	}
	return f.a, f.err
}

// wikiFetchArticle asks a Wikipedia (base) for an article and cleans it; get
// is the kernel's wikiGet, or the pack builder's own. beginning: only what
// stands before the first heading.
func wikiFetchArticle(get func(u string, v any) (int, error), base, lang, title string, beginning bool) (*WikiArticle, error) {
	q := url.Values{
		"action": {"parse"}, "page": {title}, "prop": {"text|displaytitle|properties"},
		"redirects": {"1"}, "disableeditsection": {"1"}, "disabletoc": {"1"},
		"format": {"json"}, "formatversion": {"2"},
	}
	if beginning {
		q.Set("section", "0")
	}
	var res struct {
		Parse struct {
			Title      string            `json:"title"`
			Text       string            `json:"text"`
			Properties map[string]string `json:"properties"`
		} `json:"parse"`
		Error *struct {
			Code string `json:"code"`
			Info string `json:"info"`
		} `json:"error"`
	}
	if _, err := get(base+"/w/api.php?"+q.Encode(), &res); err != nil {
		return nil, err
	}
	if res.Error != nil {
		if res.Error.Code == "missingtitle" || res.Error.Code == "invalidtitle" {
			return nil, errWikiMissing
		}
		return nil, errors.New(res.Error.Info)
	}
	if res.Parse.Title == "" {
		return nil, errOdd
	}
	blocks, facts, err := ExtractWiki(res.Parse.Text)
	if err != nil {
		return nil, err
	}
	a := &WikiArticle{
		Title: res.Parse.Title, Lang: lang, Facts: facts, Blocks: blocks,
		Description: res.Parse.Properties["wikibase-shortdesc"],
		URL:         "https://" + lang + ".wikipedia.org/wiki/" + url.PathEscape(strings.ReplaceAll(res.Parse.Title, " ", "_")),
		Fetched:     time.Now().UnixMilli(),
	}
	if a.Blocks == nil {
		a.Blocks = []WikiBlock{}
	}
	a.Sections = wikiSections(a.Blocks)
	a.Words = wikiWords(a.Blocks)
	return a, nil
}

var errWikiMissing = errors.New("Wikipedia has no article with that title.")

type wikiResult struct {
	Title       string `json:"title"`
	Description string `json:"description,omitempty"`
	Excerpt     string `json:"excerpt,omitempty"`
	Words       int    `json:"words,omitempty"` // known for articles of an offline pack
}

func (k *Kernel) wikiSearch(lang, term string) ([]wikiResult, error) {
	var res struct {
		Pages []struct {
			Title       string `json:"title"`
			Description string `json:"description"`
			Excerpt     string `json:"excerpt"`
		} `json:"pages"`
	}
	if _, err := k.wikiGet(k.wikiBase(lang)+"/w/rest.php/v1/search/page?limit=20&q="+url.QueryEscape(term), &res); err != nil {
		return nil, err
	}
	if res.Pages == nil { // (nothing found is an empty list)
		return nil, errOdd
	}
	out := []wikiResult{}
	for _, p := range res.Pages {
		out = append(out, wikiResult{Title: p.Title, Description: plainText(p.Description), Excerpt: plainText(p.Excerpt)})
	}
	return out, nil
}

type wikiToday struct {
	Date     string `json:"date"`
	Lang     string `json:"lang"`
	Featured *struct {
		Title       string `json:"title"`
		Description string `json:"description,omitempty"`
		Extract     string `json:"extract"`
	} `json:"featured"`
	OnThisDay []wikiEvent `json:"onthisday"`
	Offline   bool        `json:"offline,omitempty"`
}

type wikiEvent struct {
	Year  int    `json:"year"`
	Text  string `json:"text"`
	Title string `json:"title,omitempty"` // the article to open
}

func (k *Kernel) wikiTodayFetch(lang string, day time.Time) (*wikiToday, error) {
	var res struct {
		TFA *struct {
			Titles struct {
				Normalized string `json:"normalized"`
			} `json:"titles"`
			Description string `json:"description"`
			Extract     string `json:"extract"`
		} `json:"tfa"`
		OnThisDay []struct {
			Year  int    `json:"year"`
			Text  string `json:"text"`
			Pages []struct {
				Titles struct {
					Normalized string `json:"normalized"`
				} `json:"titles"`
			} `json:"pages"`
		} `json:"onthisday"`
	}
	t := &wikiToday{Date: day.Format("2006-01-02"), Lang: lang, OnThisDay: []wikiEvent{}}
	code, err := k.wikiGet(fmt.Sprintf("%s/feed/v1/wikipedia/%s/featured/%s", k.wikiFeedBase(), lang, day.Format("2006/01/02")), &res)
	if code == 404 || code == 400 {
		return t, nil // no daily feed in this language
	}
	if err != nil {
		return nil, err
	}
	if res.TFA != nil && res.TFA.Titles.Normalized != "" {
		t.Featured = &struct {
			Title       string `json:"title"`
			Description string `json:"description,omitempty"`
			Extract     string `json:"extract"`
		}{res.TFA.Titles.Normalized, plainText(res.TFA.Description), plainText(res.TFA.Extract)}
	}
	for _, e := range res.OnThisDay {
		ev := wikiEvent{Year: e.Year, Text: plainText(e.Text)}
		if len(e.Pages) > 0 {
			ev.Title = e.Pages[0].Titles.Normalized
		}
		if ev.Text != "" {
			t.OnThisDay = append(t.OnThisDay, ev)
		}
		if len(t.OnThisDay) >= 12 {
			break
		}
	}
	return t, nil
}

func (k *Kernel) wikiRoutes(mux *routeMux) {
	langOf := func(w http.ResponseWriter, r *http.Request) (string, bool) {
		l, err := wikiLang(r.URL.Query().Get("lang"))
		if err != nil {
			writeErr(w, 400, err)
			return "", false
		}
		return l, true
	}
	mux.HandleFunc("/api/wiki/search", func(w http.ResponseWriter, r *http.Request) {
		lang, ok := langOf(w, r)
		if !ok {
			return
		}
		term := strings.TrimSpace(r.URL.Query().Get("q"))
		if term == "" {
			writeErr(w, 400, errors.New("Type something to look for."))
			return
		}
		// offline=1: the packs only, without trying the network first
		if r.URL.Query().Get("offline") == "1" {
			writeJSON(w, map[string]any{"lang": lang, "results": k.WikiPacks.Search(lang, term, 20), "offline": true})
			return
		}
		res, err := k.wikiSearch(lang, cut(term, 200))
		if err != nil {
			// no connection: what the offline packs have
			if hits := k.WikiPacks.Search(lang, term, 20); len(hits) > 0 || len(k.WikiPacks.packsIn(lang)) > 0 {
				writeJSON(w, map[string]any{"lang": lang, "results": hits, "offline": true})
				return
			}
			writeErr(w, 502, wikiOffline(err))
			return
		}
		writeJSON(w, map[string]any{"lang": lang, "results": res})
	})
	mux.HandleFunc("/api/wiki/article", func(w http.ResponseWriter, r *http.Request) {
		lang, ok := langOf(w, r)
		if !ok {
			return
		}
		title := strings.TrimSpace(r.URL.Query().Get("title"))
		if title == "" || len(title) > 300 {
			writeErr(w, 400, errors.New("Which article?"))
			return
		}
		// An article of an offline pack opens from the pack, at once and with
		// Wi-Fi off, unless a newer copy was fetched since (fresh=1 fetches one).
		if r.URL.Query().Get("fresh") != "1" {
			packed := k.WikiPacks.Article(lang, title)
			name := title
			if packed != nil {
				name = packed.Title
			}
			c := k.wikiCached(lang, name)
			if packed != nil && c != nil && c.Fetched > packed.Fetched {
				c.Pack = packed.Pack // a pack stands behind it; no packDate: this copy is newer
			} else if packed != nil {
				writeJSON(w, packed)
				return
			}
			// One read before opens at once from its copy. An old copy is
			// shown too (the page says from when), and a newer one is fetched
			// for the next time, once this one is on the screen.
			if c != nil {
				if ageOf(time.UnixMilli(c.Fetched)) > wikiFreshFor {
					_ = os.Chtimes(filepath.Join(k.wikiDir(lang), wikiKey(name)+".json"), time.Now(), time.Now()) // read today: not the next to go
					time.AfterFunc(8*time.Second, func() { k.wikiFetch(lang, name) })
				}
				writeJSON(w, c)
				return
			}
		}
		f := k.wikiFetch(lang, title)
		var a *WikiArticle
		var err error
		if r.URL.Query().Get("first") == "1" {
			a, err = k.wikiBeginning(lang, title, f)
		} else {
			<-f.done
			a, err = f.a, f.err
		}
		if err == errWikiMissing {
			writeErr(w, 404, err)
			return
		}
		if err != nil {
			writeErr(w, 502, wikiOffline(err))
			return
		}
		writeJSON(w, a)
	})
	mux.HandleFunc("/api/wiki/random", func(w http.ResponseWriter, r *http.Request) {
		lang, ok := langOf(w, r)
		if !ok {
			return
		}
		var res struct {
			Query struct {
				Random []struct {
					Title string `json:"title"`
				} `json:"random"`
			} `json:"query"`
		}
		if _, err := k.wikiGet(k.wikiBase(lang)+"/w/api.php?action=query&list=random&rnnamespace=0&rnlimit=1&format=json&formatversion=2", &res); err != nil {
			if t := k.WikiPacks.Random(lang); t != "" {
				writeJSON(w, map[string]any{"title": t, "offline": true})
				return
			}
			writeErr(w, 502, wikiOffline(err))
			return
		}
		if len(res.Query.Random) == 0 {
			writeErr(w, 502, errors.New("Wikipedia didn’t pick an article. Try again."))
			return
		}
		writeJSON(w, map[string]any{"title": res.Query.Random[0].Title})
	})
	mux.HandleFunc("/api/wiki/today", func(w http.ResponseWriter, r *http.Request) {
		lang, ok := langOf(w, r)
		if !ok {
			return
		}
		day := k.now()
		file := filepath.Join(k.wikiDir(lang), "today.json")
		var kept wikiToday
		haveKept := false
		if b, err := os.ReadFile(file); err == nil && json.Unmarshal(b, &kept) == nil && kept.Date != "" {
			haveKept = true
			if kept.Date == day.Format("2006-01-02") {
				writeJSON(w, kept)
				return
			}
		}
		t, err := k.wikiTodayFetch(lang, day)
		if err != nil {
			if haveKept {
				kept.Offline = true
				writeJSON(w, kept)
				return
			}
			writeErr(w, 502, wikiOffline(err))
			return
		}
		if b, err := json.Marshal(t); err == nil && os.MkdirAll(k.wikiDir(lang), 0o755) == nil {
			_ = writeFileAtomic(file, b, 0o644)
		}
		writeJSON(w, t)
	})
}
