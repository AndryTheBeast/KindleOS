// Package bookread opens books, web pages and texts of every kind and makes clean HTML of them.
package bookread

import (
	"bytes"
	"encoding/xml"
	"errors"
	_ "image/gif"
	_ "image/jpeg"
	"net/url"
	"path"
	"strconv"
	"strings"
	"unicode/utf8"

	"golang.org/x/net/html"
	"golang.org/x/net/html/atom"
	"golang.org/x/net/html/charset"
)

// Books of every kind KindleOS reads, opened where they lie (nothing is
// unpacked) and handed on one part at a time as plain, safe HTML (clean.go).
// The kernel serves them to the reader with it (../bookserve.go), kosbridge
// cleans books with it on the computer (../../bridge/prep).
// A part is a file of the book, or a piece of one: a whole novel in one file is
// cut between paragraphs, so no page has to be laid out with the other thousand.
//
// A book is somebody else's file: nothing in it runs, nothing is fetched for
// it, names only ever point inside it, and what it unpacks to is limited.

const (
	bookEntries = 20000    // entries in the book
	TextMax     = 12 << 20 // one text file, unpacked
	PicMax      = 25 << 20 // one picture, as it is stored
	PicDots     = 30e6     // ...and its size drawn
	bookSplit   = 100 << 10
	PartMin     = 48 << 10
)

var (
	ErrLocked = errors.New("this book is locked (DRM): only the shop's own reader opens it")
	ErrBad    = errors.New("this isn't a book KindleOS can read")
	ErrPart   = errors.New("no such part")
	ErrWord   = errors.New("type at least two letters")
)

type TOC struct {
	Title string `json:"title"`
	Level int    `json:"level"`
	Part  int    `json:"part"`
	ID    string `json:"id,omitempty"`

	href string
}

type bookPart struct{ File, Piece int }

type Book struct {
	Kind   string `json:"kind"`
	Title  string `json:"title"`
	Author string `json:"author,omitempty"`
	Lang   string `json:"lang,omitempty"`
	Parts  []int  `json:"parts"` // how long each is, for "43%"
	TOC    []TOC  `json:"toc"`
	// a book of pages (a PDF, a comic): how many; can it be shown as text; is it now,
	// and then the part each page is in (pages.go)
	Pages     int    `json:"pages,omitempty"`
	Text      bool   `json:"text,omitempty"`
	As        string `json:"as,omitempty"`
	PageParts []int  `json:"pageParts,omitempty"`

	names []string                  // the text files, in reading order
	Cuts  []bookPart                `json:"-"`
	first map[string]int            // a file's first part
	ids   map[string]map[string]int // in a file cut in pieces: which piece an id is in
	css   *bookStyles
}

// ---------------------------------------------------------------- the file

// bookRef resolves a reference made in the file from: the name inside the
// book and what comes after #. Nothing outside the book has a name.
func bookRef(from, ref string) (name, id string) {
	u, err := url.Parse(strings.TrimSpace(ref))
	if err != nil || u.Scheme != "" || u.Host != "" {
		return "", ""
	}
	if u.Path == "" {
		return from, u.Fragment
	}
	p := path.Clean(path.Join("/", path.Dir(from), u.Path))
	if strings.HasPrefix(u.Path, "/") {
		p = path.Clean(u.Path)
	}
	return strings.TrimPrefix(p, "/"), u.Fragment
}

type opfFile struct {
	Meta struct {
		Title   []string `xml:"title"`
		Creator []string `xml:"creator"`
		Lang    []string `xml:"language"`
		Metas   []struct {
			Name    string `xml:"name,attr"`
			Content string `xml:"content,attr"`
			Prop    string `xml:"property,attr"`
			Text    string `xml:",chardata"`
		} `xml:"meta"`
	} `xml:"metadata"`
	Manifest []struct {
		ID    string `xml:"id,attr"`
		Href  string `xml:"href,attr"`
		Type  string `xml:"media-type,attr"`
		Props string `xml:"properties,attr"`
	} `xml:"manifest>item"`
	Spine struct {
		TOC  string `xml:"toc,attr"`
		Refs []struct {
			ID     string `xml:"idref,attr"`
			Linear string `xml:"linear,attr"`
		} `xml:"itemref"`
	} `xml:"spine"`
}

func bookXML(b []byte, v any) error {
	d := xml.NewDecoder(bytes.NewReader(b))
	d.Strict = false
	d.Entity = xml.HTMLEntity
	d.CharsetReader = charset.NewReaderLabel
	return d.Decode(v)
}

// readOPF: the book's own record, and where in it that is.
func readOPF(z Box) (*opfFile, string, error) {
	var box struct {
		Roots []struct {
			Path string `xml:"full-path,attr"`
		} `xml:"rootfiles>rootfile"`
	}
	b, err := ReadEntry(z, "META-INF/container.xml", 1<<20)
	if err != nil || bookXML(b, &box) != nil || len(box.Roots) == 0 {
		return nil, "", ErrBad
	}
	root, _ := bookRef("", box.Roots[0].Path)
	var opf opfFile
	if b, err = ReadEntry(z, root, 8<<20); err != nil || bookXML(b, &opf) != nil {
		return nil, "", ErrBad
	}
	return &opf, root, nil
}

func firstWord(l []string) string {
	for _, s := range l {
		if s = strings.Join(strings.Fields(s), " "); s != "" {
			return s
		}
	}
	return ""
}

// names: its title and its authors, four at most.
func (o *opfFile) names() (title, author string) {
	var who []string
	for _, a := range o.Meta.Creator {
		if a = strings.Join(strings.Fields(a), " "); a != "" && len(who) < 4 {
			who = append(who, a)
		}
	}
	return firstWord(o.Meta.Title), strings.Join(who, ", ")
}

// series: the row of books this one stands in, and its number there: as Calibre writes it,
// or as EPUB 3 does.
func (o *opfFile) series() (name string, no float64) {
	for _, m := range o.Meta.Metas {
		text := strings.Join(strings.Fields(m.Content+m.Text), " ")
		switch {
		case text == "":
		case m.Name == "calibre:series", m.Prop == "belongs-to-collection" && name == "":
			name = Clip(text, 150)
		case m.Name == "calibre:series_index", m.Prop == "group-position" && no == 0:
			no = seriesNo(text)
		}
	}
	if name == "" {
		no = 0
	}
	return name, no
}

// seriesNo: "3", "2.5"; 0 for what is no number.
func seriesNo(s string) float64 {
	n, err := strconv.ParseFloat(strings.TrimSpace(s), 64)
	if err != nil || !(n > 0 && n < 100000) {
		return 0
	}
	return n
}

func openBook(z Box) (*Book, error) {
	if b, err := ReadEntry(z, "META-INF/encryption.xml", 1<<20); err == nil && bookLocked(b) {
		return nil, ErrLocked
	}
	opf, root, err := readOPF(z)
	if err != nil {
		return nil, err
	}
	bk := newBook()
	bk.Lang = firstWord(opf.Meta.Lang)
	bk.Title, bk.Author = opf.names()
	byID := map[string]string{}
	nav, ncx := "", ""
	for _, m := range opf.Manifest {
		name, _ := bookRef(root, m.Href)
		if name == "" {
			continue
		}
		byID[m.ID] = name
		switch {
		case strings.Contains(" "+m.Props+" ", " nav "):
			nav = name
		case m.Type == "application/x-dtbncx+xml":
			ncx = name
		case m.Type == "text/css":
			if b, err := ReadEntry(z, name, 512<<10); err == nil {
				bk.css.add(string(b))
			}
		}
	}
	if bk.css.rules == nil { // not in the book's list of files: by their names
		for _, name := range z.List() {
			if strings.HasSuffix(strings.ToLower(name), ".css") {
				if b, err := ReadEntry(z, name, 512<<10); err == nil {
					bk.css.add(string(b))
				}
			}
		}
	}
	var names []string
	for _, r := range opf.Spine.Refs {
		if r.Linear != "no" {
			names = append(names, byID[r.ID])
		}
	}
	if err := bk.lay(z, names); err != nil {
		return nil, err
	}
	if nav != "" {
		if b, err := ReadEntry(z, nav, TextMax); err == nil {
			bk.TOC = navTOC(b)
			bk.place(nav)
		}
	}
	if len(bk.TOC) == 0 && ncx != "" {
		if b, err := ReadEntry(z, ncx, TextMax); err == nil {
			bk.TOC = ncxTOC(b)
			bk.place(ncx)
		}
	}
	return bk, nil
}

// bookLocked: something other than its fonts is encrypted (scrambled fonts
// are common in books that open everywhere).
func bookLocked(b []byte) bool {
	var enc struct {
		Data []struct {
			Method struct {
				Algorithm string `xml:"Algorithm,attr"`
			} `xml:"EncryptionMethod"`
		} `xml:"EncryptedData"`
	}
	if bookXML(b, &enc) != nil {
		return true
	}
	for _, d := range enc.Data {
		if a := d.Method.Algorithm; a != "http://www.idpf.org/2008/embedding" && a != "http://ns.adobe.com/pdf/enc#RC" {
			return true
		}
	}
	return false
}

// ---------------------------------------------------------------- contents

func navTOC(b []byte) []TOC {
	doc, err := html.Parse(bytes.NewReader(bookUTF8(b)))
	if err != nil {
		return nil
	}
	navs := Find(doc, atom.Nav)
	var toc *html.Node
	for _, n := range navs {
		if t := Attr(n, "epub:type"); toc == nil && (t == "" || strings.Contains(t, "toc")) || strings.Contains(t, "toc") {
			toc = n
		}
	}
	if toc == nil {
		return nil
	}
	var out []TOC
	var walk func(n *html.Node, level int)
	walk = func(n *html.Node, level int) {
		for c := n.FirstChild; c != nil; c = c.NextSibling {
			if c.Type != html.ElementNode {
				continue
			}
			switch c.DataAtom {
			case atom.Ol, atom.Ul:
				if level < 6 {
					walk(c, level+1)
				}
			case atom.A, atom.Span:
				if t := TextOf(c); t != "" && level > 0 {
					out = append(out, TOC{Title: t, Level: level - 1, href: Attr(c, "href")})
				}
			default:
				walk(c, level)
			}
		}
	}
	walk(toc, 0)
	return out
}

type ncxPoint struct {
	Label string `xml:"navLabel>text"`
	Src   struct {
		Src string `xml:"src,attr"`
	} `xml:"content"`
	Points []ncxPoint `xml:"navPoint"`
}

func ncxTOC(b []byte) []TOC {
	var n struct {
		Points []ncxPoint `xml:"navMap>navPoint"`
	}
	if bookXML(b, &n) != nil {
		return nil
	}
	var out []TOC
	var walk func(l []ncxPoint, level int)
	walk = func(l []ncxPoint, level int) {
		for _, p := range l {
			if t := strings.Join(strings.Fields(p.Label), " "); t != "" {
				out = append(out, TOC{Title: t, Level: level, href: p.Src.Src})
			}
			if level < 5 {
				walk(p.Points, level+1)
			}
		}
	}
	walk(n.Points, 0)
	return out
}

// place finds the part of each line of the contents; a line that leads
// nowhere (a heading over others) goes where the next one goes.
func (b *Book) place(from string) {
	keep := b.TOC[:0]
	next := -1
	for i := len(b.TOC) - 1; i >= 0; i-- {
		t := &b.TOC[i]
		if t.Part = -1; t.href != "" {
			if p, ok := b.where(bookRef(from, t.href)); ok {
				t.Part = p
				_, t.ID = bookRef(from, t.href)
				next = p
			}
		} else {
			t.Part = next
		}
	}
	for _, t := range b.TOC {
		if t.Part >= 0 && len(keep) < 5000 {
			if t.Title = Clip(t.Title, 200); t.Title != "" {
				keep = append(keep, t)
			}
		}
	}
	b.TOC = keep
}

func (b *Book) where(name, id string) (int, bool) {
	p, ok := b.first[name]
	if ok && id != "" {
		p += b.ids[name][id]
	}
	return p, ok
}

func Clip(s string, n int) string {
	if utf8.RuneCountInString(s) <= n {
		return s
	}
	return strings.TrimSpace(string([]rune(s)[:n])) + "…"
}

// ---------------------------------------------------------------- one book at a time
