package main

import (
	"strings"
	"time"
	"unicode"

	"github.com/AndryTheBeast/KindleOS/kernel/bookread"
	"golang.org/x/net/html"
	"golang.org/x/net/html/atom"
	"golang.org/x/text/unicode/norm"
)

// Searching in a book (ui/js/apps/reader.js). A large book takes the Kindle a
// while, so one call looks for bookSearchTime at most and says where to go on.

const (
	bookSearchTime = 1200 * time.Millisecond
	bookSearchHits = 60 // enough for one answer; a part is always finished
	bookHitRound   = 45 // letters shown on either side
)

// bookHit: At and Len count in the part's own text as the shell sees it
// (textContent, in UTF-16), so the shell finds the very place.
type bookHit struct {
	Part   int    `json:"part"`
	At     int    `json:"at"`
	Len    int    `json:"len"`
	Before string `json:"before"`
	Hit    string `json:"hit"`
	After  string `json:"after"`
}

// bookLetters is a part's text for searching: one letter an entry, small and
// without its accents (fold), as it is written (show), and where it stands (at).
type bookLetters struct {
	fold, show []rune
	at         []int
	u          int   // how far we are, in UTF-16
	breaks     []int // where a paragraph or a heading ends, in show (bookwho.go)
}

func (t *bookLetters) gap() {
	if n := len(t.fold); n > 0 && t.fold[n-1] != ' ' {
		t.fold, t.show, t.at = append(t.fold, ' '), append(t.show, ' '), append(t.at, t.u)
	}
}

func (t *bookLetters) add(s string) {
	for _, r := range s {
		switch {
		case unicode.IsSpace(r):
			t.gap()
		case r == 0xAD || unicode.Is(unicode.Mn, r): // a soft hyphen, an accent of its own
		default:
			t.fold, t.show, t.at = append(t.fold, bookLetter(r)), append(t.show, r), append(t.at, t.u)
		}
		if t.u++; r > 0xFFFF {
			t.u++
		}
	}
}

func bookLetter(r rune) rune {
	switch r {
	case '\u2018', '\u2019', '\u02BC':
		return '\''
	case '\u201C', '\u201D', '\u00AB', '\u00BB':
		return '"'
	case '\u2010', '\u2011', '\u2013', '\u2014':
		return '-'
	}
	if r > 127 {
		for _, b := range norm.NFD.String(string(r)) {
			r = b
			break
		}
	}
	return unicode.ToLower(r)
}

func bookPartText(h string) *bookLetters {
	t := &bookLetters{}
	l, err := html.ParseFragment(strings.NewReader(h), &html.Node{Type: html.ElementNode, Data: "div", DataAtom: atom.Div})
	if err != nil {
		return t
	}
	var walk func(n *html.Node)
	walk = func(n *html.Node) {
		if n.Type == html.TextNode {
			t.add(n.Data)
			return
		}
		block := false // the end of one paragraph and the start of the next are no word
		switch n.DataAtom {
		case atom.P, atom.H1, atom.H2, atom.H3, atom.H4, atom.H5, atom.H6, atom.Li, atom.Td, atom.Th, atom.Tr, atom.Pre, atom.Br, atom.Blockquote, atom.Hr:
			block = true
			t.gap()
			t.breaks = append(t.breaks, len(t.show))
		}
		for k := n.FirstChild; k != nil; k = k.NextSibling {
			walk(k)
		}
		if block {
			t.gap()
			t.breaks = append(t.breaks, len(t.show))
		}
	}
	for _, n := range l {
		walk(n)
	}
	return t
}

func (t *bookLetters) find(q []rune, part int) (out []bookHit) {
	for i := 0; i+len(q) <= len(t.fold); i++ {
		if t.fold[i] != q[0] {
			continue
		}
		k := 1
		for k < len(q) && t.fold[i+k] == q[k] {
			k++
		}
		if k < len(q) {
			continue
		}
		end := i + k
		last := t.at[end-1] + 1
		if t.show[end-1] > 0xFFFF {
			last++
		}
		a, b := i-bookHitRound, end+bookHitRound
		before, after := "", ""
		if a > 0 { // from a whole word on
			for a < i && t.show[a-1] != ' ' {
				a++
			}
			before = "…"
		} else {
			a = 0
		}
		if b < len(t.show) {
			for b > end && t.show[b] != ' ' {
				b--
			}
			after = "…"
		} else {
			b = len(t.show)
		}
		out = append(out, bookHit{Part: part, At: t.at[i], Len: last - t.at[i],
			Before: before + string(t.show[a:i]), Hit: string(t.show[i:end]), After: strings.TrimRight(string(t.show[end:b]), " ") + after})
		i = end - 1
	}
	return out
}

// search looks for q from part from on. next is the part to go on with, -1 at
// the end of the book.
func (s *Books) search(rel, as, q string, from int) (hits []bookHit, next int, err error) {
	w := &bookLetters{}
	w.add(strings.TrimSpace(q))
	hits, next = []bookHit{}, -1
	if len(w.fold) < 2 {
		return hits, next, bookread.ErrWord
	}
	err = s.with(rel, as, func(z bookread.Box, b *bookread.Book) error {
		if from < 0 || from >= len(b.Cuts) {
			return bookread.ErrPart
		}
		until := time.Now().Add(bookSearchTime)
		for n := from; n < len(b.Cuts); n++ {
			if n > from && (len(hits) >= bookSearchHits || time.Now().After(until)) {
				next = n
				return nil
			}
			if pb, ok := z.(bookread.PageBox); ok {
				hits = append(hits, bookPartText(pb.Text(n)).find(w.fold, n)...)
				continue
			}
			p := b.Cuts[n]
			if s.cut != p.File {
				pieces, _, err := b.Clean(z, p.File)
				if err != nil {
					continue // a broken chapter doesn't end the search
				}
				s.cut, s.pieces = p.File, pieces
			}
			if p.Piece < len(s.pieces) {
				hits = append(hits, bookPartText(s.pieces[p.Piece]).find(w.fold, n)...)
			}
		}
		return nil
	})
	return hits, next, err
}
