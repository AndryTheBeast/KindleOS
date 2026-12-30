// Package prep makes a file from the computer ready for the Kindle: a book is cleaned of what its
// conversion left in it, a Word file or a plain text becomes a book, a picture gets the Kindle's
// size and its 16 grays.
//
// A book is cleaned by rules, in plain code. What the rules are not sure of, and only that, is
// asked of the local AI, as a numbered list of lines; it answers with numbers (ask.go). It never
// writes a word of the book. Without it the careful choice is made: the line stays as it is.
//
// The file on the computer is never changed: what is made here is a new one. A book that is well
// made goes as it is.
package prep

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/AndryTheBeast/KindleOS/kernel/bookread"
	"golang.org/x/net/html"
	"golang.org/x/net/html/atom"
)

// A block is one paragraph, title, list, table or picture of a book.
type block struct {
	node  *html.Node
	text  string // its words, one space between
	part  int    // of the book as it was opened
	level int    // 1 to 3: a title; 0: not
	gone  bool   // taken out, or joined to the one before
}

type doc struct {
	book   *bookread.Book
	box    bookread.Box
	file   *os.File
	name   string // the file's, without its kind
	title  string
	author string
	blocks []*block
	letter int            // how many letters there are
	words  map[string]int // small letters
	starts map[int]*block // the first block of each part
	toc    map[string]int // a title of the book's own contents, in small letters: its level
}

// ownContents: the book came with a table of contents worth the name.
func (d *doc) ownContents() bool { return len(d.toc) >= 3 }

func (d *doc) close() { _ = d.file.Close() }

func open(p string) (*doc, error) {
	f, err := os.Open(p)
	if err != nil {
		return nil, err
	}
	st, err := f.Stat()
	if err != nil {
		f.Close()
		return nil, err
	}
	b, z, err := bookread.Open(&bookread.File{Path: p, Size: st.Size(), R: f}, "")
	if err != nil {
		f.Close()
		return nil, err
	}
	base := filepath.Base(p)
	d := &doc{book: b, box: z, file: f, name: strings.TrimSuffix(base, base[len(base)-len(bookread.FileExt(base)):]), title: b.Title, author: b.Author,
		words: map[string]int{}, starts: map[int]*block{}, toc: map[string]int{}}
	for _, t := range b.TOC {
		if s := plain(t.Title); s != "" {
			d.toc[strings.ToLower(s)] = min(3, max(1, t.Level+1))
		}
	}
	return d, nil
}

// read takes the book apart into its blocks.
func (d *doc) read() error {
	file := -1
	var pieces []string
	for n, c := range d.book.Cuts {
		if c.File != file {
			var err error
			if pieces, _, err = d.book.Clean(d.box, c.File); err != nil {
				return err
			}
			file = c.File
		}
		if c.Piece >= len(pieces) {
			continue
		}
		if err := d.html(pieces[c.Piece], n); err != nil {
			return err
		}
	}
	if len(d.blocks) == 0 {
		return errors.New("there is no text in it")
	}
	return nil
}

func (d *doc) html(s string, part int) error {
	nodes, err := html.ParseFragment(strings.NewReader(s), &html.Node{Type: html.ElementNode, Data: "div", DataAtom: atom.Div})
	for _, x := range nodes {
		d.take(x, part)
	}
	return err
}

func (d *doc) take(x *html.Node, part int) {
	if x.Type == html.TextNode && strings.TrimSpace(x.Data) == "" {
		return
	}
	if x.Type != html.ElementNode { // loose text
		if x.Type != html.TextNode {
			return
		}
		p := &html.Node{Type: html.ElementNode, Data: "p", DataAtom: atom.P}
		p.AppendChild(x)
		x = p
	}
	if x.Data == "div" { // (only a frame around blocks)
		for c := x.FirstChild; c != nil; {
			next := c.NextSibling
			x.RemoveChild(c)
			d.take(c, part)
			c = next
		}
		return
	}
	b := &block{node: x, text: plain(nodeText(x)), part: part}
	switch x.Data {
	case "h1", "h2", "h3":
		b.level = int(x.Data[1] - '0')
	case "h4", "h5", "h6":
		b.level = 3
	case "p":
		if hasClass(x, "ttl") {
			b.level = 1
		}
	}
	if d.starts[part] == nil {
		d.starts[part] = b
	}
	d.letter += utf8.RuneCountInString(b.text)
	for _, w := range strings.FieldsFunc(b.text, func(r rune) bool { return !unicode.IsLetter(r) && r != '-' && r != '\'' && r != '’' }) {
		d.words[strings.ToLower(strings.Trim(w, "-'’"))]++
	}
	d.blocks = append(d.blocks, b)
}

func hasClass(n *html.Node, c string) bool {
	for _, a := range n.Attr {
		if a.Key == "class" {
			for _, w := range strings.Fields(a.Val) {
				if w == c {
					return true
				}
			}
		}
	}
	return false
}

func nodeText(n *html.Node) string {
	if n.Type == html.TextNode {
		return n.Data
	}
	if n.Data == "br" {
		return " "
	}
	var b strings.Builder
	for c := n.FirstChild; c != nil; c = c.NextSibling {
		b.WriteString(nodeText(c))
		if c.Type == html.ElementNode && (c.Data == "p" || c.Data == "li" || c.Data == "td" || c.Data == "tr") {
			b.WriteString(" ")
		}
	}
	return b.String()
}

func plain(s string) string {
	return strings.Join(strings.Fields(strings.ReplaceAll(s, "\u00ad", "")), " ")
}

// para: a paragraph of words, which the rules look at.
func (b *block) para() bool { return !b.gone && b.node.Data == "p" && b.level == 0 && b.text != "" }

func first(s string) rune { r, _ := utf8.DecodeRuneInString(s); return r }
func last(s string) rune  { r, _ := utf8.DecodeLastRuneInString(s); return r }

// unfinished: the paragraph stops in the middle of a sentence.
func unfinished(s string) bool {
	r := last(strings.TrimRight(s, " "))
	return unicode.IsLetter(r) || r == ',' || r == ';' || r == '-' || r == '‐'
}

func short(s string, n int) string {
	r := []rune(s)
	if len(r) <= n {
		return s
	}
	cut := string(r[:n])
	if i := strings.LastIndexByte(cut, ' '); i > n/2 {
		cut = cut[:i]
	}
	return strings.TrimRight(cut, " ,;:") + "…"
}

func shortEnd(s string, n int) string {
	r := []rune(s)
	if len(r) <= n {
		return s
	}
	cut := string(r[len(r)-n:])
	if i := strings.IndexByte(cut, ' '); i >= 0 && i < n/2 {
		cut = cut[i+1:]
	}
	return "…" + cut
}
