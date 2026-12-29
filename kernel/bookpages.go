package main

// Books whose pages are pictures: a PDF (drawn by package pdf) and a comic
// (a zip or RAR of pictures). Each page is one part of the book. Its HTML is
// only
//
//	<div class="pg" data-n="11" data-w="612" data-h="792" data-ink="0.1 0.08 0.9 0.93">
//	  <div class="tx"><span class="tw" data-piece data-b="72.0 81.5 101.2 10.0">some of its words </span>…</div>
//	</div>
//
// and reader.js puts the pictures in, cut to the screen:
//
//	GET /api/book/page?path=&n=&k=&x=&y=&w=&h=[&dark=1][&turn=1]
//
// the piece x, y, w, h of page n when the page is k dots wide. The words lie
// over the picture unseen (data-b: from the left, how wide, their line's top,
// the letters' size, in points), so that they can be held, marked and found as
// in any other book.
//
//	GET /api/book?path=&as=text
//
// is the same PDF as running text, for the reader's own type and size: lines
// joined to paragraphs, a page's own head and foot left out.

import (
	"bytes"
	"errors"
	"fmt"
	"html"
	"image"
	"image/png"
	"io"
	"math"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/AndryTheBeast/KindleOS/kernel/pdf"
)

// pageBox is a book of pages.
type pageBox interface {
	bookBox
	pages() int
	html(n int) string // the page
	text(n int) string // only its words: the same letters, sooner
	draw(n, k, x, y, w, h int) (*image.Gray, error)
	missed() string // what the pieces drawn since couldn't show: "jbig2 1"
	rest()          // lets go of what can be read again
}

const (
	pageDots  = 5 << 20 // one piece of a page, at most
	pageWide  = 5000    // the page itself, in dots
	pageBytes = 2500    // what a page counts for, for "43%"
)

var errBookPassword = errors.New("this PDF asks for a password, which KindleOS can't give it")

// ---------------------------------------------------------------- PDF

type pdfBox struct {
	d     *pdf.Doc
	kept  []keptPage // the pages drawn last, whole
	list  []string
	made  map[int]string
	usual [2]pdf.Box // left pages, right pages: where their printing usually ends
	known bool
	scan  bool // a book of photographs
	wide  int  // how wide the page asked for last was, in dots
	more  int  // pages that needed more than is usual...
	seen  int  // ... of how many
}

type keptPage struct { // a whole page, or a band of a large one from y on
	n, k, y int
	g       *image.Gray
	pics    []image.Rectangle
}

const (
	keptDots  = 18 << 20
	wholeDots = 6 << 20 // a page of more is drawn in bands: twice as large, all of it took the Kindle 6 s
)

func openPDF(f *bookFile) (*book, bookBox, error) {
	d, err := pdf.Open(f, f.size, standInFont)
	if errors.Is(err, pdf.ErrPassword) {
		return nil, nil, errBookPassword
	}
	if err != nil {
		return nil, nil, errBookBad
	}
	z := &pdfBox{d: d, made: map[int]string{}}
	bk := newBook()
	n := len(d.Pages())
	bk.Pages = n
	for i := 0; i < n; i++ {
		z.list = append(z.list, pageName(i))
		bk.names = append(bk.names, pageName(i))
		bk.first[pageName(i)] = i
		bk.parts = append(bk.parts, bookPart{i, 0})
		bk.Parts = append(bk.Parts, pageBytes)
	}
	bk.TOC = pdfTOC(d, func(it pdf.Item) (int, string) { return it.Page, "" })
	// can it be read as text? A few pages in the middle say so
	letters, looked, scans := 0, 0, 0
	var some [2][]pdf.Box
	for k, i := range spread(n, 6) {
		if i%2 != k%2 && i+1 < n {
			i++
		}
		t := d.Pages()[i].Text()
		if t.Scan {
			scans++
		}
		if b, ok := textEnds(t); ok {
			some[i%2] = append(some[i%2], b)
		}
		for _, l := range t.Lines {
			letters += len(l.Text)
		}
		looked++
	}
	bk.Text = letters > 150*looked
	if z.scan = scans*2 > looked; !z.scan {
		z.settle(some)
	}
	bk.Lang = d.Lang()
	return bk, z, nil
}

func pageName(n int) string { return "page/" + strconv.Itoa(n) + ".html" }

// spread is some of n pages, from the inside of the book.
func spread(n, some int) (out []int) {
	for k := 1; k <= some; k++ {
		i := n * k / (some + 1)
		if len(out) == 0 || out[len(out)-1] != i {
			out = append(out, i)
		}
	}
	return out
}

func pdfTOC(d *pdf.Doc, where func(pdf.Item) (int, string)) []bookTOC {
	out := []bookTOC{}
	for _, it := range d.Outline() {
		if it.Page < 0 {
			continue
		}
		p, id := where(it)
		out = append(out, bookTOC{Title: clip(it.Title, 200), Level: it.Level, Part: p, ID: id})
	}
	// (the reader goes through them in the book's order)
	sort.SliceStable(out, func(i, j int) bool { return out[i].Part < out[j].Part })
	return out
}

func (z *pdfBox) List() []string { return z.list }
func (z *pdfBox) Size(name string) int64 {
	if z.at(name) < 0 {
		return -1
	}
	return pageBytes
}
func (z *pdfBox) at(name string) int { return pageAt(name, len(z.list)) }

func pageAt(name string, n int) int {
	s, ok := strings.CutPrefix(name, "page/")
	i, err := strconv.Atoi(strings.TrimSuffix(s, ".html"))
	if !ok || err != nil || i < 0 || i >= n {
		return -1
	}
	return i
}

func (z *pdfBox) Open(name string) (io.ReadCloser, error) {
	n := z.at(name)
	if n < 0 {
		return nil, os.ErrNotExist
	}
	return io.NopCloser(strings.NewReader(z.html(n))), nil
}
func (z *pdfBox) pages() int { return len(z.list) }
func (z *pdfBox) missed() string {
	var out []string
	for k, n := range z.d.Missed() {
		out = append(out, k+" "+strconv.Itoa(n))
	}
	sort.Strings(out)
	return strings.Join(out, ", ")
}
func (z *pdfBox) rest() { z.d.Rest(); z.made, z.kept = map[int]string{}, nil }

// textEnds is where the lines of a page of text end.
func textEnds(s *pdf.Sheet) (b pdf.Box, ok bool) {
	b = pdf.Box{X0: 1, Y0: 1}
	for _, l := range s.Lines {
		b.X0, b.X1 = math.Min(b.X0, l.X0/s.W), math.Max(b.X1, l.X1/s.W)
		b.Y0, b.Y1 = math.Min(b.Y0, l.Y0/s.H), math.Max(b.Y1, l.Y1/s.H)
	}
	return b, len(s.Lines) > 5 && b.X0 >= 0 && b.Y0 >= 0 && b.X1 <= 1 && b.Y1 <= 1
}

func around(a, b pdf.Box) pdf.Box {
	return pdf.Box{X0: math.Min(a.X0, b.X0), Y0: math.Min(a.Y0, b.Y0), X1: math.Max(a.X1, b.X1), Y1: math.Max(a.Y1, b.Y1)}
}

// settle makes one inside of a few pages': all the book's pages are cut to it,
// so that the letters don't change their size from page to page. Left and right
// ones stand differently on the paper, but both are made as large.
func (z *pdfBox) settle(some [2][]pdf.Box) {
	alone(some[0], some[1])
	for side, l := range some {
		if len(l) == 0 {
			l = some[1-side]
		}
		if len(l) == 0 {
			return
		}
		z.usual[side] = l[0]
		for _, b := range l[1:] {
			z.usual[side] = around(z.usual[side], b)
		}
	}
	z.known, z.seen, z.more = true, 2, 0
	z.even()
}

// alone draws in the one page of a few that sticks out where the others all end
// alike: a drawing over the frame of one slide pushed every page off its middle.
func alone(l ...[]pdf.Box) {
	var all []*pdf.Box
	for _, s := range l {
		for i := range s {
			all = append(all, &s[i])
		}
	}
	if len(all) < 4 {
		return
	}
	for _, e := range []struct {
		edge func(*pdf.Box) *float64
		out  float64
	}{
		{func(b *pdf.Box) *float64 { return &b.X0 }, -1}, {func(b *pdf.Box) *float64 { return &b.Y0 }, -1},
		{func(b *pdf.Box) *float64 { return &b.X1 }, 1}, {func(b *pdf.Box) *float64 { return &b.Y1 }, 1},
	} {
		sort.Slice(all, func(i, j int) bool { return *e.edge(all[i])*e.out > *e.edge(all[j])*e.out }) // the furthest first
		far, next, last := e.edge(all[0]), *e.edge(all[1]), *e.edge(all[len(all)-1])
		if math.Abs(*far-next) > inkSame && math.Abs(next-last) <= inkSame {
			*far = next
		}
	}
}

const inkSame = 0.012 // of the page: the same edge

func (z *pdfBox) even() {
	w := math.Max(z.usual[0].X1-z.usual[0].X0, z.usual[1].X1-z.usual[1].X0)
	h := math.Max(z.usual[0].Y1-z.usual[0].Y0, z.usual[1].Y1-z.usual[1].Y0)
	grow := func(a, b *float64, to float64) {
		d := (to - (*b - *a)) / 2
		*a, *b = *a-d, *b+d
		if *a < 0 {
			*a, *b = 0, *b-*a
		} else if *b > 1 {
			*a, *b = *a-(*b-1), 1
		}
	}
	for i := range z.usual {
		grow(&z.usual[i].X0, &z.usual[i].X1, w)
		grow(&z.usual[i].Y0, &z.usual[i].Y1, h)
	}
}

// often counts the pages that need more than is usual; true when they are no
// exception. (An exception is shown a little smaller, and the rest stay as they are.)
func (z *pdfBox) often() bool {
	z.more++
	return z.more*2 > z.seen || z.more >= 3 && z.more*4 >= z.seen
}

// ink is what of page n is shown when its margins are cut: what is usual in
// the book, and more when the page has more.
func (z *pdfBox) ink(n int, own pdf.Box, scan bool) pdf.Box {
	whole := pdf.Box{X1: 1, Y1: 1}
	if n == 0 { // the cover, or the title: as it is
		return whole
	}
	p := z.d.Pages()[n]
	if !z.known && z.scan {
		var some [2][]pdf.Box
		for k, i := range spread(len(z.list), 4) {
			if i%2 != k%2 && i+1 < len(z.list) {
				i++
			}
			if _, b := z.d.Pages()[i].Look(); b != whole {
				some[i%2] = append(some[i%2], b)
			}
		}
		z.settle(some)
	}
	out := own
	if u := z.usual[n%2]; z.known {
		z.seen++
		all := around(own, u)
		more := math.Max(math.Max(u.X0-all.X0, all.X1-u.X1), math.Max(u.Y0-all.Y0, all.Y1-u.Y1))
		switch {
		case own == whole && !scan, scan && more < inkSame: // empty; or a speck
			out = u
		case more < inkSame || more < 0.06 && z.often(): // from now on the others too
			z.usual[n%2] = all
			z.even()
			out = z.usual[n%2]
		default:
			out = all
		}
	}
	// a little air around it: 6 points
	ax, ay := 6/p.W, 6/p.H
	return around(pdf.Box{X0: math.Max(0, out.X0-ax), Y0: math.Max(0, out.Y0-ay), X1: math.Min(1, out.X1+ax), Y1: math.Min(1, out.Y1+ay)}, pdf.Box{X0: 1, Y0: 1})
}

func (z *pdfBox) html(n int) string {
	if s, ok := z.made[n]; ok {
		return s
	}
	p := z.d.Pages()[n]
	var s *pdf.Sheet
	var own pdf.Box
	_ = z.missed()                         // (another page's)
	if k, _ := z.keeps(p, z.wide); k > 0 { // as wide as the last one: its picture will be asked for next
		var g *image.Gray
		s, own, g = p.LookAt(k)
		if z.d.Gone == nil || !z.d.Gone() {
			z.keep(n, k, 0, g)
		}
	} else {
		s, own = p.Look()
	}
	if z.d.Gone != nil && z.d.Gone() { // half a page: nobody sees it
		return ""
	}
	b := z.ink(n, own, s.Scan)
	var out strings.Builder
	pageOpen(&out, n, p.W, p.H, b, z.missed() != "")
	pageWords(&out, s)
	for _, l := range p.Links() {
		fmt.Fprintf(&out, `<a class="ln pl" data-p="%d" data-i="" style="left:%.2f%%;top:%.2f%%;width:%.2f%%;height:%.2f%%"></a>`, l.Page, l.X0*100, l.Y0*100, (l.X1-l.X0)*100, (l.Y1-l.Y0)*100)
	}
	out.WriteString("</div>")
	if len(z.made) > 40 {
		z.made = map[int]string{}
	}
	z.made[n] = out.String()
	return z.made[n]
}

func (z *pdfBox) text(n int) string {
	if s, ok := z.made[n]; ok {
		return s
	}
	var out strings.Builder
	pageWords(&out, z.d.Pages()[n].Text())
	return out.String()
}

// pageWords writes a page's words, a few to a piece: over a whole line another
// font's letters would drift from the picture's.
func pageWords(out *strings.Builder, s *pdf.Sheet) {
	if len(s.Lines) == 0 {
		return
	}
	out.WriteString(`<div class="tx">`)
	for i, l := range s.Lines {
		for k := 0; k < len(l.Words); {
			var t strings.Builder
			from := l.Words[k].X0
			end := from
			for n := 0; k < len(l.Words) && n < 14; k++ {
				w := l.Words[k]
				if t.Len() > 0 && (w.X0 < end-l.Size*0.3 || w.X0 > end+l.Size*0.7) { // (it stands before the last one, or far from it)
					break
				}
				n += len(w.Text)
				t.WriteString(w.Text)
				if end = math.Max(end, w.X1); w.Space {
					t.WriteByte(' ')
				}
			}
			w := t.String()
			if k == len(l.Words) { // the line's end: a space, or a word that goes on
				w = strings.TrimRight(w, " ")
				if i+1 < len(s.Lines) && strings.HasSuffix(w, "-") && len(w) > 1 && small(s.Lines[i+1].Text) {
					w = strings.TrimSuffix(w, "-") + "\u00ad"
				} else {
					w += " "
				}
			}
			fmt.Fprintf(out, `<span class="tw" data-piece="" data-b="%.1f %.1f %.1f %.1f">%s</span>`, from, end-from, l.Y0, l.Size, html.EscapeString(w))
		}
	}
	out.WriteString("</div>")
}

func small(s string) bool {
	r, _ := utf8.DecodeRuneInString(strings.TrimLeft(s, " "))
	return unicode.IsLower(r)
}

// miss: a picture on the page can't be shown (the reader says so).
func pageOpen(out *strings.Builder, n int, w, h float64, b pdf.Box, miss bool) {
	fmt.Fprintf(out, `<div class="pg" data-n="%d" data-w="%.1f" data-h="%.1f" data-ink="%.4f %.4f %.4f %.4f"`, n, w, h, b.X0, b.Y0, b.X1, b.Y1)
	if miss {
		out.WriteString(` data-miss="1"`)
	}
	out.WriteByte('>')
}

func (z *pdfBox) draw(n, k, x, y, w, h int) (*image.Gray, error) {
	p := z.d.Pages()[n]
	z.wide = k
	high := max(1, int(math.Ceil(p.H*float64(k)/p.W)))
	to := min(y+h, high)
	for i, o := range z.kept {
		if o.n == n && o.k == k && o.y <= min(y, to) && to <= o.y+o.g.Rect.Dy() {
			z.kept = append(append(z.kept[:i:i], z.kept[i+1:]...), o) // the last to go
			return cutGray(o.g, x, y-o.y, w, h), nil
		}
	}
	from := 0
	if whole, _ := z.keeps(p, k); whole > 0 {
		to = high
	} else if from = y; from >= to || (to-from)*k > keptDots*8/9 { // below its end, or too much even so: only the piece
		img, _ := p.Draw(float64(k)/p.W, x, y, w, h)
		return img, nil
	}
	g, all := p.Draw(float64(k)/p.W, 0, from, k, to-from)
	if all {
		z.keep(n, k, from, g)
	}
	return cutGray(g, x, y-from, w, h), nil
}

// keeps: how large the page is when it is k dots wide; 0 when that is too
// large to draw whole.
func (z *pdfBox) keeps(p *pdf.Page, k int) (int, int) {
	h := math.Ceil(p.H * float64(k) / p.W)
	if k <= 0 || h < 1 || h*float64(k) > wholeDots {
		return 0, 0
	}
	return k, int(h)
}

func (z *pdfBox) keep(n, k, y int, g *image.Gray) {
	p := z.d.Pages()[n]
	z.kept = append(z.kept, keptPage{n, k, y, g, z.d.Shown(k, int(math.Ceil(p.H*float64(k)/p.W)))})
	sum := 0
	for i := len(z.kept) - 1; i >= 0; i-- {
		if sum += len(z.kept[i].g.Pix); sum > keptDots {
			z.kept = append([]keptPage(nil), z.kept[i+1:]...)
			break
		}
	}
}

// cutGray copies a piece out of g; beyond its edges is paper.
func cutGray(g *image.Gray, x, y, w, h int) *image.Gray {
	out := image.NewGray(image.Rect(0, 0, w, h))
	n := min(w, g.Rect.Dx()-x)
	for v := 0; v < h; v++ {
		row, k := out.Pix[v*out.Stride:][:w], 0
		if y+v < g.Rect.Dy() && n > 0 {
			k = copy(row, g.Pix[(y+v)*g.Stride+x:][:n])
		}
		for ; k < w; k++ {
			row[k] = 255
		}
	}
	return out
}

// ---------------------------------------------------------------- a PDF as running text

type pdfTextBox struct {
	d      *pdf.Doc
	starts []int // each file's first page
	body   float64
	list   []string
	sheets map[int]*pdf.Sheet
}

func openPDFText(f *bookFile) (*book, bookBox, error) {
	d, err := pdf.Open(f, f.size, standInFont)
	if err != nil {
		return nil, nil, errBookBad
	}
	z := &pdfTextBox{d: d, sheets: map[int]*pdf.Sheet{}}
	n := len(d.Pages())
	var some []*pdf.Sheet
	for _, i := range spread(n, 6) {
		some = append(some, z.sheet(i))
	}
	z.body = pdf.Body(some)
	// a file begins with each chapter, and after a dozen pages
	cut := map[int]bool{0: true}
	for _, it := range d.Outline() {
		if it.Page > 0 && it.Level < 2 && it.Y < 0.4 {
			cut[it.Page] = true
		}
	}
	last := 0
	for i := 0; i < n; i++ {
		if cut[i] || i-last >= 12 {
			z.starts = append(z.starts, i)
			z.list = append(z.list, fmt.Sprintf("text/%d.html", len(z.list)))
			last = i
		}
	}
	bk := newBook()
	if err := bk.lay(z, z.list); err != nil {
		return nil, nil, err
	}
	bk.Text, bk.As, bk.Pages, bk.Lang = true, "text", n, d.Lang()
	for i := 0; i < n; i++ {
		bk.PageParts = append(bk.PageParts, z.file(i))
	}
	bk.TOC = pdfTOC(d, func(it pdf.Item) (int, string) { return z.file(it.Page), "pg" + strconv.Itoa(it.Page) })
	return bk, z, nil
}

func (z *pdfTextBox) sheet(i int) *pdf.Sheet {
	if s := z.sheets[i]; s != nil {
		return s
	}
	if len(z.sheets) > 30 {
		z.sheets = map[int]*pdf.Sheet{}
	}
	z.sheets[i] = z.d.Pages()[i].Text()
	return z.sheets[i]
}

func (z *pdfTextBox) file(page int) int {
	return sort.Search(len(z.starts), func(i int) bool { return z.starts[i] > page }) - 1
}

func (z *pdfTextBox) num(name string) int {
	s, ok := strings.CutPrefix(name, "text/")
	i, err := strconv.Atoi(strings.TrimSuffix(s, ".html"))
	if !ok || err != nil || i < 0 || i >= len(z.starts) {
		return -1
	}
	return i
}

func (z *pdfTextBox) ends(i int) int {
	if i+1 < len(z.starts) {
		return z.starts[i+1]
	}
	return len(z.d.Pages())
}

func (z *pdfTextBox) List() []string { return z.list }

// a picture of a page's figure: crop/12/0.1000/0.2000/0.9000/0.5000
var cropName = regexp.MustCompile(`^crop/(\d{1,5})/([01]\.\d{4})/([01]\.\d{4})/([01]\.\d{4})/([01]\.\d{4})$`)

func (z *pdfTextBox) crop(name string) (page int, b pdf.Box, ok bool) {
	m := cropName.FindStringSubmatch(name)
	if m == nil {
		return 0, b, false
	}
	page, _ = strconv.Atoi(m[1])
	v := make([]float64, 4)
	for i := range v {
		v[i], _ = strconv.ParseFloat(m[2+i], 64)
	}
	b = pdf.Box{X0: v[0], Y0: v[1], X1: v[2], Y1: v[3]}
	return page, b, page < len(z.d.Pages()) && b.X0 < b.X1 && b.Y0 < b.Y1 && b.X1 <= 1 && b.Y1 <= 1
}

func (z *pdfTextBox) Size(name string) int64 {
	if i := z.num(name); i >= 0 {
		return int64(min(z.ends(i)-z.starts[i], 30) * pageBytes)
	}
	if _, _, ok := z.crop(name); ok {
		return 1
	}
	return -1
}

// picSize: how large a figure will be, without drawing it.
func (z *pdfTextBox) picSize(name string) (w, h int) {
	if n, b, ok := z.crop(name); ok {
		_, _, _, w, h = z.place(n, b)
	}
	return w, h
}

// place: a figure's dots a point, and where it stands on its page.
func (z *pdfTextBox) place(n int, b pdf.Box) (k float64, x, y, w, h int) {
	p := z.d.Pages()[n]
	k = math.Min(shotW/((b.X1-b.X0)*p.W), 2.2)
	w, h = int((b.X1-b.X0)*p.W*k), int((b.Y1-b.Y0)*p.H*k)
	if w < 1 || h < 1 || w*h > pageDots {
		w, h = 0, 0
	}
	return k, int(b.X0 * p.W * k), int(b.Y0 * p.H * k), w, h
}

func (z *pdfTextBox) Open(name string) (io.ReadCloser, error) {
	if i := z.num(name); i >= 0 {
		return io.NopCloser(strings.NewReader(z.text(z.starts[i], z.ends(i)))), nil
	}
	n, b, ok := z.crop(name)
	if !ok {
		return nil, os.ErrNotExist
	}
	k, x, y, w, h := z.place(n, b)
	if w < 1 {
		return nil, errBookBad
	}
	img, _ := z.d.Pages()[n].Draw(k, x, y, w, h)
	out, err := fastPNG(img)
	return io.NopCloser(bytes.NewReader(out)), err
}

var (
	onlyNumber = regexp.MustCompile(`(?i)^[\s\-–—.·|\[\]()]*(page|seite|pagina|página|pág\.?|p\.)?\s*(\d{1,5}|[ivxlc]{1,8})(\s*(/|of|di|von|de)\s*\d{1,5})?[\s\-–—.·|\[\]()]*$`)
	numbers    = regexp.MustCompile(`\d+`)
)

// edge is what a page's head or foot says, with its numbers left out: "" for
// a line that is neither.
func edge(s *pdf.Sheet, l *pdf.Line) string {
	if l.Y1 > s.H*0.12 && l.Y0 < s.H*0.88 {
		return ""
	}
	return strings.ToLower(strings.Join(strings.Fields(numbers.ReplaceAllString(l.Text, "#")), " "))
}

// skip says which lines of page n are its head and foot: a number alone, or
// what a page near it says in the same place.
func (z *pdfTextBox) skip(n int) func(*pdf.Line) bool {
	s := z.sheet(n)
	near := map[string]bool{}
	for d := -2; d <= 2; d++ {
		if d == 0 || n+d < 0 || n+d >= len(z.d.Pages()) {
			continue
		}
		o := z.sheet(n + d)
		for i := range o.Lines {
			if e := edge(o, &o.Lines[i]); e != "" {
				near[e] = true
			}
		}
	}
	return func(l *pdf.Line) bool {
		e := edge(s, l)
		return e != "" && (near[e] || onlyNumber.MatchString(l.Text))
	}
}

func (z *pdfTextBox) paras(n int) []pdf.Para { return z.sheet(n).Paras(z.body, z.skip(n)) }

// text is pages from..to as HTML.
func (z *pdfTextBox) text(from, to int) string {
	var out strings.Builder
	out.WriteString("<body>")
	var open *pdf.Para
	put := func(p *pdf.Para) {
		tag, attrs := "p", ""
		if p.Head > 0 {
			tag = "h" + strconv.Itoa(p.Head+1)
		}
		if p.Mono {
			tag = "pre"
		}
		if p.Center {
			attrs = ` align="center"`
		}
		out.WriteString("<" + tag + attrs + ">")
		for _, r := range p.Runs {
			t := html.EscapeString(r.Text)
			if r.Up {
				t = "<sup>" + t + "</sup>"
			}
			if r.Italic {
				t = "<i>" + t + "</i>"
			}
			if r.Bold && p.Head == 0 {
				t = "<b>" + t + "</b>"
			}
			out.WriteString(t)
		}
		out.WriteString("</" + tag + ">")
	}
	flush := func() {
		if open != nil {
			put(open)
			open = nil
		}
	}
	// a paragraph that began on the page before is in the file before
	var before *pdf.Para
	if from > 0 {
		if l := z.paras(from - 1); len(l) > 0 {
			before = &l[len(l)-1]
		}
	}
	for n := from; n < to; n++ {
		l := z.paras(n)
		s := z.sheet(n)
		if n == from && before != nil && len(l) > 0 && before.Goes(&l[0]) {
			l = l[1:]
		}
		pics := s.Pictures
		if s.Scan {
			pics = nil
			if len(l) == 0 { // a page that is only a picture
				pics = []pdf.Box{{X1: 1, Y1: 1}}
			}
		}
		pics = append([]pdf.Box(nil), pics...)
		sort.Slice(pics, func(i, j int) bool { return pics[i].Y0 < pics[j].Y0 })
		show := func(above float64) {
			for len(pics) > 0 && (pics[0].Y0+pics[0].Y1)/2 < above {
				b := pics[0]
				pics = pics[1:]
				flush()
				fmt.Fprintf(&out, `<p align="center"><img src="/crop/%d/%.4f/%.4f/%.4f/%.4f"></p>`, n, b.X0, b.Y0, b.X1, b.Y1)
			}
		}
		mark := fmt.Sprintf(`<a id="pg%d"></a>`, n)
		marked := false
		for i := range l {
			p := &l[i]
			if open != nil && i == 0 && open.Goes(p) {
				open.Join(p)
				continue
			}
			flush()
			if !marked {
				out.WriteString(mark)
				marked = true
			}
			show(p.Y)
			open = p
		}
		if !marked {
			flush()
			out.WriteString(mark)
		}
		show(2)
	}
	if open != nil && to < len(z.d.Pages()) {
		if l := z.paras(to); len(l) > 0 && open.Goes(&l[0]) {
			open.Join(&l[0])
		}
	}
	flush()
	out.WriteString("</body>")
	return out.String()
}

// ---------------------------------------------------------------- comics

type comicBox struct {
	bookBox  // the pictures
	names    []string
	list     []string
	last     int
	pic      *image.Gray
	sizes    map[int][2]int
	inks     map[int]pdf.Box
	comments string
}

var comicPic = map[string]bool{".jpg": true, ".jpeg": true, ".png": true, ".gif": true, ".webp": true}

// natural: page 2 comes before page 10.
func natural(a, b string) bool {
	for a != "" && b != "" {
		if a[0] >= '0' && a[0] <= '9' && b[0] >= '0' && b[0] <= '9' {
			i, j := 0, 0
			for i < len(a) && a[i] >= '0' && a[i] <= '9' {
				i++
			}
			for j < len(b) && b[j] >= '0' && b[j] <= '9' {
				j++
			}
			x, y := strings.TrimLeft(a[:i], "0"), strings.TrimLeft(b[:j], "0")
			if len(x) != len(y) {
				return len(x) < len(y)
			}
			if x != y {
				return x < y
			}
			a, b = a[i:], b[j:]
			continue
		}
		if a[0] != b[0] {
			return a[0] < b[0]
		}
		a, b = a[1:], b[1:]
	}
	return len(a) < len(b)
}

func openComic(z bookBox) (*book, bookBox, error) {
	c := &comicBox{bookBox: z, last: -1, sizes: map[int][2]int{}, inks: map[int]pdf.Box{}}
	for _, n := range z.List() {
		base := path.Base(n)
		if comicPic[strings.ToLower(path.Ext(n))] && !strings.HasPrefix(base, ".") && !strings.HasPrefix(n, "__MACOSX/") {
			c.names = append(c.names, n)
		}
	}
	if len(c.names) == 0 {
		return nil, nil, errBookBad
	}
	sort.SliceStable(c.names, func(i, j int) bool {
		return natural(strings.ToLower(c.names[i]), strings.ToLower(c.names[j]))
	})
	bk := newBook()
	bk.Pages = len(c.names)
	dir := ""
	for i, n := range c.names {
		c.list = append(c.list, pageName(i))
		bk.names = append(bk.names, pageName(i))
		bk.first[pageName(i)] = i
		bk.parts = append(bk.parts, bookPart{i, 0})
		bk.Parts = append(bk.Parts, pageBytes)
		if d := path.Dir(n); d != dir { // a folder is a chapter
			dir = d
			if d != "." {
				bk.TOC = append(bk.TOC, bookTOC{Title: clip(path.Base(d), 200), Part: i})
			}
		}
	}
	if len(bk.TOC) == 1 {
		bk.TOC = []bookTOC{}
	}
	if b, err := readEntry(z, "ComicInfo.xml", 1<<20); err == nil {
		var info struct{ Series, Number, Title, Writer, LanguageISO string }
		if bookXML(b, &info) == nil {
			bk.Author, bk.Lang = clip(info.Writer, 200), info.LanguageISO
			switch {
			case info.Series != "" && info.Number != "":
				bk.Title = clip(info.Series, 150) + " " + clip(info.Number, 20)
			case info.Series != "":
				bk.Title = clip(info.Series, 150)
			default:
				bk.Title = clip(info.Title, 150)
			}
		}
	}
	return bk, c, nil
}

func (c *comicBox) List() []string { return c.list }
func (c *comicBox) pages() int     { return len(c.names) }
func (c *comicBox) missed() string { return "" }
func (c *comicBox) rest()          { c.pic, c.last = nil, -1 }
func (c *comicBox) Size(name string) int64 {
	if pageAt(name, len(c.names)) < 0 {
		return -1
	}
	return pageBytes
}
func (c *comicBox) Open(name string) (io.ReadCloser, error) {
	n := pageAt(name, len(c.names))
	if n < 0 {
		return nil, os.ErrNotExist
	}
	return io.NopCloser(strings.NewReader(c.html(n))), nil
}

func (c *comicBox) load(n int) (*image.Gray, error) {
	if c.last == n && c.pic != nil {
		return c.pic, nil
	}
	c.pic, c.last = nil, -1
	b, err := readEntry(c.bookBox, c.names[n], bookPicMax)
	if err != nil {
		return nil, err
	}
	cfg, _, err := image.DecodeConfig(bytes.NewReader(b))
	if err != nil || cfg.Width < 1 || cfg.Height < 1 || float64(cfg.Width)*float64(cfg.Height) > bookPicDots {
		return nil, errors.New("this picture can't be shown")
	}
	img, _, err := image.Decode(bytes.NewReader(b))
	if err != nil {
		return nil, errors.New("this picture can't be shown")
	}
	g := onPaper(img)
	if w := g.Rect.Dx(); w > 2*shotW { // twice the screen is all a zoom shows
		g = shrinkGray(g, 2*shotW, max(1, g.Rect.Dy()*2*shotW/w))
	}
	c.pic, c.last = g, n
	c.sizes[n] = [2]int{g.Rect.Dx(), g.Rect.Dy()}
	return g, nil
}

func (c *comicBox) html(n int) string {
	var out strings.Builder
	w, h := 600.0, 800.0
	ink := pdf.Box{X1: 1, Y1: 1}
	g, err := c.load(n)
	if err == nil {
		w, h = float64(g.Rect.Dx()), float64(g.Rect.Dy())
		if b, ok := c.inks[n]; ok {
			ink = b
		} else {
			sw := min(240, g.Rect.Dx())
			s := shrinkGray(g, sw, max(1, g.Rect.Dy()*sw/g.Rect.Dx()))
			if n > 0 {
				ink = pdf.InkOf(s)
			}
			c.inks[n] = ink
		}
	}
	pageOpen(&out, n, w, h, ink, err != nil)
	out.WriteString("</div>")
	return out.String()
}

func (c *comicBox) text(int) string { return "" }

func (c *comicBox) draw(n, k, x, y, w, h int) (*image.Gray, error) {
	g, err := c.load(n)
	if err != nil {
		return nil, err
	}
	return pdf.Resize(g, k, max(1, int(math.Round(float64(g.Rect.Dy())*float64(k)/float64(g.Rect.Dx())))), x, y, w, h), nil
}

// ---------------------------------------------------------------- the pieces

func fastPNG(g *image.Gray) ([]byte, error) {
	w, h := g.Rect.Dx(), g.Rect.Dy()
	p := image.NewPaletted(image.Rect(0, 0, w, h), grays16)
	for y := 0; y < h; y++ {
		src, dst := g.Pix[y*g.Stride:y*g.Stride+w], p.Pix[y*p.Stride:y*p.Stride+w]
		for x, v := range src {
			dst[x] = uint8((int(v) + 8) / 17)
		}
	}
	var b bytes.Buffer
	e := png.Encoder{CompressionLevel: png.BestSpeed} // (it only goes from kosd to the page beside it)
	err := e.Encode(&b, p)
	return b.Bytes(), err
}

// The curves of a page's grays. "Darker" (the reader's View) makes thin gray letters and old
// scans easier to read; the contrast's step (Settings, 1 to 5) does the same to every page, as it
// does to KindleOS's own: 2 is the page as it is, 1 is softer (black becomes the gray its words
// have then: #333, on black #ccc), 5 is stronger than Darker, which comes on top. (What counts as
// white goes no further than in Darker: the light edge of a thin letter would be lost.)
var pageStrength = [6]float64{0, 0, 0, 0.5, 1, 1.6}

func pageCurve(step int, dark bool) *[256]uint8 {
	if step < 1 || step > 5 {
		step = 2
	}
	s := pageStrength[step]
	if dark {
		s++
	}
	if s == 0 && step != 1 {
		return nil
	}
	var l [256]uint8
	for i := range l {
		v := float64(i) / 255
		if s > 0 {
			v = math.Pow(math.Max(0, math.Min(1, (v-0.04*s)/(1-0.04*s-0.08*math.Min(1, s)))), 1+0.4*s)
		}
		if step == 1 {
			v = 0.2 + 0.8*v
		}
		l[i] = uint8(math.Round(255 * v))
	}
	return &l
}

// page: gone says that nobody waits for it any more (the reader has gone on,
// and the page before was still in line).
func (s *Books) page(gone func() bool, rel string, n, k, x, y, w, h, step int, dark, turn bool) (out []byte, missed string, err error) {
	if k < 16 || k > pageWide || w < 1 || h < 1 || w > pageWide || h > pageWide || w*h > pageDots || x < 0 || y < 0 || x > pageWide || y > 1<<17 {
		return nil, "", errBookPart
	}
	err = s.with(rel, "", func(z bookBox, _ *book) error {
		p, ok := z.(pageBox)
		if !ok || n < 0 || n >= p.pages() {
			return errBookPart
		}
		if gone() {
			return errBookPart
		}
		if z, ok := z.(*pdfBox); ok {
			z.d.Gone = gone
			defer func() { z.d.Gone = nil }()
		}
		g, err := p.draw(n, k, x, y, w, h)
		if err != nil {
			return err
		}
		if l := pageCurve(step, dark); l != nil {
			for i, v := range g.Pix {
				g.Pix[i] = l[v]
			}
		}
		if z, ok := p.(*pdfBox); ok && turn { // white on black, as the rest of the screen; pictures stay as they are
			for i, v := range g.Pix {
				g.Pix[i] = 255 - v
			}
			if l := len(z.kept); l > 0 && z.kept[l-1].n == n && z.kept[l-1].k == k { // (the one it was cut from)
				turnBack(g, z.kept[l-1].pics, x, y-z.kept[l-1].y)
			}
		}
		missed = p.missed()
		out, err = fastPNG(g)
		return err
	})
	return out, missed, err
}

// turnBack turns the pictures in g once more, each dot only once; g begins at
// x, y of the page they are told for.
func turnBack(g *image.Gray, pics []image.Rectangle, x, y int) {
	for i, r := range pics {
		r = r.Sub(image.Pt(x, y)).Intersect(g.Rect)
		for v := r.Min.Y; v < r.Max.Y; v++ {
		dots:
			for u := r.Min.X; u < r.Max.X; u++ {
				for _, o := range pics[:i] {
					if image.Pt(u+x, v+y).In(o) {
						continue dots
					}
				}
				g.Pix[v*g.Stride+u] ^= 255
			}
		}
	}
}

func (s *Books) pageRoutes(mux *routeMux, fail func(http.ResponseWriter, error)) {
	mux.HandleFunc("/api/book/page", func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query()
		num := func(k string) int {
			v, err := strconv.Atoi(q.Get(k))
			if err != nil {
				return -1
			}
			return v
		}
		from := time.Now()
		b, missed, err := s.page(func() bool { return r.Context().Err() != nil }, q.Get("path"), num("n"), num("k"), num("x"), num("y"), num("w"), num("h"), num("tone"), q.Get("dark") == "1", q.Get("turn") == "1")
		if err != nil {
			fail(w, err)
			return
		}
		w.Header().Set("X-Page-Ms", strconv.FormatInt(time.Since(from).Milliseconds(), 10))
		if missed != "" {
			w.Header().Set("X-Page-Missed", missed)
		}
		w.Header().Set("Content-Type", "image/png")
		w.Header().Set("Cache-Control", "private, max-age=3600")
		_, _ = w.Write(b)
	})
}

// ---------------------------------------------------------------- fonts a PDF names without carrying them

var (
	kindleFonts     = []string{"/usr/java/lib/fonts", "/usr/share/fonts"}
	kindleFontsOnce sync.Once
	kindleFontFiles []string
)

// standInFont is the Kindle's own font nearest to the one a PDF asks for; in
// the simulator the one Go has.
func standInFont(name string, serif, bold, italic, mono bool) []byte {
	kindleFontsOnce.Do(func() {
		for _, d := range kindleFonts {
			_ = filepath.WalkDir(d, func(p string, e os.DirEntry, err error) error {
				if err == nil && !e.IsDir() && len(kindleFontFiles) < 500 {
					if x := strings.ToLower(filepath.Ext(p)); x == ".ttf" || x == ".otf" {
						kindleFontFiles = append(kindleFontFiles, p)
					}
				}
				return nil
			})
		}
	})
	want := []string{"amazon-ember", "amazonember", "helvetica"}
	if mono {
		want = []string{"mono", "courier"}
	} else if serif {
		want = []string{"bookerly", "caecilia", "palatino"}
	}
	best, score := "", 0
	for _, p := range kindleFontFiles {
		n := strings.ToLower(filepath.Base(p))
		s := 0
		for i, w := range want {
			if strings.Contains(n, w) {
				s = 100 - 10*i
				break
			}
		}
		if s == 0 {
			continue
		}
		if strings.Contains(n, "bold") == bold {
			s += 8
		}
		if (strings.Contains(n, "italic") || strings.Contains(n, "oblique")) == italic {
			s += 5
		}
		for _, odd := range []string{"light", "thin", "heavy", "medium", "cond", "display", "narrow", "black"} {
			if strings.Contains(n, odd) {
				s -= 3
			}
		}
		if s > score {
			best, score = p, s
		}
	}
	if best != "" {
		if b, err := os.ReadFile(best); err == nil {
			return b
		}
	}
	return pdf.GoFonts(name, serif, bold, italic, mono)
}
