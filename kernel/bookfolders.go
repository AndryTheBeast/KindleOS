package main

// Where the Library looks for books: everywhere on the internal storage, not only in documents/.
//
// Until 29 Dec 2026 it walked documents/ alone. That is Amazon's folder; the owner's own books lay
// in one they had made beside it ("eBooks", as many people do), and only Files could open them.
// Now each folder at the top of the storage is looked through, but
//
//   - never the ones the Kindle, the jailbreak, KOReader and KindleOS keep for themselves,
//     nor hidden ones and KOReader's .sdr (but kindleos/user is the owner's: userfiles.go);
//   - not a program's folder: a manual or a licence in it is no book of the owner's. It is one
//     when it holds more program files than books. The owner can tick it all the same;
//   - a text (.txt) outside documents/ only where other books lie: alone it is somebody's log.
//
// What the owner ticked is the setting books.folders, path -> yes or no: a folder at the top, or
// one further down ("koreader/books": looked through too; "eBooks/Old": left out).

import (
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/AndryTheBeast/KindleOS/kernel/bookread"
)

// bookFolder is one line of the Library's "Where I look".
type bookFolder struct {
	Path  string `json:"path"` // "" is the top of the storage itself
	Books int    `json:"books"`
	On    bool   `json:"on"`
	Why   string `json:"why,omitempty"` // off by itself: "program"
}

// The folders at the top that are never looked through by themselves (small letters).
var notBooks = map[string]bool{"system": true, "extensions": true, "fonts": true, "screenshots": true, "audible": true, "mkk": true, "libkh": true,
	"kindleos": true, "koreader": true, "mrpackages": true, "usbnet": true, "usbnetlite": true, "voice": true, "dictionaries": true, "lost.dir": true, "system volume information": true}

// programFile: what programs are made of. (Not .js: a web page that was saved brings its own.)
var programFile = map[string]bool{".so": true, ".lua": true, ".sh": true, ".exe": true, ".dll": true, ".jar": true, ".ko": true, ".pyc": true, ".apk": true}

const bookFilesMost = 20000 // a storage with more files than this in one folder is not walked to its end

func hiddenDir(name string) bool {
	return strings.HasPrefix(name, ".") || strings.HasSuffix(strings.ToLower(name), ".sdr")
}

// folderTicks is the owner's own word: path -> looked through or not.
func (k *Kernel) folderTicks() map[string]bool {
	out := map[string]bool{}
	if k.Settings == nil {
		return out
	}
	m, _ := k.Settings.Path("books.folders").(map[string]any)
	for p, v := range m {
		on, ok := v.(bool)
		p = strings.Trim(filepath.ToSlash(filepath.Clean("/"+p)), "/")
		if ok && (p != "" || !on) { // (the top itself can only be left out)
			out[p] = on
		}
	}
	return out
}

// walkBooks finds the books in one folder. whole: a program's folder too, and its lone texts.
func (k *Kernel) walkBooks(rel string, ticks map[string]bool, whole bool) (out []FileEntry, program bool) {
	root, seen, texts, others, progs := filepath.Join(k.userRoot(), filepath.FromSlash(rel)), 0, 0, 0, 0
	_ = filepath.WalkDir(root, func(p string, d os.DirEntry, err error) error {
		if err != nil {
			return nil
		}
		if seen++; seen > bookFilesMost {
			return filepath.SkipAll
		}
		r, _ := filepath.Rel(k.userRoot(), p)
		r = filepath.ToSlash(r)
		if d.IsDir() {
			// (one ticked by itself has its own line, one that isn't is left out)
			_, told := ticks[r]
			if p != root && (hiddenDir(d.Name()) || told) {
				return filepath.SkipDir
			}
			return nil
		}
		ext := bookread.FileExt(p)
		if !whole && programFile[ext] {
			if progs++; progs > 200 && others == 0 { // (no need to see the rest of it)
				return filepath.SkipAll
			}
		}
		if !bookExt[ext] || crashNote.MatchString(p) || r == userDir+"/"+userNote {
			return nil
		}
		e := FileEntry{Name: d.Name(), Path: r}
		if info, err := d.Info(); err == nil {
			if !info.Mode().IsRegular() {
				return nil
			}
			e.Size, e.Modified = info.Size(), info.ModTime().Unix()
		}
		if ext == ".txt" {
			texts++
		} else {
			others++
		}
		out = append(out, e)
		return nil
	})
	if progs > others {
		return nil, true
	}
	if !whole && others == 0 && texts > 0 {
		return nil, false
	}
	return out, false
}

// findBooks: every book in the folders that are looked through, the newest first, and the folders.
func (k *Kernel) findBooks() ([]FileEntry, []bookFolder) {
	out, ticks := []FileEntry{}, k.folderTicks()
	var folders []bookFolder
	add := func(rel string, listed bool) {
		on, told := ticks[rel]
		f := bookFolder{Path: rel, On: on || !told}
		if f.On {
			l, program := k.walkBooks(rel, ticks, on || strings.EqualFold(rel, "documents") || rel == userDir)
			if program {
				f.On, f.Why = false, "program"
			}
			out = append(out, l...)
			f.Books = len(l)
		}
		if listed || told || f.Books > 0 || f.Why != "" {
			folders = append(folders, f)
		}
	}
	top, _ := os.ReadDir(k.userRoot())
	loose, known := 0, map[string]bool{}
	_, topTold := ticks[""]
	for _, d := range top {
		name := d.Name()
		if d.IsDir() {
			if _, told := ticks[name]; told || !hiddenDir(name) && !notBooks[strings.ToLower(name)] {
				known[name] = true
				add(name, strings.EqualFold(name, "documents"))
			}
			continue
		}
		// (a text there is a log of some program's)
		ext := bookread.FileExt(name)
		if topTold || !bookExt[ext] || ext == ".txt" || !d.Type().IsRegular() {
			continue
		}
		e := FileEntry{Name: name, Path: name}
		if info, err := d.Info(); err == nil {
			e.Size, e.Modified = info.Size(), info.ModTime().Unix()
		}
		out = append(out, e)
		loose++
	}
	if loose > 0 || topTold {
		folders = append(folders, bookFolder{Books: loose, On: !topTold})
	}
	if _, err := os.Stat(filepath.Join(k.userRoot(), filepath.FromSlash(userDir))); err == nil { // the user's own, inside kindleos/
		known[userDir] = true
		add(userDir, true)
	}
	for rel := range ticks { // the ones further down, and one that isn't there any more
		if rel != "" && !known[rel] {
			add(rel, true)
		}
	}
	sort.SliceStable(out, func(i, j int) bool {
		if out[i].Modified != out[j].Modified {
			return out[i].Modified > out[j].Modified
		}
		return out[i].Name < out[j].Name
	})
	sort.Slice(folders, func(i, j int) bool {
		a, b := folders[i], folders[j]
		if (a.Path == "documents") != (b.Path == "documents") {
			return a.Path == "documents"
		}
		return strings.ToLower(a.Path) < strings.ToLower(b.Path)
	})
	return out, folders
}

// bookShelfKept is the list as it was found last: a walk over the whole storage at each
// opening of the Library would be waited for. It is handed out as it is: nobody changes it.
type bookShelfKept struct {
	mu   sync.Mutex
	list *shelfList
}

type shelfList struct {
	at          time.Time
	own, others []FileEntry
}

func (s *bookShelfKept) keep(own, others []FileEntry) {
	s.mu.Lock()
	s.list = &shelfList{at: time.Now(), own: append([]FileEntry{}, own...), others: append([]FileEntry{}, others...)}
	s.mu.Unlock()
}

// forget: files have come or gone, the list is to be made again.
func (s *bookShelfKept) forget() {
	s.mu.Lock()
	s.list = nil
	s.mu.Unlock()
}

// last: nil when there is none, or none younger than that (0: of any age).
func (s *bookShelfKept) last(within time.Duration) *shelfList {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.list == nil || within > 0 && time.Since(s.list.at) > within {
		return nil
	}
	return s.list
}

// shelfNames: the path of each second copy of a book -> the path it has in the Library.
func (k *Kernel) shelfNames() map[string]string {
	s := k.shelf.last(0)
	if s == nil {
		_, _ = k.libraryBooks()
		if s = k.shelf.last(0); s == nil {
			return nil
		}
	}
	out := map[string]string{}
	for _, e := range s.own {
		for _, p := range e.Also {
			out[p] = e.Path
		}
	}
	return out
}

// bookFiles is every book in the folders that are looked through, the newest first.
func (k *Kernel) bookFiles() []FileEntry {
	out, _ := k.findBooks()
	return out
}

// onceEach: a book that lies in two places is one book: the same size, and the same name or the
// same title and author. The one that was begun stands for it, then the owner's own folder's.
func (k *Kernel) onceEach(l []FileEntry) []FileEntry {
	var places map[string]any
	if k.KV != nil {
		_ = k.KV.GetInto("library", "places", &places)
	}
	rank := func(e FileEntry) int {
		n := 0
		if _, ok := places[e.Path]; ok {
			n += 2
		}
		if !strings.HasPrefix(e.Path, "documents/") {
			n++
		}
		return n
	}
	at, out := map[string]int{}, l[:0:0]
	for _, e := range l {
		var keys []string
		if e.Size > 0 {
			size := "\x00" + strconv.FormatInt(e.Size, 10)
			keys = append(keys, strings.ToLower(e.Name)+size)
			if e.Title != "" && e.Author != "" {
				keys = append(keys, strings.ToLower(e.Title+"\x00"+e.Author)+size)
			}
		}
		i, twice := -1, false
		for _, key := range keys {
			if j, ok := at[key]; ok {
				i, twice = j, true
				break
			}
		}
		if twice {
			was := out[i]
			if rank(e) > rank(was) {
				e.Also = append(was.Also, was.Path)
				out[i] = e
			} else {
				out[i].Also = append(out[i].Also, e.Path)
			}
		} else {
			i = len(out)
			out = append(out, e)
		}
		for _, key := range keys {
			at[key] = i
		}
	}
	return out
}

// bookRoots: the folders that are looked through, for what lies beside the books (KOReader's
// notes of how far each is read).
func (k *Kernel) bookRoots() []string {
	_, folders := k.findBooks()
	var out []string
	for _, f := range folders {
		if f.On && f.Path != "" {
			out = append(out, f.Path)
		}
	}
	return out
}

func (k *Kernel) bookFolderRoutes(mux *routeMux) {
	// Where the Library looks: each folder with the number of books in it that KindleOS reads.
	mux.HandleFunc("/api/books/folders", func(w http.ResponseWriter, r *http.Request) {
		all, folders := k.findBooks()
		if k.BookMetas != nil {
			k.BookMetas.Mark(all)
		}
		for i := range folders {
			f, n := &folders[i], 0
			for _, e := range all {
				if e.readable() && folderOf(e.Path, folders) == f.Path {
					n++
				}
			}
			f.Books = n
		}
		writeJSON(w, map[string]any{"folders": folders})
	})
}

// folderOf: the longest of the folders that a path lies in.
func folderOf(p string, folders []bookFolder) string {
	best := ""
	for _, f := range folders {
		if f.Path != "" && len(f.Path) > len(best) && strings.HasPrefix(p, f.Path+"/") {
			best = f.Path
		}
	}
	return best
}
