package main

import (
	"archive/zip"
	"bytes"
	"encoding/xml"
	"errors"
	"fmt"
	_ "image/gif"
	_ "image/jpeg"
	"io"
	"net/http"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"unicode/utf8"

	"golang.org/x/net/html"
	"golang.org/x/net/html/atom"
	"golang.org/x/net/html/charset"
)

// KindleOS's own book reader, the kernel's half: it opens an EPUB where it
// lies (nothing is unpacked), and hands the shell one part at a time as plain,
// safe HTML (bookclean.go); the shell sets the type and cuts it into pages
// (ui/js/apps/reader.js). A part is a file of the book, or a piece of one: a
// whole novel in one file is cut between paragraphs, so no page has to be laid
// out with the other thousand.
//
//	GET /api/book?path=               {title, author, lang, parts: [bytes], toc: [{title, level, part, id}]}
//	GET /api/book/part?path=&n=       {n, html}
//	GET /api/book/image?path=&f=      a picture in the book, no larger than the screen
//
// A book is somebody else's file: nothing in it runs, nothing is fetched for
// it, names only ever point inside it, and what it unpacks to is limited.

const (
	bookFiles   = 20000    // entries in the book
	bookTextMax = 12 << 20 // one text file, unpacked
	bookPicMax  = 25 << 20 // one picture, as it is stored
	bookPicDots = 30e6     // ...and its size drawn
	bookSplit   = 100 << 10
	bookPartMin = 48 << 10
)

var (
	errBookLocked = errors.New("this book is locked (DRM): only the shop's own reader opens it")
	errBookBad    = errors.New("this isn't a book KindleOS can read")
	errBookPart   = errors.New("no such part")
	errBookWord   = errors.New("type at least two letters")
)

type bookTOC struct {
	Title string `json:"title"`
	Level int    `json:"level"`
	Part  int    `json:"part"`
	ID    string `json:"id,omitempty"`

	href string
}

type bookPart struct{ file, piece int }

type book struct {
	Title  string    `json:"title"`
	Author string    `json:"author,omitempty"`
	Lang   string    `json:"lang,omitempty"`
	Parts  []int     `json:"parts"` // how long each is, for "43%"
	TOC    []bookTOC `json:"toc"`

	names []string // the text files, in reading order
	parts []bookPart
	first map[string]int            // a file's first part
	ids   map[string]map[string]int // in a file cut in pieces: which piece an id is in
	css   *bookStyles
}

type Books struct {
	k  *Kernel
	mu sync.Mutex
	// the book that is open, and the last of its files that was cut
	path   string
	mod    int64
	size   int64
	b      *book
	cut    int
	pieces []string
}

func NewBooks(k *Kernel) *Books { return &Books{k: k, cut: -1} }

// ---------------------------------------------------------------- the file

// bookZip finds an entry by its exact name.
func bookEntry(z *zip.Reader, name string) *zip.File {
	for _, f := range z.File {
		if f.Name == name {
			return f
		}
	}
	return nil
}

func readEntry(z *zip.Reader, name string, max int64) ([]byte, error) {
	f := bookEntry(z, name)
	if f == nil {
		return nil, fmt.Errorf("%s isn't in the book", path.Base(name))
	}
	r, err := f.Open()
	if err != nil {
		return nil, err
	}
	defer r.Close()
	b, err := io.ReadAll(io.LimitReader(r, max+1)) // what it really is, not what it says
	if err != nil {
		return nil, err
	}
	if int64(len(b)) > max {
		return nil, fmt.Errorf("%s is too large", path.Base(name))
	}
	return b, nil
}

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
func readOPF(z *zip.Reader) (*opfFile, string, error) {
	var box struct {
		Roots []struct {
			Path string `xml:"full-path,attr"`
		} `xml:"rootfiles>rootfile"`
	}
	b, err := readEntry(z, "META-INF/container.xml", 1<<20)
	if err != nil || bookXML(b, &box) != nil || len(box.Roots) == 0 {
		return nil, "", errBookBad
	}
	root, _ := bookRef("", box.Roots[0].Path)
	var opf opfFile
	if b, err = readEntry(z, root, 8<<20); err != nil || bookXML(b, &opf) != nil {
		return nil, "", errBookBad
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

func openBook(z *zip.Reader) (*book, error) {
	if len(z.File) > bookFiles {
		return nil, errBookBad
	}
	if b, err := readEntry(z, "META-INF/encryption.xml", 1<<20); err == nil && bookLocked(b) {
		return nil, errBookLocked
	}
	opf, root, err := readOPF(z)
	if err != nil {
		return nil, err
	}
	bk := &book{Lang: firstWord(opf.Meta.Lang), Parts: []int{}, TOC: []bookTOC{},
		first: map[string]int{}, ids: map[string]map[string]int{}, css: &bookStyles{}}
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
			if b, err := readEntry(z, name, 512<<10); err == nil {
				bk.css.add(string(b))
			}
		}
	}
	if bk.css.rules == nil { // not in the book's list of files: by their names
		for _, f := range z.File {
			if strings.HasSuffix(strings.ToLower(f.Name), ".css") {
				if b, err := readEntry(z, f.Name, 512<<10); err == nil {
					bk.css.add(string(b))
				}
			}
		}
	}
	for _, r := range opf.Spine.Refs {
		name := byID[r.ID]
		f := bookEntry(z, name)
		if name == "" || f == nil || r.Linear == "no" {
			continue
		}
		if _, twice := bk.first[name]; twice {
			continue
		}
		i := len(bk.names)
		bk.names = append(bk.names, name)
		bk.first[name] = len(bk.parts)
		if f.UncompressedSize64 <= bookSplit {
			bk.parts = append(bk.parts, bookPart{i, 0})
			bk.Parts = append(bk.Parts, max(1, int(f.UncompressedSize64)))
			continue
		}
		pieces, ids, err := bk.clean(z, i)
		if err != nil {
			return nil, err
		}
		bk.ids[name] = ids
		for j, p := range pieces {
			bk.parts = append(bk.parts, bookPart{i, j})
			bk.Parts = append(bk.Parts, max(1, len(p)))
		}
	}
	if len(bk.parts) == 0 {
		return nil, errBookBad
	}
	if nav != "" {
		if b, err := readEntry(z, nav, bookTextMax); err == nil {
			bk.TOC = navTOC(b)
			bk.place(nav)
		}
	}
	if len(bk.TOC) == 0 && ncx != "" {
		if b, err := readEntry(z, ncx, bookTextMax); err == nil {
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

func navTOC(b []byte) []bookTOC {
	doc, err := html.Parse(bytes.NewReader(bookUTF8(b)))
	if err != nil {
		return nil
	}
	navs := find(doc, atom.Nav)
	var toc *html.Node
	for _, n := range navs {
		if t := attr(n, "epub:type"); toc == nil && (t == "" || strings.Contains(t, "toc")) || strings.Contains(t, "toc") {
			toc = n
		}
	}
	if toc == nil {
		return nil
	}
	var out []bookTOC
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
				if t := textOf(c); t != "" && level > 0 {
					out = append(out, bookTOC{Title: t, Level: level - 1, href: attr(c, "href")})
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

func ncxTOC(b []byte) []bookTOC {
	var n struct {
		Points []ncxPoint `xml:"navMap>navPoint"`
	}
	if bookXML(b, &n) != nil {
		return nil
	}
	var out []bookTOC
	var walk func(l []ncxPoint, level int)
	walk = func(l []ncxPoint, level int) {
		for _, p := range l {
			if t := strings.Join(strings.Fields(p.Label), " "); t != "" {
				out = append(out, bookTOC{Title: t, Level: level, href: p.Src.Src})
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
func (b *book) place(from string) {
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
			if t.Title = clip(t.Title, 200); t.Title != "" {
				keep = append(keep, t)
			}
		}
	}
	b.TOC = keep
}

func (b *book) where(name, id string) (int, bool) {
	p, ok := b.first[name]
	if ok && id != "" {
		p += b.ids[name][id]
	}
	return p, ok
}

func clip(s string, n int) string {
	if utf8.RuneCountInString(s) <= n {
		return s
	}
	return strings.TrimSpace(string([]rune(s)[:n])) + "…"
}

// ---------------------------------------------------------------- one book at a time

// with opens the book at rel and calls fn with it. The file is closed again
// after each request, so a book can be moved or deleted while it is read.
func (s *Books) with(rel string, fn func(z *zip.Reader, b *book) error) error {
	p, err := safeJoin(s.k.userRoot(), rel)
	if err != nil {
		return err
	}
	if !strings.EqualFold(filepath.Ext(p), ".epub") {
		return errBookBad
	}
	st, err := os.Stat(p)
	if err != nil || !st.Mode().IsRegular() {
		return errors.New("the book isn't there any more.")
	}
	zc, err := zip.OpenReader(p)
	if err != nil {
		return errBookBad
	}
	defer zc.Close()
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.b == nil || s.path != p || s.mod != st.ModTime().UnixNano() || s.size != st.Size() {
		b, err := openBook(&zc.Reader)
		if err != nil {
			return err
		}
		if b.Title == "" {
			b.Title = strings.TrimSuffix(filepath.Base(p), filepath.Ext(p))
		}
		s.b, s.path, s.mod, s.size, s.cut, s.pieces = b, p, st.ModTime().UnixNano(), st.Size(), -1, nil
	}
	return fn(&zc.Reader, s.b)
}

func (s *Books) part(rel string, n int) (out string, err error) {
	err = s.with(rel, func(z *zip.Reader, b *book) error {
		if n < 0 || n >= len(b.parts) {
			return errBookPart
		}
		p := b.parts[n]
		if s.cut != p.file {
			pieces, _, err := b.clean(z, p.file)
			if err != nil {
				return err
			}
			s.cut, s.pieces = p.file, pieces
		}
		if p.piece < len(s.pieces) {
			out = s.pieces[p.piece]
		}
		return nil
	})
	return out, err
}

// picture: the picture's bytes, made no larger than the screen.
func (s *Books) picture(rel, name string) (out []byte, kind string, err error) {
	err = s.with(rel, func(z *zip.Reader, _ *book) error {
		b, err := readEntry(z, name, bookPicMax)
		if err != nil {
			return err
		}
		out, kind, err = paperPicture(b, bookPicDots)
		return err
	})
	return out, kind, err
}

func (s *Books) routes(mux *routeMux) {
	fail := func(w http.ResponseWriter, err error) {
		code := 400
		if errors.Is(err, errBookPart) {
			code = 404
		}
		writeErr(w, code, err)
	}
	mux.HandleFunc("/api/book", func(w http.ResponseWriter, r *http.Request) {
		err := s.with(r.URL.Query().Get("path"), func(_ *zip.Reader, b *book) error {
			writeJSON(w, b)
			return nil
		})
		if err != nil {
			fail(w, err)
		}
	})
	mux.HandleFunc("/api/book/part", func(w http.ResponseWriter, r *http.Request) {
		n, err := strconv.Atoi(r.URL.Query().Get("n"))
		if err != nil {
			n = -1
		}
		h, err := s.part(r.URL.Query().Get("path"), n)
		if err != nil {
			fail(w, err)
			return
		}
		writeJSON(w, map[string]any{"n": n, "html": h})
	})
	mux.HandleFunc("/api/book/search", func(w http.ResponseWriter, r *http.Request) {
		from, _ := strconv.Atoi(r.URL.Query().Get("from"))
		hits, next, err := s.search(r.URL.Query().Get("path"), r.URL.Query().Get("q"), from)
		if err != nil {
			fail(w, err)
			return
		}
		writeJSON(w, map[string]any{"hits": hits, "next": next})
	})
	mux.HandleFunc("/api/book/image", func(w http.ResponseWriter, r *http.Request) {
		b, kind, err := s.picture(r.URL.Query().Get("path"), r.URL.Query().Get("f"))
		if err != nil {
			fail(w, err)
			return
		}
		w.Header().Set("Content-Type", kind)
		w.Header().Set("Cache-Control", "private, max-age=3600")
		_, _ = w.Write(b)
	})
}
