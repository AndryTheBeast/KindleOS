package main

// Texts of other programs as books: Markdown, a web page, RTF, Word (.docx),
// FictionBook (.fb2, .fbz, .fb2.zip) and plain text. Each is read once from
// beginning to end and written down as simple HTML in pieces of some 90 KB,
// kept packed (a novel is about half a megabyte so); pictures stay in the file
// and are read when they are shown. What comes out goes through the same
// cleaner as an EPUB (bookclean.go), so nothing in it runs or is fetched.

import (
	"archive/zip"
	"bufio"
	"bytes"
	"compress/flate"
	"encoding/base64"
	"encoding/hex"
	"encoding/xml"
	"errors"
	"fmt"
	"html"
	"io"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"unicode"
	"unicode/utf8"

	xhtml "golang.org/x/net/html"
	"golang.org/x/text/encoding"
	"golang.org/x/text/encoding/charmap"
	"golang.org/x/text/encoding/htmlindex"
	xunicode "golang.org/x/text/encoding/unicode"
)

const (
	textCut  = 60 << 10 // a new piece begins with the next paragraph after this
	textMost = 48 << 20 // the whole text, unpacked
)

var errBookLong = errors.New("this text is too long for KindleOS")

// ---------------------------------------------------------------- the box

type textBox struct {
	list []string
	text map[string][]byte // packed
	size map[string]int
	pics map[string]func() (io.ReadCloser, error)
	dir  string // where a web page's own pictures lie
}

func (z *textBox) List() []string { return z.list }

func (z *textBox) beside(name string) string {
	switch strings.ToLower(path.Ext(name)) {
	case ".png", ".jpg", ".jpeg", ".gif", ".bmp", ".svg", ".webp":
		if z.dir != "" && !strings.Contains(name, "\\") {
			if p, err := safeJoin(z.dir, name); err == nil {
				return p
			}
		}
	}
	return ""
}

func (z *textBox) Size(name string) int64 {
	if n, ok := z.size[name]; ok {
		return int64(n)
	}
	if z.pics[name] != nil {
		return 1
	}
	if p := z.beside(name); p != "" {
		if st, err := os.Stat(p); err == nil && st.Mode().IsRegular() {
			return st.Size()
		}
	}
	return -1
}

func (z *textBox) Open(name string) (io.ReadCloser, error) {
	if b, ok := z.text[name]; ok {
		return flate.NewReader(bytes.NewReader(b)), nil
	}
	if f := z.pics[name]; f != nil {
		return f()
	}
	if p := z.beside(name); p != "" {
		return os.Open(p)
	}
	return nil, os.ErrNotExist
}

// ---------------------------------------------------------------- writing it down

type textPacker struct {
	z     *textBox
	b     bytes.Buffer
	toc   []bookTOC
	total int
	heads int
	file  string // the name of a piece of its own, or ""
	err   error
}

func newTextPacker() *textPacker {
	return &textPacker{z: &textBox{text: map[string][]byte{}, size: map[string]int{}, pics: map[string]func() (io.ReadCloser, error){}}}
}

func (p *textPacker) name() string {
	if p.file != "" {
		return p.file
	}
	return fmt.Sprintf("text/%d.html", len(p.z.list))
}

func (p *textPacker) cut() {
	if p.b.Len() == 0 || p.err != nil {
		return
	}
	name := p.name()
	var out bytes.Buffer
	w, _ := flate.NewWriter(&out, flate.BestSpeed)
	_, _ = w.Write(p.b.Bytes())
	_ = w.Close()
	p.z.list = append(p.z.list, name)
	p.z.text[name], p.z.size[name] = out.Bytes(), p.b.Len()
	p.b.Reset()
	p.file = ""
}

// block writes one whole paragraph (or table, or picture), as HTML.
func (p *textPacker) block(s string) {
	if p.err != nil || s == "" {
		return
	}
	if p.total += len(s); p.total > textMost {
		p.err = errBookLong
		return
	}
	p.b.WriteString(s)
	p.b.WriteByte('\n')
	if p.b.Len() > textCut && p.file == "" {
		p.cut()
	}
}

var anyTag = regexp.MustCompile(`<[^>]*>`)

func plainOf(s string) string {
	return strings.Join(strings.Fields(strings.ReplaceAll(html.UnescapeString(anyTag.ReplaceAllString(s, " ")), "\u00ad", "")), " ")
}

// head writes a heading and puts it in the contents. id "" makes one.
func (p *textPacker) head(level int, s, id string) {
	t := plainOf(s)
	if t == "" {
		return
	}
	level = max(1, min(6, level))
	if level < 3 && p.b.Len() > 0 && p.file == "" {
		p.cut()
	}
	if p.heads++; id == "" {
		id = "h-" + strconv.Itoa(p.heads)
	}
	if level < 5 {
		p.toc = append(p.toc, bookTOC{Title: t, Level: level - 1, href: "/" + p.name() + "#" + id})
	}
	p.block(fmt.Sprintf(`<h%d id="%s">%s</h%d>`, level, html.EscapeString(id), s, level))
}

// done makes the book. Its contents begin at the level of the first heading.
func (p *textPacker) done(title, author, lang string) (*book, bookBox, error) {
	p.cut()
	if p.err != nil {
		return nil, nil, p.err
	}
	bk := newBook()
	bk.Title, bk.Author, bk.Lang = title, author, lang
	if err := bk.lay(p.z, p.z.list); err != nil {
		return nil, nil, err
	}
	low := 9
	for _, t := range p.toc {
		low = min(low, t.Level)
	}
	for i := range p.toc {
		p.toc[i].Level -= low
	}
	if bk.TOC = p.toc; bk.TOC == nil {
		bk.TOC = []bookTOC{}
	}
	bk.place("")
	return bk, p.z, nil
}

func openTextKind(f *bookFile, kind string) (*book, bookBox, error) {
	p := newTextPacker()
	switch kind {
	case kindTXT:
		return openPlain(p, f)
	case kindMD:
		return openMarkdown(p, f)
	case kindHTML:
		return openWebPage(p, f)
	case kindRTF:
		return openRTF(p, f)
	case kindDOCX:
		return openDocx(p, f)
	case kindFB2:
		return openFB2(p, func() (io.ReadCloser, error) { return io.NopCloser(io.NewSectionReader(f, 0, f.size)), nil })
	case kindFBZ:
		zr, err := zip.NewReader(f, f.size)
		if err != nil {
			return nil, nil, errBookBad
		}
		for _, e := range zr.File {
			if strings.HasSuffix(strings.ToLower(e.Name), ".fb2") {
				return openFB2(p, e.Open)
			}
		}
		return nil, nil, errBookBad
	}
	return nil, nil, errBookNew
}

// textMeta: the title and the author a text says itself, from its beginning.
func textMeta(p, kind string) (title, author, series string, no float64) {
	f, err := os.Open(p)
	if err != nil {
		return
	}
	defer f.Close()
	st, err := f.Stat()
	if err != nil {
		return
	}
	head := func(n int) []byte { b := make([]byte, n); m, _ := f.ReadAt(b, 0); return b[:m] }
	switch kind {
	case kindDOCX:
		if z, err := zip.NewReader(f, st.Size()); err == nil {
			title, author = docxMeta(newZipBox(z))
		}
	case kindFB2:
		return fb2Meta(io.LimitReader(f, 1<<20))
	case kindFBZ:
		if z, err := zip.NewReader(f, st.Size()); err == nil {
			for _, e := range z.File {
				if strings.HasSuffix(strings.ToLower(e.Name), ".fb2") {
					if r, err := e.Open(); err == nil {
						defer r.Close()
						return fb2Meta(io.LimitReader(r, 1<<20))
					}
				}
			}
		}
	case kindRTF:
		r := &rtfReader{p: newTextPacker(), r: bufio.NewReader(bytes.NewReader(head(64 << 10)))}
		r.run()
		title, author = r.title, r.author
	case kindHTML:
		title, author = webTitle(head(64 << 10))
	}
	return
}

// ---------------------------------------------------------------- letters

// textEncoding tells how a text's letters are written, from its beginning.
func textEncoding(head []byte, whole bool) encoding.Encoding {
	switch {
	case bytes.HasPrefix(head, []byte("\xef\xbb\xbf")):
		return xunicode.UTF8BOM
	case bytes.HasPrefix(head, []byte("\xff\xfe")):
		return xunicode.UTF16(xunicode.LittleEndian, xunicode.UseBOM)
	case bytes.HasPrefix(head, []byte("\xfe\xff")):
		return xunicode.UTF16(xunicode.BigEndian, xunicode.UseBOM)
	}
	for !whole && len(head) > 0 && !utf8.RuneStart(head[len(head)-1]) { // half a letter at the end
		head = head[:len(head)-1]
	}
	if !whole && len(head) > 0 && head[len(head)-1] >= 0x80 {
		head = head[:len(head)-1]
	}
	if utf8.Valid(head) {
		return encoding.Nop
	}
	return charmap.Windows1252
}

func textLines(f *bookFile) *bufio.Reader {
	head := f.at(0, 256<<10)
	return bufio.NewReaderSize(textEncoding(head, int64(len(head)) == f.size).NewDecoder().Reader(io.NewSectionReader(f, 0, f.size)), 64<<10)
}

// looksText: a picture or a zip that is only named like a text has bytes no
// text has.
func looksText(f *bookFile) bool {
	head := f.at(0, 8<<10)
	if bytes.HasPrefix(head, []byte{0xff, 0xfe}) || bytes.HasPrefix(head, []byte{0xfe, 0xff}) {
		return true // UTF-16: every other byte is a 0
	}
	odd, zeros := 0, [2]int{}
	for i, c := range head {
		if c == 0 {
			zeros[i&1]++
		} else if c < 0x20 && c != '\t' && c != '\n' && c != '\r' && c != '\f' && c != 0x1a && c != 0x1b {
			odd++
		}
	}
	if z := zeros[0] + zeros[1]; z > len(head)/3 && min(zeros[0], zeros[1])*20 < z {
		return true // UTF-16 without its mark
	}
	return (odd+zeros[0]+zeros[1])*100 <= len(head)
}

// textLine is the next line, without its end; a line of megabytes comes in
// pieces.
func textLine(r *bufio.Reader) (string, bool) {
	var b []byte
	for {
		c, err := r.ReadSlice('\n')
		b = append(b, c...)
		if err == bufio.ErrBufferFull && len(b) < 256<<10 {
			continue
		}
		if len(b) == 0 && err != nil && err != bufio.ErrBufferFull {
			return "", false
		}
		s := strings.TrimRight(string(b), "\r\n")
		return strings.ToValidUTF8(strings.ReplaceAll(s, "\x00", ""), "\ufffd"), true
	}
}

// ---------------------------------------------------------------- plain text

var (
	chapterLine = regexp.MustCompile(`(?i)^\s*(chapter|part|book|prologue|epilogue|preface|introduction|foreword|afterword|cap[ií]tulo|parte|livro|pr[oó]logo|ep[ií]logo|pref[aá]cio|introdu[cç][aã]o|kapitel|teil|chapitre|partie|capitolo|parte)\b[^.!?;]{0,60}$`)
	romanLine   = regexp.MustCompile(`^\s*([IVXLC]{1,7}|\d{1,3})\.?\s*$`)
)

func openPlain(p *textPacker, f *bookFile) (*book, bookBox, error) {
	if !looksText(f) {
		return nil, nil, errBookBad
	}
	// are its lines cut at a width (a mail, Project Gutenberg), or is each a paragraph?
	var long, full, lines int
	r := textLines(f)
	for lines < 2000 {
		s, ok := textLine(r)
		if !ok {
			break
		}
		if n := utf8.RuneCountInString(s); n > 0 {
			lines++
			if n > 100 {
				long++
			} else if n > 50 {
				full++
			}
		}
	}
	wrapped := long*20 < lines && full*3 > lines
	var para []string
	blank := 1
	flush := func() {
		if len(para) == 0 {
			return
		}
		one := strings.TrimSpace(para[0])
		if len(para) == 1 && blank > 0 && (chapterLine.MatchString(one) || romanLine.MatchString(one)) {
			p.head(2, html.EscapeString(one), "")
		} else if wrapped {
			w := 0
			for _, s := range para {
				w = max(w, utf8.RuneCountInString(s))
			}
			sep := " "
			if w < 50 && len(para) > 1 { // short lines are meant: a poem, an address
				sep = "<br>"
			}
			var b strings.Builder
			for i, s := range para {
				if i > 0 {
					b.WriteString(sep)
				}
				b.WriteString(html.EscapeString(strings.TrimSpace(s)))
			}
			p.block("<p>" + b.String() + "</p>")
		} else {
			for _, s := range para {
				p.block("<p>" + html.EscapeString(strings.TrimSpace(s)) + "</p>")
			}
		}
		para = para[:0]
	}
	for r = textLines(f); p.err == nil; {
		s, ok := textLine(r)
		if !ok {
			break
		}
		if strings.TrimSpace(s) == "" {
			flush()
			blank++
			continue
		}
		if wrapped && len(para) > 0 && strings.HasPrefix(s, "  ") && !strings.HasPrefix(para[len(para)-1], "  ") { // set in: a new one
			flush()
			blank = 0
		}
		if para = append(para, s); !wrapped || len(para) > 2000 {
			if len(para) > 200 {
				flush()
				blank = 0
			}
		}
	}
	flush()
	return p.done("", "", "")
}

// ---------------------------------------------------------------- Markdown

var (
	mdHead   = regexp.MustCompile(`^ {0,3}(#{1,6})\s+(.*?)\s*#*\s*$`)
	mdRule   = regexp.MustCompile(`^ {0,3}((\*\s*){3,}|(-\s*){3,}|(_\s*){3,})$`)
	mdItem   = regexp.MustCompile(`^(\s*)([-*+]|\d{1,4}[.)])\s+(.*)$`)
	mdFence  = regexp.MustCompile("^ {0,3}(```+|~~~+)")
	mdTable  = regexp.MustCompile(`^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)+\|?\s*$`)
	mdCode   = regexp.MustCompile("`([^`]+)`")
	mdImage  = regexp.MustCompile(`!\[([^\]]*)\]\(\s*&lt;?([^)\s]+?)(?:&gt;)?(?:\s+[^)]*)?\)|!\[([^\]]*)\]\(([^)\s]+)(?:\s+[^)]*)?\)`)
	mdLink   = regexp.MustCompile(`\[([^\]]+)\]\(([^)\s]+)(?:\s+[^)]*)?\)`)
	mdBold   = regexp.MustCompile(`\*\*(\S(?:.*?\S)?)\*\*|\b__(\S(?:.*?\S)?)__\b`)
	mdItal   = regexp.MustCompile(`\*(\S(?:[^*]*?\S)?)\*|\b_(\S(?:[^_]*?\S)?)_\b`)
	mdStrike = regexp.MustCompile(`~~(\S(?:.*?\S)?)~~`)
	mdEsc    = regexp.MustCompile(`\\([\\` + "`" + `*_{}\[\]()#+\-.!|~>])`)
)

// mdInline: what stands inside a line. The letters are escaped first, so that
// no HTML of the file gets through as such.
func mdInline(s string) string {
	var kept []string
	keep := func(h string) string {
		kept = append(kept, h)
		return "\x01" + strconv.Itoa(len(kept)-1) + "\x02"
	}
	s = strings.NewReplacer("\x01", "", "\x02", "").Replace(s)
	s = mdEsc.ReplaceAllStringFunc(s, func(m string) string { return keep(html.EscapeString(m[1:])) })
	s = mdCode.ReplaceAllStringFunc(s, func(m string) string { return keep("<code>" + html.EscapeString(strings.Trim(m, "`")) + "</code>") })
	s = html.EscapeString(s)
	s = mdImage.ReplaceAllStringFunc(s, func(m string) string {
		g := mdImage.FindStringSubmatch(m)
		return keep(`<img src="` + g[2] + g[4] + `" alt="` + g[1] + g[3] + `">`)
	})
	s = mdLink.ReplaceAllStringFunc(s, func(m string) string {
		g := mdLink.FindStringSubmatch(m)
		return keep(`<a href="`+g[2]+`">`) + g[1] + keep("</a>")
	})
	s = mdBold.ReplaceAllString(s, "<b>$1$2</b>")
	s = mdItal.ReplaceAllString(s, "<i>$1$2</i>")
	s = mdStrike.ReplaceAllString(s, "<s>$1</s>")
	for i := len(kept) - 1; i >= 0; i-- {
		s = strings.Replace(s, "\x01"+strconv.Itoa(i)+"\x02", kept[i], 1)
	}
	return s
}

func openMarkdown(p *textPacker, f *bookFile) (*book, bookBox, error) {
	if !looksText(f) {
		return nil, nil, errBookBad
	}
	p.z.dir = filepath.Dir(f.path)
	r := textLines(f)
	title := ""
	var para, code, items []string
	var quote bool
	fence := ""
	text := func() {
		if len(para) == 0 {
			return
		}
		var b strings.Builder
		for i, s := range para {
			if i > 0 {
				b.WriteByte(' ')
			}
			b.WriteString(mdInline(strings.TrimSpace(s)))
			if strings.HasSuffix(s, "  ") || strings.HasSuffix(s, "\\") {
				b.WriteString("<br>")
			}
		}
		h := "<p>" + b.String() + "</p>"
		if quote {
			h = "<blockquote>" + h + "</blockquote>"
		}
		para = para[:0]
		p.block(h)
	}
	list := func() {
		if len(items) == 0 {
			return
		}
		// each with how far it is set in and whether it has a number
		var b strings.Builder
		type lv struct {
			in  int
			tag string
		}
		var open []lv
		for _, it := range items {
			g := mdItem.FindStringSubmatch(it)
			in, tag := len(strings.ReplaceAll(g[1], "\t", "    ")), "ul"
			if g[2][0] >= '0' && g[2][0] <= '9' {
				tag = "ol"
			}
			for len(open) > 0 && in < open[len(open)-1].in {
				b.WriteString("</li></" + open[len(open)-1].tag + ">")
				open = open[:len(open)-1]
			}
			if len(open) == 0 || in > open[len(open)-1].in+1 && len(open) < 8 {
				start := ""
				if tag == "ol" && len(open) == 0 {
					start = ` start="` + strings.TrimRight(g[2], ".)") + `"`
				}
				b.WriteString("<" + tag + start + ">")
				open = append(open, lv{in, tag})
			} else {
				b.WriteString("</li>")
			}
			t := g[3]
			box := ""
			if len(t) > 3 && t[0] == '[' && t[2] == ']' && strings.ContainsRune(" xX", rune(t[1])) { // a task
				if box, t = "☐ ", t[3:]; g[3][1] != ' ' {
					box = "☑ "
				}
			}
			b.WriteString("<li>" + box + mdInline(strings.TrimSpace(t)))
		}
		for i := len(open) - 1; i >= 0; i-- {
			b.WriteString("</li></" + open[i].tag + ">")
		}
		items = items[:0]
		p.block(b.String())
	}
	head := func(n int, s string) {
		if title == "" && n == 1 {
			title = plainOf(mdInline(s))
		}
		p.head(n, mdInline(s), "")
	}
	first := true
	for p.err == nil {
		s, ok := textLine(r)
		if !ok {
			break
		}
		if first && strings.TrimSpace(s) == "---" { // its own notes about itself, before the text
			for n := 0; n < 200; n++ {
				if s, ok = textLine(r); !ok || strings.TrimSpace(s) == "---" {
					break
				}
				if v, is := strings.CutPrefix(s, "title:"); is {
					title = strings.Trim(strings.TrimSpace(v), `"'`)
				}
			}
			first = false
			continue
		}
		first = false
		if fence != "" {
			if strings.HasPrefix(strings.TrimSpace(s), fence) {
				p.block("<pre>" + html.EscapeString(strings.Join(code, "\n")) + "</pre>")
				fence, code = "", nil
			} else if code = append(code, s); len(code) > 3000 {
				p.block("<pre>" + html.EscapeString(strings.Join(code, "\n")) + "</pre>")
				code = nil
			}
			continue
		}
		if m := mdFence.FindStringSubmatch(s); m != nil {
			text()
			list()
			fence = m[1]
			continue
		}
		t := strings.TrimSpace(s)
		switch {
		case t == "":
			text()
			quote = false
			if len(items) > 0 {
				// a list goes on after an empty line
				if b, _ := r.Peek(1); len(b) == 0 || !strings.ContainsRune(" \t-*+0123456789\r\n", rune(b[0])) {
					list()
				}
			}
		case mdHead.MatchString(s):
			text()
			list()
			m := mdHead.FindStringSubmatch(s)
			head(len(m[1]), m[2])
		case len(para) > 0 && !quote && (strings.Trim(t, "=") == "" || strings.Trim(t, "-") == "" && len(t) > 1):
			n := 2
			if t[0] == '=' {
				n = 1
			}
			u := strings.Join(para, " ")
			para = para[:0]
			head(n, u)
		case mdRule.MatchString(s):
			text()
			list()
			p.block("<hr>")
		case mdItem.MatchString(s) && (len(para) == 0 || len(items) > 0):
			text()
			if items = append(items, s); len(items) > 400 {
				list()
			}
		case len(items) > 0 && len(para) == 0:
			items[len(items)-1] += " " + t
		case strings.HasPrefix(t, ">"):
			if !quote {
				text()
				quote = true
			}
			para = append(para, strings.TrimSpace(strings.TrimLeft(t, "> ")))
		case mdTable.MatchString(s) && len(para) == 1 && strings.Contains(para[0], "|"):
			row := func(s, tag string) string {
				var b strings.Builder
				for _, c := range strings.Split(strings.Trim(strings.TrimSpace(s), "|"), "|") {
					b.WriteString("<" + tag + ">" + mdInline(strings.TrimSpace(c)) + "</" + tag + ">")
				}
				return "<tr>" + b.String() + "</tr>"
			}
			var b strings.Builder
			b.WriteString("<table>" + row(para[0], "th"))
			para = para[:0]
			for n := 0; n < 2000; n++ {
				if s, ok = textLine(r); !ok || !strings.Contains(s, "|") {
					break
				}
				b.WriteString(row(s, "td"))
			}
			p.block(b.String() + "</table>")
		default:
			if para = append(para, s); len(para) > 2000 {
				text()
			}
		}
	}
	if fence != "" {
		p.block("<pre>" + html.EscapeString(strings.Join(code, "\n")) + "</pre>")
	}
	text()
	list()
	return p.done(title, "", "")
}

// ---------------------------------------------------------------- a web page

// The page goes on as it is: only its headings get an address when they have
// none, for the contents.
func openWebPage(p *textPacker, f *bookFile) (*book, bookBox, error) {
	if !looksText(f) {
		return nil, nil, errBookBad
	}
	if f.size > bookTextMax {
		return nil, nil, errBookLong
	}
	raw := bookUTF8(f.at(0, int(f.size)))
	title, author := webTitle(raw[:min(len(raw), 64<<10)])
	p.z.dir = filepath.Dir(f.path)
	t := xhtml.NewTokenizer(bytes.NewReader(raw))
	t.SetMaxBuf(1 << 20)
	var in strings.Builder
	level, id, lang := 0, "", ""
	for {
		k := t.Next()
		if k == xhtml.ErrorToken {
			break
		}
		r := string(t.Raw())
		if k == xhtml.StartTagToken || k == xhtml.EndTagToken {
			tok := t.Token()
			if tok.Data == "html" && k == xhtml.StartTagToken {
				for _, a := range tok.Attr {
					if a.Key == "lang" && len(a.Val) < 12 {
						lang = a.Val
					}
				}
			}
			if len(tok.Data) == 2 && tok.Data[0] == 'h' && tok.Data[1] >= '1' && tok.Data[1] <= '4' {
				if k == xhtml.StartTagToken {
					level, id = int(tok.Data[1]-'0'), ""
					in.Reset()
					for _, a := range tok.Attr {
						if a.Key == "id" {
							id = a.Val
						}
					}
					if id == "" {
						p.heads++
						id = "h-" + strconv.Itoa(p.heads)
						r = strings.TrimSuffix(strings.TrimSuffix(r, ">"), "/") + ` id="` + id + `">`
					}
				} else if level > 0 {
					if s := strings.Join(strings.Fields(in.String()), " "); s != "" {
						p.toc = append(p.toc, bookTOC{Title: s, Level: level - 1, href: "/page.html#" + id})
					}
					level = 0
				}
			}
		} else if k == xhtml.TextToken && level > 0 {
			in.WriteString(html.UnescapeString(r) + " ")
		}
		p.b.WriteString(r)
	}
	p.file = "page.html"
	return p.done(title, author, lang)
}

func webTitle(b []byte) (title, author string) {
	t := xhtml.NewTokenizer(bytes.NewReader(bookUTF8(b)))
	for {
		k := t.Next()
		if k == xhtml.ErrorToken {
			return clip(title, 200), clip(author, 100)
		}
		if k != xhtml.StartTagToken && k != xhtml.SelfClosingTagToken {
			continue
		}
		switch tok := t.Token(); tok.Data {
		case "title":
			if title == "" && t.Next() == xhtml.TextToken {
				title = strings.Join(strings.Fields(html.UnescapeString(string(t.Raw()))), " ")
			}
		case "meta":
			name, val := "", ""
			for _, a := range tok.Attr {
				if a.Key == "name" {
					name = strings.ToLower(a.Val)
				} else if a.Key == "content" {
					val = a.Val
				}
			}
			if name == "author" {
				author = strings.Join(strings.Fields(val), " ")
			}
		case "body":
			return clip(title, 200), clip(author, 100)
		}
	}
}

// ---------------------------------------------------------------- RTF

type rtfState struct {
	skip, b, i, u, sup, sub, hidden bool
	uc                              int
	dest                            string
}

type rtfReader struct {
	p             *textPacker
	f             *bookFile
	r             *bufio.Reader
	at            int64
	st            rtfState
	stack         []rtfState
	cp            encoding.Encoding
	out           strings.Builder // the paragraph
	open          string          // the marks that are open in it
	level         int             // of a heading
	style         int
	styles        map[int]int // a style's number: its heading level
	sName         strings.Builder
	sNum, sLevel  int
	title, author string
	eat           int // letters to leave out after \u
	table, cells  strings.Builder
	inTable       bool
	pics          int
	picFrom       int64
	picKind       bool
	words         int
	high          rune
}

func openRTF(p *textPacker, f *bookFile) (*book, bookBox, error) {
	r := &rtfReader{p: p, f: f, r: bufio.NewReaderSize(io.NewSectionReader(f, 0, f.size), 64<<10)}
	r.run()
	r.para()
	r.row(true)
	return p.done(r.title, r.author, "")
}

func (r *rtfReader) next() (byte, bool) {
	c, err := r.r.ReadByte()
	if err != nil {
		return 0, false
	}
	r.at++
	return c, true
}

func (r *rtfReader) run() {
	r.st.uc, r.cp, r.styles = 1, charmap.Windows1252, map[int]int{}
	for r.p.err == nil {
		c, ok := r.next()
		if !ok {
			return
		}
		switch c {
		case '{':
			if len(r.stack) < 5000 {
				r.stack = append(r.stack, r.st)
			}
			r.eat = 0
		case '}':
			if len(r.stack) == 0 {
				return
			}
			r.close()
			r.st, r.stack = r.stack[len(r.stack)-1], r.stack[:len(r.stack)-1]
			r.eat = 0
		case '\\':
			r.command()
		case '\r', '\n':
		default:
			if c < 0x80 {
				r.letter(rune(c))
			} else {
				r.code([]byte{c})
			}
		}
	}
}

// close: a group ends; what it was for, is known now.
func (r *rtfReader) close() {
	outer := r.stack[len(r.stack)-1].dest
	switch r.st.dest {
	case "pict":
		if outer != "pict" && r.picKind && r.f != nil && r.pics < 5000 {
			r.pics++
			from, to, f := r.picFrom, r.at-1, r.f
			name := "img/" + strconv.Itoa(r.pics)
			r.p.z.pics[name] = func() (io.ReadCloser, error) {
				return io.NopCloser(hex.NewDecoder(&hexOnly{r: io.NewSectionReader(f, from, to-from)})), nil
			}
			r.out.WriteString(`<img src="/` + name + `">`)
		}
	case "stylesheet":
		if outer == "stylesheet" {
			n := strings.ToLower(strings.Trim(r.sName.String(), " ;"))
			if v, ok := strings.CutPrefix(n, "heading "); ok && len(v) > 0 && v[0] >= '1' && v[0] <= '6' {
				r.styles[r.sNum] = int(v[0] - '0')
			} else if n == "title" {
				r.styles[r.sNum] = 1
			} else if r.sLevel > 0 {
				r.styles[r.sNum] = r.sLevel
			}
			r.sName.Reset()
			r.sNum, r.sLevel = 0, 0
		}
	}
}

// hexOnly lets only the figures through.
type hexOnly struct{ r io.Reader }

func (h *hexOnly) Read(p []byte) (int, error) {
	for {
		n, err := h.r.Read(p)
		k := 0
		for _, c := range p[:n] {
			if c >= '0' && c <= '9' || c >= 'a' && c <= 'f' || c >= 'A' && c <= 'F' {
				p[k] = c
				k++
			}
		}
		if k > 0 || err != nil {
			return k, err
		}
	}
}

func (r *rtfReader) code(b []byte) {
	if s, err := r.cp.NewDecoder().Bytes(b); err == nil {
		for _, c := range string(s) {
			r.letter(c)
		}
	}
}

func (r *rtfReader) letter(c rune) {
	if r.eat > 0 {
		r.eat--
		return
	}
	if r.st.skip || r.st.hidden {
		return
	}
	switch r.st.dest {
	case "":
		r.marks()
		r.out.WriteString(html.EscapeString(string(c)))
	case "title":
		r.title = clip(r.title+string(c), 200)
	case "author":
		r.author = clip(r.author+string(c), 100)
	case "stylesheet":
		if r.sName.Len() < 100 {
			r.sName.WriteRune(c)
		}
	}
}

// marks opens and closes bold, italic and so on, as the letters need them.
func (r *rtfReader) marks() {
	want := ""
	for _, m := range []struct {
		on bool
		c  string
	}{{r.st.b && r.level == 0, "b"}, {r.st.i, "i"}, {r.st.u, "u"}, {r.st.sup, "+"}, {r.st.sub, "-"}} {
		if m.on {
			want += m.c
		}
	}
	if want == r.open {
		return
	}
	r.unmark()
	for _, c := range want {
		r.out.WriteString("<" + rtfTag(c) + ">")
	}
	r.open = want
}

func rtfTag(c rune) string {
	switch c {
	case '+':
		return "sup"
	case '-':
		return "sub"
	}
	return string(c)
}

func (r *rtfReader) unmark() {
	for i := len(r.open) - 1; i >= 0; i-- {
		r.out.WriteString("</" + rtfTag(rune(r.open[i])) + ">")
	}
	r.open = ""
}

func (r *rtfReader) para() {
	r.unmark()
	s := strings.TrimSpace(r.out.String())
	r.out.Reset()
	if r.inTable {
		if s != "" {
			r.cells.WriteString(s + "<br>")
		}
		return
	}
	r.row(true)
	lv := r.level
	if lv == 0 {
		lv = r.styles[r.style]
	}
	if s == "" {
		return
	}
	if lv > 0 && len(plainOf(s)) < 200 {
		r.p.head(lv, s, "")
	} else {
		r.p.block("<p>" + s + "</p>")
	}
}

// row: a table's row has ended; all: the table too.
func (r *rtfReader) row(all bool) {
	if r.table.Len() > 0 && (all || r.table.Len() > 40<<10) {
		r.p.block("<table>" + r.table.String() + "</table>")
		r.table.Reset()
	}
}

func (r *rtfReader) command() {
	c, ok := r.next()
	if !ok {
		return
	}
	if !(c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z') {
		switch c {
		case '\'':
			a, _ := r.next()
			b, _ := r.next()
			if v, err := strconv.ParseUint(string([]byte{a, b}), 16, 8); err == nil {
				b := []byte{byte(v)}
				if v >= 0x81 && r.wide() { // Chinese, Japanese, Korean: two together
					if n, err := r.r.Peek(4); err == nil && n[0] == '\\' && n[1] == '\'' {
						if w, err := strconv.ParseUint(string(n[2:4]), 16, 8); err == nil {
							b = append(b, byte(w))
							_, _ = r.r.Discard(4)
							r.at += 4
						}
					}
				}
				r.code(b)
			}
		case '~':
			r.letter('\u00a0')
		case '-':
			r.letter('\u00ad')
		case '_':
			r.letter('\u2011')
		case '*':
			r.st.skip = true // unless it is one of those below
		case '\\', '{', '}':
			r.letter(rune(c))
		case '\r', '\n':
			r.word("par", 0, false)
		}
		return
	}
	w := []byte{c}
	for {
		n, err := r.r.Peek(1)
		if err != nil || !(n[0] >= 'a' && n[0] <= 'z' || n[0] >= 'A' && n[0] <= 'Z') || len(w) > 40 {
			break
		}
		c, _ = r.next()
		w = append(w, c)
	}
	num, has, neg := 0, false, false
	if n, err := r.r.Peek(1); err == nil && n[0] == '-' {
		_, _ = r.next()
		neg = true
	}
	for {
		n, err := r.r.Peek(1)
		if err != nil || n[0] < '0' || n[0] > '9' {
			break
		}
		c, _ = r.next()
		has = true
		if num < 1e8 {
			num = num*10 + int(c-'0')
		}
	}
	if neg {
		num = -num
	}
	if n, err := r.r.Peek(1); err == nil && n[0] == ' ' {
		_, _ = r.next()
	}
	r.word(string(w), num, has)
}

func (r *rtfReader) wide() bool {
	switch r.cp {
	case charmap.Windows1250, charmap.Windows1251, charmap.Windows1252, charmap.Windows1253, charmap.Windows1254, charmap.Windows1255, charmap.Windows1256, charmap.Windows1257, charmap.Windows1258:
		return false
	}
	_, one := r.cp.(*charmap.Charmap)
	return !one
}

func (r *rtfReader) word(w string, n int, has bool) {
	on := !has || n != 0
	r.words++
	if r.words%16384 == 0 && r.out.Len() > 1<<20 { // a paragraph without an end
		r.para()
	}
	switch w {
	case "u":
		if r.eat = 0; n < 0 {
			n += 65536
		}
		c := rune(n)
		if c >= 0xD800 && c < 0xDC00 {
			r.high = c
		} else {
			if c >= 0xDC00 && c < 0xE000 {
				c = 0x10000 + (r.high-0xD800)<<10 + (c - 0xDC00)
			}
			if utf8.ValidRune(c) && c >= 32 {
				r.letter(c)
			}
		}
		r.eat = r.st.uc
		return
	case "uc":
		r.st.uc = max(0, min(10, n))
		return
	case "bin":
		if n > 0 {
			k, _ := r.r.Discard(n)
			r.at += int64(k)
		}
		return
	case "ansicpg":
		name := "windows-" + strconv.Itoa(n)
		switch n {
		case 932:
			name = "shift_jis"
		case 936:
			name = "gbk"
		case 949:
			name = "euc-kr"
		case 950:
			name = "big5"
		case 65001:
			name = "utf-8"
		}
		if e, err := htmlindex.Get(name); err == nil {
			r.cp = e
		}
		return
	case "stylesheet":
		r.st.dest, r.st.skip = "stylesheet", false
	case "info", "fonttbl", "colortbl", "header", "headerl", "headerr", "headerf", "footer", "footerl", "footerr", "footerf", "fldinst", "nonshppict", "listtext", "pntext", "comment", "annotation", "atnid", "atnauthor", "bkmkstart", "bkmkend", "xe", "tc", "object", "objdata", "themedata", "datastore":
		r.st.dest, r.st.skip = "none", w != "info"
	case "title", "author":
		if r.st.dest == "none" && !r.st.skip {
			r.st.dest = w
		}
	case "footnote":
		r.st.dest = "" // where it stands, in brackets
		r.letter(' ')
		r.letter('[')
	case "shppict":
		r.st.skip = false
	case "pict":
		r.st.dest, r.picKind, r.st.skip = "pict", false, false
	case "pngblip", "jpegblip":
		r.picKind = true
	}
	if r.st.dest == "pict" {
		r.picFrom = r.at // the figures begin after its last word
		return
	}
	if r.st.dest == "stylesheet" {
		if w == "s" {
			r.sNum = n
		} else if w == "outlinelevel" {
			r.sLevel = n + 1
		}
		return
	}
	if r.st.skip || r.st.dest != "" {
		return
	}
	switch w {
	case "par", "sect", "page":
		r.para()
	case "pard":
		r.level, r.style, r.inTable = 0, 0, false
	case "plain":
		r.st.b, r.st.i, r.st.u, r.st.sup, r.st.sub, r.st.hidden = false, false, false, false, false, false
	case "s":
		r.style = n
	case "outlinelevel":
		if n < 6 {
			r.level = n + 1
		}
	case "b":
		r.st.b = on
	case "i":
		r.st.i = on
	case "ul":
		r.st.u = on
	case "ulnone":
		r.st.u = false
	case "super":
		r.st.sup = on
	case "sub":
		r.st.sub = on
	case "nosupersub":
		r.st.sup, r.st.sub = false, false
	case "v":
		r.st.hidden = on
	case "line":
		r.out.WriteString("<br>")
	case "tab":
		r.letter('\u2003')
	case "emdash":
		r.letter('—')
	case "endash":
		r.letter('–')
	case "lquote":
		r.letter('‘')
	case "rquote":
		r.letter('’')
	case "ldblquote":
		r.letter('“')
	case "rdblquote":
		r.letter('”')
	case "bullet":
		r.letter('•')
	case "intbl":
		r.inTable = true
	case "cell":
		r.inTable = true
		r.unmark()
		r.cells.WriteString(strings.TrimSpace(r.out.String()))
		r.out.Reset()
		r.cells.WriteString("</td><td>")
	case "row":
		r.table.WriteString("<tr><td>" + strings.TrimSuffix(r.cells.String(), "<td>") + "</tr>")
		r.cells.Reset()
		r.out.Reset()
		r.inTable = false
		r.row(false)
	}
}

// ---------------------------------------------------------------- Word (.docx)

func xmlAttr(e xml.StartElement, name string) string {
	for _, a := range e.Attr {
		if a.Name.Local == name {
			return a.Value
		}
	}
	return ""
}

func docxMeta(z bookBox) (title, author string) {
	b, err := readEntry(z, "docProps/core.xml", 1<<20)
	if err != nil {
		return "", ""
	}
	var c struct {
		Title   string `xml:"title"`
		Creator string `xml:"creator"`
	}
	_ = bookXML(b, &c)
	return clip(strings.TrimSpace(c.Title), 200), clip(strings.TrimSpace(c.Creator), 100)
}

type docxLevel struct {
	kind, text string
	start      int
}

type docx struct {
	z      *zipBox
	p      *textPacker
	heads  map[string]int            // a style: its heading level
	rels   map[string]string         // a picture's, a link's
	levels map[string][]docxLevel    // a list's kinds, by its number
	counts map[string]*[9]int        // ... how far it has counted
	notes  map[string]map[string]int // "footnote", "endnote": the notes that were met, in order
}

func openDocx(p *textPacker, f *bookFile) (*book, bookBox, error) {
	zr, err := zip.NewReader(f, f.size)
	if err != nil || len(zr.File) > bookEntries {
		return nil, nil, errBookBad
	}
	d := &docx{z: newZipBox(zr), p: p, heads: map[string]int{}, rels: map[string]string{}, levels: map[string][]docxLevel{}, counts: map[string]*[9]int{}, notes: map[string]map[string]int{}}
	if d.z.Size("word/document.xml") < 0 {
		return nil, nil, errBookBad
	}
	d.styles()
	d.lists()
	if b, err := readEntry(d.z, "word/_rels/document.xml.rels", 4<<20); err == nil {
		var r struct {
			L []struct {
				ID     string `xml:"Id,attr"`
				Target string `xml:"Target,attr"`
				Mode   string `xml:"TargetMode,attr"`
			} `xml:"Relationship"`
		}
		_ = bookXML(b, &r)
		for _, l := range r.L {
			if l.Mode != "External" {
				d.rels[l.ID] = strings.TrimPrefix(path.Join("word", l.Target), "/")
				if strings.HasPrefix(l.Target, "/") {
					d.rels[l.ID] = strings.TrimPrefix(path.Clean(l.Target), "/")
				}
			} else if strings.HasPrefix(l.Target, "http") {
				d.rels[l.ID] = l.Target
			}
		}
	}
	for _, n := range d.z.List() {
		if strings.HasPrefix(n, "word/media/") {
			n := n
			p.z.pics[n] = func() (io.ReadCloser, error) { return d.z.Open(n) }
		}
	}
	if err := d.read("word/document.xml", ""); err != nil {
		return nil, nil, err
	}
	d.ends("footnote")
	d.ends("endnote")
	title, author := docxMeta(d.z)
	return p.done(title, author, "")
}

func (d *docx) decoder(name string) (*xml.Decoder, io.Closer, error) {
	r, err := d.z.Open(name)
	if err != nil {
		return nil, nil, errBookBad
	}
	x := xml.NewDecoder(io.LimitReader(r, 4*textMost))
	x.Strict = false
	return x, r, nil
}

func (d *docx) styles() {
	b, err := readEntry(d.z, "word/styles.xml", 8<<20)
	if err != nil {
		return
	}
	var s struct {
		L []struct {
			ID   string `xml:"styleId,attr"`
			Name struct {
				V string `xml:"val,attr"`
			} `xml:"name"`
			Out struct {
				V string `xml:"val,attr"`
			} `xml:"pPr>outlineLvl"`
		} `xml:"style"`
	}
	_ = bookXML(b, &s)
	for _, l := range s.L {
		n := strings.ToLower(l.Name.V)
		if v, ok := strings.CutPrefix(n, "heading "); ok && len(v) == 1 && v[0] >= '1' && v[0] <= '9' {
			d.heads[l.ID] = int(v[0] - '0')
		} else if n == "title" {
			d.heads[l.ID] = 1
		} else if v, err := strconv.Atoi(l.Out.V); err == nil && v < 9 {
			d.heads[l.ID] = v + 1
		}
	}
}

func (d *docx) lists() {
	b, err := readEntry(d.z, "word/numbering.xml", 8<<20)
	if err != nil {
		return
	}
	type val struct {
		V string `xml:"val,attr"`
	}
	var s struct {
		Abs []struct {
			ID  string `xml:"abstractNumId,attr"`
			Lvl []struct {
				Start val `xml:"start"`
				Fmt   val `xml:"numFmt"`
				Text  val `xml:"lvlText"`
			} `xml:"lvl"`
		} `xml:"abstractNum"`
		Num []struct {
			ID  string `xml:"numId,attr"`
			Abs val    `xml:"abstractNumId"`
		} `xml:"num"`
	}
	_ = bookXML(b, &s)
	abs := map[string][]docxLevel{}
	for _, a := range s.Abs {
		var l []docxLevel
		for i, v := range a.Lvl {
			if i < 9 {
				n, err := strconv.Atoi(v.Start.V)
				if err != nil {
					n = 1
				}
				l = append(l, docxLevel{v.Fmt.V, v.Text.V, n})
			}
		}
		abs[a.ID] = l
	}
	for _, n := range s.Num {
		d.levels[n.ID] = abs[n.Abs.V]
	}
}

// number is what stands before an item of a list.
func (d *docx) number(id string, lv int) string {
	l := d.levels[id]
	if id == "0" || len(l) == 0 {
		return ""
	}
	lv = max(0, min(lv, len(l)-1))
	if l[lv].kind == "bullet" {
		return "• "
	}
	if l[lv].kind == "none" {
		return ""
	}
	c := d.counts[id]
	if c == nil {
		c = &[9]int{}
		d.counts[id] = c
	}
	if c[lv] == 0 {
		c[lv] = l[lv].start
	} else {
		c[lv]++
	}
	for i := lv + 1; i < 9; i++ {
		c[i] = 0
	}
	t := l[lv].text
	for i := 0; i <= lv; i++ {
		n := c[i]
		if n == 0 {
			n = l[i].start
		}
		t = strings.ReplaceAll(t, "%"+strconv.Itoa(i+1), counted(n, l[i].kind))
	}
	return clip(t, 40) + " "
}

func counted(n int, kind string) string {
	switch kind {
	case "lowerLetter", "upperLetter":
		if n < 1 {
			return "0"
		}
		s := strings.Repeat(string(rune('a'+(n-1)%26)), min(5, (n-1)/26+1))
		if kind[0] == 'u' {
			s = strings.ToUpper(s)
		}
		return s
	case "lowerRoman", "upperRoman":
		if n < 1 || n > 3999 {
			return strconv.Itoa(n)
		}
		s := ""
		for _, r := range []struct {
			v int
			s string
		}{{1000, "m"}, {900, "cm"}, {500, "d"}, {400, "cd"}, {100, "c"}, {90, "xc"}, {50, "l"}, {40, "xl"}, {10, "x"}, {9, "ix"}, {5, "v"}, {4, "iv"}, {1, "i"}} {
			for n >= r.v {
				s += r.s
				n -= r.v
			}
		}
		if kind[0] == 'u' {
			s = strings.ToUpper(s)
		}
		return s
	}
	return strconv.Itoa(n)
}

type docxPara struct {
	b      strings.Builder
	head   int
	num    string
	lv     int
	align  string
	marks  string // open in it
	bold   bool
	italic bool
	under  bool
	strike bool
	place  string
	hidden bool
}

func (q *docxPara) mark() {
	want := ""
	for _, m := range []struct {
		on bool
		c  string
	}{{q.bold && q.head == 0, "b"}, {q.italic, "i"}, {q.under, "u"}, {q.strike, "s"}, {q.place == "superscript", "+"}, {q.place == "subscript", "-"}} {
		if m.on {
			want += m.c
		}
	}
	if want == q.marks {
		return
	}
	q.unmark()
	for _, c := range want {
		q.b.WriteString("<" + rtfTag(c) + ">")
	}
	q.marks = want
}
func (q *docxPara) unmark() {
	for i := len(q.marks) - 1; i >= 0; i-- {
		q.b.WriteString("</" + rtfTag(rune(q.marks[i])) + ">")
	}
	q.marks = ""
}

func isOn(e xml.StartElement) bool {
	v := xmlAttr(e, "val")
	return v != "0" && v != "false" && v != "none"
}

// read goes through one of the document's texts. only: a note's id, when it is
// a file of notes; its paragraphs then come out as that note.
func (d *docx) read(name, notes string) error {
	x, c, err := d.decoder(name)
	if err != nil {
		return err
	}
	defer c.Close()
	var paras []*docxPara // (a text box's stands inside another)
	var cur *docxPara
	var table strings.Builder
	depth := 0 // tables in tables
	var cell strings.Builder
	noteID, link := "", 0
	field, code := 0, false // a field's own words aren't text
	put := func(h string) {
		if depth > 0 {
			if cell.Len() < 1<<20 {
				cell.WriteString(h)
			}
			return
		}
		d.p.block(h)
	}
	for d.p.err == nil {
		t, err := x.Token()
		if err != nil {
			if err == io.EOF || d.p.total > 0 { // a file cut short: what there is
				break
			}
			return errBookBad
		}
		switch e := t.(type) {
		case xml.StartElement:
			switch e.Name.Local {
			case "del", "moveFrom", "Fallback", "sectPr", "pPrChange", "rPrChange", "tblPr", "tblGrid", "trPr":
				_ = x.Skip()
			case "footnote", "endnote":
				if noteID = xmlAttr(e, "id"); notes != "" {
					if d.notes[notes][noteID] == 0 { // nobody pointed at it
						noteID = ""
						_ = x.Skip()
					}
				}
			case "p":
				if cur != nil {
					paras = append(paras, cur)
				}
				if len(paras) > 50 {
					return errBookBad
				}
				cur = &docxPara{}
			case "tbl":
				if depth++; depth == 1 {
					table.Reset()
				}
			case "tr":
				if depth == 1 {
					table.WriteString("<tr>")
				}
			case "tc":
				if depth == 1 {
					cell.Reset()
				}
			case "hyperlink":
				if cur != nil && link == 0 {
					if h := d.rels[xmlAttr(e, "id")]; strings.HasPrefix(h, "http") {
						cur.unmark()
						cur.b.WriteString(`<a href="` + html.EscapeString(h) + `">`)
						link = 1
					}
				}
			}
			if cur == nil {
				continue
			}
			switch e.Name.Local {
			case "pStyle":
				if h := d.heads[xmlAttr(e, "val")]; h > 0 {
					cur.head = h
				}
			case "outlineLvl":
				if n, err := strconv.Atoi(xmlAttr(e, "val")); err == nil && n < 9 {
					cur.head = n + 1
				}
			case "ilvl":
				cur.lv, _ = strconv.Atoi(xmlAttr(e, "val"))
			case "numId":
				cur.num = xmlAttr(e, "val")
			case "jc":
				cur.align = xmlAttr(e, "val")
			case "r":
				cur.bold, cur.italic, cur.under, cur.strike, cur.place, cur.hidden = false, false, false, false, "", false
			case "b":
				cur.bold = isOn(e)
			case "i":
				cur.italic = isOn(e)
			case "u":
				cur.under = isOn(e)
			case "strike":
				cur.strike = isOn(e)
			case "vanish":
				cur.hidden = isOn(e)
			case "vertAlign":
				cur.place = xmlAttr(e, "val")
			case "fldChar":
				switch xmlAttr(e, "fldCharType") {
				case "begin":
					field++
					code = true
				case "separate":
					code = false
				case "end":
					field = max(0, field-1)
					code = false
				}
			case "t":
				var s string
				if x.DecodeElement(&s, &e) == nil && !cur.hidden && !code {
					cur.mark()
					cur.b.WriteString(html.EscapeString(s))
				}
			case "tab":
				if !code && cur.b.Len() > 0 {
					cur.b.WriteString("\u2003")
				}
			case "br", "cr":
				if typ := xmlAttr(e, "type"); typ == "" || typ == "textWrapping" {
					cur.b.WriteString("<br>")
				}
			case "noBreakHyphen":
				cur.b.WriteString("\u2011")
			case "softHyphen":
				cur.b.WriteString("\u00ad")
			case "sym":
				if v, err := strconv.ParseUint(xmlAttr(e, "char"), 16, 32); err == nil && v < 0xE000 && v > 31 {
					cur.b.WriteString(html.EscapeString(string(rune(v))))
				} else {
					cur.b.WriteString("•")
				}
			case "blip", "imagedata":
				id := xmlAttr(e, "embed")
				if id == "" {
					id = xmlAttr(e, "id")
				}
				if n := d.rels[id]; n != "" && !strings.HasPrefix(n, "http") {
					cur.unmark()
					cur.b.WriteString(`<img src="/` + html.EscapeString(n) + `">`)
				}
			case "footnoteReference", "endnoteReference":
				k := strings.TrimSuffix(e.Name.Local, "Reference")
				id := xmlAttr(e, "id")
				if d.notes[k] == nil {
					d.notes[k] = map[string]int{}
				}
				if d.notes[k][id] == 0 {
					d.notes[k][id] = len(d.notes[k]) + 1
				}
				n := d.notes[k][id]
				cur.unmark()
				fmt.Fprintf(&cur.b, `<a href="/%ss.html#n%d"><sup>%s</sup></a>`, k, n, noteMark(k, n))
			}
		case xml.EndElement:
			switch e.Name.Local {
			case "hyperlink":
				if link > 0 && cur != nil {
					cur.unmark()
					cur.b.WriteString("</a>")
				}
				link = 0
			case "p":
				if cur == nil {
					continue
				}
				cur.unmark()
				if link > 0 {
					cur.b.WriteString("</a>")
					link = 0
				}
				h := strings.TrimSpace(cur.b.String())
				q := cur
				if cur = nil; len(paras) > 0 {
					cur, paras = paras[len(paras)-1], paras[:len(paras)-1]
				}
				n := ""
				if q.num != "" {
					n = html.EscapeString(d.number(q.num, q.lv))
				}
				switch {
				case h == "":
				case notes != "":
					put(fmt.Sprintf(`<p id="n%d">%s</p>`, d.notes[notes][noteID], h))
				case q.head > 0 && depth == 0 && len(plainOf(h)) < 300:
					d.p.head(q.head, n+h, "")
				default:
					al := ""
					if q.align == "center" || q.align == "right" {
						al = ` style="text-align:` + q.align + `"`
					}
					if n != "" {
						al = fmt.Sprintf(` style="text-indent:0;margin-left:%dem"`, min(q.lv+1, 6))
					}
					put("<p" + al + ">" + n + h + "</p>")
				}
			case "tc":
				if depth == 1 {
					s := cell.String()
					if strings.Count(s, "<p") == 1 { // one paragraph: only its words
						s = strings.TrimSuffix(s[strings.IndexByte(s, '>')+1:], "</p>")
					}
					table.WriteString("<td>" + s + "</td>")
				}
			case "tr":
				if depth == 1 {
					if table.WriteString("</tr>"); table.Len() > 40<<10 {
						s := table.String()
						table.Reset()
						d.p.block("<table>" + s + "</table>")
					}
				}
			case "tbl":
				if depth = max(0, depth-1); depth == 0 && table.Len() > 0 {
					d.p.block("<table>" + table.String() + "</table>")
					table.Reset()
				}
			}
		}
	}
	return d.p.err
}

func noteMark(k string, n int) string {
	if k == "endnote" {
		return counted(n, "lowerRoman")
	}
	return strconv.Itoa(n)
}

// ends writes the notes behind the text, those that somebody points at.
func (d *docx) ends(k string) {
	if len(d.notes[k]) == 0 || d.z.Size("word/"+k+"s.xml") < 0 {
		return
	}
	d.p.cut()
	d.p.file = k + "s.html"
	_ = d.read("word/"+k+"s.xml", k)
	d.p.cut()
}

// ---------------------------------------------------------------- FictionBook

type fb2Name struct {
	First  string `xml:"first-name"`
	Middle string `xml:"middle-name"`
	Last   string `xml:"last-name"`
	Nick   string `xml:"nickname"`
}

type fb2Info struct {
	Title  string    `xml:"title-info>book-title"`
	Author []fb2Name `xml:"title-info>author"`
	Lang   string    `xml:"title-info>lang"`
	Series []struct {
		Name string `xml:"name,attr"`
		No   string `xml:"number,attr"`
	} `xml:"title-info>sequence"`
	Cover []struct {
		Attr []xml.Attr `xml:",any,attr"`
	} `xml:"title-info>coverpage>image"`
}

func (i *fb2Info) names() (string, string) {
	var who []string
	for _, a := range i.Author {
		s := strings.Join(strings.Fields(a.First+" "+a.Middle+" "+a.Last), " ")
		if s == "" {
			s = strings.TrimSpace(a.Nick)
		}
		if s != "" && len(who) < 4 {
			who = append(who, s)
		}
	}
	return clip(strings.Join(strings.Fields(i.Title), " "), 200), clip(strings.Join(who, ", "), 200)
}

func fb2Decoder(r io.Reader) *xml.Decoder {
	x := xml.NewDecoder(r)
	x.Strict = false
	x.Entity = xml.HTMLEntity
	x.CharsetReader = func(name string, in io.Reader) (io.Reader, error) {
		e, err := htmlindex.Get(name)
		if err != nil {
			e = charmap.Windows1252
		}
		return e.NewDecoder().Reader(in), nil
	}
	return x
}

func fb2Meta(r io.Reader) (title, author, series string, no float64) {
	x := fb2Decoder(r)
	for {
		t, err := x.Token()
		if err != nil {
			return
		}
		if e, ok := t.(xml.StartElement); ok {
			switch e.Name.Local {
			case "description":
				var i fb2Info
				_ = x.DecodeElement(&i, &e)
				title, author = i.names()
				if len(i.Series) > 0 {
					if series = clip(strings.Join(strings.Fields(i.Series[0].Name), " "), 150); series != "" {
						no = seriesNo(i.Series[0].No)
					}
				}
				return
			case "body":
				return
			}
		}
	}
}

func openFB2(p *textPacker, open func() (io.ReadCloser, error)) (*book, bookBox, error) {
	r, err := open()
	if err != nil {
		return nil, nil, errBookBad
	}
	head := make([]byte, 4)
	n, _ := io.ReadFull(r, head)
	var in io.Reader = io.MultiReader(bytes.NewReader(head[:n]), r)
	wide := n > 1 && (head[0] == 0xff && head[1] == 0xfe || head[0] == 0xfe && head[1] == 0xff)
	x := fb2Decoder(in)
	if wide {
		x = fb2Decoder(xunicode.UTF16(xunicode.LittleEndian, xunicode.UseBOM).NewDecoder().Reader(in))
		x.CharsetReader = func(_ string, in io.Reader) (io.Reader, error) { return in, nil }
	}
	var info fb2Info
	deep, bodies, notes := 0, 0, false
	var b strings.Builder
	any := false
	var tags []string
	ids := map[string]string{} // an id: the file it stands in
	var heading, inTitle, inPara bool
	var lastID string
	href := func(e xml.StartElement) string { return xmlAttr(e, "href") }
	id := func(e xml.StartElement) string {
		if s := xmlAttr(e, "id"); s != "" && len(s) < 200 {
			ids[s] = p.name()
			return ` id="` + html.EscapeString(s) + `"`
		}
		return ""
	}
	flush := func(tag string) {
		s := strings.TrimSpace(b.String())
		b.Reset()
		if s != "" {
			p.block(tag + s)
		}
	}
	for p.err == nil {
		t, err := x.Token()
		if err != nil {
			if !any {
				r.Close()
				return nil, nil, errBookBad
			}
			break
		}
		switch e := t.(type) {
		case xml.StartElement:
			switch n := e.Name.Local; n {
			case "description":
				if x.DecodeElement(&info, &e) == nil && len(info.Cover) > 0 {
					for _, a := range info.Cover[0].Attr {
						if a.Name.Local == "href" && strings.HasPrefix(a.Value, "#") {
							p.block(`<p align="center"><img src="/img/` + html.EscapeString(a.Value[1:]) + `"></p>`)
						}
					}
				}
			case "binary", "stylesheet":
				if x.Skip() != nil {
					break
				}
			case "body":
				bodies++
				deep, any = 0, true
				nm := strings.ToLower(xmlAttr(e, "name"))
				if notes = nm == "notes" || nm == "comments"; notes || bodies > 1 {
					p.cut()
				}
			case "section":
				deep++
				if s := id(e); s != "" {
					if deep == 1 && !notes && p.b.Len() > 0 {
						p.cut()
						s = id(e)
					}
					lastID = s
				}
			case "title":
				inTitle, heading = true, true
				b.Reset()
			case "p", "v", "subtitle", "text-author", "date":
				if inPara = true; inTitle {
					if b.Len() > 0 {
						b.WriteString("<br>")
					}
				} else {
					s := id(e)
					if s == "" {
						s = lastID
					}
					lastID = ""
					switch n {
					case "subtitle":
						s += ` style="text-align:center;font-weight:bold"`
					case "v":
						s += ` style="text-indent:0;margin-left:2em"`
					case "text-author", "date":
						s += ` style="text-align:right"`
					}
					b.WriteString("<p" + s + ">")
				}
				tags = tags[:0]
			case "empty-line":
				if !inPara {
					p.block("<p>&nbsp;</p>")
				}
			case "strong", "emphasis", "strikethrough", "sub", "sup", "code":
				tag := map[string]string{"strong": "b", "emphasis": "i", "strikethrough": "s"}[n]
				if tag == "" {
					tag = n
				}
				if inPara {
					b.WriteString("<" + tag + ">")
					tags = append(tags, tag)
				}
			case "a":
				if inPara {
					h := href(e)
					if strings.HasPrefix(h, "#") {
						h = "\x01" + h[1:] + "\x02"
					}
					b.WriteString(`<a href="` + html.EscapeString(h) + `">`)
					tags = append(tags, "a")
				}
			case "image":
				if h := href(e); strings.HasPrefix(h, "#") {
					s := `<img src="/img/` + html.EscapeString(h[1:]) + `">`
					if inPara {
						b.WriteString(s)
					} else if !inTitle {
						p.block(`<p align="center">` + s + "</p>")
					}
				}
			case "cite", "epigraph":
				p.block("<div style=\"margin-left:2em\"></div>")
			case "tr":
				b.WriteString("<tr>")
			case "td", "th":
				b.WriteString("<" + n + ">")
				inPara = true
			case "table":
				b.Reset()
				b.WriteString("<table>")
			}
		case xml.EndElement:
			switch n := e.Name.Local; n {
			case "section":
				deep = max(0, deep-1)
			case "title":
				s := strings.TrimSpace(b.String())
				b.Reset()
				inTitle, heading = false, false
				lv := max(1, deep)
				if deep == 0 && bodies > 1 && !notes {
					lv = 1
				}
				if notes && deep > 0 { // the note's number
					p.block("<p" + lastID + "><b>" + strings.ReplaceAll(s, "<br>", " ") + "</b></p>")
				} else {
					at := ""
					if lastID != "" {
						p.block("<a" + lastID + "></a>")
					}
					p.head(lv, s, at)
				}
				lastID = ""
			case "p", "v", "subtitle", "text-author", "date":
				for i := len(tags) - 1; i >= 0; i-- {
					b.WriteString("</" + tags[i] + ">")
				}
				if tags, inPara = tags[:0], false; !inTitle {
					b.WriteString("</p>")
					flush("")
				}
			case "strong", "emphasis", "strikethrough", "sub", "sup", "code", "a":
				if inPara && len(tags) > 0 {
					b.WriteString("</" + tags[len(tags)-1] + ">")
					tags = tags[:len(tags)-1]
				}
			case "tr":
				b.WriteString("</tr>")
			case "td", "th":
				b.WriteString("</" + n + ">")
				inPara = false
			case "table":
				b.WriteString("</table>")
				flush("")
			}
		case xml.CharData:
			if inPara || heading {
				if s := string(e); inPara || strings.TrimSpace(s) != "" {
					b.WriteString(html.EscapeString(s))
				}
			}
		}
	}
	r.Close()
	p.cut()
	if p.err != nil {
		return nil, nil, p.err
	}
	p.links(ids)
	if !wide {
		p.binaries(open)
	}
	title, author := info.names()
	return p.done(title, author, clip(strings.TrimSpace(info.Lang), 12))
}

var fb2Link = regexp.MustCompile("\x01([^\x02]*)\x02|&#x1;([^&]*)&#x2;")

// links gives a link to a place in the book the name of the file it is in,
// which is known only at the end.
func (p *textPacker) links(ids map[string]string) {
	for _, n := range p.z.list {
		b, err := readEntry(p.z, n, bookTextMax)
		if err != nil || bytes.IndexByte(b, 1) < 0 {
			continue
		}
		b = fb2Link.ReplaceAllFunc(b, func(m []byte) []byte {
			id := string(m[1 : len(m)-1])
			if f := ids[html.UnescapeString(id)]; f != "" {
				return []byte("/" + f + "#" + id)
			}
			return []byte("#" + id)
		})
		var out bytes.Buffer
		w, _ := flate.NewWriter(&out, flate.BestSpeed)
		_, _ = w.Write(b)
		_ = w.Close()
		p.z.text[n], p.z.size[n] = out.Bytes(), len(b)
	}
}

// binaries finds where in the file its pictures are written, without reading
// them: <binary id="a.jpg" …>base64</binary>.
func (p *textPacker) binaries(open func() (io.ReadCloser, error)) {
	r, err := open()
	if err != nil {
		return
	}
	defer r.Close()
	in := bufio.NewReaderSize(r, 64<<10)
	at := int64(0)
	idIn := regexp.MustCompile(`\bid\s*=\s*["']([^"'<>]{1,200})["']`)
	for n := 0; n < 5000; {
		s, err := in.ReadSlice('<')
		at += int64(len(s))
		if err == bufio.ErrBufferFull {
			continue
		}
		if err != nil {
			return
		}
		if h, _ := in.Peek(7); string(h) != "binary " {
			continue
		}
		tag, err := in.ReadSlice('>')
		at += int64(len(tag))
		if err != nil {
			continue
		}
		if m := idIn.FindSubmatch(tag); m != nil {
			from := at
			n++
			p.z.pics["img/"+html.UnescapeString(string(m[1]))] = func() (io.ReadCloser, error) {
				r, err := open()
				if err != nil {
					return nil, err
				}
				if _, err := io.CopyN(io.Discard, r, from); err != nil {
					r.Close()
					return nil, err
				}
				return struct {
					io.Reader
					io.Closer
				}{base64.NewDecoder(base64.StdEncoding, &base64Only{r: bufio.NewReader(r)}), r}, nil
			}
		}
	}
}

// base64Only ends at the next "<" and leaves out what isn't base64.
type base64Only struct {
	r   *bufio.Reader
	end bool
}

func (b *base64Only) Read(p []byte) (int, error) {
	n := 0
	for n < len(p) && !b.end {
		c, err := b.r.ReadByte()
		if err != nil || c == '<' {
			b.end = true
			break
		}
		if c == '+' || c == '/' || c == '=' || c >= '0' && c <= '9' || unicode.IsLetter(rune(c)) && c < 0x80 {
			p[n] = c
			n++
		}
	}
	if n == 0 && b.end {
		return 0, io.EOF
	}
	return n, nil
}
