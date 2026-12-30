package main

import (
	"errors"
	"net/http"
	"os"
	"runtime/debug"
	"strconv"
	"sync"
	"time"

	"github.com/AndryTheBeast/KindleOS/kernel/bookread"
)

// Books as the reader asks for them (ui/js/apps/reader.js): one book is open at a time, and read
// by the package bookread, which kosbridge uses too.
//
//	GET /api/book?path=               {title, author, lang, parts: [bytes], toc: [{title, level, part, id}]}
//	GET /api/book/part?path=&n=       {n, html}
//	GET /api/book/image?path=&f=      a picture in the book, no larger than the screen
//	GET /api/book/page?path=&n=&k=…   a piece of a page of a PDF or a comic
//	GET/POST /api/book/reading        {path}: the book that lies open on the screen, "": none

const bookRest = 4 * time.Minute // unread for so long, an open book gives its memory back

type Books struct {
	k  *Kernel
	mu sync.Mutex
	// the book that is open, and the last of its files that was cut
	path   string
	as     string // "", or "text": a PDF as running text
	mod    int64
	idle   *time.Timer
	size   int64
	file   *bookread.File
	z      bookread.Box
	b      *bookread.Book
	cut    int
	pieces []string
	// the names of the book that is read along (bookwho.go): kept longer than
	// the book is open, so a look at "Who is who" reads on, not again
	tally     *whoTally
	tallyIdle *time.Timer
	frontMu   sync.Mutex
	front     string // see Reading
}

// What lies open is only known to the reader's page, and it says so (reader.js): which book was
// asked for last says nothing. A closed one stays in memory for bookRest, and one that is read
// slowly asks for nothing in half an hour (30 Dec 2026).

// Reading: the book that lies open in the reader, by its path on the storage.
func (s *Books) Reading() string {
	s.frontMu.Lock()
	defer s.frontMu.Unlock()
	return s.front
}

func (s *Books) setReading(rel string) {
	s.frontMu.Lock()
	was := s.front
	s.front = rel
	s.frontMu.Unlock()
	if was != "" && was != rel && s.k.Folder != nil && s.k.Folder.has(was) {
		s.k.Folder.Now() // (a newer one of it may have waited)
	}
}

func NewBooks(k *Kernel) *Books { return &Books{k: k, cut: -1} }

// with opens the book at rel and calls fn with it. The file is closed again
// after each request, so a book can be moved or deleted while it is read.
func (s *Books) with(rel, as string, fn func(z bookread.Box, b *bookread.Book) error) error {
	p, err := bookread.SafeJoin(s.k.userRoot(), rel)
	if err != nil {
		return err
	}
	if bookread.ByExt[bookread.FileExt(p)] == "" {
		return bookread.ErrBad
	}
	st, err := os.Stat(p)
	if err != nil || !st.Mode().IsRegular() {
		return errors.New("the book isn't there any more.")
	}
	f, err := os.Open(p)
	if err != nil {
		return bookread.ErrBad
	}
	defer f.Close()
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.b == nil || s.path != p || s.as != as || s.mod != st.ModTime().UnixNano() || s.size != st.Size() {
		s.shut()
		bf := &bookread.File{Path: p, Size: st.Size(), R: f}
		b, z, err := bookread.Open(bf, as)
		bf.R = nil
		if err != nil {
			return err
		}
		if b.Title == "" {
			b.Title = nameWithoutCode(p)
		}
		s.b, s.z, s.file, s.path, s.as, s.mod, s.size = b, z, bf, p, as, st.ModTime().UnixNano(), st.Size()
	}
	s.file.R = f
	defer func() {
		s.file.R = nil
		if s.idle != nil {
			s.idle.Stop()
		}
		s.idle = time.AfterFunc(bookRest, s.rest)
	}()
	return fn(s.z, s.b)
}

// rest: nobody has turned a page for a while. The book is forgotten and its
// memory goes back; it is opened again when it is read on.
func (s *Books) rest() {
	s.mu.Lock()
	s.shut()
	s.mu.Unlock()
	debug.FreeOSMemory()
}

// shut forgets the book that was open.
func (s *Books) shut() {
	s.b, s.z, s.file, s.path, s.cut, s.pieces = nil, nil, nil, "", -1, nil
}

// part: gone, when there is one, says that nobody waits for it any more.
func (s *Books) part(gone func() bool, rel, as string, n int) (out string, err error) {
	err = s.with(rel, as, func(z bookread.Box, b *bookread.Book) error {
		if n < 0 || n >= len(b.Cuts) {
			return bookread.ErrPart
		}
		if pb, ok := z.(bookread.PageBox); ok {
			if gone != nil && gone() {
				return bookread.ErrPart
			}
			if z, ok := z.(*bookread.PdfBox); ok {
				z.D.Gone = gone
				defer func() { z.D.Gone = nil }()
			}
			out = pb.HTML(n)
			return nil
		}
		p := b.Cuts[n]
		if s.cut != p.File {
			pieces, _, err := b.Clean(z, p.File)
			if err != nil {
				return err
			}
			s.cut, s.pieces = p.File, pieces
		}
		if p.Piece < len(s.pieces) {
			out = s.pieces[p.Piece]
		}
		return nil
	})
	return out, err
}

// picture: the picture's bytes, made no larger than the screen.
func (s *Books) picture(rel, as, name string) (out []byte, kind string, err error) {
	err = s.with(rel, as, func(z bookread.Box, _ *bookread.Book) error {
		b, err := bookread.ReadEntry(z, name, bookread.PicMax)
		if err != nil {
			return err
		}
		out, kind, err = paperPicture(b, bookread.PicDots)
		return err
	})
	return out, kind, err
}

func (s *Books) routes(mux *routeMux) {
	fail := func(w http.ResponseWriter, err error) {
		code := 400
		if errors.Is(err, bookread.ErrPart) {
			code = 404
		} else if errors.Is(err, bookread.ErrLocked) || errors.Is(err, bookread.ErrPassword) {
			code = 423 // (the shell offers the Kindle's reader)
		} else if errors.Is(err, bookread.ErrNew) {
			code = 415 // ... and here
		}
		writeErr(w, code, err)
	}
	s.pageRoutes(mux, fail)
	mux.HandleFunc("/api/book", func(w http.ResponseWriter, r *http.Request) {
		err := s.with(r.URL.Query().Get("path"), r.URL.Query().Get("as"), func(_ bookread.Box, b *bookread.Book) error {
			writeJSON(w, b)
			return nil
		})
		if err != nil {
			fail(w, err)
		}
	})
	mux.HandleFunc("/api/book/reading", func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost {
			var in struct {
				Path string `json:"path"`
			}
			if err := readJSON(r, &in); err != nil {
				writeErr(w, 400, err)
				return
			}
			if in.Path != "" {
				if _, err := bookread.SafeJoin(s.k.userRoot(), in.Path); err != nil {
					writeErr(w, 400, err)
					return
				}
			}
			s.setReading(in.Path)
		}
		writeJSON(w, map[string]any{"path": s.Reading()})
	})
	mux.HandleFunc("/api/book/part", func(w http.ResponseWriter, r *http.Request) {
		n, err := strconv.Atoi(r.URL.Query().Get("n"))
		if err != nil {
			n = -1
		}
		h, err := s.part(func() bool { return r.Context().Err() != nil }, r.URL.Query().Get("path"), r.URL.Query().Get("as"), n)
		if err != nil {
			fail(w, err)
			return
		}
		writeJSON(w, map[string]any{"n": n, "html": h})
	})
	mux.HandleFunc("/api/book/search", func(w http.ResponseWriter, r *http.Request) {
		from, _ := strconv.Atoi(r.URL.Query().Get("from"))
		hits, next, err := s.search(r.URL.Query().Get("path"), r.URL.Query().Get("as"), r.URL.Query().Get("q"), from)
		if err != nil {
			fail(w, err)
			return
		}
		writeJSON(w, map[string]any{"hits": hits, "next": next})
	})
	mux.HandleFunc("/api/book/image", func(w http.ResponseWriter, r *http.Request) {
		b, kind, err := s.picture(r.URL.Query().Get("path"), r.URL.Query().Get("as"), r.URL.Query().Get("f"))
		if err != nil {
			fail(w, err)
			return
		}
		w.Header().Set("Content-Type", kind)
		w.Header().Set("Cache-Control", "private, max-age=3600")
		_, _ = w.Write(b)
	})
}

// page: gone says that nobody waits for it any more (the reader has gone on,
// and the page before was still in line).
func (s *Books) page(gone func() bool, rel string, n, k, x, y, w, h, step int, dark, turn bool) (out []byte, missed string, err error) {
	if k < 16 || k > bookread.PageWide || w < 1 || h < 1 || w > bookread.PageWide || h > bookread.PageWide || w*h > bookread.PageDots || x < 0 || y < 0 || x > bookread.PageWide || y > 1<<17 {
		return nil, "", bookread.ErrPart
	}
	err = s.with(rel, "", func(z bookread.Box, _ *bookread.Book) error {
		p, ok := z.(bookread.PageBox)
		if !ok || n < 0 || n >= p.Pages() {
			return bookread.ErrPart
		}
		if gone() {
			return bookread.ErrPart
		}
		if z, ok := z.(*bookread.PdfBox); ok {
			z.D.Gone = gone
			defer func() { z.D.Gone = nil }()
		}
		g, err := p.Draw(n, k, x, y, w, h)
		if err != nil {
			return err
		}
		if l := bookread.PageCurve(step, dark); l != nil {
			for i, v := range g.Pix {
				g.Pix[i] = l[v]
			}
		}
		if z, ok := p.(*bookread.PdfBox); ok && turn { // white on black, as the rest of the screen; pictures stay as they are
			for i, v := range g.Pix {
				g.Pix[i] = 255 - v
			}
			if l := len(z.Kept); l > 0 && z.Kept[l-1].N == n && z.Kept[l-1].K == k { // (the one it was cut from)
				bookread.TurnBack(g, z.Kept[l-1].Pics, x, y-z.Kept[l-1].Y)
			}
		}
		missed = p.Missed()
		out, err = bookread.FastPNG(g)
		return err
	})
	return out, missed, err
}

func (s *Books) pageRoutes(mux *routeMux, fail func(http.ResponseWriter, error)) {
	mux.HandleFunc("/api/book/page", func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query()
		num := func(k string) int {
			v, err := strconv.Atoi(q.Get(k))
			if err != nil {
				return -1
			}
			return v
		}
		from := time.Now()
		b, missed, err := s.page(func() bool { return r.Context().Err() != nil }, q.Get("path"), num("n"), num("k"), num("x"), num("y"), num("w"), num("h"), num("tone"), q.Get("dark") == "1", q.Get("turn") == "1")
		if err != nil {
			fail(w, err)
			return
		}
		w.Header().Set("X-Page-Ms", strconv.FormatInt(time.Since(from).Milliseconds(), 10))
		if missed != "" {
			w.Header().Set("X-Page-Missed", missed)
		}
		w.Header().Set("Content-Type", "image/png")
		w.Header().Set("Cache-Control", "private, max-age=3600")
		_, _ = w.Write(b)
	})
}
