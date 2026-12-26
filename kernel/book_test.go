package main

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"image"
	"image/color"
	"image/png"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
	"time"
)

type bookEnt struct{ name, body string }

func makeZip(t testing.TB, ents []bookEnt) []byte { // (t may be nil)
	var b bytes.Buffer
	z := zip.NewWriter(&b)
	for _, e := range ents {
		w, err := z.Create(e.name)
		if err != nil {
			t.Fatal(err)
		}
		_, _ = w.Write([]byte(e.body))
	}
	_ = z.Close()
	return b.Bytes()
}

const theContainer = `<?xml version="1.0"?><container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OPS/book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`

func pagePNG(w, h int) string {
	g := image.NewGray(image.Rect(0, 0, w, h))
	g.SetGray(w/2, h/2, color.Gray{200})
	var b bytes.Buffer
	_ = png.Encode(&b, g)
	return b.String()
}

// a small book with something of everything
func smallBook(extra ...bookEnt) []bookEnt {
	return append([]bookEnt{
		{"mimetype", "application/epub+zip"},
		{"META-INF/container.xml", theContainer},
		{"OPS/book.opf", `<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>The  Made-up
 Book</dc:title><dc:creator>Ada Example</dc:creator><dc:creator>Bob Sample</dc:creator><dc:language>en</dc:language></metadata>
<manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="css" href="style/main.css" media-type="text/css"/>
<item id="c1" href="text/one.xhtml" media-type="application/xhtml+xml"/><item id="c2" href="text/two%20.xhtml" media-type="application/xhtml+xml"/><item id="notes" href="text/notes.xhtml" media-type="application/xhtml+xml"/><item id="gone" href="text/gone.xhtml" media-type="application/xhtml+xml"/></manifest>
<spine><itemref idref="c1"/><itemref idref="c2"/><itemref idref="gone"/><itemref idref="notes"/></spine></package>`},
		{"OPS/nav.xhtml", `<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title/></head><body><nav epub:type="landmarks"><ol><li><a href="text/one.xhtml">Cover</a></li></ol></nav><nav epub:type="toc"><ol><li><a href="text/one.xhtml">One</a></li><li><span>Part two</span><ol><li><a href="text/two%20.xhtml#mid">The middle</a></li><li><a href="nowhere.xhtml">Nowhere</a></li></ol></li></ol></nav></body></html>`},
		{"OPS/style/main.css", `/* x */ .it { font-style: italic } p.mid{text-align:center} .no{display:none} .nd, .other { text-indent: 0 } .poem{margin-left:2em} span.cap{font-variant:small-caps} @media print { .it{font-style:normal} }`},
		{"OPS/text/one.xhtml", `<?xml version="1.0" encoding="utf-8"?><!DOCTYPE html><html xmlns="http://www.w3.org/1999/xhtml"><head><title/><script src="x.js"/><style>p{color:red}</style></head><body onload="evil()">
<div class="chapter"><h1 id="top">Chapter <em>One</em></h1>
<p class="nd">It was a <span class="it">dark</span> night &amp; quiet&nbsp;too.<a href="notes.xhtml#n1"><sup>1</sup></a></p><p/>
<div>Loose <b>line</b></div>
<p class="mid" onclick="evil()">* * *</p><p class="no">hidden</p>
<blockquote><p>Set in</p></blockquote>
<ul><li>First</li><li><p>Second</p></li></ul>
<img src="../pic/a.png" alt="A &quot;tree&quot;"/>
<script>alert(1)</script><iframe src="http://evil.example/"></iframe>
<a href="javascript:evil()">script</a> <a href="http://evil.example/">out</a> <img src="http://evil.example/x.png"/><img src="../../../../etc/passwd"/>
<table><tr><td colspan="2">Cell</td></tr></table></div></body></html>`},
		{"OPS/text/two .xhtml", `<html><body><p>Before.</p><p id="mid">The <span class="cap">middle</span>.</p><div class="poem"><p>A line</p></div><pre>a  b
 c</pre></body></html>`},
		{"OPS/text/notes.xhtml", `<html><body><p id="n1">A note. <a href="one.xhtml#top">back</a></p></body></html>`},
		{"OPS/pic/a.png", pagePNG(40, 30)},
		{"OPS/pic/big.png", pagePNG(1500, 900)},
	}, extra...)
}

func bookKernel(t testing.TB, files map[string][]byte) (*Kernel, func(string) (int, string)) {
	k := newTestKernel(t)
	for n, b := range files {
		p := filepath.Join(k.userRoot(), "documents", n)
		_ = os.MkdirAll(filepath.Dir(p), 0o755)
		if err := os.WriteFile(p, b, 0o644); err != nil {
			t.Fatal(err)
		}
	}
	mux := newRouteMux()
	k.Books.routes(mux)
	return k, func(u string) (int, string) {
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest("GET", u, nil))
		return w.Code, w.Body.String()
	}
}

func TestBook(t *testing.T) {
	_, get := bookKernel(t, map[string][]byte{"a book.epub": makeZip(t, smallBook())})
	at := "path=" + url.QueryEscape("documents/a book.epub")
	c, s := get("/api/book?" + at)
	var b book
	if c != 200 || json.Unmarshal([]byte(s), &b) != nil {
		t.Fatal(c, s)
	}
	if b.Title != "The Made-up Book" || b.Author != "Ada Example, Bob Sample" || b.Lang != "en" || len(b.Parts) != 3 {
		t.Errorf("%+v", b)
	}
	if got := fmt.Sprint(b.TOC); got != "[{One 0 0  } {Part two 0 1  } {The middle 1 1 mid }]" {
		t.Error(got)
	}
	part := func(n int) string {
		c, s := get(fmt.Sprintf("/api/book/part?%s&n=%d", at, n))
		var p struct{ HTML string }
		if c != 200 || json.Unmarshal([]byte(s), &p) != nil {
			t.Fatal(n, c, s)
		}
		return p.HTML
	}
	want := `<h1><a id="b-top"></a>Chapter <i>One</i></h1><p class="n">It was a <i>dark</i> night &amp; quiet` + "\u00a0" + `too.<a class="ln" data-p="2" data-i="n1"><sup>1</sup></a></p><p>Loose <b>line</b></p><p class="c">* * *</p><blockquote><p>Set in</p></blockquote><ul><li>First</li><li><p>Second</p></li></ul><p><img data-f="OPS/pic/a.png" data-w="40" data-h="30" alt="A &#34;tree&#34;"> script out </p><table><tr><td colspan="2">Cell</td></tr></table>`
	if got := part(0); got != want {
		t.Errorf("got  %s\nwant %s", got, want)
	}
	if got := part(1); got != `<p>Before.</p><p><a id="b-mid"></a>The <span class="sc">middle</span>.</p><p class="q">A line</p><pre>a  b
 c</pre>` {
		t.Error(got)
	}
	if got := part(2); got != `<p><a id="b-n1"></a>A note. <a class="ln" data-p="0" data-i="top">back</a></p>` {
		t.Error(got)
	}
	for _, n := range []string{"-1", "3", "x", ""} {
		if c, s := get("/api/book/part?" + at + "&n=" + n); c != 404 {
			t.Error(n, c, s)
		}
	}
	if c, s := get("/api/book/image?" + at + "&f=OPS/pic/a.png"); c != 200 || s != pagePNG(40, 30) {
		t.Error("the picture:", c, len(s))
	}
	c, s = get("/api/book/image?" + at + "&f=OPS/pic/big.png")
	if ic, _, err := image.DecodeConfig(strings.NewReader(s)); c != 200 || err != nil || ic.Width != 1072 || ic.Height != 643 {
		t.Error("the large picture:", c, ic, err)
	}
	for _, f := range []string{"OPS/text/one.xhtml", "../a.png", "/etc/passwd", "", "OPS/pic/none.png"} {
		if c, _ := get("/api/book/image?" + at + "&f=" + url.QueryEscape(f)); c != 400 {
			t.Error("a picture that isn't one:", f, c)
		}
	}
}

// Every way a file can be wrong is an answer, never a crash or a flood.
func TestBookHostile(t *testing.T) {
	opf := func(spine string) string {
		return `<package><metadata><title>x</title></metadata><manifest><item id="a" href="a.xhtml"/><item id="b" href="../../../../etc/passwd"/></manifest><spine>` + spine + `</spine></package>`
	}
	bomb := strings.Repeat("<p>aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa</p>", (bookTextMax/60)+1000)
	deep := strings.Repeat("<div><blockquote>", 3000) + "deep" + strings.Repeat("</blockquote></div>", 3000)
	files := map[string][]byte{
		"none.epub":   []byte("not a zip"),
		"empty.epub":  makeZip(t, nil),
		"nobox.epub":  makeZip(t, []bookEnt{{"a.xhtml", "x"}}),
		"badbox.epub": makeZip(t, []bookEnt{{"META-INF/container.xml", "<<<"}}),
		"away.epub":   makeZip(t, []bookEnt{{"META-INF/container.xml", strings.Replace(theContainer, "OPS/book.opf", "../../../etc/passwd", 1)}}),
		"spine.epub":  makeZip(t, []bookEnt{{"META-INF/container.xml", theContainer}, {"OPS/book.opf", opf(`<itemref idref="b"/><itemref idref="none"/>`)}}),
		"locked.epub": makeZip(t, smallBook(bookEnt{"META-INF/encryption.xml", `<encryption><EncryptedData><EncryptionMethod Algorithm="http://www.w3.org/2001/04/xmlenc#aes128-cbc"/></EncryptedData></encryption>`})),
		"fonts.epub":  makeZip(t, smallBook(bookEnt{"META-INF/encryption.xml", `<encryption><EncryptedData><EncryptionMethod Algorithm="http://www.idpf.org/2008/embedding"/></EncryptedData></encryption>`})),
		"bomb.epub":   makeZip(t, []bookEnt{{"META-INF/container.xml", theContainer}, {"OPS/book.opf", opf(`<itemref idref="a"/>`)}, {"OPS/a.xhtml", bomb}}),
		"deep.epub":   makeZip(t, []bookEnt{{"META-INF/container.xml", theContainer}, {"OPS/book.opf", opf(`<itemref idref="a"/>`)}, {"OPS/a.xhtml", deep}}),
	}
	k, get := bookKernel(t, files)
	_ = os.WriteFile(filepath.Join(k.userRoot(), "documents", "a.mobi"), []byte("x"), 0o644)
	for n := range files {
		at := time.Now()
		c, s := get("/api/book?path=documents/" + n)
		if want := map[string]int{"fonts.epub": 200, "deep.epub": 200, "locked.epub": 423}[n]; want == 0 && c != 400 || want != 0 && c != want {
			t.Error(n, c, s[:min(200, len(s))])
		}
		if d := time.Since(at); d > 5*time.Second {
			t.Error(n, "took", d)
		}
	}
	if _, s := get("/api/book?path=documents/locked.epub"); !strings.Contains(s, "locked") {
		t.Error(s)
	}
	for _, p := range []string{"documents/a.mobi", "documents/gone.epub", "documents", "../x.epub", ""} {
		if c, _ := get("/api/book?path=" + url.QueryEscape(p)); c != 400 {
			t.Error(p, c)
		}
	}
	if _, err := k.Books.part(nil, "documents/deep.epub", "", 0); err != nil {
		t.Error(err)
	}
	if err := k.Books.with("documents/fonts.epub", "", func(bookBox, *book) error { return errBookPart }); !errors.Is(err, errBookPart) {
		t.Error(err)
	}
}

// A whole novel in one file is cut between paragraphs, nothing lost, and its
// links and contents find the right piece.
func TestBookOneLongFile(t *testing.T) {
	var s strings.Builder
	s.WriteString("<html><body><div class='book'>")
	for ch := 1; ch <= 30; ch++ {
		fmt.Fprintf(&s, `<h2 id="c%d">Chapter %d</h2>`, ch, ch)
		for p := 0; p < 60; p++ {
			fmt.Fprintf(&s, `<p>Paragraph %d of chapter %d, with enough words in it to be a paragraph of a book. <a href="#c30">To the end</a></p>`, p, ch)
		}
	}
	s.WriteString("</div></body></html>")
	ncx := `<ncx><navMap><navPoint><navLabel><text>First</text></navLabel><content src="a.xhtml"/></navPoint><navPoint><navLabel><text>Last</text></navLabel><content src="a.xhtml#c30"/><navPoint><navLabel><text>Under</text></navLabel><content src="a.xhtml#c29"/></navPoint></navPoint></navMap></ncx>`
	k, _ := bookKernel(t, map[string][]byte{"long.epub": makeZip(t, []bookEnt{{"META-INF/container.xml", theContainer},
		{"OPS/book.opf", `<package><metadata><title>Long</title></metadata><manifest><item id="a" href="a.xhtml"/><item id="n" href="toc.ncx" media-type="application/x-dtbncx+xml"/></manifest><spine toc="n"><itemref idref="a"/></spine></package>`},
		{"OPS/a.xhtml", s.String()}, {"OPS/toc.ncx", ncx}})})
	var b *book
	if err := k.Books.with("documents/long.epub", "", func(_ bookBox, x *book) error { b = x; return nil }); err != nil {
		t.Fatal(err)
	}
	if len(b.parts) < 3 || len(b.parts) > 8 || len(b.TOC) != 3 || b.TOC[0].Part != 0 || b.TOC[1].Part < 2 || b.TOC[2].Level != 1 {
		t.Fatalf("%d parts, %+v", len(b.parts), b.TOC)
	}
	all, open := "", regexp.MustCompile(`^<(p|h2)( data-new="1")?>`)
	for i := range b.parts {
		h, err := k.Books.part(nil, "documents/long.epub", "", i)
		if err != nil || !open.MatchString(h) || !strings.HasSuffix(h, "</p>") && !strings.HasSuffix(h, "</h2>") {
			t.Fatal(i, err, h[:min(len(h), 80)])
		}
		if !strings.Contains(h, fmt.Sprintf(`data-p="%d" data-i="c30"`, b.TOC[1].Part)) {
			t.Error("the link leads elsewhere in piece", i)
		}
		if strings.Contains(h, `<a id="b-c30">`) != (i == b.TOC[1].Part) {
			t.Error("chapter 30 and piece", i)
		}
		all += h
	}
	if n := strings.Count(all, "<p>"); n != 1800 {
		t.Error(n, "paragraphs")
	}
}

// A title that is only a line of text is one; a sentence that begins like one isn't.
func TestBookTitle(t *testing.T) {
	for s, want := range map[string]bool{
		"Chapter 3": true, "CHAPTER THREE": true, "Capitolo IV": true, "Chapter 12: The storm": true, "Chapter 12. The storm": true, "Part One": true, "Epilogue": true, "Book II — The sea": true,
		"Chapter 3 was the longest of them all.": false, "Part of the wall fell": false, "Book him, captain": false, "Chapter": false, "Introduction to the sea": false, "I": false, "One": false,
	} {
		if got := bookTitle.MatchString(s); got != want {
			t.Errorf("%q: %v", s, got)
		}
	}
}

// The style a file carries itself, and a style sheet the book's list leaves out.
func TestBookOwnStyle(t *testing.T) {
	k, _ := bookKernel(t, map[string][]byte{"style.epub": makeZip(t, []bookEnt{{"META-INF/container.xml", theContainer},
		{"OPS/book.opf", `<package xmlns="http://www.idpf.org/2007/opf"><metadata/><manifest><item id="a" href="a.html" media-type="application/xhtml+xml"/><item id="b" href="b.html" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="a"/><itemref idref="b"/></spine></package>`},
		{"OPS/s.css", ".mid { text-align: center }"},
		{"OPS/a.html", `<html><head><style>.own { font-style: italic } .mid { text-align: right }</style></head><body><p class="mid">One</p><p><span class="own">Two</span></p></body></html>`},
		{"OPS/b.html", `<html><body><p class="mid">One</p><p><span class="own">Two</span></p></body></html>`}})})
	for i, want := range []string{`<p class="r">One</p><p><i>Two</i></p>`, `<p class="c">One</p><p>Two</p>`} {
		if got, err := k.Books.part(nil, "documents/style.epub", "", i); got != want {
			t.Errorf("part %d: %v %s", i, err, got)
		}
	}
}

func TestBookUTF8(t *testing.T) {
	for in, want := range map[string]string{
		"\xef\xbb\xbfcaf\u00e9": "café",
		"caf\xe9":               "café",
		"<?xml version='1.0' encoding='iso-8859-2'?>\xb3":         "<?xml version='1.0' encoding='iso-8859-2'?>ł",
		"\xff\xfea\x00\xe9\x00":                                   "aé",
		`<title/><br/><p class="a/b"/><img src="x"/><a id="k" />`: `<title></title><br/><p class="a/b"></p><img src="x"/><a id="k"></a>`,
	} {
		if got := string(bookUTF8([]byte(in))); got != want {
			t.Errorf("%q: %q, want %q", in, got, want)
		}
	}
}

// madeFile puts b where a book's file would be.
func madeFile(t testing.TB, name string, b []byte) (*bookFile, func()) {
	t.Helper()
	p := filepath.Join(t.TempDir(), name)
	if err := os.WriteFile(p, b, 0o644); err != nil {
		t.Fatal(err)
	}
	f, err := os.Open(p)
	if err != nil {
		t.Fatal(err)
	}
	return &bookFile{path: p, size: int64(len(b)), f: f}, func() { f.Close() }
}
