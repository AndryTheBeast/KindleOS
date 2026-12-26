package pdf

import (
	"math"
	"regexp"
	"sort"
	"strings"
	"unicode"
	"unicode/utf8"
)

// A PDF knows no words, lines or paragraphs: only letters and where each one
// stands. This puts them together again.

type letter struct {
	s        string
	x, y, x1 float64 // where it starts, its line, where it ends (points, from the top left)
	size     float64
	f        *font
	space    bool
}

type collector struct {
	l    []letter
	turn []letter // written up or down the page
	pics []Box    // where pictures are
	area float64  // how much of the page they are
	all  float64
	k    float64 // dots a point; 0: one
}

func (c *collector) picture(m matrix) {
	k := max(c.k, 1e-9)
	if c.k == 0 {
		k = 1
	}
	c.area += math.Abs(m.det()) / k / k
	b := Box{math.Inf(1), math.Inf(1), math.Inf(-1), math.Inf(-1)}
	for _, q := range [][2]float64{{0, 0}, {1, 0}, {0, 1}, {1, 1}} {
		x, y := m.at(q[0], q[1])
		b.X0, b.X1, b.Y0, b.Y1 = math.Min(b.X0, x/k), math.Max(b.X1, x/k), math.Min(b.Y0, y/k), math.Max(b.Y1, y/k)
	}
	if len(c.pics) < 500 {
		c.pics = append(c.pics, b)
	}
}

func (c *collector) add(g glyph, m matrix, f *font, mode int) {
	if len(c.l) > 200000 {
		return
	}
	if c.k > 0 {
		m = m.mul(matrix{1 / c.k, 0, 0, 1 / c.k, 0, 0})
	}
	size := math.Hypot(m[2], m[3])
	x1, y1 := m.at(g.adv, 0)
	l := letter{s: g.uni, x: m[4], y: m[5], x1: x1, size: size, f: f, space: g.uni == " " || g.uni == "\u00a0" || g.uni == "" && g.space}
	if size < 0.5 || size > 2000 || l.s == "" && !l.space {
		return
	}
	if dx, dy := x1-m[4], y1-m[5]; math.Abs(dy) > math.Abs(dx)*0.1+0.01 || dx < 0 && !l.space {
		c.turn = append(c.turn, l)
		return
	}
	c.l = append(c.l, l)
}

// Run is a stretch of a line in one kind of letters.
type Run struct {
	Text         string
	Bold, Italic bool
	Up           bool // a small raised number
}

// Word is a word of a line and where it stands (points from the left).
type Word struct {
	Text   string
	X0, X1 float64
	Space  bool // one behind it
}

// Line is one line of the page: its box in points from the top left, its
// letters' size, and the block (column, paragraph) it is in.
type Line struct {
	Text           string
	Runs           []Run
	Words          []Word
	X0, Y0, X1, Y1 float64
	Base           float64
	Size           float64
	Bold, Mono     bool
	Block          int
}

// Sheet is a page's text.
type Sheet struct {
	W, H     float64
	Lines    []Line
	Pictures []Box // 0 to 1; those worth showing
	Scan     bool  // a picture as large as the page: text, if any, was read off it
}

// Text reads the page's letters, in the order a person reads them.
func (p *Page) Text() (s *Sheet) {
	s = &Sheet{W: p.W, H: p.H}
	defer func() { _ = recover() }()
	c := &collector{all: p.W * p.H}
	m := p.matrix(1)
	p.d.base = m
	q := p.d.newPainter(nil, m, int(p.W)+1, int(p.H)+1)
	q.text = c
	q.run(p.commands(), p.res)
	s.read(c)
	return s
}

func (s *Sheet) read(c *collector) {
	s.Scan = c.area > c.all*0.7
	for _, b := range c.pics {
		b = Box{unit(b.X0 / s.W), unit(b.Y0 / s.H), unit(b.X1 / s.W), unit(b.Y1 / s.H)}
		if b.X1-b.X0 < 0.12 || b.Y1-b.Y0 < 0.03 {
			continue
		}
		joined := false // a picture in strips is one
		for i := range s.Pictures {
			if a := &s.Pictures[i]; b.X0 <= a.X1+0.005 && a.X0 <= b.X1+0.005 && b.Y0 <= a.Y1+0.005 && a.Y0 <= b.Y1+0.005 {
				*a = Box{math.Min(a.X0, b.X0), math.Min(a.Y0, b.Y0), math.Max(a.X1, b.X1), math.Max(a.Y1, b.Y1)}
				joined = true
				break
			}
		}
		if !joined {
			s.Pictures = append(s.Pictures, b)
		}
	}
	var kept []letter
	for _, l := range c.l {
		if l.x >= -2 && l.x <= s.W+2 && l.y >= -2 && l.y <= s.H+l.size {
			kept = append(kept, l)
		}
	}
	s.Lines = order(join(kept))
}

// join puts letters into lines, as they come; pieces of one line written apart
// are joined after that.
func join(l []letter) []Line {
	type piece struct {
		l []letter
	}
	var ps []piece
	var cur []letter
	done := func() {
		if len(cur) > 0 {
			ps = append(ps, piece{cur})
		}
		cur = nil
	}
	for i := range l {
		a := l[i]
		if n := len(cur); n > 0 {
			b := cur[n-1]
			big := math.Max(a.size, b.size)
			gap := a.x - b.x1
			same := math.Abs(a.y-b.y) < big*0.45 && gap > -big*0.6 && gap < big*1.4
			if same && a.s == b.s && math.Abs(a.x-b.x) < big*0.08 { // written twice to look bold
				continue
			}
			if !same {
				done()
			}
		}
		cur = append(cur, a)
	}
	done()
	lines := make([]Line, 0, len(ps))
	for _, p := range ps {
		if x, ok := lineOf(p.l); ok {
			lines = append(lines, x)
		}
	}
	// pieces of the same line, side by side
	sort.SliceStable(lines, func(i, j int) bool {
		if math.Abs(lines[i].Base-lines[j].Base) > 0.01 {
			return lines[i].Base < lines[j].Base
		}
		return lines[i].X0 < lines[j].X0
	})
	out := lines[:0]
	for _, a := range lines {
		hit := false
		for k := len(out) - 1; k >= 0 && k > len(out)-12; k-- {
			b := &out[k]
			big := math.Max(a.Size, b.Size)
			if a.Base-b.Base > big*0.5 {
				continue
			}
			gap := a.X0 - b.X1
			if gap < -big*0.3 && b.X0-a.X1 > -big*0.3 { // it stands before it
				if g2 := b.X0 - a.X1; g2 < big*0.9 {
					c := a
					c.merge(*b, g2)
					*b = c
					hit = true
					break
				}
				continue
			}
			if gap > -big*0.3 && gap < big*0.9 {
				b.merge(a, gap)
				hit = true
				break
			}
		}
		if !hit {
			out = append(out, a)
		}
	}
	return out
}

func (a *Line) merge(b Line, gap float64) {
	sp := gap > math.Max(a.Size, b.Size)*0.14 && !strings.HasSuffix(a.Text, " ") && !strings.HasPrefix(b.Text, " ")
	if sp {
		a.Text += " "
		a.Runs[len(a.Runs)-1].Text += " "
		a.Words[len(a.Words)-1].Space = true
	}
	if b.Size < a.Size*0.8 && b.Base < a.Base-a.Size*0.15 {
		for i := range b.Runs {
			b.Runs[i].Up = true
		}
	}
	a.Text += b.Text
	a.Runs = append(a.Runs, b.Runs...)
	a.Words = append(a.Words, b.Words...)
	a.X0, a.X1 = math.Min(a.X0, b.X0), math.Max(a.X1, b.X1)
	a.Y0, a.Y1 = math.Min(a.Y0, b.Y0), math.Max(a.Y1, b.Y1)
	if len(b.Text) > len(a.Text)/2+1 && b.Size > a.Size {
		a.Size, a.Base = b.Size, b.Base
	}
	a.Bold = a.Bold && b.Bold
}

func lineOf(l []letter) (Line, bool) {
	// the size most letters have
	sizes := map[int]int{}
	size, best := 0.0, 0
	for _, a := range l {
		if a.space {
			continue
		}
		k := int(a.size*4 + 0.5)
		if sizes[k]++; sizes[k] > best {
			best, size = sizes[k], a.size
		}
	}
	if best == 0 {
		return Line{}, false
	}
	x := Line{X0: math.Inf(1), X1: math.Inf(-1), Size: size, Bold: true, Mono: true}
	bases := []float64{}
	for _, a := range l {
		if math.Abs(a.size-size) < size*0.1 {
			bases = append(bases, a.y)
		}
	}
	sort.Float64s(bases)
	x.Base = bases[len(bases)/2]
	var sb strings.Builder
	var run Run
	var rb strings.Builder
	push := func() {
		if rb.Len() > 0 {
			run.Text = rb.String()
			x.Runs = append(x.Runs, run)
			rb.Reset()
		}
	}
	end := math.Inf(-1)
	for i, a := range l {
		if a.space {
			if sb.Len() > 0 && !strings.HasSuffix(sb.String(), " ") {
				sb.WriteByte(' ')
				rb.WriteByte(' ')
				x.Words[len(x.Words)-1].Space = true
			}
			end = math.Max(end, a.x1)
			continue
		}
		if i > 0 && end > -1e9 && a.x-end > math.Min(a.size, size)*0.17 && sb.Len() > 0 && !strings.HasSuffix(sb.String(), " ") {
			sb.WriteByte(' ')
			rb.WriteByte(' ')
			x.Words[len(x.Words)-1].Space = true
		}
		end = math.Max(a.x1, a.x)
		r := Run{Bold: a.f.bold, Italic: a.f.italic, Up: a.size < size*0.8 && a.y < x.Base-size*0.15}
		if r.Bold != run.Bold || r.Italic != run.Italic || r.Up != run.Up {
			push()
			run = r
		}
		x.Bold, x.Mono = x.Bold && a.f.bold, x.Mono && a.f.mono
		s := plain(a.s)
		if s == "" {
			continue
		}
		if n := len(x.Words); n == 0 || x.Words[n-1].Space {
			x.Words = append(x.Words, Word{Text: s, X0: a.x, X1: end})
		} else {
			x.Words[n-1].Text += s
			x.Words[n-1].X1 = math.Max(x.Words[n-1].X1, end)
		}
		sb.WriteString(s)
		rb.WriteString(s)
		x.X0, x.X1 = math.Min(x.X0, a.x), math.Max(x.X1, a.x1)
	}
	push()
	x.Y0, x.Y1 = x.Base-size*0.8, x.Base+size*0.22
	x.Text = sb.String()
	return x, strings.TrimSpace(x.Text) != ""
}

// plain takes joined letters apart ("ﬁ") and drops what can't be shown.
func plain(s string) string {
	if len(s) == 1 && s[0] >= 32 && s[0] < 127 {
		return s
	}
	var out strings.Builder
	for _, r := range s {
		switch {
		case r >= 0xFB00 && r <= 0xFB04:
			out.WriteString(letters1(r))
		case r == 0xAD:
			out.WriteByte('-')
		case r == utf8.RuneError, r < 32, r == 0xFEFF, r >= 0xE000 && r < 0xF8FF:
		default:
			out.WriteRune(r)
		}
	}
	return out.String()
}

// order sorts lines the way they are read: columns one after the other,
// what stands over them first. It cuts the page at its widest gaps.
func order(l []Line) []Line {
	out := make([]Line, 0, len(l))
	block := 0
	var cut func(l []Line, deep int)
	cut = func(l []Line, deep int) {
		if len(l) == 0 {
			return
		}
		size := middle(l)
		if len(l) > 1 && deep < 40 {
			// a gap from top to bottom: columns, when both sides have lines enough
			if at, gap := gapIn(l, false); gap > size*0.9 {
				a, b := split(l, at, false)
				if tall(a) > 2 && tall(b) > 2 || gap > size*4 {
					cut(a, deep+1)
					cut(b, deep+1)
					return
				}
			}
			if at, gap := gapIn(l, true); gap > size*0.75 {
				a, b := split(l, at, true)
				cut(a, deep+1)
				cut(b, deep+1)
				return
			}
			// a heading right over two columns: cut under the lines that cross them
			if at := crossing(l, size); at > 0 {
				a, b := split(l, at, true)
				if len(a) > 0 && len(b) > 0 {
					cut(a, deep+1)
					cut(b, deep+1)
					return
				}
			}
		}
		sort.SliceStable(l, func(i, j int) bool {
			if d := l[i].Base - l[j].Base; math.Abs(d) > size*0.4 {
				return d < 0
			}
			return l[i].X0 < l[j].X0
		})
		for i := range l {
			l[i].Block = block
			out = append(out, l[i])
		}
		block++
	}
	cut(append([]Line(nil), l...), 0)
	return out
}

func middle(l []Line) float64 {
	s := make([]float64, len(l))
	for i := range l {
		s[i] = l[i].Size
	}
	sort.Float64s(s)
	return s[len(s)/2]
}

// tall is how many different lines there are.
func tall(l []Line) int {
	n, last := 0, math.Inf(-1)
	b := make([]float64, len(l))
	for i := range l {
		b[i] = l[i].Base
	}
	sort.Float64s(b)
	for _, y := range b {
		if y-last > 2 {
			n++
		}
		last = y
	}
	return n
}

func gapIn(l []Line, down bool) (at, gap float64) {
	type span struct{ a, z float64 }
	s := make([]span, len(l))
	for i, x := range l {
		if s[i] = (span{x.X0, x.X1}); down {
			s[i] = span{x.Y0, x.Y1}
		}
	}
	sort.Slice(s, func(i, j int) bool { return s[i].a < s[j].a })
	end := s[0].z
	for _, x := range s[1:] {
		if g := x.a - end; g > gap {
			gap, at = g, (x.a+end)/2
		}
		end = math.Max(end, x.z)
	}
	return at, gap
}

func split(l []Line, at float64, down bool) (a, b []Line) {
	for _, x := range l {
		if v := x.X0; !down && v < at || down && x.Y0 < at {
			a = append(a, x)
		} else {
			b = append(b, x)
		}
	}
	return a, b
}

// crossing finds where lines as wide as the page end and columns begin: 0 none.
func crossing(l []Line, size float64) float64 {
	s := append([]Line(nil), l...)
	sort.Slice(s, func(i, j int) bool { return s[i].Base < s[j].Base })
	if len(s) < 6 {
		return 0
	}
	for i := 1; i < len(s)-4 && i < 12; i++ {
		rest := s[i:]
		if _, g := gapIn(rest, false); g > size*0.9 {
			at, _ := gapIn(rest, false)
			a, b := split(rest, at, false)
			if tall(a) > 2 && tall(b) > 2 {
				return rest[0].Y0 - 0.01
			}
		}
	}
	return 0
}

// ---------------------------------------------------------------- paragraphs

// Para is a paragraph put together from lines.
type Para struct {
	Runs   []Run
	Head   int // 1 to 3: a heading; 0: text
	Center bool
	Mono   bool
	Y      float64 // where it begins on the page, 0 to 1
	open   bool    // its last line is full and ends in the middle: it may go on
	cont   bool    // it begins in the middle of a sentence
	item   bool    // it begins with a number or a dot
	x      float64
	size   float64
}

func (p *Para) Text() string {
	var b strings.Builder
	for _, r := range p.Runs {
		b.WriteString(r.Text)
	}
	return b.String()
}

// Body is the size of letters most of the text has.
func Body(sheets []*Sheet) float64 {
	n := map[int]int{}
	best, size := 0, 10.0
	for _, s := range sheets {
		for _, l := range s.Lines {
			k := int(l.Size*2 + 0.5)
			if n[k] += len(l.Text); n[k] > best {
				best, size = n[k], l.Size
			}
		}
	}
	return size
}

// Paras joins a page's lines to paragraphs. skip says which lines are the
// page's own head and foot.
func (s *Sheet) Paras(body float64, skip func(*Line) bool) []Para {
	var out []Para
	var cur *Para
	var last Line
	flush := func() {
		if cur != nil && strings.TrimSpace(cur.Text()) != "" {
			out = append(out, *cur)
		}
		cur = nil
	}
	// each block's own edges
	type edges struct {
		l, r, lead float64
		n          int
	}
	ed := map[int]*edges{}
	var prev *Line
	leads := map[int][]float64{}
	for i := range s.Lines {
		l := &s.Lines[i]
		if skip != nil && skip(l) {
			continue
		}
		e := ed[l.Block]
		if e == nil {
			e = &edges{l: l.X0, r: l.X1}
			ed[l.Block] = e
			prev = nil
		}
		e.l, e.r = math.Min(e.l, l.X0), math.Max(e.r, l.X1)
		e.n++
		if prev != nil && l.Base > prev.Base {
			leads[l.Block] = append(leads[l.Block], l.Base-prev.Base)
		}
		prev = l
	}
	for b, v := range leads {
		sort.Float64s(v)
		ed[b].lead = v[len(v)/2]
	}
	// a page of short blocks takes the width of the widest one beside it
	wide := 0.0
	for _, e := range ed {
		wide = math.Max(wide, e.r-e.l)
	}
	for i := range s.Lines {
		l := s.Lines[i]
		if skip != nil && skip(&l) {
			continue
		}
		e := ed[l.Block]
		head := 0
		if n := utf8.RuneCountInString(l.Text); n < 160 && hasLetters(l.Text) {
			switch {
			case l.Size > body*1.6:
				head = 1
			case l.Size > body*1.3:
				head = 2
			case l.Size > body*1.12 || l.Bold && n < 90 && !strings.HasSuffix(strings.TrimSpace(l.Text), "."):
				head = 3
			}
		}
		width := e.r - e.l
		if e.n == 1 {
			width = wide
		}
		fresh := cur == nil
		if !fresh {
			gap := l.Base - last.Base
			indent := l.X0 - e.l
			short := last.X1 < e.r-math.Max(width*0.12, l.Size*2)
			sameKind := cur.Head == head && math.Abs(l.Size-last.Size) < l.Size*0.12 && l.Mono == cur.Mono
			switch {
			case !sameKind, l.Mono:
				fresh = true
			case l.Block != last.Block:
				// from one column to the next a sentence may go on
				fresh = !(last.X1 >= ed[last.Block].r-l.Size*2 && begins(l.Text) == 0 && l.X0-e.l < l.Size*0.8 && head == 0)
			case gap <= 0:
				fresh = false
			case e.lead > 0 && gap > e.lead*1.35:
				fresh = true
			case head > 0:
				fresh = false
			case cur.item: // under a number or a dot its lines stand further in
				fresh = l.X0 < cur.x+l.Size*0.3 || short && begins(l.Text) == 1 && endsSentence(last.Text)
			case indent > l.Size*0.8 && last.X0-e.l < l.Size*0.5:
				fresh = true
			case short && !strings.HasSuffix(strings.TrimSpace(last.Text), "-"):
				fresh = true
			}
			if bullet(l.Text) {
				fresh = true
			}
		}
		if fresh {
			flush()
			cur = &Para{Head: head, Mono: l.Mono, Y: unit(l.Y0 / s.H), size: l.Size, cont: begins(l.Text) == 0, item: bullet(l.Text), x: l.X0}
			mid := (l.X0 + l.X1) / 2
			cur.Center = math.Abs(mid-s.W/2) < s.W*0.03 && l.X1-l.X0 < s.W*0.6 && l.X0 > e.l+l.Size && e.n > 1 || head > 0 && math.Abs(mid-s.W/2) < s.W*0.02 && l.X1-l.X0 < s.W*0.55
		}
		cur.add(l)
		cur.open = l.X1 > e.r-math.Max(width*0.06, l.Size*1.5) && !endsSentence(l.Text) && cur.Head == 0
		last = l
	}
	flush()
	return out
}

func (p *Para) add(l Line) {
	runs := append([]Run(nil), l.Runs...)
	if n := len(p.Runs); n > 0 && len(runs) > 0 {
		t := strings.TrimRight(p.Runs[n-1].Text, " ")
		first, _ := utf8.DecodeRuneInString(strings.TrimLeft(runs[0].Text, " "))
		if strings.HasSuffix(t, "-") && len(t) > 1 && unicode.IsLower(first) && !strings.HasSuffix(t, " -") {
			p.Runs[n-1].Text = strings.TrimSuffix(t, "-")
		} else {
			p.Runs[n-1].Text = t + " "
		}
		runs[0].Text = strings.TrimLeft(runs[0].Text, " ")
	}
	p.Runs = append(p.Runs, runs...)
}

// Goes says that b is the rest of a: one paragraph over two pages.
func (p *Para) Goes(b *Para) bool {
	return p.open && p.Head == 0 && b.Head == 0 && b.cont && !p.Mono && !b.Mono && math.Abs(p.size-b.size) < p.size*0.1
}

// Join adds b to the end.
func (p *Para) Join(b *Para) {
	p.add(Line{Runs: b.Runs})
	p.open = b.open
}

// begins: 1 a capital, a number or a sign, 0 a small letter.
func begins(s string) int {
	r, _ := utf8.DecodeRuneInString(strings.TrimLeft(s, " “\"'‘(«"))
	if unicode.IsLower(r) {
		return 0
	}
	return 1
}

func hasLetters(s string) bool {
	n := 0
	for _, r := range s {
		if unicode.IsLetter(r) {
			n++
		}
	}
	return n > 1
}

var numbered = regexp.MustCompile(`^(\(?\d{1,3}[.)]|\(?[a-zA-Z]\)|[ivx]{1,4}[.)])\s+\S`)

func bullet(s string) bool {
	s = strings.TrimLeft(s, " ")
	if numbered.MatchString(s) {
		return true
	}
	r, n := utf8.DecodeRuneInString(s)
	switch r {
	case '•', '◦', '▪', '●', '‣', '○', '■':
		return true
	case '–', '-', '*':
		return len(s) > n && s[n] == ' '
	}
	return false
}

func endsSentence(s string) bool {
	s = strings.TrimRight(s, " ”\"'’)»")
	return strings.HasSuffix(s, ".") || strings.HasSuffix(s, "!") || strings.HasSuffix(s, "?") || strings.HasSuffix(s, ":") || strings.HasSuffix(s, "…")
}
