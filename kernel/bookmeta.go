package main

// What a book is called, from the book itself: an EPUB's own record, or the
// header of a MOBI, AZW or AZW3. The Library, Find and the highlights show
// that and fall back to the file's name ("The_Hobbit - J. R. R. Tolkien").
// KFX has no such header to read simply; its title comes from the Kindle's
// own list of books, where there is one.
//
// Its kind and its lock are told with it (bookread/box.go), for the row that says
// "Locked" before the book is tapped.
//
// Each is read once: the answers are kept by path, size and date in
// cache/books.json.

import (
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"

	"github.com/AndryTheBeast/KindleOS/kernel/bookread"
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
			if p, err := bookread.SafeJoin(m.k.userRoot(), e.Path); err == nil {
				got.read(p)
				got.Kind, got.Locked = bookread.LookAt(p)
			}
			m.byP[e.Path] = got
			changed = true
		}
		e.Title, e.Author, e.Series, e.No = got.Title, bookread.NamesApart(got.Author), got.Series, got.No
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

// Mark says of the books in a folder's list what they are and whether they are
// locked, not their titles.
func (m *BookMetas) Mark(l []FileEntry) {
	m.mu.Lock()
	defer m.mu.Unlock()
	for i := range l {
		e := &l[i]
		if e.Dir || bookread.ByExt[bookread.FileExt(e.Name)] == "" {
			continue
		}
		if got, ok := m.byP[e.Path]; ok && got.Size == e.Size && got.Mod == e.Modified && got.V == bookMetaV {
			e.told(got.Kind, got.Locked)
		} else if p, err := bookread.SafeJoin(m.k.userRoot(), e.Path); err == nil {
			e.told(bookread.LookAt(p))
		}
	}
}

func (e *FileEntry) told(kind string, locked bool) {
	e.Kind, e.Locked, e.Opens = kind, locked, bookread.Opens[kind] && !locked
	// a text as long as a book is read as one, in parts (whole in one page 3 MB
	// took the Kindle over a minute); a short one, or an article saved by
	// Receive, stays in the Library's simple text page
	if kind == bookread.KindTXT {
		e.Opens = e.Size > longText && !strings.HasPrefix(e.Path, "documents/Articles/") && !strings.HasPrefix(e.Path, userPath("Articles")+"/")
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
	m.Title, m.Author, m.Series, m.No = bookread.ReadBookMeta(p)
}
