package main

// What a book is called, from the book itself: an EPUB's own record, or the
// header of a MOBI, AZW or AZW3. The Library, Find and the highlights show
// that and fall back to the file's name ("The_Hobbit - J. R. R. Tolkien").
// KFX has no such header to read simply; its title comes from the Kindle's
// own list of books, where there is one.
//
// Its kind and its lock are told with it (bookbox.go), for the row that says
// "Locked" before the book is tapped.
//
// Each is read once: the answers are kept by path, size and date in
// cache/books.json.

import (
	"archive/zip"
	"encoding/binary"
	"encoding/json"
	"errors"
	"html"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"unicode/utf8"

	"golang.org/x/text/encoding/charmap"
)

type bookMeta struct {
	Title  string  `json:"t,omitempty"`
	Author string  `json:"a,omitempty"`
	Series string  `json:"r,omitempty"`
	No     float64 `json:"n,omitempty"`
	Size   int64   `json:"s"`
	Mod    int64   `json:"m"`
	Kind   string  `json:"k,omitempty"`
	Locked bool    `json:"l,omitempty"`
	V      int     `json:"v"` // of this list: an older one is read anew
}

const bookMetaV = 3

type BookMetas struct {
	k    *Kernel
	mu   sync.Mutex
	byP  map[string]bookMeta
	ccAt int64 // the Kindle's list, as it was when it was read
	cc   map[string]string
}

func NewBookMetas(k *Kernel) *BookMetas { return &BookMetas{k: k} }

func (m *BookMetas) file() string { return filepath.Join(m.k.Root, "cache", "books.json") }

// Name fills in the title and the author of the books of a list.
func (m *BookMetas) Name(l []FileEntry) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.byP == nil {
		m.byP = map[string]bookMeta{}
		if b, err := os.ReadFile(m.file()); err == nil {
			_ = json.Unmarshal(b, &m.byP)
		}
	}
	changed, here := false, map[string]bool{}
	for i := range l {
		e := &l[i]
		here[e.Path] = true
		got, ok := m.byP[e.Path]
		if !ok || got.Size != e.Size || got.Mod != e.Modified || got.V != bookMetaV {
			got = bookMeta{Size: e.Size, Mod: e.Modified, V: bookMetaV}
			if p, err := safeJoin(m.k.userRoot(), e.Path); err == nil {
				got.read(p)
				got.Kind, got.Locked = bookLookAt(p)
			}
			m.byP[e.Path] = got
			changed = true
		}
		e.Title, e.Author, e.Series, e.No = got.Title, namesApart(got.Author), got.Series, got.No
		e.told(got.Kind, got.Locked)
		if e.Title == "" && strings.EqualFold(filepath.Ext(e.Path), ".kfx") {
			e.Title = m.kindleTitles()[e.Path]
		}
	}
	for p := range m.byP {
		if !here[p] {
			delete(m.byP, p)
			changed = true
		}
	}
	if changed {
		if b, err := json.Marshal(m.byP); err == nil {
			_ = os.MkdirAll(filepath.Dir(m.file()), 0o755)
			_ = writeFileAtomic(m.file(), b, 0o644)
		}
	}
}

var tightComma = regexp.MustCompile(`([,;])([^\s\d])`)

// namesApart: "Ann Lee,Ben Cole" as many programs write several authors, with room between.
func namesApart(s string) string { return tightComma.ReplaceAllString(s, "$1 $2") }

// Mark says of the books in a folder's list what they are and whether they are
// locked, not their titles.
func (m *BookMetas) Mark(l []FileEntry) {
	m.mu.Lock()
	defer m.mu.Unlock()
	for i := range l {
		e := &l[i]
		if e.Dir || bookByExt[fileExt(e.Name)] == "" {
			continue
		}
		if got, ok := m.byP[e.Path]; ok && got.Size == e.Size && got.Mod == e.Modified && got.V == bookMetaV {
			e.told(got.Kind, got.Locked)
		} else if p, err := safeJoin(m.k.userRoot(), e.Path); err == nil {
			e.told(bookLookAt(p))
		}
	}
}

func (e *FileEntry) told(kind string, locked bool) {
	e.Kind, e.Locked, e.Opens = kind, locked, bookOpens[kind] && !locked
	// a text as long as a book is read as one, in parts (whole in one page 3 MB
	// took the Kindle over a minute); a short one, or an article saved by
	// Receive, stays in the Library's simple text page
	if kind == kindTXT {
		e.Opens = e.Size > longText && !strings.HasPrefix(e.Path, "documents/Articles/")
	}
}

const longText = 300 << 10 // some 50,000 words

// kindleTitles: path → title, from the Kindle's own list (cc.db).
func (m *BookMetas) kindleTitles() map[string]string {
	st, err := os.Stat(ccDB())
	if err != nil || m.k.Sim {
		return nil
	}
	if m.cc != nil && m.ccAt == st.ModTime().Unix() {
		return m.cc
	}
	m.cc, m.ccAt = map[string]string{}, st.ModTime().Unix()
	sq, err := exec.LookPath("sqlite3")
	if err != nil {
		return m.cc
	}
	const sep = "\x1f"
	out, err := run(sq, "-readonly", "-batch", "-noheader", "-separator", sep, ccDB(),
		"SELECT p_location, p_titles_0_nominal FROM Entries WHERE p_type = 'Entry:Item' AND p_location IS NOT NULL;")
	if err != nil {
		return m.cc
	}
	for _, line := range strings.Split(out, "\n") {
		if f := strings.Split(line, sep); len(f) == 2 {
			m.cc[strings.TrimPrefix(f[0], "/mnt/us/")] = strings.TrimSpace(f[1])
		}
	}
	return m.cc
}

// read fills in what the book says of itself; what it doesn't say stays "".
func (m *bookMeta) read(p string) {
	m.Title, m.Author, m.Series, m.No = readBookMeta(p)
}

func readBookMeta(p string) (title, author, series string, no float64) {
	switch strings.ToLower(filepath.Ext(p)) {
	case ".epub":
		z, err := zip.OpenReader(p)
		if err != nil {
			return
		}
		defer z.Close()
		opf, _, err := readOPF(newZipBox(&z.Reader))
		if err != nil {
			return
		}
		title, author = opf.names()
		series, no = opf.series()
	case ".mobi", ".azw", ".azw3", ".prc":
		f, err := os.Open(p)
		if err != nil {
			return
		}
		defer f.Close()
		if t, a, err := mobiMeta(f); err == nil {
			title, author = t, a
		}
	case ".docx", ".fb2", ".rtf", ".html", ".htm", ".xhtml":
		title, author, series, no = textMeta(p, bookByExt[fileExt(p)])
	case ".fbz", ".zip":
		title, author, series, no = textMeta(p, kindFBZ)
	}
	return
}

// mobiMeta reads a Palm database's first record: the MOBI header, with the
// book's name, and behind it the EXTH records (100 its authors, 503 its
// title as it was put right later).
func mobiMeta(f io.ReaderAt) (title, author string, err error) {
	bad := errors.New("no MOBI header")
	head := make([]byte, 86)
	if _, err = f.ReadAt(head, 0); err != nil {
		return "", "", err
	}
	if n := binary.BigEndian.Uint16(head[76:]); n == 0 {
		return "", "", bad
	}
	at := int64(binary.BigEndian.Uint32(head[78:]))
	rec := make([]byte, 64<<10)
	n, err := f.ReadAt(rec, at)
	if n < 132 || err != nil && err != io.EOF {
		return "", "", bad
	}
	rec = rec[:n]
	if string(rec[16:20]) != "MOBI" {
		return "", "", bad
	}
	u32 := func(i int) int {
		if i < 0 || i+4 > len(rec) {
			return 0
		}
		return int(binary.BigEndian.Uint32(rec[i:]))
	}
	latin := u32(28) == 1252
	text := func(b []byte) string {
		s := string(b)
		if latin || !utf8.Valid(b) {
			if d, err := charmap.Windows1252.NewDecoder().Bytes(b); err == nil {
				s = string(d)
			}
		}
		return strings.Join(strings.Fields(html.UnescapeString(strings.ReplaceAll(s, "\x00", ""))), " ")
	}
	if from, l := u32(84), u32(88); from > 0 && l > 0 && l < 2000 && from+l <= len(rec) {
		title = text(rec[from : from+l])
	}
	x := 16 + u32(20)
	if u32(128)&0x40 != 0 && x+12 <= len(rec) && string(rec[x:x+4]) == "EXTH" {
		var who []string
		i := x + 12
		for k := u32(x + 8); k > 0 && i+8 <= len(rec); k-- {
			kind, l := u32(i), u32(i+4)
			if l < 8 || i+l > len(rec) {
				break
			}
			switch v := text(rec[i+8 : i+l]); {
			case v == "":
			case kind == 100 && len(who) < 4:
				who = append(who, v)
			case kind == 503:
				title = v
			}
			i += l
		}
		author = strings.Join(who, ", ")
	}
	return title, author, nil
}
