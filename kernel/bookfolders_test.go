package main

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"fmt"
	"net/http/httptest"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"testing"
	"time"
)

// put writes files under the storage: path -> what is in it.
func putBooks(t *testing.T, k *Kernel, files map[string]string) {
	t.Helper()
	for p, s := range files {
		f := filepath.Join(k.userRoot(), filepath.FromSlash(p))
		if err := os.MkdirAll(filepath.Dir(f), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(f, []byte(s), 0o644); err != nil {
			t.Fatal(err)
		}
	}
}

func bookPaths(l []FileEntry) string {
	var out []string
	for _, e := range l {
		out = append(out, e.Path)
	}
	sort.Strings(out)
	return strings.Join(out, " ")
}

func foldersOf(t *testing.T, k *Kernel) string {
	t.Helper()
	mux := newRouteMux()
	k.fsRoutes(mux)
	w := httptest.NewRecorder()
	mux.ServeHTTP(w, httptest.NewRequest("GET", "/api/books/folders", nil))
	var in struct{ Folders []bookFolder }
	if err := json.Unmarshal(w.Body.Bytes(), &in); err != nil {
		t.Fatal(err, w.Body.String())
	}
	var out []string
	for _, f := range in.Folders {
		s := f.Path + "=" + fmt.Sprint(f.Books)
		if !f.On {
			s = f.Path + " off"
			if f.Why != "" {
				s += "(" + f.Why + ")"
			}
		}
		out = append(out, s)
	}
	return strings.Join(out, ", ")
}

const fb2Of = `<?xml version="1.0"?><FictionBook><description><title-info><book-title>%s</book-title><author><first-name>Ada</first-name><last-name>Finch</last-name></author></title-info></description><body><section><p>Once.</p></section></body></FictionBook>`

// The owner's books lay in a folder of their own beside documents/, and the Library, which
// looked only there, never showed one of them (seen on the Kindle, 29 Dec 2026).
func TestBooksEverywhere(t *testing.T) {
	k := newTestKernel(t)
	putBooks(t, k, map[string]string{
		"documents/a.fb2": fmt.Sprintf(fb2Of, "A"), "documents/notes.txt": "a text", "documents/Shelf/b.rtf": `{\rtf1 b}`, "documents/x.sdr/c.fb2": "no",
		"eBooks/Novels/d.fb2": fmt.Sprintf(fb2Of, "D"), "eBooks/e.rtf": `{\rtf1 e}`, "eBooks/list.txt": "texts beside books", "eBooks/saved page_files/one.js": "js", "eBooks/tool.sh": "one script",
		"loose.fb2": fmt.Sprintf(fb2Of, "Loose"), "log.txt": "somebody's log",
		"editor/bin/run.lua": "-- a program", "editor/core.so": "x", "editor/manual.rtf": `{\rtf1 how to}`, "editor/LICENSE.txt": "free",
		"logs/one.txt":            "only texts",
		"koreader/help/guide.fb2": fmt.Sprintf(fb2Of, "Guide"), "extensions/x/readme.txt": "no", "system/s.rtf": `{\rtf1 s}`, "kindleos/ui/r.rtf": `{\rtf1 r}`,
		".trash/20261229/gone.fb2": fmt.Sprintf(fb2Of, "Gone"), "pictures/p.png": "png",
	})
	own, _ := k.libraryBooks()
	if got, want := bookPaths(own), "documents/Shelf/b.rtf documents/a.fb2 documents/notes.txt eBooks/Novels/d.fb2 eBooks/e.rtf eBooks/list.txt loose.fb2"; got != want {
		t.Fatalf("the Library:\n%s\nwant\n%s", got, want)
	}
	if got, want := foldersOf(t, k), "documents=3, =1, eBooks=3, editor off(program)"; got != want {
		t.Fatalf("where it looks:\n%s\nwant\n%s", got, want)
	}

	// what the owner ticks: a program's folder and one of KOReader's in, another out, a folder in one
	tick := func(m map[string]any) {
		if err := k.Settings.Merge(map[string]any{"books": map[string]any{"folders": m}}); err != nil {
			t.Fatal(err)
		}
	}
	tick(map[string]any{"editor": true, "koreader/help": true, "documents": false, "eBooks/Novels": false, "logs": true, "": false, "nowhere": true, "bad": "yes"})
	own, _ = k.libraryBooks()
	if got, want := bookPaths(own), "eBooks/e.rtf eBooks/list.txt editor/LICENSE.txt editor/manual.rtf koreader/help/guide.fb2 logs/one.txt"; got != want {
		t.Fatalf("as ticked:\n%s\nwant\n%s", got, want)
	}
	if got, want := foldersOf(t, k), "documents off,  off, eBooks=2, eBooks/Novels off, editor=2, koreader/help=1, logs=1, nowhere=0"; got != want {
		t.Fatalf("the folders as ticked:\n%s\nwant\n%s", got, want)
	}
	// nobody gets out of the storage by a tick
	tick(map[string]any{"../../secret": true})
	if own, _ := k.libraryBooks(); strings.Contains(bookPaths(own), "secret") {
		t.Fatal(bookPaths(own))
	}
	// KOReader's notes beside a book are found where the book is
	putBooks(t, k, map[string]string{"eBooks/e.sdr/metadata.rtf.lua": `return { ["percent_finished"] = 0.4, }`})
	if l := koreaderBooks(k.userRoot(), k.bookRoots()...); len(l) != 1 || l[0].Path != "eBooks/e.rtf" || l[0].Percent != 40 {
		t.Fatalf("KOReader's notes: %+v", l)
	}
}

// The same book in two places is one book, and the one that was begun stands for it.
func TestBooksOnce(t *testing.T) {
	k := newTestKernel(t)
	same := fmt.Sprintf(fb2Of, "The lamp")
	putBooks(t, k, map[string]string{"documents/lamp.fb2": same, "eBooks/lamp.fb2": same, "eBooks/The Lamp by Ada.fb2": same, "eBooks/other.fb2": fmt.Sprintf(fb2Of, "Another one"), "documents/empty.rtf": "", "eBooks/empty.rtf": ""})
	at := time.Now().Add(-time.Hour)
	_ = os.Chtimes(filepath.Join(k.userRoot(), "eBooks", "lamp.fb2"), at, at)
	one := func() FileEntry {
		own, _ := k.libraryBooks()
		var out []FileEntry
		for _, e := range own {
			if e.Title == "The lamp" {
				out = append(out, e)
			}
		}
		if len(out) != 1 || len(out[0].Also) != 2 {
			t.Fatalf("%+v", out)
		}
		return out[0]
	}
	if e := one(); !strings.HasPrefix(e.Path, "eBooks/") {
		t.Errorf("the owner's own folder first: %s, also %v", e.Path, e.Also)
	}
	_ = k.KV.Put("library", "places", json.RawMessage(`{"documents/lamp.fb2":{"pct":30}}`))
	if e := one(); e.Path != "documents/lamp.fb2" || strings.Contains(strings.Join(e.Also, " "), "documents/") {
		t.Errorf("the one that was begun: %s, also %v", e.Path, e.Also)
	}
	own, _ := k.libraryBooks()
	if s := bookPaths(own); !strings.Contains(s, "eBooks/other.fb2") {
		t.Errorf("another book is another book: %s", s)
	}
}

// A thousand books in fifty folders are found quickly, also the second time.
func TestThousandBooks(t *testing.T) {
	k := newTestKernel(t)
	files := map[string]string{}
	for i := 0; i < 1000; i++ {
		files[fmt.Sprintf("eBooks/Shelf %d/book %d.rtf", i%50, i)] = fmt.Sprintf(`{\rtf1 %d}`, i)
	}
	putBooks(t, k, files)
	if own, _ := k.libraryBooks(); len(own) != 1000 {
		t.Fatalf("%d books", len(own))
	}
	t0 := time.Now()
	own, _ := k.libraryBooks()
	if d := time.Since(t0); len(own) != 1000 || d > 3*time.Second {
		t.Fatalf("%d books in %v", len(own), d)
	}
}

// The row of books one stands in, as Calibre, EPUB 3 and FB2 write it.
func TestBookSeries(t *testing.T) {
	k := newTestKernel(t)
	epub := func(meta string) string {
		var b bytes.Buffer
		z := zip.NewWriter(&b)
		put := func(n, s string) { w, _ := z.Create(n); _, _ = w.Write([]byte(s)) }
		put("META-INF/container.xml", `<container><rootfiles><rootfile full-path="b.opf"/></rootfiles></container>`)
		put("b.opf", `<package><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>T</dc:title>`+meta+`</metadata><manifest><item id="a" href="a.xhtml"/></manifest><spine><itemref idref="a"/></spine></package>`)
		_ = z.Close()
		return b.String()
	}
	fb := func(seq string) string {
		return strings.Replace(fmt.Sprintf(fb2Of, "F"), "</title-info>", seq+"</title-info>", 1)
	}
	for name, c := range map[string]struct {
		body, series string
		no           float64
	}{
		"calibre.epub": {epub(`<meta name="calibre:series" content="The  Lamps"/><meta name="calibre:series_index" content="2.5"/>`), "The Lamps", 2.5},
		"three.epub":   {epub(`<meta property="belongs-to-collection" id="c">Harbour</meta><meta refines="#c" property="group-position">3</meta>`), "Harbour", 3},
		"none.epub":    {epub(`<meta name="calibre:series_index" content="1.0"/><meta name="cover" content="x"/>`), "", 0},
		"odd.epub":     {epub(`<meta name="calibre:series" content="Odd"/><meta name="calibre:series_index" content="NaN"/>`), "Odd", 0},
		"seq.fb2":      {fb(`<sequence name="Tides" number="4"/>`), "Tides", 4},
		"noseq.fb2":    {fb(``), "", 0},
	} {
		putBooks(t, k, map[string]string{"eBooks/" + name: c.body})
		own, _ := k.libraryBooks()
		for _, e := range own {
			if e.Name == name && (e.Series != c.series || e.No != c.no || e.Title == "") {
				t.Errorf("%s: %q %v (%q)", name, e.Series, e.No, e.Title)
			}
		}
	}
	if own, _ := k.libraryBooks(); len(own) < 5 {
		t.Errorf("%d books", len(own))
	}
}

// The Library opens with the list as it was found last, and then looks again.
func TestBooksKept(t *testing.T) {
	k := newTestKernel(t)
	mux := newRouteMux()
	k.fsRoutes(mux)
	ask := func(u string) string {
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest("GET", u, nil))
		return w.Body.String()
	}
	putBooks(t, k, map[string]string{"eBooks/one.rtf": `{\rtf1 1}`})
	if s := ask("/api/books?kept=1"); !strings.Contains(s, "one.rtf") {
		t.Fatalf("nothing kept yet: it looks: %s", s)
	}
	putBooks(t, k, map[string]string{"eBooks/two.rtf": `{\rtf1 22}`, "eBooks/shop.kfx": "\xeaDRMION\xee and more"})
	if s := ask("/api/books?kept=1"); strings.Contains(s, "two.rtf") {
		t.Fatalf("kept: %s", s)
	}
	if s := ask("/api/books"); !strings.Contains(s, "two.rtf") || strings.Contains(s, "shop.kfx") {
		t.Fatalf("looked again: %s", s)
	}
	if s := ask("/api/books?kept=1"); !strings.Contains(s, "two.rtf") {
		t.Fatalf("and that is kept: %s", s)
	}
	if s := ask("/api/books/others"); !strings.Contains(s, "eBooks/shop.kfx") || !strings.Contains(s, `"count":1`) {
		t.Fatalf("the others: %s", s)
	}
}
