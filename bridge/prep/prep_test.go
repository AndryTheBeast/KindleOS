package prep

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/AndryTheBeast/KindleOS/kernel/bookread"
)

var words = strings.Fields("the lamp stood on the table and the wind went round the house as it did every night when the boats came in from the grey water with their nets half full and nobody spoke of the winter that was near although all of them had seen the birds go over")

// story is made-up text: n sentences, never twice the same.
func story(seed, n int) string {
	var b strings.Builder
	for i := 0; i < n; i++ {
		at := (seed*7 + i*13) % len(words)
		s := ""
		for k := 0; k < 14; k++ {
			s += " " + words[(at+k*(1+(seed+i)%3))%len(words)]
		}
		s = strings.TrimSpace(s)
		b.WriteString(strings.ToUpper(s[:1]) + s[1:] + fmt.Sprintf(" number %s. ", strings.Repeat("x", 1+(seed+i)%5)))
	}
	return strings.TrimSpace(b.String())
}

func makeEPUB(t *testing.T, p, title, author string, parts []string, toc []string) {
	t.Helper()
	f, err := os.Create(p)
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	z := zip.NewWriter(f)
	put := func(n, s string) { w, _ := z.Create(n); _, _ = io.WriteString(w, s) }
	put("mimetype", "application/epub+zip")
	put("META-INF/container.xml", `<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/c.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`)
	man, spine, nav := "", "", ""
	for i, s := range parts {
		put(fmt.Sprintf("OEBPS/p%d.xhtml", i), `<html xmlns="http://www.w3.org/1999/xhtml"><head><title>x</title></head><body>`+s+`</body></html>`)
		man += fmt.Sprintf(`<item id="i%d" href="p%d.xhtml" media-type="application/xhtml+xml"/>`, i, i)
		spine += fmt.Sprintf(`<itemref idref="i%d"/>`, i)
		if i < len(toc) {
			nav += fmt.Sprintf(`<navPoint id="n%d" playOrder="%d"><navLabel><text>%s</text></navLabel><content src="p%d.xhtml"/></navPoint>`, i, i+1, toc[i], i)
		}
	}
	put("OEBPS/t.ncx", `<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1"><navMap>`+nav+`</navMap></ncx>`)
	who := ""
	if author != "" {
		who = "<dc:creator>" + author + "</dc:creator>"
	}
	put("OEBPS/c.opf", `<package xmlns="http://www.idpf.org/2007/opf" version="2.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>`+title+`</dc:title>`+who+`<dc:language>en</dc:language></metadata><manifest><item id="ncx" href="t.ncx" media-type="application/x-dtbncx+xml"/>`+man+`</manifest><spine toc="ncx">`+spine+`</spine></package>`)
	if err := z.Close(); err != nil {
		t.Fatal(err)
	}
}

// readAll opens what was made as the Kindle would, and gives its text and its contents.
func readAll(t *testing.T, p string) (string, *bookread.Book) {
	t.Helper()
	d, err := open(p)
	if err != nil {
		t.Fatalf("what was made doesn't open: %v", err)
	}
	defer d.close()
	if err := d.read(); err != nil {
		t.Fatal(err)
	}
	var b strings.Builder
	for _, x := range d.blocks {
		if x.level > 0 {
			b.WriteString("#")
		}
		b.WriteString(x.text + "\n")
	}
	return b.String(), d.book
}

func quiet(string) {}

func b64(b []byte) string { return base64.StdEncoding.EncodeToString(b) }

// A book as a bad conversion of a PDF leaves it: a number and the book's name in the middle of
// sentences, words and paragraphs cut, no contents.
func badBook() (parts []string, whole []string) {
	var b strings.Builder
	page := 11
	for ch := 1; ch <= 6; ch++ {
		fmt.Fprintf(&b, `<p class="x" style="text-align:center">The %s Boat</p>`, []string{"", "First", "Second", "Third", "Fourth", "Fifth", "Sixth"}[ch])
		for k := 0; k < 7; k++ {
			s := story(ch*20+k, 14)
			at := strings.Index(s[len(s)/2:], " ") + len(s)/2
			a, c := s[:at], s[at+1:]
			for c[0] < 'a' || c[0] > 'z' { // cut before a small letter
				n := strings.IndexByte(c, ' ')
				a, c = a+" "+c[:n], c[n+1:]
			}
			for strings.HasSuffix(a, ".") {
				n := strings.IndexByte(c, ' ')
				a, c = a+" "+c[:n], c[n+1:]
			}
			whole = append(whole, a+" "+c)
			fmt.Fprintf(&b, "<p>%s</p><p>%d</p><p>THE GREY WATER</p><p>%s</p>", a, page, c)
			page++
		}
	}
	return []string{b.String()}, whole
}

func TestABadlyMadeBookIsPutRight(t *testing.T) {
	t.Parallel()
	dir := t.TempDir()
	p := filepath.Join(dir, "The Grey Water.epub")
	parts, whole := badBook()
	makeEPUB(t, p, "The Grey Water", "A. Nobody", parts, nil)
	was, _ := os.ReadFile(p)
	ask := func(_ context.Context, sys, text string, _ json.RawMessage, _ int) (string, error) {
		if !strings.Contains(text, "chapter") {
			t.Errorf("asked something else: %s", text)
		}
		return `{"numbers":[1,2,3,4,5,6,99]}`, nil
	}
	r, err := Book(context.Background(), p, filepath.Join(dir, "out"), Rules{Clean: true, AI: true}, ask, quiet)
	if err != nil || r.Path == "" || r.Ext != ".epub" {
		t.Fatalf("%+v %v", r, err)
	}
	text, b := readAll(t, r.Path)
	if strings.Contains(text, "THE GREY WATER") {
		t.Error("the page heads are still there")
	}
	for i, w := range whole {
		if !strings.Contains(text, w+"\n") {
			t.Fatalf("paragraph %d isn't whole", i)
		}
	}
	if len(b.TOC) != 6 || b.TOC[0].Title != "The First Boat" || strings.Count(text, "#The ") != 6 {
		t.Errorf("its contents: %+v", b.TOC)
	}
	if b.Title != "The Grey Water" || b.Author != "A. Nobody" || r.Asked != 1 {
		t.Errorf("%q %q, asked %d", b.Title, b.Author, r.Asked)
	}
	l := ""
	for _, c := range r.Changes {
		l += c.What + "\n"
	}
	for _, s := range []string{"42 page numbers", "42 page headings", "42 paragraphs", "6 titles", "table of contents"} {
		if !strings.Contains(l, s) {
			t.Errorf("%q isn't in the list:\n%s", s, l)
		}
	}
	if now, _ := os.ReadFile(p); !bytes.Equal(was, now) {
		t.Error("the book on the computer was changed")
	}
	// without the AI: the careful choice, the text whole all the same
	r, err = Book(context.Background(), p, dir, Rules{Clean: true}, nil, quiet)
	if err != nil || r.Path == "" || r.Asked != 0 {
		t.Fatalf("%+v %v", r, err)
	}
	if text, _ = readAll(t, r.Path); strings.Contains(text, "THE GREY WATER") || !strings.Contains(text, "The Third Boat\n") {
		t.Error("without the AI")
	}
}

func TestAGoodBookStaysAsItIs(t *testing.T) {
	t.Parallel()
	dir := t.TempDir()
	p := filepath.Join(dir, "good.epub")
	var parts, toc []string
	for ch := 1; ch <= 5; ch++ { // chapters called by a number alone; a letter with short lines; a poem
		s := fmt.Sprintf("<h2>%d</h2>", ch)
		for k := 0; k < 12; k++ {
			s += "<p>" + story(ch*30+k, 9) + "</p>"
		}
		s += "<p>* * *</p><p>roses are red,</p><p>violets are blue,</p><p>so are you</p><p>Yours, two- and three-storey houses</p>"
		parts, toc = append(parts, s), append(toc, fmt.Sprint(ch))
	}
	makeEPUB(t, p, "A Good One", "B. Somebody", parts, toc)
	never := func(context.Context, string, string, json.RawMessage, int) (string, error) {
		t.Error("the AI was asked about a book that is well made")
		return "", errors.New("no")
	}
	r, err := Book(context.Background(), p, dir, Rules{Clean: true, AI: true}, never, quiet)
	if err != nil || r.Path != "" || r.Ext != ".epub" || len(r.Changes) != 0 || r.Title != "A Good One" {
		t.Fatalf("%+v %v", r, err)
	}
	// not to be cleaned at all
	parts, _ = badBook()
	makeEPUB(t, p, "Bad", "C", parts, nil)
	if r, err = Book(context.Background(), p, dir, Rules{}, never, quiet); err != nil || r.Path != "" {
		t.Fatalf("%+v %v", r, err)
	}
}

func TestOnlyTheNamesWereWrong(t *testing.T) {
	t.Parallel()
	dir := t.TempDir()
	p := filepath.Join(dir, "scan_0044.epub")
	var parts, toc []string
	for ch := 1; ch <= 4; ch++ {
		s := fmt.Sprintf("<h1>Part %d</h1>", ch)
		if ch == 1 {
			s = "<p>The Long Quay</p><p>by Mara Fennimore</p>" + s
		}
		for k := 0; k < 10; k++ {
			s += "<p>" + story(ch*30+k, 9) + "</p>"
		}
		parts, toc = append(parts, s), append(toc, fmt.Sprintf("Part %d", ch))
	}
	makeEPUB(t, p, "Unknown", "", parts, toc)
	ask := func(_ context.Context, sys, text string, _ json.RawMessage, _ int) (string, error) {
		if !strings.Contains(text, "scan_0044") || !strings.Contains(text, "The Long Quay") {
			t.Errorf("it was shown %q", text)
		}
		return `{"title":"The Long Quay","author":"Mara Fennimore"}`, nil
	}
	r, err := Book(context.Background(), p, dir, Rules{Clean: true, AI: true}, ask, quiet)
	if err != nil || r.Path == "" || r.Title != "The Long Quay" || r.Author != "Mara Fennimore" {
		t.Fatalf("%+v %v", r, err)
	}
	if title, author, _, _ := bookread.ReadBookMeta(r.Path); title != "The Long Quay" || author != "Mara Fennimore" {
		t.Fatalf("in the new file: %q %q", title, author)
	}
	z, err := zip.OpenReader(r.Path) // the rest is byte for byte the maker's
	if err != nil {
		t.Fatal(err)
	}
	defer z.Close()
	for _, f := range z.File {
		if f.Name == "OEBPS/p1.xhtml" {
			rc, _ := f.Open()
			b, _ := io.ReadAll(rc)
			rc.Close()
			if !strings.Contains(string(b), parts[1]) {
				t.Error("a chapter was changed")
			}
		}
	}
	// an AI that makes names up is not believed
	lies := func(context.Context, string, string, json.RawMessage, int) (string, error) {
		return `{"title":"Moby-Dick","author":"Herman Melville"}`, nil
	}
	if r, err = Book(context.Background(), p, dir, Rules{Clean: true, AI: true}, lies, quiet); err != nil || r.Author != "" || r.Title != "scan 0044" {
		t.Fatalf("%+v %v", r, err)
	}
}

func TestAnAIThatAnswersNonsense(t *testing.T) {
	t.Parallel()
	dir := t.TempDir()
	p := filepath.Join(dir, "b.epub")
	parts, _ := badBook()
	makeEPUB(t, p, "B", "C", parts, nil)
	for _, a := range []string{"", "yes", `{"numbers":"all"}`, `{"numbers":[0,-1,700]}`, `{"numbers":[1,1,1,1]}`, `null`} {
		asked := 0
		ask := func(context.Context, string, string, json.RawMessage, int) (string, error) { asked++; return a, nil }
		r, err := Book(context.Background(), p, dir, Rules{Clean: true, AI: true}, ask, quiet)
		if err != nil || r.Path == "" || asked > askMost {
			t.Fatalf("%q: %+v %v, asked %d", a, r, err, asked)
		}
	}
	off := func(context.Context, string, string, json.RawMessage, int) (string, error) {
		return "", errors.New("the AI is switched off")
	}
	if r, err := Book(context.Background(), p, dir, Rules{Clean: true, AI: true}, off, quiet); err != nil || r.Path == "" {
		t.Fatal(err)
	}
	ctx, stop := context.WithCancel(context.Background())
	stop()
	if _, err := Book(ctx, p, dir, Rules{Clean: true, AI: true}, off, quiet); !errors.Is(err, context.Canceled) {
		t.Fatalf("stopped, and yet %v", err)
	}
}

func TestATextBecomesABook(t *testing.T) {
	t.Parallel()
	dir := t.TempDir()
	var b strings.Builder
	b.WriteString("Chapter 1\n\n")
	for i := 0; i < 5; i++ {
		b.WriteString(story(i, 6) + "\n\n")
	}
	b.WriteString("Chapter 2\n\n")
	for i := 5; i < 9; i++ {
		b.WriteString(story(i, 6) + "\n\n")
	}
	b.WriteString("He said 1 < 2 & \"so\" it was: ünïcode, 漢字, 😀.\n")
	for name, s := range map[string]string{"my_story.txt": b.String(), "notes.md": "# One\n\nSome *words* here.\n\n- a\n- b\n\n# Two\n\nMore words <here>.\n", "page.html": "<h1>Page</h1><p>Words <b>bold</b><script>alert(1)</script></p><table><tr><td>1</td><td>2</td></tr></table>"} {
		p := filepath.Join(dir, name)
		if err := os.WriteFile(p, []byte(s), 0o644); err != nil {
			t.Fatal(err)
		}
		r, err := Book(context.Background(), p, filepath.Join(dir, "o"), Rules{Clean: true}, nil, quiet)
		if err != nil || r.Path == "" {
			t.Fatalf("%s: %+v %v", name, r, err)
		}
		text, bk := readAll(t, r.Path)
		switch name {
		case "my_story.txt":
			if !strings.Contains(text, "1 < 2 & \"so\" it was: ünïcode, 漢字, 😀.") || len(bk.TOC) != 2 {
				t.Errorf("%s: %d in its contents: %+v\n%s", name, len(bk.TOC), bk.TOC, text[len(text)-200:])
			}
			if r.Title != "my story" {
				t.Errorf("its title: %q", r.Title)
			}
		case "notes.md":
			if len(bk.TOC) != 2 || !strings.Contains(text, "words") {
				t.Errorf("%s: %+v %q", name, bk.TOC, text)
			}
		case "page.html":
			if strings.Contains(text, "alert") || !strings.Contains(text, "bold") {
				t.Errorf("%s: %q", name, text)
			}
		}
	}
	// nothing in it, and nothing that can be read
	for name, s := range map[string]string{"empty.txt": "", "blank.txt": " \n\n \t\n", "broken.docx": "PK nothing", "broken.epub": "PK\x03\x04 nothing at all", "x.xlsx": "PK"} {
		p := filepath.Join(dir, name)
		_ = os.WriteFile(p, []byte(s), 0o644)
		if r, err := Book(context.Background(), p, dir, Rules{Clean: true}, nil, quiet); err == nil {
			t.Errorf("%s was made ready: %+v", name, r)
		}
	}
}

func TestLinksAndPicturesComeAlong(t *testing.T) {
	t.Parallel()
	dir := t.TempDir()
	p := filepath.Join(dir, "n.fb2")
	var pic bytes.Buffer
	_ = png.Encode(&pic, image.NewGray(image.Rect(0, 0, 40, 30)))
	s := `<?xml version="1.0" encoding="utf-8"?><FictionBook xmlns="http://www.gribuser.ru/xml/fictionbook/2.0" xmlns:l="http://www.w3.org/1999/xlink"><description><title-info><author><first-name>D</first-name><last-name>E</last-name></author><book-title>Links</book-title><lang>en</lang></title-info></description><body>`
	for i := 1; i <= 3; i++ {
		s += fmt.Sprintf(`<section><title><p>Part %d</p></title><p>%s <a l:href="#n%d" type="note">[%d]</a></p><image l:href="#a.png"/></section>`, i, story(i, 5), i, i)
	}
	s += `</body><body name="notes"><section id="n1"><p>First note.</p></section><section id="n2"><p>Second note.</p></section><section id="n3"><p>Third note.</p></section></body><binary id="a.png" content-type="image/png">` + b64(pic.Bytes()) + `</binary></FictionBook>`
	if err := os.WriteFile(p, []byte(s), 0o644); err != nil {
		t.Fatal(err)
	}
	r, err := Book(context.Background(), p, dir, Rules{Clean: true}, nil, quiet)
	if err != nil || r.Path == "" {
		t.Fatalf("%+v %v", r, err)
	}
	z, err := zip.OpenReader(r.Path)
	if err != nil {
		t.Fatal(err)
	}
	defer z.Close()
	all, files, pics := map[string]string{}, 0, 0
	for _, f := range z.File {
		rc, _ := f.Open()
		b, _ := io.ReadAll(rc)
		rc.Close()
		all[f.Name] = string(b)
		if strings.HasSuffix(f.Name, ".png") {
			pics++
		}
		files++
	}
	if z.File[0].Name != "mimetype" || z.File[0].Method != zip.Store || pics != 1 {
		t.Errorf("%d files, %d pictures, first %s", files, pics, z.File[0].Name)
	}
	links := 0
	for name, s := range all {
		for _, m := range strings.Split(s, `href="`)[1:] {
			h := m[:strings.IndexByte(m, '"')]
			f, id, _ := strings.Cut(h, "#")
			if f == "" || all[f] == "" {
				t.Errorf("%s leads to %q, which isn't there", name, h)
			}
			if id != "" {
				links++
				if !strings.Contains(all[f], `id="`+id+`"`) {
					t.Errorf("%s leads to %q: no such place in it", name, h)
				}
			}
		}
	}
	if links < 3 {
		t.Errorf("only %d links to places in it", links)
	}
	if _, b := readAll(t, r.Path); b.Title != "Links" || len(b.TOC) < 3 {
		t.Errorf("%q %+v", b.Title, b.TOC)
	}
}

func TestALockedBookIsLeft(t *testing.T) {
	t.Parallel()
	dir := t.TempDir()
	p := filepath.Join(dir, "l.epub")
	f, _ := os.Create(p)
	z := zip.NewWriter(f)
	for n, s := range map[string]string{"mimetype": "application/epub+zip", "META-INF/container.xml": `<container><rootfiles><rootfile full-path="c.opf"/></rootfiles></container>`,
		"META-INF/rights.xml": "<x/>", "META-INF/encryption.xml": `<encryption xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><EncryptedData xmlns="http://www.w3.org/2001/04/xmlenc#"><EncryptionMethod Algorithm="http://www.w3.org/2001/04/xmlenc#aes128-cbc"/><CipherData><CipherReference URI="a.xhtml"/></CipherData></EncryptedData></encryption>`,
		"c.opf": `<package xmlns="http://www.idpf.org/2007/opf"><metadata/><manifest><item id="a" href="a.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="a"/></spine></package>`, "a.xhtml": "\x01\x02\x03"} {
		w, _ := z.Create(n)
		_, _ = io.WriteString(w, s)
	}
	_ = z.Close()
	_ = f.Close()
	if r, err := Book(context.Background(), p, dir, Rules{Clean: true}, nil, quiet); !errors.Is(err, ErrLocked) {
		t.Fatalf("%+v %v", r, err)
	}
}

// ---------------------------------------------------------------- the rules by themselves

func paras(l ...string) *doc {
	var b strings.Builder
	for _, s := range l {
		b.WriteString("<p>" + s + "</p>")
	}
	d := &doc{book: &bookread.Book{}, words: map[string]int{}, starts: map[int]*block{}, toc: map[string]int{}}
	_ = d.html(b.String(), 0)
	return d
}

func TestNumbersThatAreNoPages(t *testing.T) {
	t.Parallel()
	var years, list, chapters []string
	for i := 0; i < 12; i++ {
		years = append(years, fmt.Sprint(1900+i*7), story(i, 5))   // a calendar of years
		list = append(list, fmt.Sprint(i+1), "Buy bread and milk") // a numbered list
		chapters = append(chapters, fmt.Sprint(i+1))               // chapters
		for k := 0; k < 12; k++ {
			chapters = append(chapters, story(i*9+k, 9))
		}
	}
	for name, l := range map[string][]string{"years": years, "list": list, "chapters": chapters} {
		if n, some := paras(l...).pageNumbers(); n != 0 {
			t.Errorf("%s: %d were taken for page numbers: %v", name, n, some)
		}
	}
	var pages []string
	for i := 0; i < 12; i++ {
		pages = append(pages, story(i, 14), []string{"%d", "- %d -", "Page %d", "%d of 300", "[%d]"}[i%5])
		pages[len(pages)-1] = fmt.Sprintf(pages[len(pages)-1], 100+i)
	}
	pages = append(pages, "1984") // a line of its own that is a year
	d := paras(pages...)
	if n, some := d.pageNumbers(); n != 12 || d.blocks[len(d.blocks)-1].gone {
		t.Errorf("%d page numbers: %v", n, some)
	}
}

func TestParagraphsAreJoinedAsAPersonWould(t *testing.T) {
	t.Parallel()
	d := paras("They looked for an exam-", "ple of it, and it was an example.", // the book knows the word
		"She is a well-", "known singer, as well-known as he.", // it had its hyphen
		"He lived in a two-", "and three-storey house.", // hangs
		"The end.", "but a new sentence with a small letter.",
		"It stops here", "Then a new one begins.",
		"It was a long way to the harbour, and all the way they walked on and on,", "", "it goes over an empty line.")
	n, _ := d.joinParas()
	var got []string
	for _, b := range d.blocks {
		if !b.gone && b.text != "" {
			got = append(got, b.text)
		}
	}
	want := []string{"They looked for an example of it, and it was an example.", "She is a well-known singer, as well-known as he.", "He lived in a two- and three-storey house.",
		"The end.", "but a new sentence with a small letter.", "It stops here", "Then a new one begins.", "It was a long way to the harbour, and all the way they walked on and on, it goes over an empty line."}
	if strings.Join(got, "|") != strings.Join(want, "|") || n != 4 {
		t.Errorf("%d joined:\n%s", n, strings.Join(got, "\n"))
	}
	d = paras("I saw an exam- ple of an example , and it was - as ever - a semi- final .")
	h, s, _ := d.mendWords()
	if d.blocks[0].text != "I saw an example of an example, and it was - as ever - a semi- final." || h != 1 || s != 2 {
		t.Errorf("%d %d %q", h, s, d.blocks[0].text)
	}
	poem := paras("the sea was grey", "the sky was low,", "and nobody", "came home")
	if n, _ := poem.joinParas(); n != 0 {
		t.Errorf("a poem lost %d of its lines", n)
	}
}

func TestChaptersAreNoPageHeads(t *testing.T) {
	t.Parallel()
	d := paras()
	for i := 1; i <= 9; i++ {
		_ = d.html(fmt.Sprintf("<h2>Chapter %d</h2><p>%s</p><p>Kapitel %d</p><p>%s</p><h3>Boat no. %d</h3><p>%s</p>", i, story(i, 20), i, story(i+9, 20), i, story(i+20, 20)), 0)
	}
	if sure, maybe := d.runningHeads(); len(sure)+len(maybe) != 0 {
		t.Errorf("%+v %+v", sure, maybe)
	}
}

// What real books showed: lines that come again and again and are the writer's own.
func TestLinesThatAreTheWritersOwn(t *testing.T) {
	t.Parallel()
	for name, line := range map[string]func(i int) string{
		"a game's figures":    func(i int) string { return fmt.Sprintf("Level: %d", i) },
		"the same figure":     func(int) string { return "Strength: 10" },
		"in brackets":         func(i int) string { return fmt.Sprintf("[Skill: Shadow Lv.%d]", i/3) },
		"a date":              func(int) string { return "October 9, 2015" },
		"an imprint":          func(int) string { return "This edition first published in 2015" },
		"the book's own name": func(int) string { return "The Grey Water" },
	} {
		d := paras()
		d.title = "The Grey Water"
		for i := 1; i <= 40; i++ {
			_ = d.html(fmt.Sprintf("<p>%s</p><p>%s</p><p>%s</p>", story(i, 9), line(i), story(i+50, 9)), 0)
		}
		if sure, maybe := d.runningHeads(); len(sure)+len(maybe) != 0 {
			t.Errorf("%s: %+v %+v", name, sure, maybe)
		}
	}
}

func TestLinesThatComeBackInAStory(t *testing.T) {
	t.Parallel()
	var l, m []string
	for i := 0; i < 9; i++ {
		l = append(l, story(i, 6), "Dear Mother", story(i+50, 6))
		if m = append(m, story(i, 6), "Dear Mother"); i%5 == 2 { // (now and then it cuts a sentence: who knows)
			m = append(m[:len(m)-2], strings.TrimRight(story(i, 6), ".")+" and then", "Dear Mother", "went on "+story(i+50, 6))
		} else {
			m = append(m, story(i+50, 6))
		}
	}
	d := paras(l...)
	if sure, maybe := d.runningHeads(); len(sure)+len(maybe) != 0 {
		t.Errorf("%+v %+v", sure, maybe)
	}
	d = paras(m...)
	if sure, maybe := d.runningHeads(); len(sure) != 0 || len(maybe) != 1 || maybe[0].key != "dear mother" {
		t.Errorf("sometimes in a sentence: %+v %+v", sure, maybe)
	}
}

// ---------------------------------------------------------------- pictures

func jpg(t *testing.T, w, h int, turn int, f func(x, y int) color.Color) []byte {
	t.Helper()
	m := image.NewRGBA(image.Rect(0, 0, w, h))
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			m.Set(x, y, f(x, y))
		}
	}
	var b bytes.Buffer
	if err := jpeg.Encode(&b, m, &jpeg.Options{Quality: 95}); err != nil {
		t.Fatal(err)
	}
	if turn == 0 {
		return b.Bytes()
	}
	e := []byte("Exif\x00\x00MM\x00\x2a\x00\x00\x00\x08\x00\x01\x01\x12\x00\x03\x00\x00\x00\x01\x00\x00\x00\x00\x00\x00\x00\x00")
	e[6+18+1] = byte(turn)
	head := []byte{0xff, 0xd8, 0xff, 0xe1, 0, 0}
	binary.BigEndian.PutUint16(head[4:], uint16(len(e)+2))
	return append(append(head, e...), b.Bytes()[2:]...)
}

func TestPicturesAreMadeReady(t *testing.T) {
	t.Parallel()
	dir := t.TempDir()
	p := filepath.Join(dir, "photo.jpg")
	shade := func(x, y int) color.Color { v := uint8(60 + x*120/1600); return color.RGBA{v, v, uint8(y % 256), 255} }
	_ = os.WriteFile(p, jpg(t, 1600, 1200, 0, shade), 0o644)
	open := func(l Look) *image.Paletted {
		r, err := Picture(p, dir, l)
		if err != nil {
			t.Fatal(err)
		}
		f, _ := os.Open(r.Path)
		defer f.Close()
		m, _, err := image.Decode(f)
		if err != nil {
			t.Fatal(err)
		}
		pl, _ := m.(*image.Paletted)
		if pl == nil {
			g := m.(*image.Gray)
			pl = image.NewPaletted(g.Rect, nil)
			for i, v := range g.Pix {
				if v%17 != 0 {
					t.Fatalf("%d is none of the 16 grays", v)
				}
				pl.Pix[i] = v / 17
			}
		}
		return pl
	}
	if m := open(Look{}); m.Rect.Dx() != 1072 || m.Rect.Dy() != 804 {
		t.Errorf("whole: %v", m.Rect)
	}
	if m := open(Look{Turn: true}); m.Rect.Dx() != 1072 && m.Rect.Dy() != 1448 || m.Rect.Dy() < m.Rect.Dx() {
		t.Errorf("turned: %v", m.Rect)
	}
	if m := open(Look{Fill: true}); m.Rect.Dx()*1448 < m.Rect.Dy()*1071 || m.Rect.Dx()*1448 > m.Rect.Dy()*1073 {
		t.Errorf("filled: %v", m.Rect)
	}
	mean := func(m *image.Paletted) (v int) {
		for _, x := range m.Pix {
			v += int(x)
		}
		return v * 100 / len(m.Pix)
	}
	if a, b, c := mean(open(Look{Tone: -1})), mean(open(Look{})), mean(open(Look{Tone: 1})); a >= b || b >= c {
		t.Errorf("darker %d, as it is %d, lighter %d", a, b, c)
	}
	var seen [16]bool
	for _, v := range open(Look{}).Pix {
		seen[v&15] = true
	}
	for i, ok := range seen {
		if !ok {
			t.Errorf("gray %d of 16 isn't used: the picture wasn't stretched", i)
		}
	}
	// a drawing: ink and paper stay ink and paper
	line := func(x, y int) color.Color {
		if (x/40+y/40)%9 == 0 {
			return color.Black
		}
		return color.White
	}
	_ = os.WriteFile(p, jpg(t, 800, 800, 0, line), 0o644)
	mid := 0
	m := open(Look{})
	for _, v := range m.Pix {
		if v > 1 && v < 14 {
			mid++
		}
	}
	if m.Rect.Dx() != 800 || mid*50 > len(m.Pix) {
		t.Errorf("a drawing: %v, %d of %d dots are neither ink nor paper", m.Rect, mid, len(m.Pix))
	}
}

// As the camera was held: the dark corner is top left in every one of them once it is upright.
func TestPicturesStandUpright(t *testing.T) {
	t.Parallel()
	for how := 1; how <= 8; how++ {
		w, h := 60, 40
		if how >= 5 {
			w, h = 40, 60
		}
		raw := jpg(t, w, h, how, func(x, y int) color.Color {
			X, Y := x, y // where this dot of the file is on the upright one (60 × 40)
			switch how {
			case 2:
				X = 59 - x
			case 3:
				X, Y = 59-x, 39-y
			case 4:
				Y = 39 - y
			case 5:
				X, Y = y, x
			case 6:
				X, Y = 59-y, x
			case 7:
				X, Y = 59-y, 39-x
			case 8:
				X, Y = y, 39-x
			}
			if X < 24 && Y < 16 {
				return color.Black
			}
			return color.White
		})
		if o := orientation(raw); o != how {
			t.Fatalf("read %d for %d", o, how)
		}
		g, err := decode(raw)
		if err != nil {
			t.Fatal(err)
		}
		if g.Rect.Dx() != 60 || g.Rect.Dy() != 40 || g.GrayAt(8, 6).Y > 40 || g.GrayAt(50, 6).Y < 200 || g.GrayAt(8, 34).Y < 200 || g.GrayAt(50, 34).Y < 200 {
			t.Errorf("held as %d: %v, corners %d %d %d %d", how, g.Rect, g.GrayAt(8, 6).Y, g.GrayAt(50, 6).Y, g.GrayAt(8, 34).Y, g.GrayAt(50, 34).Y)
		}
	}
}

func TestPicturesThatAreNone(t *testing.T) {
	t.Parallel()
	dir := t.TempDir()
	for name, b := range map[string][]byte{"a.jpg": nil, "b.png": []byte("not a picture"), "c.heic": []byte("ftypheic"), "d.jpg": {0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff, 1}, "e.jpg": jpg(t, 80, 80, 0, func(x, y int) color.Color { return color.Black })[:300]} {
		p := filepath.Join(dir, name)
		_ = os.WriteFile(p, b, 0o644)
		r, err := Picture(p, dir, Look{})
		if err == nil {
			t.Errorf("%s: %+v", name, r)
			continue
		}
		if name == "c.heic" && !strings.Contains(err.Error(), "JPEG") {
			t.Errorf("no way out is said: %v", err)
		}
	}
	// one dot, and one of a single gray
	p := filepath.Join(dir, "one.png")
	for _, r := range []image.Rectangle{image.Rect(0, 0, 1, 1), image.Rect(0, 0, 3, 3000), image.Rect(0, 0, 200, 200)} {
		var b bytes.Buffer
		_ = png.Encode(&b, image.NewGray(r))
		_ = os.WriteFile(p, b.Bytes(), 0o644)
		for _, l := range []Look{{}, {Fill: true}, {Turn: true}, {Fill: true, Turn: true, Tone: 2, Kind: "drawing"}} {
			if _, err := Picture(p, dir, l); err != nil {
				t.Errorf("%v %+v: %v", r, l, err)
			}
		}
	}
	if b, err := Preview(p, Look{}, 220, true); err != nil || len(b) == 0 {
		t.Error(err)
	}
	if b, err := Preview(p, Look{}, 220, false); err != nil || len(b) == 0 {
		t.Error(err)
	}
}
