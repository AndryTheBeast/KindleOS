package prep

import (
	"context"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
	"time"

	"golang.org/x/net/html"
)

// TestRealBooks makes the books in $KOS_REAL_BOOKS ready (a copy of somebody's own, never in the repo)
// and says by number, not by title, what was put right in each. With $KOS_REAL_OUT the books made and
// what was changed are left there to be looked at.
func TestRealBooks(t *testing.T) {
	dir := os.Getenv("KOS_REAL_BOOKS")
	if dir == "" {
		t.Skip("no books of somebody's own given (KOS_REAL_BOOKS)")
	}
	var books []string
	_ = filepath.WalkDir(dir, func(p string, d os.DirEntry, err error) error {
		if err == nil && !d.IsDir() && Reads(p) {
			books = append(books, p)
		}
		return nil
	})
	out := os.Getenv("KOS_REAL_OUT")
	if out == "" {
		out = t.TempDir()
	}
	for i, p := range books {
		st, _ := os.Stat(p)
		began := time.Now()
		d := filepath.Join(out, string(rune('a'+i%26))+string(rune('a'+i/26)))
		_ = os.MkdirAll(d, 0o755)
		r, err := Book(context.Background(), p, d, Rules{Clean: true}, nil, func(string) {})
		took := time.Since(began).Round(10 * time.Millisecond)
		if err != nil {
			t.Errorf("book %d (%s, %d KB): %v (%s)", i+1, filepath.Ext(p), st.Size()>>10, err, took)
			continue
		}
		size := int64(0)
		if s, err := os.Stat(r.Path); err == nil {
			size = s.Size()
		}
		var notes strings.Builder
		t.Logf("book %d %s %d KB -> %s %d KB in %s, title %v, author %v, unsure %d", i+1, filepath.Ext(p), st.Size()>>10, r.Ext, size>>10, took, r.Title != "", r.Author != "", r.Unsure)
		for _, c := range r.Changes {
			t.Logf("    %s: %q", c.What, shortAll(c.Some))
			notes.WriteString(c.What + "\n   " + strings.Join(c.Some, "\n   ") + "\n")
		}
		if strings.EqualFold(filepath.Ext(p), ".epub") { // nothing of it is lost, also where it wouldn't be made anew
			made := r.Path
			if made == "" {
				made = filepath.Join(t.TempDir(), "made.epub")
				if err := anew(p, made); err != nil {
					t.Errorf("book %d: %v", i+1, err)
					continue
				}
			}
			a, linesA := tally(t, p)
			b, linesB := tally(t, made)
			for what, n := range a {
				if m := b[what]; m != n && !(what == "headings" && m > n) && !(what == "paragraphs" && m <= n) {
					t.Errorf("book %d: %d %s were there, %d are", i+1, n, what, m)
				}
			}
			if linesB < linesA {
				t.Errorf("book %d: its contents had %d lines, and have %d", i+1, linesA, linesB)
			}
			t.Logf("    %v, contents %d and %d", b, linesA, linesB)
		}
		_ = os.WriteFile(filepath.Join(d, "changes.txt"), []byte(p+"\n"+notes.String()), 0o644)
	}
}

// anew makes the book whether it is worth it or not.
func anew(p, out string) error {
	d, err := open(p)
	if err != nil {
		return err
	}
	defer d.close()
	if err = d.read(); err == nil {
		d.clean(context.Background(), Rules{Clean: true}, nil, &Result{}, func(string) {})
		err = d.write(out)
	}
	return err
}

// tally counts what is in a book as the Kindle opens it.
func tally(t *testing.T, p string) (map[string]int, int) {
	t.Helper()
	d, err := open(p)
	if err != nil {
		t.Fatal(err)
	}
	defer d.close()
	if err := d.read(); err != nil {
		t.Fatal(err)
	}
	n := map[string]int{"words": 0, "pictures": 0, "italics": 0, "links": 0, "headings": 0, "paragraphs": 0}
	names := map[string]string{"img": "pictures", "i": "italics", "em": "italics", "p": "paragraphs", "h1": "headings", "h2": "headings", "h3": "headings", "h4": "headings", "h5": "headings", "h6": "headings"}
	var walk func(x *html.Node)
	walk = func(x *html.Node) {
		if w := names[x.Data]; w != "" && x.Type == html.ElementNode {
			n[w]++
		}
		if x.Data == "a" && hasClass(x, "ln") {
			n["links"]++
		}
		for c := x.FirstChild; c != nil; c = c.NextSibling {
			walk(c)
		}
	}
	word := regexp.MustCompile(`[\p{L}\p{N}]+`)
	for _, b := range d.blocks {
		walk(b.node)
		n["words"] += len(word.FindAllString(b.text, -1))
	}
	return n, len(d.book.TOC)
}

func shortAll(l []string) (out []string) {
	for _, s := range l {
		out = append(out, short(s, 40))
	}
	return
}
