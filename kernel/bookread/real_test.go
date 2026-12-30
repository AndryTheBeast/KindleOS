package bookread

import (
	"bytes"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"

	"golang.org/x/net/html"
	"golang.org/x/net/html/atom"
)

// TestRealBooks opens the books in $KOS_REAL_BOOKS (a copy of somebody's own, never in the repo) and
// looks whether all of their text shows: every piece of a long file has its part, and the words of a
// file are the words of its parts. It names no book, only its number.
func TestRealBooks(t *testing.T) {
	dir := os.Getenv("KOS_REAL_BOOKS")
	if dir == "" {
		t.Skip("no books of somebody's own given (KOS_REAL_BOOKS)")
	}
	word, n := regexp.MustCompile(`[\p{L}\p{N}]+`), 0
	_ = filepath.WalkDir(dir, func(p string, e os.DirEntry, err error) error {
		if err != nil || e.IsDir() {
			return nil
		}
		kind, locked := LookAt(p)
		if kind == "" || locked {
			return nil
		}
		n++
		no, st := n, must(os.Stat(p))
		f := must(os.Open(p))
		defer f.Close()
		b, z, err := Open(&File{Path: p, Size: st.Size(), R: f}, "")
		if err != nil {
			t.Errorf("book %d (%s): %v", no, kind, err)
			return nil
		}
		cuts, words, shown := map[int]int{}, 0, 0
		for _, c := range b.Cuts {
			cuts[c.File]++
		}
		if kind == "pdf" || kind == "cbz" {
			t.Logf("book %d: %s, %d pages", no, kind, b.Pages)
			return nil
		}
		for i, name := range b.names {
			pieces, _, err := b.Clean(z, i)
			if err != nil {
				t.Errorf("book %d, file %d: %v", no, i, err)
				continue
			}
			if len(pieces) != cuts[i] {
				t.Errorf("book %d, file %d: %d pieces, and %d parts for them", no, i, len(pieces), cuts[i])
			}
			raw := must(ReadEntry(z, name, TextMax))
			doc := must(html.Parse(bytes.NewReader(bookUTF8(raw))))
			if body := Find(doc, atom.Body); len(body) > 0 {
				words += len(word.FindAllString(TextOf(body[0]), -1))
				for _, a := range []atom.Atom{atom.Style, atom.Script, atom.Noscript} { // (no words of the book's)
					for _, x := range Find(body[0], a) {
						words -= len(word.FindAllString(TextOf(x), -1))
					}
				}
			}
			for _, x := range pieces {
				shown += len(word.FindAllString(TextOf(must(html.Parse(strings.NewReader(x)))), -1))
			}
		}
		t.Logf("book %d: %s, %d files, %d parts, %d words, %d shown, contents %d", no, kind, len(b.names), len(b.Cuts), words, shown, len(b.TOC))
		if shown*100 < words*98 {
			t.Errorf("book %d: %d of %d words show", no, shown, words)
		}
		return nil
	})
}

func must[T any](v T, err error) T {
	if err != nil {
		panic(err)
	}
	return v
}
