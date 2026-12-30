package bookread

import (
	"archive/zip"
	"bytes"
	"image"
	"image/color"
	"image/png"
	"os"
	"path/filepath"
	"testing"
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
func madeFile(t testing.TB, name string, b []byte) (*File, func()) {
	t.Helper()
	p := filepath.Join(t.TempDir(), name)
	if err := os.WriteFile(p, b, 0o644); err != nil {
		t.Fatal(err)
	}
	f, err := os.Open(p)
	if err != nil {
		t.Fatal(err)
	}
	return &File{Path: p, Size: int64(len(b)), R: f}, func() { f.Close() }
}
