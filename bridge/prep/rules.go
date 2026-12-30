package prep

import (
	"fmt"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"unicode"
	"unicode/utf8"

	"golang.org/x/net/html"
)

// A Change is one kind of thing that was put right, for the list the window shows.
type Change struct {
	What string   `json:"what"` // "212 page numbers taken out"
	Some []string `json:"some"` // a few of them, as they were
}

func (d *doc) note(l *[]Change, n int, one, many string, some []string) {
	if n == 0 {
		return
	}
	what := fmt.Sprintf(many, n)
	if n == 1 {
		what = one
	}
	if len(some) > 6 {
		some = some[:6]
	}
	*l = append(*l, Change{what, some})
}

// ---------------------------------------------------------------- page numbers

var pageLine = regexp.MustCompile(`(?i)^(?:[-–—•|\[( ]*)(?:(?:page|pagina|página|seite|p\.|pag\.|s\.)\s*)?([0-9]{1,4})(?:\s*(?:of|di|de|von|/)\s*[0-9]{1,4})?(?:[-–—•|\]) ]*)$`)

// pageNumbers: lines that hold a number alone, which rises through the book, a page apart. A
// chapter that is only called "12" stays: chapters are longer than pages.
func (d *doc) pageNumbers() (n int, some []string) {
	type at struct{ i, no, letters int }
	var l []at
	letters := 0
	for i, b := range d.blocks {
		if (b.para() || !b.gone && b.level > 0) && len(b.text) < 24 {
			if m := pageLine.FindStringSubmatch(b.text); m != nil {
				no, _ := strconv.Atoi(m[1])
				l = append(l, at{i, no, letters})
				continue
			}
		}
		letters += utf8.RuneCountInString(b.text)
	}
	if len(l) < 5 {
		return
	}
	rise := 0
	var gaps []int
	for i := 1; i < len(l); i++ {
		if step := l[i].no - l[i-1].no; step >= 1 && step <= 3 {
			rise++
			gaps = append(gaps, (l[i].letters-l[i-1].letters)/step)
		}
	}
	if rise*10 < (len(l)-1)*7 {
		return
	}
	sort.Ints(gaps)
	if mid := gaps[len(gaps)/2]; mid > 5200 || mid < 150 { // (a chapter; a numbered list)
		return
	}
	for i, x := range l {
		ok := i > 0 && x.no > l[i-1].no && x.no-l[i-1].no <= 3 || i+1 < len(l) && l[i+1].no > x.no && l[i+1].no-x.no <= 3
		if !ok {
			continue
		}
		b := d.blocks[x.i]
		b.gone = true
		n++
		some = append(some, b.text)
	}
	return
}

// ---------------------------------------------------------------- running heads

var chapterLine = regexp.MustCompile(`^(chapter|part|book|section|act|scene|canto|letter|kapitel|teil|buch|abschnitt|capitolo|parte|libro|sezione|atto|scena|chapitre|partie|livre|cap[ií]tulo|livro|hoofdstuk|deel|kapittel|rozdzia[lł]|глава|часть)\b.{0,12}$`)

var digits = regexp.MustCompile(`[0-9]+`)

// headKey is a line without its page number: "THE WAY HOME 45" and "THE WAY HOME 47" are one head.
func headKey(s string) string {
	s = strings.Trim(plain(digits.ReplaceAllString(s, " ")), " -–—|•·")
	if utf8.RuneCountInString(s) < 3 {
		return ""
	}
	return strings.ToLower(s)
}

type headSet struct {
	key  string
	at   []int
	sure bool
}

// runningHeads: the same short line again and again, in the middle of the text: what stood at the
// top of each printed page.
func (d *doc) runningHeads() (sure, unsure []headSet) {
	counts := map[string]int{}
	for _, b := range d.blocks {
		if b.level > 0 {
			counts[strings.ToLower(b.text)]++
		}
	}
	by, before, letters := map[string][]int{}, make([]int, len(d.blocks)), 0
	for i, b := range d.blocks {
		before[i] = letters
		letters += utf8.RuneCountInString(b.text)
		if b.gone || b.node.Data != "p" && b.level == 0 || utf8.RuneCountInString(b.text) > 70 || b.text == "" {
			continue
		}
		if r := last(b.text); strings.ContainsRune(`.!?…"”»:,;`, r) {
			continue
		}
		// "Chapter 1", "Chapter 2": they differ in their number alone, as page heads do. A title
		// that comes once, or that the book's contents name, is a chapter's.
		if low := strings.ToLower(b.text); d.toc[low] > 0 || b.level > 0 && counts[low] == 1 || chapterLine.MatchString(low) {
			continue
		}
		if k := headKey(b.text); k != "" {
			by[k] = append(by[k], i)
		}
	}
	for k, at := range by {
		if len(at) < 5 || strings.IndexFunc(k, unicode.IsLetter) < 0 {
			continue
		}
		breaks, beside, was, rises := 0, 0, 0, 0
		for _, i := range at {
			// It cuts a sentence: what is before it stops in the middle, what is after goes on
			// with a small letter. (Not among short lines: that is the refrain of a poem.)
			if p, q := d.beforeText(i), d.after(i); p != nil && q != nil && q.para() && unfinished(p.text) && unicode.IsLower(first(q.text)) && !d.verse(p, q) {
				breaks++
			}
			if i > 0 && d.blocks[i-1].gone || i+1 < len(d.blocks) && d.blocks[i+1].gone {
				beside++ // (a page's number, taken out before)
			}
			if m := digits.FindString(d.blocks[i].text); m != "" {
				no, _ := strconv.Atoi(m)
				if step := no - was; step >= 1 && step <= 20 {
					rises++
				}
				was = no
			}
		}
		// What stands at the top of pages comes in the middle of sentences: most pages end in one. A line
		// that never does is the writer's own, however often it comes: a date over a letter, a game's
		// "Level: 10", an imprint. (Found in real books, 30 Dec 2026: it had taken out 287 of them in one.)
		if breaks == 0 && beside*10 < len(at)*7 {
			continue
		}
		h := headSet{key: k, at: at}
		name := k == strings.ToLower(plain(d.title)) || k == strings.ToLower(plain(d.author))
		switch {
		case breaks >= 2 && breaks*5 >= len(at)*2, beside*10 >= len(at)*7, breaks*5 >= len(at) && rises*10 >= (len(at)-1)*7, name && breaks*10 >= len(at):
			h.sure = true
			sure = append(sure, h)
		case unicode.IsLower(first(d.blocks[at[0]].text)), breaks*10 < len(at):
		default: // worth a question only when it comes about once a page
			var gaps []int
			for i := 1; i < len(at); i++ {
				gaps = append(gaps, before[at[i]]-before[at[i-1]])
			}
			sort.Ints(gaps)
			if mid := gaps[len(gaps)/2]; mid > 400 && mid < 7000 {
				unsure = append(unsure, h)
			}
		}
	}
	order := func(l []headSet) { sort.Slice(l, func(i, j int) bool { return l[i].at[0] < l[j].at[0] }) }
	order(sure)
	order(unsure)
	return
}

func (d *doc) takeOut(l []headSet) (n int, some []string) {
	for _, h := range l {
		some = append(some, d.blocks[h.at[0]].text+" ("+strconv.Itoa(len(h.at))+" times)")
		for _, i := range h.at {
			d.blocks[i].gone = true
			n++
		}
	}
	return
}

// beforeText is the last paragraph before i that is still there and has words.
func (d *doc) beforeText(i int) *block {
	for i--; i >= 0; i-- {
		if b := d.blocks[i]; !b.gone && b.text != "" {
			if b.para() {
				return b
			}
			return nil
		}
	}
	return nil
}

// ---------------------------------------------------------------- broken paragraphs

// Words after a hyphen that is meant: "two- and three-storey".
var hangs = map[string]bool{"and": true, "or": true, "to": true, "und": true, "oder": true, "bis": true, "e": true, "o": true, "ed": true, "od": true, "et": true, "ou": true, "y": true, "en": true, "of": true}

// whole says how "exam-" and "ple" belong together: "example", "exam-ple", or "" for not at all.
func (d *doc) whole(a, b string) string {
	ka, kb := strings.ToLower(a), strings.ToLower(b)
	if hangs[kb] {
		return ""
	}
	one, two := d.words[ka+kb], d.words[ka+"-"+kb]
	switch {
	case one > 0 && one >= two:
		return a + b
	case two > 0:
		return a + "-" + b
	case d.words[ka] > 2 && d.words[kb] > 2 && len(ka) > 3 && len(kb) > 3: // two words of the book: they had their hyphen
		return a + "-" + b
	}
	return a + b
}

var (
	tailWord = regexp.MustCompile(`(\p{L}+)[-‐]$`)
	headWord = regexp.MustCompile(`^(\p{Ll}\p{L}*)`)
	midBreak = regexp.MustCompile(`(\p{L}{2,})[-‐] (\p{Ll}\p{L}+)`)
	tightEnd = regexp.MustCompile(` ([,.])(\s|$)`)
)

// joinParas puts together what a page's end or a line's end cut apart: a paragraph that stops in
// the middle of a sentence and one that goes on with a small letter.
func (d *doc) joinParas() (joined int, some []string) {
	var before *block
	for _, b := range d.blocks {
		if b.gone || b.text == "" && b.node.Data == "p" {
			continue
		}
		if !b.para() || len(nodeIDs(b.node)) > 0 && before == nil {
			before = nil
			continue
		}
		if before != nil && unfinished(before.text) && unicode.IsLower(first(b.text)) && !hasClass(b.node, "c") && !hasClass(before.node, "c") &&
			!hasClass(b.node, "r") && (!d.verse(before, b) || tailWord.MatchString(before.text)) {
			some = append(some, shortEnd(before.text, 28)+" ¶ "+short(b.text, 28))
			d.join(before, b)
			joined++
			continue
		}
		before = b
	}
	return
}

// verse: short lines among short lines are a poem, or a list: they stay. (But a word cut by a
// hyphen is cut, however short its line.)
func (d *doc) verse(a, b *block) bool {
	la, lb := utf8.RuneCountInString(a.text), utf8.RuneCountInString(b.text)
	return la < 45 && lb < 45 || hasClass(a.node, "q") || hasClass(b.node, "q")
}

func (d *doc) join(a, b *block) {
	between := " "
	ta := lastText(a.node)
	if ta != nil {
		ta.Data = strings.TrimRight(ta.Data, " \n\t")
		if m := tailWord.FindStringSubmatch(ta.Data); m != nil {
			if h := headWord.FindStringSubmatch(b.text); h != nil {
				if w := d.whole(m[1], h[1]); w != "" {
					between = ""
					if !strings.Contains(w, "-") {
						ta.Data = ta.Data[:len(ta.Data)-len(string(last(ta.Data)))]
					}
				}
			}
		}
	}
	if between != "" {
		a.node.AppendChild(&html.Node{Type: html.TextNode, Data: between})
	}
	for c := b.node.FirstChild; c != nil; {
		next := c.NextSibling
		b.node.RemoveChild(c)
		a.node.AppendChild(c)
		c = next
	}
	b.gone = true
	a.text = plain(nodeText(a.node))
	if d.starts[b.part] == b { // a link to that part leads to the paragraph it is in now
		d.starts[b.part] = a
	}
}

func lastText(n *html.Node) *html.Node {
	for c := n.LastChild; c != nil; c = c.PrevSibling {
		if c.Type == html.TextNode && strings.TrimSpace(c.Data) != "" {
			return c
		}
		if t := lastText(c); t != nil {
			return t
		}
	}
	return nil
}

func eachText(n *html.Node, f func(*html.Node)) {
	if n.Type == html.TextNode {
		f(n)
	}
	for c := n.FirstChild; c != nil; c = c.NextSibling {
		eachText(c, f)
	}
}

func nodeIDs(n *html.Node) (out []string) {
	for _, a := range n.Attr {
		if a.Key == "id" {
			out = append(out, a.Val)
		}
	}
	for c := n.FirstChild; c != nil; c = c.NextSibling {
		out = append(out, nodeIDs(c)...)
	}
	return
}

// mendWords: "exam- ple" in the middle of a line, and a comma that stands alone.
func (d *doc) mendWords() (hyphens, signs int, some []string) {
	for _, b := range d.blocks {
		if b.gone || b.node.Data == "pre" {
			continue
		}
		changed := false
		eachText(b.node, func(t *html.Node) {
			s := midBreak.ReplaceAllStringFunc(t.Data, func(m string) string {
				p := midBreak.FindStringSubmatch(m)
				w := d.whole(p[1], p[2])
				// (inside a line the hyphen may be a dash: only when the book knows the word)
				if w == "" || d.words[strings.ToLower(w)] == 0 {
					return m
				}
				hyphens++
				some = append(some, m+" → "+w)
				return w
			})
			s = tightEnd.ReplaceAllStringFunc(s, func(m string) string { signs++; return m[1:] })
			if s != t.Data {
				t.Data, changed = s, true
			}
		})
		if changed {
			b.text = plain(nodeText(b.node))
		}
	}
	return
}

// ---------------------------------------------------------------- titles

// titles: short lines that look like the title of a chapter, among long ones. sure is what the
// book's own contents call one; the others are asked about.
func (d *doc) titles() (sure, unsure []int) {
	have := 0
	for _, b := range d.blocks {
		if !b.gone && b.level > 0 {
			have++
		}
	}
	for i, b := range d.blocks {
		if !b.para() {
			continue
		}
		n := utf8.RuneCountInString(b.text)
		if n > 70 || n < 2 || strings.ContainsRune(`.,;:!?…"”»-`, last(b.text)) && !strings.HasPrefix(b.text, "“") || strings.IndexFunc(b.text, unicode.IsLetter) < 0 {
			continue
		}
		if d.toc[strings.ToLower(b.text)] > 0 {
			sure = append(sure, i)
			continue
		}
		if have >= 3 { // it has its titles: what else is short is no chapter
			continue
		}
		caps := strings.ToUpper(b.text) == b.text
		if !caps && !hasClass(b.node, "c") && !allBold(b.node) {
			continue
		}
		next := d.after(i)
		if next == nil || utf8.RuneCountInString(next.text) < 120 && next.level == 0 && !hasClass(next.node, "c") {
			continue
		}
		unsure = append(unsure, i)
	}
	return
}

func (d *doc) after(i int) *block {
	for i++; i < len(d.blocks); i++ {
		if b := d.blocks[i]; !b.gone && b.text != "" {
			return b
		}
	}
	return nil
}

func allBold(n *html.Node) bool {
	bold, other := 0, 0
	var walk func(*html.Node, bool)
	walk = func(x *html.Node, in bool) {
		if x.Type == html.TextNode {
			if l := len(strings.TrimSpace(x.Data)); in {
				bold += l
			} else {
				other += l
			}
		}
		for c := x.FirstChild; c != nil; c = c.NextSibling {
			walk(c, in || c.Data == "b" || c.Data == "strong")
		}
	}
	walk(n, false)
	return bold > 0 && other == 0
}

// mayBeTitle: a line whose first letter is small is no title, whatever the AI says.
func (d *doc) mayBeTitle(i int) bool {
	s := d.blocks[i].text
	return !unicode.IsLower(first(s))
}
