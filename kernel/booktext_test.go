package main

import (
	"bytes"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"math/rand"
	"net/url"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"
)

const onePNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNgAAAAAgABc3UBGAAAAABJRU5ErkJggg=="

func docxFile(doc string, more ...bookEnt) []byte {
	const w = `xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"`
	ents := []bookEnt{
		{name: "word/document.xml", body: `<?xml version="1.0" encoding="UTF-8"?><w:document ` + w + `><w:body>` + doc + `</w:body></w:document>`},
		{name: "word/styles.xml", body: `<w:styles ` + w + `><w:style w:styleId="Titulo1"><w:name w:val="heading 1"/></w:style><w:style w:styleId="Own"><w:name w:val="My own"/><w:pPr><w:outlineLvl w:val="1"/></w:pPr></w:style></w:styles>`},
		{name: "word/numbering.xml", body: `<w:numbering ` + w + `><w:abstractNum w:abstractNumId="7"><w:lvl w:ilvl="0"><w:start w:val="3"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/></w:lvl><w:lvl w:ilvl="1"><w:start w:val="1"/><w:numFmt w:val="lowerLetter"/><w:lvlText w:val="%1%2)"/></w:lvl></w:abstractNum><w:abstractNum w:abstractNumId="8"><w:lvl w:ilvl="0"><w:numFmt w:val="bullet"/><w:lvlText w:val="o"/></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="7"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="8"/></w:num></w:numbering>`},
		{name: "word/_rels/document.xml.rels", body: `<Relationships><Relationship Id="rId1" Target="media/a.png"/><Relationship Id="rId2" Target="https://example.com/x" TargetMode="External"/><Relationship Id="rId3" Target="javascript:alert(1)" TargetMode="External"/></Relationships>`},
		{name: "word/footnotes.xml", body: `<w:footnotes ` + w + `><w:footnote w:id="0"><w:p><w:r><w:t>not pointed at</w:t></w:r></w:p></w:footnote><w:footnote w:id="5"><w:p><w:r><w:t>The note itself.</w:t></w:r></w:p></w:footnote></w:footnotes>`},
		{name: "docProps/core.xml", body: `<cp:coreProperties xmlns:cp="x" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>A Word Book</dc:title><dc:creator>Ada Finch</dc:creator></cp:coreProperties>`},
	}
	b, _ := base64.StdEncoding.DecodeString(onePNG)
	ents = append(ents, bookEnt{name: "word/media/a.png", body: string(b)})
	return makeZip(nil, append(ents, more...))
}

var textBooks = map[string]struct {
	body   func() []byte
	title  string
	author string
	toc    string
	want   []string
	not    []string
	pic    string
}{
	"plain.txt": {body: func() []byte {
		return []byte("Chapter 1\r\n\r\nIt was a long line of a text that was cut at some seventy signs, as\r\nmails are, and it goes on here with <b>no</b> tags & signs of its own in\r\nit.\r\n\r\nA second paragraph of the same text, also long enough to be cut in two\r\nlines.\r\n\r\nRoses\r\nare red\r\nand short\r\n\r\nChapter 2: The end\r\n\r\nLast words of this text, which are long enough to be a full line too.\r\n")
	}, title: "plain", toc: "0 Chapter 1|0 Chapter 2: The end", want: []string{"seventy signs, as mails are", "&lt;b&gt;no&lt;/b&gt; tags &amp; signs", "Roses<br>are red<br>and short"}},
	"latin.txt": {body: func() []byte { return []byte("Uma ora\xe7\xe3o em que cada linha \xe9 um par\xe1grafo.\nOutra.\n") },
		title: "latin", want: []string{"Uma oração em que cada linha é um parágrafo.</p>", "Outra."}},
	"wide.txt": {body: func() []byte {
		b := []byte{0xff, 0xfe}
		for _, r := range "Olá, letras largas.\n" {
			b = append(b, byte(r), byte(r>>8))
		}
		return b
	}, title: "wide", want: []string{"Olá, letras largas."}},
	"notes.md": {body: func() []byte {
		return []byte("---\ntitle: \"Notes on things\"\n---\n# First *part*\n\nSome **bold** and _italic_ text with `co<de>` and a [link](https://example.com/a?b=1&c=2)\nthat goes on. <script>alert(1)</script> 2 * 3 * 4 \\*not\\*\n\n- one\n- two\n  - inside\n- [x] done\n\n3. three\n4. four\n\n> quoted\n> twice\n\nSetext\n------\n\n| a | b |\n|---|:-:|\n| 1 | **2** |\n\n```go\nif a < b {\n\tx()\n}\n```\n\n![cat](cat.png) snake_case_name\n")
	}, title: "Notes on things", toc: "0 First part|1 Setext",
		want: []string{"<b>bold</b>", "<i>italic</i>", "co&lt;de&gt;", "and a link that goes on", "alert(1)", "*not*", "inside", "☑ done", "quoted twice", "<b>2</b>", "if a &lt; b {", "snake_case_name"},
		not:  []string{"<script", "**", "```", "<em>case", "<i>case"}},
	"page.html": {body: func() []byte {
		return []byte(`<!doctype html><html lang="pt"><head><title>A &amp; B</title><meta name="author" content="Eva"><style>p{color:red}</style></head><body onload="x()"><h1>One</h1><p onclick="x()">Text <b>here</b><script>bad()</script><h2 id="own">Two</h2><p>More <img src="cat.png"> <img src="http://far.example/x.png"> <img src="../../secret.png"></body></html>`)
	}, title: "A & B", author: "Eva", toc: "0 One|1 Two", want: []string{"Text <b>here</b>", "More"}, not: []string{"bad()", "onclick", "far.example", "secret"}},
	"letter.rtf": {body: func() []byte {
		p, _ := base64.StdEncoding.DecodeString(onePNG)
		return []byte(`{\rtf1\ansi\ansicpg1252\deff0{\fonttbl{\f0 Times;}}{\stylesheet{\s0 Normal;}{\s1\outlinelevel0 heading 1;}}{\info{\title My Letter}{\author Ada {\b Finch}}{\*\company Secret Inc}}` +
			`\pard\s1\b The Head\par\pard\plain Hello \b bold \b0 and \i italic\i0 , caf\'e9 \u8364? \u-10179?\u-8704? {\*\unknown not shown}{\field{\*\fldinst HYPERLINK "x"}{\fldrslt a link}}.\par ` +
			`Line\line two \{braces\} <tag>\par{\pict\pngblip\picw1\pich1 ` + hex.EncodeToString(p) + `}\par\trowd\cellx100\cellx200\intbl a\cell b\cell\row\pard After\par}`)
	}, title: "My Letter", author: "Ada Finch", toc: "0 The Head",
		want: []string{"Hello <b>bold </b>and <i>italic</i>, café € 😀 a link.", "Line<br>two {braces} &lt;tag&gt;", "<td>a</td>", "<td>b</td>", "After"}, not: []string{"Secret", "unknown", "not shown", "HYPERLINK", "Times"}, pic: "img/1"},
	"word.docx": {body: func() []byte {
		p := func(pr, t string) string {
			return `<w:p><w:pPr>` + pr + `</w:pPr><w:r><w:t xml:space="preserve">` + t + `</w:t></w:r></w:p>`
		}
		n := func(id, l string) string {
			return `<w:numPr><w:ilvl w:val="` + l + `"/><w:numId w:val="` + id + `"/></w:numPr>`
		}
		return docxFile(p(`<w:pStyle w:val="Titulo1"/>`, "The First") + `<w:p><w:r><w:t xml:space="preserve">Plain </w:t></w:r><w:r><w:rPr><w:b/><w:i w:val="0"/></w:rPr><w:t>bold</w:t></w:r><w:del><w:r><w:t>deleted</w:t></w:r></w:del><w:r><w:footnoteReference w:id="5"/></w:r><w:hyperlink r:id="rId2"><w:r><w:t>site</w:t></w:r></w:hyperlink><w:hyperlink r:id="rId3"><w:r><w:t>evil</w:t></w:r></w:hyperlink></w:p>` +
			p(n("1", "0"), "three") + p(n("1", "1"), "sub") + p(n("1", "0"), "four") + p(n("2", "0"), "dot") +
			`<w:p><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:t>PAGE code</w:t></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>shown</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>` +
			`<w:p><w:r><w:drawing><a:blip r:embed="rId1"/></w:drawing></w:r></w:p><w:tbl><w:tr><w:tc>` + p("", "x &lt; y") + `</w:tc><w:tc>` + p("", "z") + `</w:tc></w:tr></w:tbl>` + p(`<w:pStyle w:val="Own"/>`, "Second level"))
	}, title: "A Word Book", author: "Ada Finch", toc: "0 The First|1 Second level",
		want: []string{"Plain <b>bold</b>", "site", "evil", "3. three", "3a) sub", "4. four", "• dot", "shown", "<td>x &lt; y</td>", "The note itself."}, not: []string{"deleted", "javascript", "PAGE code", "not pointed at"}, pic: "word/media/a.png"},
	"tale.fb2":     {body: fb2Tale, title: "A Tale", author: "Ada B. Finch", toc: "0 One|0 Two", want: fb2Want, not: []string{"iVBOR"}, pic: "img/c.png"},
	"tale.fb2.zip": {body: func() []byte { return makeZip(nil, []bookEnt{{name: "tale.fb2", body: string(fb2Tale())}}) }, title: "A Tale", author: "Ada B. Finch", toc: "0 One|0 Two", want: fb2Want, pic: "img/c.png"},
}

var fb2Want = []string{"The first <b>words</b>", "A line of verse", "Note one text", `Oração`}

func fb2Tale() []byte {
	return []byte("<?xml version=\"1.0\" encoding=\"windows-1252\"?><FictionBook xmlns=\"http://www.gribuser.ru/xml/fictionbook/2.0\" xmlns:l=\"http://www.w3.org/1999/xlink\"><description><title-info><author><first-name>Ada</first-name><middle-name>B.</middle-name><last-name>Finch</last-name></author><book-title>A Tale</book-title><lang>en</lang><coverpage><image l:href=\"#c.png\"/></coverpage></title-info></description><body><section><title><p>One</p></title><p>The first <strong>words</strong>, and a note<a l:href=\"#n1\" type=\"note\">[1]</a>.</p><image l:href=\"#c.png\"/><poem><stanza><v>A line of verse</v></stanza></poem></section><section><title><p>Two</p></title><p>Ora\xe7\xe3o</p></section></body><body name=\"notes\"><section id=\"n1\"><title><p>1</p></title><p>Note one text</p></section></body><binary id=\"c.png\" content-type=\"image/png\">" + onePNG[:40] + "\n" + onePNG[40:] + "</binary></FictionBook>")
}

func TestTextBooks(t *testing.T) {
	files := map[string][]byte{}
	pic, _ := base64.StdEncoding.DecodeString(onePNG)
	files["cat.png"] = pic
	for n, b := range textBooks {
		files[n] = b.body()
	}
	k, get := bookKernel(t, files)
	for n, w := range textBooks {
		q := "?path=" + url.QueryEscape("documents/"+n)
		code, s := get("/api/book" + q)
		var b struct {
			Title, Author string
			Parts         []int
			TOC           []bookTOC
		}
		if _ = json.Unmarshal([]byte(s), &b); code != 200 || b.Title != w.title || b.Author != w.author {
			t.Errorf("%s: %d %q by %q %.200s", n, code, b.Title, b.Author, s)
			continue
		}
		var toc []string
		for _, l := range b.TOC {
			toc = append(toc, fmt.Sprint(l.Level, " ", l.Title))
			// the line leads to a place that is there
			h, _ := k.Books.part(nil, "documents/"+n, "", l.Part)
			if l.ID != "" && !strings.Contains(h, `id="b-`+l.ID+`"`) {
				t.Errorf("%s: no place %q in part %d: %.300s", n, l.ID, l.Part, h)
			}
		}
		if got := strings.Join(toc, "|"); got != w.toc {
			t.Errorf("%s: contents %q, not %q", n, got, w.toc)
		}
		all := ""
		for i := range b.Parts {
			h, err := k.Books.part(nil, "documents/"+n, "", i)
			if err != nil {
				t.Errorf("%s part %d: %v", n, i, err)
			}
			all += h
		}
		for _, x := range w.want {
			if !strings.Contains(all, x) {
				t.Errorf("%s has no %q in\n%s", n, x, all)
			}
		}
		for _, x := range w.not {
			if strings.Contains(all, x) {
				t.Errorf("%s has %q in\n%s", n, x, all)
			}
		}
		if w.pic != "" {
			if !strings.Contains(all, url.QueryEscape(w.pic)) && !strings.Contains(all, w.pic) {
				t.Errorf("%s doesn't show %s in\n%s", n, w.pic, all)
			}
			if code, s := get("/api/book/image" + q + "&f=" + url.QueryEscape(w.pic)); code != 200 || !strings.Contains(s[:min(len(s), 8)], "PNG") {
				t.Errorf("%s: its picture %d %.60q", n, code, s)
			}
		}
	}
	// a page's pictures are only those beside it
	for f, want := range map[string]int{"cat.png": 200, "../../config/settings.json": 0, "notes.md": 0, "..\\cat.png": 0} {
		if code, _ := get("/api/book/image?path=documents%2Fpage.html&f=" + url.QueryEscape(f)); (code == 200) != (want == 200) {
			t.Errorf("the page's picture %s: %d", f, code)
		}
	}
	// the list says what each is, and that it opens
	var l []FileEntry
	for n := range textBooks {
		p := filepath.Join(k.userRoot(), "documents", n)
		st, err := os.Stat(p)
		if err != nil {
			t.Fatal(err)
		}
		l = append(l, FileEntry{Name: n, Path: "documents/" + n, Size: st.Size(), Modified: st.ModTime().Unix()})
	}
	k.BookMetas.Name(l)
	seen := map[string]FileEntry{}
	for _, e := range l {
		seen[e.Name] = e
	}
	for n, w := range textBooks {
		if n == "notes.md" || strings.HasSuffix(n, ".txt") {
			continue
		}
		if e := seen[n]; !e.Opens || e.Locked || e.Title != w.title || e.Author != w.author {
			t.Errorf("in the list: %s %+v", n, e)
		}
	}
	if e := seen["plain.txt"]; e.Kind != kindTXT || e.Opens {
		t.Errorf("a text in the list: %+v", e)
	}
}

// Whatever is in them, they end soon, with a book or an error.
func TestTextBooksBroken(t *testing.T) {
	rnd := rand.New(rand.NewSource(65))
	try := func(name string, b []byte) {
		f, done := madeFile(t, name, b)
		defer done()
		from := time.Now()
		bk, z, err := openAny(f, "")
		if err == nil {
			for i := range bk.names {
				if _, _, err := bk.clean(z, i); err != nil {
					t.Logf("%s: %v", name, err)
				}
			}
			for _, n := range z.List() {
				_ = z.Size(n)
			}
		}
		if d := time.Since(from); d > 5*time.Second {
			t.Errorf("%s took %v", name, d)
		}
	}
	for n, w := range textBooks {
		b := w.body()
		try(n, nil)
		for _, at := range []int{1, 7, len(b) / 3, len(b) / 2, len(b) - 3} {
			try(n, b[:at])
		}
		for i := 0; i < 40; i++ {
			c := append([]byte(nil), b...)
			for j := 0; j < 1+i/4; j++ {
				c[rnd.Intn(len(c))] = byte(rnd.Intn(256))
			}
			try(n, c)
		}
	}
	try("deep.rtf", []byte(`{\rtf1 `+strings.Repeat("{", 300000)+"x"))
	try("shut.rtf", []byte(`{\rtf1 `+strings.Repeat("}", 300000)+"x"))
	try("num.rtf", []byte(`{\rtf1 \u99999999999999999? \bin99999999999 x \uc-5 \'zz \'`))
	try("deep.fb2", []byte(`<FictionBook><body>`+strings.Repeat("<section>", 200000)))
	try("deep.docx", docxFile(strings.Repeat("<w:tbl><w:tr><w:tc><w:p>", 60000)))
	try("nest.docx", docxFile(strings.Repeat("<w:p><w:r>", 60000)))
	try("stars.md", []byte(strings.Repeat("*", 100000)+strings.Repeat("[", 50000)+strings.Repeat("_a", 50000)))
	try("list.md", []byte(strings.Repeat("- ", 50000)+"\n"+strings.Repeat("  - a\n", 20000)))
	try("line.txt", []byte(strings.Repeat("word ", 1<<20)))
	try("deep.html", []byte(strings.Repeat("<div>", 300000)+"x"))
	try("deeper.html", []byte(strings.Repeat("<b><i><table><tr><td>", 60000)+"x"))
	if b := shallow([]byte(strings.Repeat("<div>", 5000) + "all <b>words</b> stay" + strings.Repeat("</div>", 5000) + strings.Repeat("a<br>", 3000) + "<p>end")); !strings.Contains(string(b), "all") || !strings.Contains(string(b), "words") || strings.Count(string(b), "<div>") != 300 || strings.Count(string(b), "</div>") != 300 || strings.Count(string(b), "<br>") != 3000 {
		t.Errorf("shallow: %d %d", strings.Count(string(b), "<div>"), strings.Count(string(b), "</div>"))
	}
}

// A long one: how long it takes and what stays in memory.
func TestTextBooksLong(t *testing.T) {
	var b strings.Builder
	for i := 0; b.Len() < 6<<20; i++ {
		if i%200 == 0 {
			fmt.Fprintf(&b, "\nChapter %d\n\n", i/200+1)
		}
		fmt.Fprintf(&b, "Paragraph %d of a very long story that somebody has written down here, and\nit goes on over a second line of %d signs or so, as they do.\n\n", i, i*7919%100)
	}
	f, done := madeFile(t, "long.txt", []byte(b.String()))
	defer done()
	var m0, m1 runtime.MemStats
	runtime.GC()
	runtime.ReadMemStats(&m0)
	from := time.Now()
	bk, z, err := openAny(f, "")
	if err != nil {
		t.Fatal(err)
	}
	took := time.Since(from)
	runtime.GC()
	runtime.ReadMemStats(&m1)
	kept := int64(m1.HeapAlloc) - int64(m0.HeapAlloc)
	t.Logf("%d KB: %v, %d parts, %d chapters, %d KB kept", b.Len()>>10, took, len(bk.parts), len(bk.TOC), kept>>10)
	if len(bk.TOC) < 100 || kept > 3<<20 || z.Size(bk.names[1]) > 2*bookSplit {
		t.Error("not as it should be")
	}
}

func TestLongTextOpens(t *testing.T) {
	k, _ := bookKernel(t, map[string][]byte{"long.txt": bytes.Repeat([]byte("word "), 70000), "short.txt": []byte("a word"), "Articles/long.txt": bytes.Repeat([]byte("word "), 70000)})
	want := map[string]bool{"documents/long.txt": true, "documents/short.txt": false, "documents/Articles/long.txt": false}
	var l []FileEntry
	for p := range want {
		st, err := os.Stat(filepath.Join(k.userRoot(), p))
		if err != nil {
			t.Fatal(err)
		}
		l = append(l, FileEntry{Name: filepath.Base(p), Path: p, Size: st.Size(), Modified: st.ModTime().Unix()})
	}
	for i := 0; i < 2; i++ {
		k.BookMetas.Mark(l)
		for _, e := range l {
			if e.Opens != want[e.Path] || e.Kind != "txt" {
				t.Errorf("%+v", e)
			}
		}
	}
}
