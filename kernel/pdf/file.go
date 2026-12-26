package pdf

import (
	"bytes"
	"errors"
	"image"
	"io"
	"regexp"
	"sort"
	"strconv"
)

var (
	ErrBad      = errors.New("this isn't a PDF that can be read")
	ErrPassword = errors.New("this PDF asks for a password")
	errBig      = errors.New("too large")
)

const (
	maxObjects = 4 << 20
	maxStream  = 160 << 20 // unpacked
	keepObjs   = 6000
)

type xref struct {
	at  int64 // in the file; or which place in the stream in
	in  int   // the object stream it is in, 0 for the file itself
	gen int
	set bool
}

// Doc is an open file.
type Doc struct {
	Gone    func() bool // asked while a page is drawn: true ends it
	r       io.ReaderAt
	size    int64
	off     int64 // rubbish before %PDF
	xr      map[int]xref
	Trailer Dict
	crypt   *crypt
	objs    map[int]any
	busy    map[int]bool
	packs   []*pack // object streams, the last few
	rebuilt bool

	pages    []*Page
	fonts    map[Ref]*font
	layers   map[Ref]bool // optional parts that are not shown
	base     matrix       // the page's own, which patterns count from
	clipping *[]poly      // letters written to cut with
	pic      *picture     // the picture read last
	picOf    Ref
	picWant  [2]int
	shown    [][2]image.Rectangle // the photographs of the page drawn last, in its dots
	want     [2]int               // how many dots the picture read next will cover: no more are needed
	missed   map[string]int       // what a page has that can't be shown (page.go: Missed)
	std      func(name string, serif, bold, italic, mono bool) []byte
	stdF     map[string]*outline
}

type pack struct {
	n     int
	nums  []int
	offs  []int
	first int
	b     []byte
}

func (d *Doc) window(at int64, n int) []byte {
	at += d.off
	if at < 0 || at >= d.size {
		return nil
	}
	b := make([]byte, min(int64(n), d.size-at))
	m, _ := d.r.ReadAt(b, at)
	return b[:m]
}

// Open reads the file's list of objects. fonts gives a font file for the
// fonts a PDF names without having them inside; nil: none.
func Open(r io.ReaderAt, size int64, fonts func(name string, serif, bold, italic, mono bool) []byte) (d *Doc, err error) {
	defer func() {
		if x := recover(); x != nil {
			d, err = nil, ErrBad
		}
	}()
	d = &Doc{r: r, size: size, std: fonts}
	head := d.window(0, 1024)
	i := bytes.Index(head, []byte("%PDF-"))
	if i < 0 {
		return nil, ErrBad
	}
	d.reset()
	tail := d.window(max(0, size-2048), 2048)
	if j := bytes.LastIndex(tail, []byte("startxref")); j >= 0 {
		l := &lexer{b: tail, i: j + 9}
		if at, ok := l.token().(int); ok {
			if d.table(int64(at)) != nil && i > 0 { // counted from %PDF
				d.reset()
				d.off = int64(i)
				_ = d.table(int64(at))
			}
		}
	}
	if d.root() == nil {
		d.off = 0
		if err := d.rebuild(); err != nil {
			return nil, err
		}
	}
	if err := d.open(); err != nil {
		return nil, err
	}
	if len(d.pages) == 0 && !d.rebuilt {
		if err := d.rebuild(); err != nil {
			return nil, err
		}
		if err := d.open(); err != nil {
			return nil, err
		}
	}
	if len(d.pages) == 0 {
		return nil, ErrBad
	}
	return d, nil
}

func (d *Doc) reset() {
	d.xr, d.objs, d.busy, d.Trailer = map[int]xref{}, map[int]any{}, map[int]bool{}, Dict{}
	d.packs, d.fonts, d.crypt = nil, map[Ref]*font{}, nil
}

func (d *Doc) open() error {
	if err := d.unlock(); err != nil {
		return err
	}
	d.pages = nil
	d.hidden()
	d.pageTree()
	return nil
}

func (d *Doc) root() Dict {
	r, _ := d.get(d.Trailer["Root"]).(Dict)
	if r == nil || r["Pages"] == nil {
		return nil
	}
	return r
}

// table reads the cross-reference at at, and those before it.
func (d *Doc) table(at int64) error {
	seen := map[int64]bool{}
	for next := []int64{at}; len(next) > 0; {
		at, next = next[0], next[1:]
		if seen[at] || len(seen) > 1000 {
			continue
		}
		seen[at] = true
		t, err := d.section(at)
		if err != nil {
			return err
		}
		for k, v := range t {
			if _, ok := d.Trailer[k]; !ok {
				d.Trailer[k] = v
			}
		}
		if v, ok := t["XRefStm"].(int); ok {
			next = append(next, int64(v))
		}
		if v, ok := num(t["Prev"]); ok {
			next = append(next, int64(v))
		}
	}
	return nil
}

func (d *Doc) section(at int64) (Dict, error) {
	b := d.window(at, 64<<10)
	l := &lexer{b: b}
	if t := l.token(); t != cmd("xref") {
		if _, ok := t.(int); ok {
			return d.xrefStream(at)
		}
		return nil, ErrBad
	}
	pos := at + int64(l.i)
	for {
		b = d.window(pos, 256)
		l = &lexer{b: b}
		t := l.token()
		if t == cmd("trailer") {
			b = d.window(pos+int64(l.i), 64<<10)
			l = &lexer{b: b}
			t, _ := l.token().(Dict)
			if t == nil {
				return nil, ErrBad
			}
			return t, nil
		}
		from, ok1 := t.(int)
		n, ok2 := l.token().(int)
		if !ok1 || !ok2 || n < 0 || from < 0 || n > maxObjects {
			return nil, ErrBad
		}
		l.space()
		pos += int64(l.i)
		b = d.window(pos, n*20+20)
		l = &lexer{b: b}
		for i := 0; i < n; i++ {
			off, ok := l.token().(int)
			gen, _ := l.token().(int)
			kind, _ := l.token().(cmd)
			if !ok || kind != "n" && kind != "f" {
				return nil, ErrBad
			}
			if x := d.xr[from+i]; !x.set && len(d.xr) < maxObjects {
				if kind == "f" || off == 0 {
					d.xr[from+i] = xref{set: true, at: -1}
				} else {
					d.xr[from+i] = xref{at: int64(off), gen: gen, set: true}
				}
			}
		}
		l.space()
		pos += int64(l.i)
	}
}

func (d *Doc) xrefStream(at int64) (Dict, error) {
	v, _, err := d.objectAt(at, -1)
	s, ok := v.(*Stream)
	if err != nil || !ok {
		return nil, ErrBad
	}
	b, err := d.unpack(s, 64<<20, false)
	if err != nil && len(b) == 0 {
		return nil, err
	}
	var w [3]int
	wa, _ := s.D["W"].(Arr)
	if len(wa) < 3 {
		return nil, ErrBad
	}
	for i := range w {
		w[i], _ = wa[i].(int)
		if w[i] < 0 || w[i] > 8 {
			return nil, ErrBad
		}
	}
	row := w[0] + w[1] + w[2]
	if row == 0 {
		return nil, ErrBad
	}
	size, _ := s.D["Size"].(int)
	ranges, _ := s.D["Index"].(Arr)
	if len(ranges) < 2 {
		ranges = Arr{0, size}
	}
	field := func(b []byte) int64 {
		var v int64
		for _, c := range b {
			v = v<<8 | int64(c)
		}
		return v
	}
	for i := 0; i+1 < len(ranges); i += 2 {
		from, _ := ranges[i].(int)
		n, _ := ranges[i+1].(int)
		for k := 0; k < n && len(b) >= row; k++ {
			kind := int64(1)
			if w[0] > 0 {
				kind = field(b[:w[0]])
			}
			a, g := field(b[w[0]:w[0]+w[1]]), field(b[w[0]+w[1]:row])
			b = b[row:]
			if x := d.xr[from+k]; x.set || len(d.xr) >= maxObjects {
				continue
			}
			switch kind {
			case 1:
				d.xr[from+k] = xref{at: a, gen: int(g), set: true}
			case 2:
				d.xr[from+k] = xref{at: g, in: int(a), set: true}
			default:
				d.xr[from+k] = xref{at: -1, set: true}
			}
		}
	}
	return s.D, nil
}

// objectAt reads "n g obj …" at at; want is the number it should have, -1 any.
func (d *Doc) objectAt(at int64, want int) (any, int, error) {
	for win := 4 << 10; ; win *= 8 {
		b := d.window(at, win)
		l := &lexer{b: b}
		n, ok1 := l.token().(int)
		g, ok2 := l.token().(int)
		if !ok1 || !ok2 || l.token() != cmd("obj") || want >= 0 && n != want {
			return nil, 0, ErrBad
		}
		v := l.token()
		if l.i >= len(b) && int64(len(b)) == int64(win) && win < 32<<20 { // it goes on behind the window
			continue
		}
		switch t := v.(type) {
		case eof, closer:
			return nil, n, nil
		case cmd: // "endobj": empty
			return nil, n, nil
		case int:
			// a number, or a reference
			save := l.i
			if g2, ok := l.token().(int); ok && l.token() == cmd("R") {
				return Ref{t, g2}, n, nil
			}
			l.i = save
		case Dict:
			save := l.i
			if l.token() == cmd("stream") {
				i := l.i
				if i < len(b) && b[i] == '\r' {
					i++
				}
				if i < len(b) && b[i] == '\n' {
					i++
				}
				s := &Stream{D: t, ref: Ref{n, g}, at: at + int64(i)}
				s.n = d.streamLen(s)
				return s, n, nil
			}
			l.i = save
		}
		return v, n, nil
	}
}

var endStream = []byte("endstream")

// streamLen is how long the stream is: what it says when the end is there,
// or up to where the end is found.
func (d *Doc) streamLen(s *Stream) int64 {
	if n, ok := d.get(s.D["Length"]).(int); ok && n >= 0 && s.at+int64(n) <= d.size-d.off {
		b := d.window(s.at+int64(n), 32)
		if t := bytes.TrimLeft(b, "\r\n \t\x00"); bytes.HasPrefix(t, endStream) || bytes.HasPrefix(t, []byte("endobj")) {
			return int64(n)
		}
	}
	for at := s.at; ; {
		b := d.window(at, 64<<10)
		if i := bytes.Index(b, endStream); i >= 0 {
			e := at + int64(i)
			return max(0, e-s.at-int64(i-len(trimEOL(b[:i]))))
		}
		if len(b) < 64<<10 {
			return max(0, d.size-d.off-s.at)
		}
		at += int64(len(b) - 16)
	}
}

// get follows references to the object itself.
func (d *Doc) get(v any) any {
	for i := 0; i < 30; i++ {
		r, ok := v.(Ref)
		if !ok {
			return v
		}
		v = d.load(r.N)
	}
	return nil
}

func (d *Doc) load(n int) any {
	if v, ok := d.objs[n]; ok {
		return v
	}
	x, ok := d.xr[n]
	if !ok || x.at < 0 || d.busy[n] {
		return nil
	}
	d.busy[n] = true
	defer delete(d.busy, n)
	var v any
	if x.in > 0 {
		v = d.packed(x.in, n)
	} else {
		var err error
		if v, _, err = d.objectAt(x.at, n); err != nil {
			if !d.rebuilt && d.pages == nil { // the list is wrong: look for every object
				if d.rebuild() == nil {
					delete(d.busy, n)
					return d.load(n)
				}
			}
			return nil
		}
		if d.crypt != nil {
			v = d.crypt.open(v, n, x.gen)
		}
	}
	if len(d.objs) > keepObjs {
		d.objs = map[int]any{}
	}
	d.objs[n] = v
	return v
}

func (d *Doc) packed(in, n int) any {
	var p *pack
	for _, q := range d.packs {
		if q.n == in {
			p = q
		}
	}
	if p == nil {
		x := d.xr[in]
		if x.in > 0 || x.at < 0 || !x.set {
			return nil
		}
		s, _ := d.load(in).(*Stream)
		if s == nil {
			return nil
		}
		b, _ := d.unpack(s, 64<<20, true)
		cnt, _ := d.get(s.D["N"]).(int)
		first, _ := d.get(s.D["First"]).(int)
		if first < 0 || first > len(b) {
			return nil
		}
		p = &pack{n: in, b: b, first: first}
		l := &lexer{b: b[:first]}
		for i := 0; i < cnt; i++ {
			a, ok1 := l.token().(int)
			o, ok2 := l.token().(int)
			if !ok1 || !ok2 {
				break
			}
			p.nums, p.offs = append(p.nums, a), append(p.offs, o)
		}
		if d.packs = append(d.packs, p); len(d.packs) > 4 {
			d.packs = d.packs[1:]
		}
	}
	for i, m := range p.nums {
		if m == n && p.offs[i] >= 0 && p.first+p.offs[i] < len(p.b) {
			l := &lexer{b: p.b, i: p.first + p.offs[i]}
			v := l.token()
			if a, ok := v.(int); ok {
				save := l.i
				if g, ok := l.token().(int); ok && l.token() == cmd("R") {
					return Ref{a, g}
				}
				l.i = save
			}
			switch v.(type) {
			case eof, closer, cmd:
				return nil
			}
			return v
		}
	}
	return nil
}

var (
	objHead = regexp.MustCompile(`(?:^|[\r\n\s])(\d{1,10})\s+(\d{1,5})\s+obj\b`)
	trailer = []byte("trailer")
)

// rebuild looks through the whole file for objects: for files whose list is
// broken or missing.
func (d *Doc) rebuild() error {
	d.reset()
	d.rebuilt = true
	const win = 1 << 20
	var packs []int
	for at := int64(0); at < d.size; at += win - 256 {
		b := d.window(at, win)
		for _, m := range objHead.FindAllSubmatchIndex(b, -1) {
			n, _ := strconv.Atoi(string(b[m[2]:m[3]]))
			g, _ := strconv.Atoi(string(b[m[4]:m[5]]))
			if len(d.xr) < maxObjects {
				d.xr[n] = xref{at: at + int64(m[2]), gen: g, set: true} // the last one counts
			}
			if h := b[m[1]:min(len(b), m[1]+200)]; bytes.Contains(h, []byte("/ObjStm")) && len(packs) < 100000 {
				packs = append(packs, n)
			}
		}
		for i := 0; ; {
			j := bytes.Index(b[i:], trailer)
			if j < 0 {
				break
			}
			i += j + len(trailer)
			l := &lexer{b: b, i: i}
			if t, ok := l.token().(Dict); ok {
				for k, v := range t {
					d.Trailer[k] = v
				}
			}
		}
		if len(b) < win {
			break
		}
	}
	// a file with streams for its list has no trailer: take theirs, and what is packed
	nums := make([]int, 0, len(d.xr))
	for n := range d.xr {
		nums = append(nums, n)
	}
	sort.Ints(nums)
	for _, n := range nums {
		h := d.window(d.xr[n].at, 400)
		if bytes.Contains(h, []byte("/XRef")) {
			if v, _, err := d.objectAt(d.xr[n].at, n); err == nil {
				if s, ok := v.(*Stream); ok {
					for _, k := range []string{"Root", "Encrypt", "ID", "Info"} {
						if s.D[k] != nil {
							d.Trailer[k] = s.D[k]
						}
					}
				}
			}
		}
	}
	if err := d.unlock(); err != nil {
		return err
	}
	for _, n := range packs {
		if s, ok := d.load(n).(*Stream); ok {
			b, _ := d.unpack(s, 64<<20, true)
			cnt, _ := d.get(s.D["N"]).(int)
			l := &lexer{b: b}
			for i := 0; i < cnt; i++ {
				a, ok := l.token().(int)
				_, ok2 := l.token().(int)
				if !ok || !ok2 {
					break
				}
				if _, have := d.xr[a]; !have && len(d.xr) < maxObjects {
					d.xr[a] = xref{at: int64(i), in: n, set: true}
				}
			}
		}
	}
	if d.root() == nil { // no trailer at all: the catalogue by its look
		delete(d.Trailer, "Root")
		for _, n := range nums {
			if c, ok := d.load(n).(Dict); ok && c["Type"] == Name("Catalog") {
				d.Trailer["Root"] = Ref{n, 0}
			}
		}
	}
	if d.root() == nil {
		return ErrBad
	}
	return nil
}

// short ways to an entry of the right kind
func (d *Doc) dict(v any) Dict {
	switch v := d.get(v).(type) {
	case Dict:
		return v
	case *Stream:
		return v.D
	}
	return nil
}
func (d *Doc) arr(v any) Arr       { a, _ := d.get(v).(Arr); return a }
func (d *Doc) name(v any) string   { n, _ := d.get(v).(Name); return string(n) }
func (d *Doc) int(v any) int       { f, _ := num(d.get(v)); return int(f) }
func (d *Doc) float(v any) float64 { f, _ := num(d.get(v)); return f }
func (d *Doc) floats(v any) []float64 {
	a := d.arr(v)
	if a == nil {
		return nil
	}
	out := make([]float64, len(a))
	for i := range a {
		out[i] = d.float(a[i])
	}
	return out
}
