package prep

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/xml"
	"errors"
	"fmt"
	"image"
	"io"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/AndryTheBeast/KindleOS/kernel/bookread"
	"golang.org/x/net/html"
)

// Result is what became of one file.
type Result struct {
	Path    string // the new file; "" when the original goes as it is
	Ext     string // ".epub", ".png"
	Title   string // the book's
	Author  string
	Changes []Change // what was put right
	Asked   int      // questions the local AI was asked
	Unsure  int      // lines the rules weren't sure of
}

// Rules is what a user chose for books and documents.
type Rules struct {
	Clean bool // put right what a conversion left
	AI    bool // ask the local AI where the rules aren't sure
}

// ErrLocked: the shop's lock. It stays on the computer, and nothing here opens one.
var ErrLocked = bookread.ErrLocked

// asIs: kinds that go as they are. A PDF keeps its pages: KindleOS's reader cuts its margins and
// lets its text flow.
var asIs = map[string]bool{".pdf": true, ".cbz": true}

// loose: files that are no book yet. They become one.
var loose = map[string]bool{".txt": true, ".md": true, ".markdown": true, ".html": true, ".htm": true, ".xhtml": true, ".rtf": true, ".docx": true, ".fb2": true, ".fbz": true, ".fb2.zip": true}

// Reads: KindleOS can show a file of this name.
func Reads(name string) bool {
	k := bookread.ByExt[bookread.FileExt(name)]
	return k != "" && (bookread.Opens[k] || k == bookread.KindTXT)
}

// Book makes a book or a document ready. say tells what is being done; the new file goes into dir.
func Book(ctx context.Context, p, dir string, r Rules, ask Ask, say func(string)) (*Result, error) {
	ext := bookread.FileExt(p)
	kind, locked := bookread.LookAt(p)
	if locked {
		return nil, ErrLocked
	}
	if asIs[ext] || kind == "pdf" || kind == "cbz" {
		title, author, _, _ := bookread.ReadBookMeta(p)
		return &Result{Ext: ext, Title: title, Author: author}, nil
	}
	if !Reads(p) {
		return nil, errors.New("KindleOS can’t read this kind of file")
	}
	say("Reading")
	d, err := open(p)
	if err != nil {
		if errors.Is(err, bookread.ErrLocked) || errors.Is(err, bookread.ErrPassword) {
			return nil, ErrLocked
		}
		return nil, err
	}
	defer d.close()
	res := &Result{Ext: ext, Title: d.title, Author: d.author}
	if !r.Clean && !loose[ext] {
		return res, nil
	}
	if err := d.read(); err != nil {
		if loose[ext] {
			return nil, err
		}
		return res, nil // (a book of pictures only: it goes as it is)
	}
	if ctx.Err() != nil {
		return nil, ctx.Err()
	}
	worth := loose[ext]
	hadTitle, hadAuthor := d.title, d.author
	if r.Clean {
		say("Cleaning")
		worth = d.clean(ctx, r, ask, res, say) || worth
	}
	if ctx.Err() != nil {
		return nil, ctx.Err()
	}
	if d.title == "" {
		d.title = strings.TrimSpace(strings.ReplaceAll(d.name, "_", " "))
	}
	res.Title, res.Author = d.title, d.author
	if !worth {
		if ext == ".epub" && (hadTitle != d.title || hadAuthor != d.author) { // only its names were wrong
			out, err := newFile(dir, p, ".epub")
			if err == nil {
				err = renameEPUB(p, out, d.title, d.author)
			}
			if err == nil {
				res.Path, res.Ext = out, ".epub"
				return res, nil
			}
		}
		res.Changes = nil
		return res, nil
	}
	say("Writing")
	out, err := newFile(dir, p, ".epub")
	if err != nil {
		return nil, err
	}
	if err := d.write(out); err != nil {
		_ = os.Remove(out)
		return nil, err
	}
	res.Path, res.Ext = out, ".epub"
	return res, nil
}

func newFile(dir, p, ext string) (string, error) {
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return "", err
	}
	h := sha256.Sum256([]byte(p + time.Now().String()))
	return filepath.Join(dir, hex.EncodeToString(h[:8])+ext), nil
}

// clean puts right what can be, and says whether that is worth a new file: a well-made book with
// one odd hyphen in it stays what its maker made.
func (d *doc) clean(ctx context.Context, r Rules, ask Ask, res *Result, say func(string)) bool {
	if !r.AI {
		ask = nil
	}
	worth := false
	pages, some := d.pageNumbers()
	d.note(&res.Changes, pages, "1 page number taken out", "%d page numbers taken out of the text", some)
	heads, maybe := d.runningHeads()
	res.Unsure = len(maybe)
	if len(maybe) > 0 && ask != nil {
		say("Asking the local AI")
		var lines []string
		for _, h := range maybe {
			lines = append(lines, fmt.Sprintf("%s, %d times in the book", d.around(h.at[1]), len(h.at)))
		}
		yes := d.pick(ctx, ask, "Which of these lines stood at the top of each printed page (the book's name, a chapter's name) and are not part of the story?", lines, &res.Asked)
		for i, h := range maybe {
			if yes[i] {
				heads = append(heads, h)
			}
		}
	}
	n, some := d.takeOut(heads)
	d.note(&res.Changes, n, "1 page heading taken out", "%d page headings taken out of the text", some)
	worth = worth || pages >= 5 || n >= 5

	joined, some := d.joinParas()
	d.note(&res.Changes, joined, "1 paragraph put together", "%d paragraphs put together that a page’s end had cut", some)
	hyph, signs, some := d.mendWords()
	d.note(&res.Changes, hyph, "1 word put together", "%d words put together that a line’s end had cut", some)
	d.note(&res.Changes, signs, "1 stray space before a comma or a full stop", "%d stray spaces before commas and full stops", nil)
	worth = worth || joined >= 8 || joined*50 >= len(d.blocks) && joined >= 3 || hyph >= 8 || signs >= 30 && signs*100 >= len(d.blocks)

	sure, unsure := d.titles()
	res.Unsure += len(unsure)
	if len(unsure) > 0 && ask != nil {
		say("Asking the local AI")
		var lines []string
		for _, i := range unsure {
			lines = append(lines, d.around(i))
		}
		yes := d.pick(ctx, ask, "Which of these lines are the title of a chapter or of a part of the book?", lines, &res.Asked)
		for i, at := range unsure {
			if yes[i] && d.mayBeTitle(at) {
				sure = append(sure, at)
			}
		}
	}
	some = nil
	for _, i := range sure {
		d.blocks[i].level = max(1, d.toc[strings.ToLower(d.blocks[i].text)])
		some = append(some, d.blocks[i].text)
	}
	d.note(&res.Changes, len(sure), "1 chapter’s title found", "%d titles of chapters found", some)
	// (a few lines beside a book's own full contents are no reason to make it anew)
	worth = worth || len(sure) >= 2 && (!d.ownContents() || len(sure)*3 >= len(d.toc))
	if len(d.toc) == 0 && d.letter > 40000 {
		have := 0
		for _, b := range d.blocks {
			if !b.gone && b.level > 0 && b.text != "" {
				have++
			}
		}
		if have >= 2 {
			res.Changes = append(res.Changes, Change{"A table of contents made, and each chapter begins on a new page", nil})
			worth = true
		}
	}
	d.findNames(ctx, ask, res, say)
	return worth
}

var noName = regexp.MustCompile(`(?i)^(unknown|untitled|unbekannt|sconosciuto|inconnu|desconocido|author|title|microsoft word.*|.*\.(docx?|rtf|txt|pdf|indd|html?))$|^[0-9_\-. ]*$`)

func (d *doc) findNames(ctx context.Context, ask Ask, res *Result, say func(string)) {
	t, a := d.title, d.author
	if noName.MatchString(strings.TrimSpace(t)) {
		t = ""
	}
	if noName.MatchString(strings.TrimSpace(a)) {
		a = ""
	}
	if t != "" && a != "" {
		return
	}
	if ask != nil && d.letter > 5000 {
		say("Asking the local AI")
		t2, a2 := d.names(ctx, ask, &res.Asked)
		if t == "" && t2 != "" {
			t = t2
			res.Changes = append(res.Changes, Change{"Its title found: " + t, nil})
		}
		if a == "" && a2 != "" && !strings.EqualFold(a2, t) {
			a = a2
			res.Changes = append(res.Changes, Change{"Its author found: " + a, nil})
		}
	}
	d.title, d.author = t, a
}

// ---------------------------------------------------------------- the new book

type chapter struct {
	title  string
	level  int
	blocks []*block
	file   string
}

const (
	chapterMost = 220000 // letters in one file: more is cut, the title stays with the first
	bookCSS     = `body { margin: 0 2%; }
p { margin: 0; text-indent: 1.3em; text-align: justify; widows: 2; orphans: 2; }
p.n, p.c, p.r, h1 + p, h2 + p, h3 + p, hr + p { text-indent: 0; }
p.c { text-align: center; }
p.r { text-align: right; }
p.q { margin: 0 2em; }
.sc { font-variant: small-caps; }
h1, h2, h3 { text-align: center; margin: 1.6em 0 1em; line-height: 1.25; page-break-after: avoid; }
h1 { font-size: 1.5em; } h2 { font-size: 1.25em; } h3 { font-size: 1.1em; }
hr { border: 0; border-top: 1px solid; width: 30%; margin: 1.2em auto; }
img { max-width: 100%; max-height: 100%; }
p.pic { text-align: center; text-indent: 0; }
blockquote { margin: 0.8em 2em; }
table { border-collapse: collapse; margin: 0.8em 0; } td, th { border: 1px solid; padding: 0.2em 0.5em; }
`
)

func (d *doc) chapters() (out []*chapter) {
	cur := &chapter{}
	size := 0
	flush := func() {
		if len(cur.blocks) > 0 {
			cur.file = fmt.Sprintf("part%04d.xhtml", len(out)+1)
			out = append(out, cur)
		}
		cur, size = &chapter{}, 0
	}
	for _, b := range d.blocks {
		if b.gone || b.text == "" && b.node.Data == "p" && !hasPicture(b.node) {
			continue
		}
		if b.level > 0 && b.level < 3 && b.text != "" {
			only := true // two titles under each other ("Part One", "Chapter 1") begin one page
			for _, x := range cur.blocks {
				only = only && x.level > 0
			}
			if !only || len(cur.blocks) == 0 {
				flush()
			}
			if cur.title == "" {
				cur.title, cur.level = b.text, b.level
			} else {
				cur.title += ": " + b.text
			}
		} else if size > chapterMost {
			flush()
		}
		size += utf8.RuneCountInString(b.text)
		cur.blocks = append(cur.blocks, b)
	}
	flush()
	return
}

func hasPicture(n *html.Node) bool {
	if n.Data == "img" {
		return true
	}
	for c := n.FirstChild; c != nil; c = c.NextSibling {
		if hasPicture(c) {
			return true
		}
	}
	return false
}

type maker struct {
	d     *doc
	pics  map[string]string // the book's name for it -> ours
	kinds [][2]string       // file, media type
	where map[string]string // "part b-id" -> file
	begin map[int]string    // part -> file#place
	z     *zip.Writer
	err   error
}

func esc(s string) string {
	var b bytes.Buffer
	_ = xml.EscapeText(&b, []byte(strings.Map(func(r rune) rune {
		if r < 32 && r != '\n' && r != '\t' || r == 0xfffe || r == 0xffff {
			return -1
		}
		return r
	}, s)))
	return b.String()
}

func (d *doc) write(out string) error {
	f, err := os.Create(out)
	if err != nil {
		return err
	}
	defer f.Close()
	m := &maker{d: d, pics: map[string]string{}, where: map[string]string{}, begin: map[int]string{}, z: zip.NewWriter(f)}
	head := &zip.FileHeader{Name: "mimetype", Method: zip.Store}
	if w, err := m.z.CreateHeader(head); err == nil {
		_, _ = io.WriteString(w, "application/epub+zip")
	}
	m.put("META-INF/container.xml", `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`)
	m.put("book.css", bookCSS)
	chs := d.chapters()
	if len(chs) == 0 {
		return errors.New("nothing was left of it")
	}
	in := map[*block]string{}
	for _, c := range chs {
		for _, b := range c.blocks {
			in[b] = c.file
			for _, id := range nodeIDs(b.node) {
				m.where[fmt.Sprintf("%d %s", b.part, id)] = c.file
			}
		}
	}
	for part, b := range d.starts {
		if file := in[b]; file != "" {
			m.begin[part] = file + "#k" + fmt.Sprint(part)
		}
	}
	lang := d.book.Lang
	if lang == "" {
		lang = "und"
	}
	for _, c := range chs {
		var b strings.Builder
		title := c.title
		if title == "" {
			title = d.title
		}
		fmt.Fprintf(&b, `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="%s" lang="%s"><head><meta charset="UTF-8"/><title>%s</title><link rel="stylesheet" type="text/css" href="book.css"/></head><body>
`, esc(lang), esc(lang), esc(title))
		for _, x := range c.blocks {
			m.block(&b, x)
		}
		b.WriteString("</body></html>\n")
		m.put(c.file, b.String())
	}
	m.contents(chs, lang)
	if m.err == nil {
		m.err = m.z.Close()
	}
	return m.err
}

func (m *maker) put(name, text string) {
	if m.err != nil {
		return
	}
	w, err := m.z.Create(name)
	if err == nil {
		_, err = io.WriteString(w, text)
	}
	m.err = err
}

func (m *maker) block(b *strings.Builder, x *block) {
	for part, s := range m.d.starts { // (few parts begin at one block)
		if s == x {
			fmt.Fprintf(b, `<a id="k%d"></a>`, part)
		}
	}
	if x.level > 0 && x.text != "" {
		fmt.Fprintf(b, "<h%d>", x.level)
		for c := x.node.FirstChild; c != nil; c = c.NextSibling {
			m.node(b, c, x.part)
		}
		fmt.Fprintf(b, "</h%d>\n", x.level)
		return
	}
	if x.node.Data == "img" {
		b.WriteString(`<p class="pic">`)
		m.node(b, x.node, x.part)
		b.WriteString("</p>\n")
		return
	}
	m.node(b, x.node, x.part)
	b.WriteString("\n")
}

var keepTags = map[string]bool{"p": true, "b": true, "i": true, "em": true, "strong": true, "u": true, "s": true, "sub": true, "sup": true, "small": true, "span": true, "a": true, "br": true, "hr": true, "img": true,
	"ul": true, "ol": true, "li": true, "dl": true, "dt": true, "dd": true, "blockquote": true, "pre": true, "code": true, "table": true, "tr": true, "td": true, "th": true, "tbody": true, "thead": true, "caption": true,
	"h1": true, "h2": true, "h3": true, "h4": true, "h5": true, "h6": true}

func (m *maker) node(b *strings.Builder, n *html.Node, part int) {
	if n.Type == html.TextNode {
		b.WriteString(esc(n.Data))
		return
	}
	if n.Type != html.ElementNode {
		return
	}
	kids := func() {
		for c := n.FirstChild; c != nil; c = c.NextSibling {
			m.node(b, c, part)
		}
	}
	if !keepTags[n.Data] {
		kids()
		return
	}
	at := map[string]string{}
	for _, a := range n.Attr {
		at[a.Key] = a.Val
	}
	if n.Data == "img" {
		if f := m.picture(at["data-f"]); f != "" {
			fmt.Fprintf(b, `<img src="%s" alt="%s"/>`, esc(f), esc(at["alt"]))
		}
		return
	}
	b.WriteString("<" + n.Data)
	if c := at["class"]; c != "" {
		b.WriteString(` class="` + esc(c) + `"`)
	}
	if id := at["id"]; id != "" {
		fmt.Fprintf(b, ` id="k%d-%s"`, part, esc(id))
	}
	for _, k := range []string{"colspan", "rowspan", "start"} {
		if v := at[k]; v != "" {
			fmt.Fprintf(b, ` %s="%s"`, k, esc(v))
		}
	}
	if n.Data == "a" {
		if h := m.link(at["data-p"], at["data-i"]); h != "" {
			b.WriteString(` href="` + esc(h) + `"`)
		}
	}
	if n.Data == "br" || n.Data == "hr" {
		b.WriteString("/>")
		return
	}
	b.WriteString(">")
	kids()
	b.WriteString("</" + n.Data + ">")
}

func (m *maker) link(p, id string) string {
	if p == "" {
		return ""
	}
	var part int
	if _, err := fmt.Sscan(p, &part); err != nil {
		return ""
	}
	if id != "" {
		if !strings.HasPrefix(id, "b-") {
			id = "b-" + id
		}
		if f := m.where[fmt.Sprintf("%d %s", part, id)]; f != "" {
			return fmt.Sprintf("%s#k%d-%s", f, part, id)
		}
	}
	return m.begin[part]
}

// picture brings one over: those that a book can't hold (webp, bmp) are turned, and one much larger
// than the screen is made its size.
func (m *maker) picture(name string) string {
	if name == "" {
		return ""
	}
	if f, ok := m.pics[name]; ok {
		return f
	}
	m.pics[name] = ""
	raw, err := bookread.ReadEntry(m.d.box, name, bookread.PicMax)
	if err != nil {
		return ""
	}
	c, kind, err := image.DecodeConfig(bytes.NewReader(raw))
	if err != nil {
		return ""
	}
	if kind != "jpeg" && kind != "png" && kind != "gif" || c.Width > 2*bookread.ShotW || c.Height > 2*bookread.ShotH {
		g, err := decode(raw)
		if err != nil {
			return ""
		}
		g = fit(g, bookread.ShotW, bookread.ShotH)
		if raw, err = bookread.Gray16PNG(g); err != nil {
			return ""
		}
		kind = "png"
	}
	ext := map[string]string{"jpeg": "jpg", "png": "png", "gif": "gif"}[kind]
	f := fmt.Sprintf("pic%04d.%s", len(m.kinds)+1, ext)
	w, err := m.z.CreateHeader(&zip.FileHeader{Name: f, Method: zip.Store})
	if err == nil {
		_, err = w.Write(raw)
	}
	if err != nil {
		m.err = err
		return ""
	}
	m.kinds = append(m.kinds, [2]string{f, "image/" + kind})
	m.pics[name] = f
	return f
}

// A line of the contents.
type line struct {
	level       int
	title, href string
}

// lines is the book's table of contents: its own, line for line, where it has one; what was found
// in the text otherwise. (Until real books were tried, a collection's 216 lines became 26.)
func (m *maker) lines(chs []*chapter) (out []line) {
	d := m.d
	if d.ownContents() {
		for _, t := range d.book.TOC {
			if h := m.link(strconv.Itoa(t.Part), t.ID); h != "" {
				out = append(out, line{t.Level, plain(t.Title), h})
			}
		}
		if len(out)*10 >= len(d.book.TOC)*9 {
			return
		}
		out = nil
	}
	for i, c := range chs {
		switch {
		case c.title != "":
			out = append(out, line{max(0, c.level-1), c.title, c.file})
		case i == 0 && (len(chs) == 1 || len(c.blocks) >= 3):
			out = append(out, line{0, d.title, c.file})
		}
	}
	if len(out) == 0 {
		out = []line{{0, d.title, chs[0].file}}
	}
	return
}

// writeLines writes them in both ways a book may have them, those of a deeper level inside the one before.
func writeLines(l []line, nav, ncx *strings.Builder) {
	n := 0
	var write func(level int)
	write = func(level int) {
		nav.WriteString("<ol>\n")
		for n < len(l) && (l[n].level >= level || level == 0) {
			x := l[n]
			n++
			fmt.Fprintf(nav, `<li><a href="%s">%s</a>`, esc(x.href), esc(x.title))
			fmt.Fprintf(ncx, `<navPoint id="n%d" playOrder="%d"><navLabel><text>%s</text></navLabel><content src="%s"/>`, n, n, esc(x.title), esc(x.href))
			if n < len(l) && l[n].level > x.level && level < 5 {
				write(x.level + 1)
			}
			nav.WriteString("</li>\n")
			ncx.WriteString("</navPoint>\n")
		}
		nav.WriteString("</ol>\n")
	}
	write(0)
}

func (m *maker) contents(chs []*chapter, lang string) {
	d := m.d
	made := time.Now()
	if st, err := d.file.Stat(); err == nil { // (the same book is the same file, whenever it is made)
		made = st.ModTime()
	}
	id := sha256.Sum256([]byte(d.title + "\x00" + d.author + "\x00" + d.name))
	uid := "kindleos-" + hex.EncodeToString(id[:12])
	var man, spine, nav, ncx strings.Builder
	cover := ""
	if b := chs[0].blocks[0]; hasPicture(b.node) && b.text == "" && len(m.kinds) > 0 {
		cover = m.kinds[0][0]
	}
	for i, c := range chs {
		fmt.Fprintf(&man, `<item id="c%d" href="%s" media-type="application/xhtml+xml"/>`+"\n", i, c.file)
		fmt.Fprintf(&spine, `<itemref idref="c%d"/>`+"\n", i)
	}
	for i, k := range m.kinds {
		prop := ""
		if k[0] == cover {
			prop = ` properties="cover-image"`
		}
		fmt.Fprintf(&man, `<item id="p%d" href="%s" media-type="%s"%s/>`+"\n", i, k[0], k[1], prop)
	}
	writeLines(m.lines(chs), &nav, &ncx)
	who, coverMeta := "", ""
	if d.author != "" {
		who = "<dc:creator>" + esc(d.author) + "</dc:creator>"
	}
	if cover != "" {
		coverMeta = `<meta name="cover" content="p0"/>`
	}
	m.put("nav.xhtml", `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><meta charset="UTF-8"/><title>Contents</title></head><body><nav epub:type="toc">
`+nav.String()+`</nav></body></html>`)
	m.put("toc.ncx", `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1"><head><meta name="dtb:uid" content="`+uid+`"/><meta name="dtb:depth" content="3"/><meta name="dtb:totalPageCount" content="0"/><meta name="dtb:maxPageNumber" content="0"/></head><docTitle><text>`+esc(d.title)+`</text></docTitle><navMap>
`+ncx.String()+`</navMap></ncx>`)
	m.put("book.opf", `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="uid">`+uid+`</dc:identifier><dc:title>`+esc(d.title)+`</dc:title>`+who+`<dc:language>`+esc(lang)+`</dc:language><meta property="dcterms:modified">`+made.UTC().Format("2006-01-02T15:04:05Z")+`</meta><meta name="generator" content="kosbridge"/>`+coverMeta+`</metadata><manifest>
<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/><item id="css" href="book.css" media-type="text/css"/>
`+man.String()+`</manifest><spine toc="ncx">
`+spine.String()+`</spine></package>`)
}

// ---------------------------------------------------------------- only its names

var (
	opfTitle = regexp.MustCompile(`(?is)<dc:title\b[^>]*>.*?</dc:title>|<dc:title\b[^>]*/>`)
	opfWho   = regexp.MustCompile(`(?is)<dc:creator\b[^>]*>.*?</dc:creator>|<dc:creator\b[^>]*/>`)
	opfMeta  = regexp.MustCompile(`(?is)<(?:opf:)?metadata\b[^>]*>`)
	opfFile  = regexp.MustCompile(`full-path="([^"]+)"`)
)

// renameEPUB copies the book as it is, with its title and author put into its own record.
func renameEPUB(from, to, title, author string) error {
	r, err := zip.OpenReader(from)
	if err != nil {
		return err
	}
	defer r.Close()
	opf := ""
	for _, f := range r.File {
		if f.Name == "META-INF/container.xml" {
			if rc, err := f.Open(); err == nil {
				b, _ := io.ReadAll(io.LimitReader(rc, 1<<16))
				rc.Close()
				if m := opfFile.FindSubmatch(b); m != nil {
					opf = path.Clean(string(m[1]))
				}
			}
		}
	}
	if opf == "" {
		return errors.New("no record in it")
	}
	out, err := os.Create(to)
	if err != nil {
		return err
	}
	defer out.Close()
	z, done := zip.NewWriter(out), false
	for _, f := range r.File {
		if f.Name != opf {
			if err := z.Copy(f); err != nil {
				return err
			}
			continue
		}
		rc, err := f.Open()
		if err != nil {
			return err
		}
		b, err := io.ReadAll(io.LimitReader(rc, 8<<20))
		rc.Close()
		if err != nil {
			return err
		}
		s := string(b)
		at := opfMeta.FindStringIndex(s)
		if at == nil || !strings.Contains(s, "xmlns:dc=") {
			return errors.New("its record is of another kind")
		}
		add := ""
		one := func(re *regexp.Regexp, tag, v string) {
			if v == "" {
				return
			}
			n := "<dc:" + tag + ">" + esc(v) + "</dc:" + tag + ">"
			if m := re.FindStringIndex(s); m != nil {
				s = s[:m[0]] + n + s[m[1]:]
			} else {
				add += n
			}
		}
		one(opfTitle, "title", title)
		one(opfWho, "creator", author)
		at = opfMeta.FindStringIndex(s)
		s = s[:at[1]] + add + s[at[1]:]
		w, err := z.CreateHeader(&zip.FileHeader{Name: f.Name, Method: zip.Deflate, Modified: f.Modified})
		if err != nil {
			return err
		}
		if _, err := io.WriteString(w, s); err != nil {
			return err
		}
		done = true
	}
	if !done {
		return errors.New("no record in it")
	}
	return z.Close()
}
