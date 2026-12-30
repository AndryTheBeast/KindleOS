package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/AndryTheBeast/KindleOS/kernel/bookread"
)

// Files: a sandbox over the user storage (/mnt/us on the Kindle, ./devroot/us
// in the simulator) for the Files app, the Library and store apps.

func (k *Kernel) userRoot() string {
	if k.Sim {
		p := filepath.Join(k.Root, "devroot", "us")
		_ = os.MkdirAll(filepath.Join(p, "documents"), 0o755)
		return p
	}
	return sysRoot + "/mnt/us"
}

type FileEntry struct {
	Name     string   `json:"name"`
	Path     string   `json:"path"`
	Dir      bool     `json:"dir"`
	Size     int64    `json:"size"`
	Modified int64    `json:"modified"`
	Title    string   `json:"title,omitempty"`  // a book's own (bookmeta.go)
	Author   string   `json:"author,omitempty"` // ...
	Series   string   `json:"series,omitempty"` // ... the row of books it stands in,
	No       float64  `json:"no,omitempty"`     // ... and its number there
	Kept     bool     `json:"kept,omitempty"`   // the Kindle needs it (keptPath)
	Kind     string   `json:"kind,omitempty"`   // a book's, by its first bytes (bookread/box.go)
	Locked   bool     `json:"locked,omitempty"` // ... it has a lock (DRM) or a password
	Opens    bool     `json:"opens,omitempty"`  // ... KindleOS's own reader opens it
	Also     []string `json:"also,omitempty"`   // the Library's: the same book lies there too (bookfolders.go)
}

// keptPath: what Files doesn't rename or delete: the folders the Kindle, the
// jailbreak and KindleOS itself look for by name, and the start tile. Renaming
// "documents" by a slip would empty the Kindle's library. KindleOS's own program
// and data are kept as well, but not what is in the user's folder (userfiles.go), nor
// a log or a backup.
func keptPath(rel string) bool {
	p := strings.ToLower(strings.Trim(path.Clean("/"+filepath.ToSlash(rel)), "/"))
	if in, ok := strings.CutPrefix(p, "kindleos/"); ok {
		top, rest, deeper := strings.Cut(in, "/")
		return !(deeper && rest != "" && (top == "user" || top == "logs" || top == "backups"))
	}
	switch p {
	case "", "documents", "system", "audible", "fonts", "screenshots", "extensions", "mkk", "libkh", "kindleos", "koreader", "documents/kindleos.sh":
		return true
	}
	return false
}

// trashDir is where Files moves what is deleted, a folder for each second.
const trashDir = ".trash"

// toTrash puts a file or a folder aside: a folder for each second, and a second file of that name
// in it gets one of its own.
func (k *Kernel) toTrash(rel string) error {
	p, err := bookread.SafeJoin(k.userRoot(), rel)
	if err != nil {
		return err
	}
	stamp := filepath.Join(k.userRoot(), trashDir, time.Now().Format("20060102-150405"))
	trash := stamp
	for i := 2; ; i++ {
		if _, err := os.Lstat(filepath.Join(trash, filepath.Base(p))); err != nil {
			break
		}
		trash = fmt.Sprintf("%s-%d", stamp, i)
	}
	if err := os.MkdirAll(trash, 0o755); err != nil {
		return err
	}
	return os.Rename(p, filepath.Join(trash, filepath.Base(p)))
}

// trashed says where in the trash rel is ("" is all of it); false for
// everything else, however the path is written.
func trashed(rel string) (string, bool) {
	p := strings.Trim(path.Clean("/"+rel), "/")
	if p == trashDir {
		return "", true
	}
	return strings.CutPrefix(p, trashDir+"/")
}

// wrongName is why a file or folder can't be called n ("" when it can). The
// drive is read by computers too, so what one of them doesn't take isn't
// taken here either.
func wrongName(n string) string {
	switch {
	case strings.Trim(n, " .") == "":
		return "that is no name for a file or a folder"
	case strings.ContainsAny(n, `\/:*?"<>|`):
		return `a name can’t have \ / : * ? " < > or | in it`
	case strings.IndexFunc(n, unicode.IsControl) >= 0:
		return "a name can’t have a line break or a tab in it"
	case strings.HasSuffix(n, ".") || strings.HasSuffix(n, " "):
		return "a name can’t end in a dot or a space"
	case len(n) > 250: // 255 bytes is the most, and saving adds ".tmp"
		return "that name is too long"
	case deviceName.MatchString(n):
		return "a computer couldn’t open a file of that name"
	}
	return ""
}

// lastName is the name a path ends in, as it was given (".." is still there).
func lastName(rel string) string { return rel[strings.LastIndexByte(rel, '/')+1:] }

var deviceName = regexp.MustCompile(`(?i)^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$`)

// sameButCase is another file in p's folder whose name differs from p's only
// in capitals ("" when there is none): on a computer, and on the simulator,
// the two are one, and writing one empties the other.
func sameButCase(p string) string {
	base := filepath.Base(p)
	ents, _ := os.ReadDir(filepath.Dir(p))
	for _, e := range ents {
		if e.Name() != base && strings.EqualFold(e.Name(), base) {
			return e.Name()
		}
	}
	return ""
}

var errKept = errors.New("the Kindle needs this: it can't be renamed or deleted")

var bookExt = map[string]bool{".epub": true, ".azw3": true, ".azw": true, ".mobi": true, ".kfx": true, ".pdf": true, ".txt": true, ".prc": true,
	".cbz": true, ".fb2": true, ".fbz": true, ".fb2.zip": true, ".docx": true, ".rtf": true}

// crashNote: what the Kindle writes into documents/ when one of its programs
// crashes ("KPPMainAppV2_11691_…_crash_Dec_23_22.48.04_2026.txt"). It ends in
// .txt, but it is no book.
var crashNote = regexp.MustCompile(`_crash_[A-Z][a-z]{2}_[ _]?\d{1,2}_\d{1,2}\.\d{1,2}\.\d{1,2}_\d{4}\.[a-z]+$`)

func (k *Kernel) fsRoutes(mux *routeMux) {
	mux.HandleFunc("/api/fs/list", func(w http.ResponseWriter, r *http.Request) {
		rel := r.URL.Query().Get("path")
		p, err := bookread.SafeJoin(k.userRoot(), rel)
		if err != nil {
			writeErr(w, 400, err)
			return
		}
		ents, err := os.ReadDir(p)
		if err != nil {
			writeErr(w, 404, err)
			return
		}
		out := []FileEntry{}
		showHidden := r.URL.Query().Get("hidden") == "1"
		for _, e := range ents {
			if !showHidden && strings.HasPrefix(e.Name(), ".") {
				continue
			}
			info, err := e.Info()
			if err != nil {
				continue
			}
			at := strings.TrimPrefix(filepath.ToSlash(filepath.Join(rel, e.Name())), "/")
			out = append(out, FileEntry{Name: e.Name(), Path: at,
				Dir: e.IsDir(), Size: info.Size(), Modified: info.ModTime().Unix(), Kept: keptPath(at)})
		}
		sort.Slice(out, func(i, j int) bool {
			if out[i].Dir != out[j].Dir {
				return out[i].Dir
			}
			return strings.ToLower(out[i].Name) < strings.ToLower(out[j].Name)
		})
		k.BookMetas.Mark(out)
		writeJSON(w, out)
	})
	mux.HandleFunc("/api/fs/read", func(w http.ResponseWriter, r *http.Request) {
		p, err := bookread.SafeJoin(k.userRoot(), r.URL.Query().Get("path"))
		if err != nil {
			writeErr(w, 400, err)
			return
		}
		f, err := os.Open(p)
		if err != nil {
			writeErr(w, 404, err)
			return
		}
		defer f.Close()
		st, _ := f.Stat()
		if st.IsDir() {
			writeErr(w, 400, errors.New("is a folder"))
			return
		}
		// limit=N: only its first N bytes (Files shows no more of a text, and one
		// of 500 MB would fill the browser), never half a letter at the end
		if n, _ := strconv.ParseInt(r.URL.Query().Get("limit"), 10, 64); n > 0 && n < st.Size() && n <= 16<<20 {
			b := make([]byte, n)
			got, err := io.ReadFull(f, b)
			if err != nil && err != io.ErrUnexpectedEOF && err != io.EOF {
				writeErr(w, 500, err)
				return
			}
			b = b[:got]
			for i := 1; i <= 4 && i <= len(b); i++ {
				if c := b[len(b)-i]; utf8.RuneStart(c) {
					if !utf8.FullRune(b[len(b)-i:]) {
						b = b[:len(b)-i]
					}
					break
				}
			}
			w.Header().Set("Content-Type", "text/plain; charset=utf-8")
			w.Header().Set("X-Whole-Size", strconv.FormatInt(st.Size(), 10))
			_, _ = w.Write(b)
			return
		}
		http.ServeContent(w, r, st.Name(), st.ModTime(), f)
	})
	mux.HandleFunc("/api/fs/write", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost && r.Method != http.MethodPut {
			writeErr(w, 405, errors.New("POST only"))
			return
		}
		p, err := bookread.SafeJoin(k.userRoot(), r.URL.Query().Get("path"))
		if err != nil {
			writeErr(w, 400, err)
			return
		}
		if st, err := os.Lstat(p); err != nil || st.IsDir() {
			no := wrongName(lastName(r.URL.Query().Get("path")))
			if no == "" && err == nil {
				no = "that is a folder"
			}
			if no != "" {
				writeErr(w, 400, errors.New(no))
				return
			}
		}
		if was := sameButCase(p); was != "" {
			writeErr(w, 409, fmt.Errorf("“%s” is there already", was))
			return
		}
		b, err := io.ReadAll(io.LimitReader(r.Body, 64<<20))
		if err != nil {
			writeErr(w, 400, err)
			return
		}
		if err := writeFileAtomic(p, b, 0o644); err != nil {
			writeErr(w, 500, err)
			return
		}
		writeJSON(w, map[string]bool{"ok": true})
	})
	mux.HandleFunc("/api/fs/mkdir", func(w http.ResponseWriter, r *http.Request) {
		p, err := bookread.SafeJoin(k.userRoot(), r.URL.Query().Get("path"))
		if err == nil {
			if no := wrongName(lastName(r.URL.Query().Get("path"))); no != "" {
				err = errors.New(no)
			} else if was := sameButCase(p); was != "" {
				err = fmt.Errorf("“%s” is there already", was)
			} else {
				err = os.MkdirAll(p, 0o755)
			}
		}
		if err != nil {
			writeErr(w, 400, err)
			return
		}
		writeJSON(w, map[string]bool{"ok": true})
	})
	mux.HandleFunc("/api/fs/rename", func(w http.ResponseWriter, r *http.Request) {
		var in struct{ From, To string }
		if err := readJSON(r, &in); err != nil {
			writeErr(w, 400, err)
			return
		}
		a, err1 := bookread.SafeJoin(k.userRoot(), in.From)
		b, err2 := bookread.SafeJoin(k.userRoot(), in.To)
		if err1 != nil || err2 != nil || in.From == "" || in.To == "" {
			writeErr(w, 400, errors.New("bad path"))
			return
		}
		if keptPath(in.From) {
			writeErr(w, 403, errKept)
			return
		}
		if _, err := os.Lstat(a); err != nil {
			writeErr(w, 404, err)
			return
		}
		if no := wrongName(lastName(in.To)); no != "" {
			writeErr(w, 400, errors.New(no))
			return
		}
		if strings.HasPrefix(b, a+string(filepath.Separator)) {
			writeErr(w, 400, errors.New("a folder can’t go into itself"))
			return
		}
		// the system's rename would replace that file without a word
		_, err := os.Lstat(b)
		was := sameButCase(b)
		if !strings.EqualFold(a, b) && (err == nil || was != "") {
			writeErr(w, 409, errors.New("there is already something by that name"))
			return
		}
		if keptPath(in.To) {
			writeErr(w, 403, errKept)
			return
		}
		// (with all that is remembered by its path: userfiles.go)
		from, to := strings.Trim(path.Clean("/"+in.From), "/"), strings.Trim(path.Clean("/"+in.To), "/")
		if err := k.moveFile(from, to); err != nil {
			writeErr(w, 500, err)
			return
		}
		writeJSON(w, map[string]bool{"ok": true})
	})
	// Delete moves to the .trash folder instead of erasing, so it can be undone.
	mux.HandleFunc("/api/fs/delete", func(w http.ResponseWriter, r *http.Request) {
		var in struct{ Path string }
		if err := readJSON(r, &in); err != nil || in.Path == "" || strings.Trim(in.Path, "/") == "" {
			writeErr(w, 400, errors.New("bad path"))
			return
		}
		p, err := bookread.SafeJoin(k.userRoot(), in.Path)
		if err != nil {
			writeErr(w, 400, err)
			return
		}
		if keptPath(in.Path) {
			writeErr(w, 403, errKept)
			return
		}
		if rel, ok := trashed(in.Path); ok && rel == "" {
			writeErr(w, 400, errors.New("this is the trash: Empty trash in Files deletes what is in it"))
			return
		}
		if _, err := os.Lstat(p); err != nil {
			writeErr(w, 404, err)
			return
		}
		if err := k.toTrash(in.Path); err != nil {
			writeErr(w, 500, err)
			return
		}
		writeJSON(w, map[string]bool{"ok": true})
	})

	// What the trash holds, and emptying it: until then a deleted file still
	// takes up its room (Amazon's own memory dumps are 187 MB each).
	mux.HandleFunc("/api/fs/trash", func(w http.ResponseWriter, r *http.Request) {
		var files int
		var bytes int64
		_ = filepath.WalkDir(filepath.Join(k.userRoot(), trashDir), func(_ string, d os.DirEntry, err error) error {
			if err != nil || d.IsDir() {
				return nil
			}
			files++
			if info, err := d.Info(); err == nil {
				bytes += info.Size()
			}
			return nil
		})
		writeJSON(w, map[string]int64{"files": int64(files), "bytes": bytes})
	})

	// Erase for good: only the trash, or something in it.
	mux.HandleFunc("/api/fs/erase", func(w http.ResponseWriter, r *http.Request) {
		var in struct{ Path string }
		if err := readJSON(r, &in); err != nil {
			writeErr(w, 400, errors.New("bad path"))
			return
		}
		rel, ok := trashed(in.Path)
		if !ok {
			writeErr(w, 403, errors.New("only what is in the trash can be deleted for good"))
			return
		}
		top := filepath.Join(k.userRoot(), trashDir)
		if info, err := os.Lstat(top); err == nil && !info.IsDir() { // (a link to another folder)
			writeErr(w, 403, errors.New("the trash isn’t a folder of its own"))
			return
		}
		p, err := bookread.SafeJoin(top, rel)
		if err != nil {
			writeErr(w, 400, err)
			return
		}
		if _, err := os.Lstat(p); err != nil {
			writeErr(w, 404, err)
			return
		}
		// (nor through a link in it to a folder outside)
		in1, err1 := filepath.EvalSymlinks(filepath.Dir(p))
		in2, err2 := filepath.EvalSymlinks(filepath.Dir(top))
		if rel != "" && (err1 != nil || err2 != nil || !strings.HasPrefix(in1+string(filepath.Separator), filepath.Join(in2, trashDir)+string(filepath.Separator))) {
			writeErr(w, 403, errors.New("only what is in the trash can be deleted for good"))
			return
		}
		if err := os.RemoveAll(p); err != nil {
			writeErr(w, 500, err)
			return
		}
		for d := filepath.Dir(p); rel != "" && d != filepath.Dir(top) && os.Remove(d) == nil; d = filepath.Dir(d) { // the folders it leaves empty
		}
		writeJSON(w, map[string]bool{"ok": true})
	})

	k.bookFolderRoutes(mux)

	// The books on the storage that KindleOS reads itself, for the Library, Home's
	// "Continue reading", Find and the pet's shelves. What is locked, or of Amazon's
	// own kind, is not in the list, and nothing here opens a book in Amazon's reader:
	// that meant starting its programs, over a minute on the Kindle, and then both
	// sides in its 474 MB, "super mega slow" (the owner's own Kindle, 27 Dec 2026).
	// Those books stay where they are, for Amazon's Home; /api/books/others says how
	// many there are, so the Library can say that it left some out.
	mux.HandleFunc("/api/books", func(w http.ResponseWriter, r *http.Request) {
		// (kept: as it was found last, at once; the Library asks so when it opens, and then
		// looks again)
		if own := k.shelf.last(0); own != nil && r.URL.Query().Get("kept") == "1" {
			writeJSON(w, own.own)
			return
		}
		own, _ := k.libraryBooks()
		writeJSON(w, own)
	})
	// what the list leaves out: how many, and which (the Library forgets one of them as the
	// book to go on with, and tells why when it is asked for by its path)
	mux.HandleFunc("/api/books/others", func(w http.ResponseWriter, r *http.Request) {
		// (the Library asks right after the list itself: not all over again)
		var left []FileEntry
		if s := k.shelf.last(10 * time.Second); s != nil {
			left = s.others
		} else {
			_, left = k.libraryBooks()
		}
		paths := make([]string, 0, len(left))
		for _, e := range left {
			paths = append(paths, e.Path)
		}
		writeJSON(w, map[string]any{"count": len(left), "paths": paths})
	})
}

// forgetOtherBook: the book to go on with is one KindleOS reads. Until 28 Dec 2026 it could
// be a book of Amazon's library, opened in Amazon's reader: Home's widget and the Library's
// card must not offer that one any more. Looked at when kosd starts.
func (k *Kernel) forgetOtherBook() {
	var last struct {
		Path string `json:"path"`
	}
	if k.KV == nil || k.KV.GetInto("library", "lastBook", &last) != nil || last.Path == "" || k.readsBook(last.Path) {
		return
	}
	log.Printf("library: the book to go on with was one KindleOS doesn't read: forgotten")
	_ = k.KV.Put("library", "lastBook", json.RawMessage("null"))
}

// bookGone: no file lies at this path (under the owner's folder) any more. Never said while the
// whole storage is away (the Kindle is a drive on a computer): everything would look gone.
func (k *Kernel) bookGone(rel string) bool {
	p, err := bookread.SafeJoin(k.userRoot(), rel)
	if rel == "" || err != nil || folderAway(k.Root) {
		return false
	}
	_, err = os.Lstat(p)
	return os.IsNotExist(err)
}

// forgetGoneBook: the book to go on with isn't there any more, so it isn't offered. (Its place in it
// is kept: library/places. The file put back is a book in progress again.) It gives the path that was
// forgotten: whoever asked hears it in the answer, before the store's own word gets there.
func (k *Kernel) forgetGoneBook() string {
	var last struct {
		Path string `json:"path"`
	}
	if k.KV == nil {
		return ""
	}
	was, err := k.KV.Get("library", "lastBook")
	if err != nil || json.Unmarshal(was, &last) != nil || !k.bookGone(last.Path) {
		return ""
	}
	if ok, err := k.KV.PutIf("library", "lastBook", was, json.RawMessage("null")); !ok || err != nil {
		return "" // (another book was opened just now)
	}
	if k.Events != nil {
		k.Events.Publish("kv", map[string]any{"app": "library", "key": "lastBook", "by": "kernel"})
	}
	return last.Path
}

// libraryBooks: the books that KindleOS reads itself (bookfolders.go: where it
// looks), the newest first, each once, with their names; and the ones it leaves out (locked ones, and kinds
// only Amazon's reader or another program opens).
func (k *Kernel) libraryBooks() (own, others []FileEntry) {
	all := k.bookFiles()
	if k.BookMetas != nil {
		k.BookMetas.Name(all)
	}
	own = make([]FileEntry, 0, len(all)) // (never nil: no book is an answer too)
	for _, e := range all {
		if e.readable() {
			own = append(own, e)
		} else {
			others = append(others, e)
		}
	}
	own = k.onceEach(own)
	k.shelf.keep(own, others)
	return own, others
}

// readsBook: KindleOS itself opens the book at this path (under the owner's
// folder). One that isn't there any more is judged by its name.
func (k *Kernel) readsBook(rel string) bool {
	e := FileEntry{Name: filepath.Base(rel), Path: rel}
	if p, err := bookread.SafeJoin(k.userRoot(), rel); err == nil {
		if info, err := os.Stat(p); err == nil && k.BookMetas != nil {
			e.Size, e.Modified = info.Size(), info.ModTime().Unix()
			l := []FileEntry{e}
			k.BookMetas.Mark(l)
			e = l[0]
		}
	}
	return e.readable()
}

// readable: KindleOS opens it, in its book reader or, a short text, on the
// Library's text page. Without BookMetas (a test's bare kernel) by its name.
func (e FileEntry) readable() bool {
	if e.Kind == "" && !e.Locked {
		k := bookread.ByExt[bookread.FileExt(e.Name)]
		return bookread.Opens[k] || k == bookread.KindTXT
	}
	return e.Opens || e.Kind == bookread.KindTXT && !e.Locked
}

// ---- Network proxy for apps (RSS readers, APIs without CORS headers…)

func (k *Kernel) netRoutes(mux *routeMux) {
	// the address is checked again after DNS (safeTransport), so a name that
	// resolves to this device is refused too
	client := &http.Client{Timeout: 30 * time.Second, Transport: safeTransport(false)}
	mux.HandleFunc("/api/net/fetch", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			URL     string            `json:"url"`
			Method  string            `json:"method"`
			Headers map[string]string `json:"headers"`
			Body    string            `json:"body"`
		}
		if err := readJSON(r, &in); err != nil {
			writeErr(w, 400, err)
			return
		}
		u, err := url.Parse(in.URL)
		if err != nil || (u.Scheme != "http" && u.Scheme != "https") {
			writeErr(w, 400, errors.New("only http(s) URLs"))
			return
		}
		host := strings.ToLower(u.Hostname())
		if host == "localhost" || strings.HasPrefix(host, "127.") || host == "::1" {
			writeErr(w, 400, errors.New("local addresses are not allowed"))
			return
		}
		if in.Method == "" {
			in.Method = "GET"
		}
		req, err := http.NewRequest(in.Method, in.URL, bytes.NewReader([]byte(in.Body)))
		if err != nil {
			writeErr(w, 400, err)
			return
		}
		req.Header.Set("User-Agent", "KindleOS/"+Version)
		for h, v := range in.Headers {
			req.Header.Set(h, v)
		}
		resp, err := client.Do(req)
		if isLocalErr(err) {
			writeErr(w, 400, errLocalAddr)
			return
		}
		if err != nil {
			writeErr(w, 502, err)
			return
		}
		defer resp.Body.Close()
		b, _ := io.ReadAll(io.LimitReader(resp.Body, 8<<20))
		writeJSON(w, map[string]any{"status": resp.StatusCode, "headers": map[string]string{
			"content-type": resp.Header.Get("Content-Type")}, "body": string(b)})
	})
}
