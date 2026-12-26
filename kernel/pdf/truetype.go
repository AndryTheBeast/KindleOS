package pdf

import (
	"encoding/binary"
	"strings"
)

// outline is a font's glyphs, whatever its format.
type outline struct {
	n     int
	em    matrix // from the font's units to 1 for its size
	names map[string]int
	enc   *encoding // the font's own, for a font that has one
	cids  map[int]int
	tt    *trueType
	draw  func(gid int, out *path)
	adv   func(gid int) float64 // in the font's units, -1: not known
	cache map[int]*path
	cost  int
}

func (o *outline) glyph(gid int) *path {
	if p, ok := o.cache[gid]; ok {
		return p
	}
	p := &path{}
	func() {
		defer func() { _ = recover() }() // a broken glyph is empty, the page goes on
		o.draw(gid, p)
	}()
	if o.cost += len(p.pt); o.cost > 60000 || o.cache == nil {
		o.cache, o.cost = map[int]*path{}, len(p.pt)
	}
	o.cache[gid] = p
	return p
}

type table struct{ at, n int }

type trueType struct {
	b      []byte
	tabs   map[string]table
	long   bool
	nHM    int
	uni    func(rune) int // the letters' table (3,1) or (0,x)
	sym    func(rune) int // (3,0)
	mac    func(rune) int // (1,0)
	glyphs int
}

func u16(b []byte, i int) int {
	if i < 0 || i+2 > len(b) {
		return 0
	}
	return int(binary.BigEndian.Uint16(b[i:]))
}
func i16(b []byte, i int) int { return int(int16(u16(b, i))) }
func u32(b []byte, i int) int {
	if i < 0 || i+4 > len(b) {
		return 0
	}
	return int(binary.BigEndian.Uint32(b[i:]) & 0x7fffffff)
}

func (t *trueType) tab(name string) []byte {
	x, ok := t.tabs[name]
	if !ok {
		return nil
	}
	return t.b[x.at : x.at+x.n]
}

func openFont(b []byte) (o *outline) {
	defer func() {
		if recover() != nil {
			o = nil
		}
	}()
	if len(b) < 12 {
		return nil
	}
	switch string(b[:4]) {
	case "\x00\x01\x00\x00", "true", "OTTO", "ttcf":
		return openTrueType(b)
	}
	if b[0] == 0x80 || strings.HasPrefix(string(b[:min(len(b), 64)]), "%!") {
		return openType1(b)
	}
	if b[0] == 1 && b[1] <= 5 {
		return openCFF(b)
	}
	if o := openTrueType(b); o != nil {
		return o
	}
	return openType1(b)
}

func openTrueType(b []byte) *outline {
	at := 0
	if string(b[:4]) == "ttcf" {
		at = u32(b, 12)
	}
	t := &trueType{b: b, tabs: map[string]table{}}
	n := u16(b, at+4)
	for i := 0; i < n && at+28+16*i <= len(b); i++ {
		e := b[at+12+16*i:]
		x := table{u32(e, 8), u32(e, 12)}
		if x.at > len(b) {
			continue
		}
		x.n = min(x.n, len(b)-x.at)
		t.tabs[string(e[:4])] = x
	}
	t.cmaps()
	if cff := t.tab("CFF "); cff != nil {
		o := openCFF(cff)
		if o != nil {
			o.tt = t
		}
		return o
	}
	head, loca, glyf := t.tab("head"), t.tab("loca"), t.tab("glyf")
	if len(loca) == 0 || glyf == nil {
		return nil
	}
	upm := float64(u16(head, 18))
	if upm == 0 {
		upm = 1000
	}
	t.long = u16(head, 50) != 0
	t.glyphs = u16(t.tab("maxp"), 4)
	if n := len(loca)/map[bool]int{true: 4, false: 2}[t.long] - 1; t.glyphs == 0 || t.glyphs > n {
		t.glyphs = max(0, n)
	}
	t.nHM = u16(t.tab("hhea"), 34)
	o := &outline{n: t.glyphs, em: matrix{1 / upm, 0, 0, 1 / upm, 0, 0}, tt: t}
	o.draw = func(g int, p *path) { t.draw(g, identity, p, 0) }
	hmtx := t.tab("hmtx")
	o.adv = func(g int) float64 {
		if t.nHM == 0 || len(hmtx) < 4 {
			return -1
		}
		return float64(u16(hmtx, 4*min(g, t.nHM-1)))
	}
	o.names = t.postNames()
	return o
}

func (t *trueType) cmaps() {
	c := t.tab("cmap")
	for i := 0; i < u16(c, 2); i++ {
		p, e, at := u16(c, 4+8*i), u16(c, 6+8*i), u32(c, 8+8*i)
		if at >= len(c) || at == 0 {
			continue
		}
		f := cmapTable(c[at:])
		if f == nil {
			continue
		}
		switch {
		case p == 3 && (e == 1 || e == 10), p == 0:
			t.uni = f
		case p == 3 && e == 0:
			t.sym = f
		case p == 1:
			t.mac = f
		}
	}
}

func cmapTable(b []byte) func(rune) int {
	switch u16(b, 0) {
	case 0:
		return func(r rune) int {
			if r < 0 || r > 255 || 6+int(r) >= len(b) {
				return 0
			}
			return int(b[6+r])
		}
	case 4:
		n := u16(b, 6) / 2
		end, start, delta, off := 14, 16+2*n, 16+4*n, 16+6*n
		return func(r rune) int {
			if r > 0xffff || r < 0 {
				return 0
			}
			c := int(r)
			lo, hi := 0, n
			for lo < hi {
				m := (lo + hi) / 2
				if u16(b, end+2*m) < c {
					lo = m + 1
				} else {
					hi = m
				}
			}
			if lo >= n || u16(b, start+2*lo) > c {
				return 0
			}
			o := u16(b, off+2*lo)
			if o == 0 {
				return (c + u16(b, delta+2*lo)) & 0xffff
			}
			g := u16(b, off+2*lo+o+2*(c-u16(b, start+2*lo)))
			if g == 0 {
				return 0
			}
			return (g + u16(b, delta+2*lo)) & 0xffff
		}
	case 6:
		first, n := u16(b, 6), u16(b, 8)
		return func(r rune) int {
			if int(r) < first || int(r) >= first+n {
				return 0
			}
			return u16(b, 10+2*(int(r)-first))
		}
	case 12:
		n := min(u32(b, 12), len(b)/12)
		return func(r rune) int {
			lo, hi := 0, n
			for lo < hi {
				m := (lo + hi) / 2
				if u32(b, 20+12*m) < int(r) {
					lo = m + 1
				} else {
					hi = m
				}
			}
			if lo >= n || u32(b, 16+12*lo) > int(r) {
				return 0
			}
			return u32(b, 24+12*lo) + int(r) - u32(b, 16+12*lo)
		}
	}
	return nil
}

func (t *trueType) postNames() map[string]int {
	b := t.tab("post")
	if u32(b, 0) != 0x20000 {
		return nil
	}
	n := u16(b, 32)
	var own []string
	for i := 34 + 2*n; i < len(b); {
		l := int(b[i])
		if i+1+l > len(b) {
			break
		}
		own = append(own, string(b[i+1:i+1+l]))
		i += 1 + l
	}
	out := map[string]int{}
	for g := 0; g < n; g++ {
		if k := u16(b, 34+2*g) - 258; k >= 0 && k < len(own) {
			if _, ok := out[own[k]]; !ok {
				out[own[k]] = g
			}
		}
	}
	return out
}

func (t *trueType) draw(g int, m matrix, out *path, deep int) {
	loca, glyf := t.tab("loca"), t.tab("glyf")
	var a, e int
	if g < 0 || g >= t.glyphs {
		return
	}
	if t.long {
		a, e = u32(loca, 4*g), u32(loca, 4*g+4)
	} else {
		a, e = 2*u16(loca, 2*g), 2*u16(loca, 2*g+2)
	}
	if e <= a || a >= len(glyf) {
		return
	}
	b := glyf[a:min(e, len(glyf))]
	n := i16(b, 0)
	if n < 0 {
		if deep > 6 {
			return
		}
		for i, more := 10, 0; more < 64; more++ {
			flags, sub := u16(b, i), u16(b, i+2)
			i += 4
			var dx, dy float64
			if flags&1 != 0 {
				dx, dy = float64(i16(b, i)), float64(i16(b, i+2))
				i += 4
			} else {
				if i+2 > len(b) {
					return
				}
				dx, dy = float64(int8(b[i])), float64(int8(b[i+1]))
				i += 2
			}
			if flags&2 == 0 {
				dx, dy = 0, 0 // (points put on points: next to never)
			}
			s := matrix{1, 0, 0, 1, dx, dy}
			f := func(i int) float64 { return float64(i16(b, i)) / 16384 }
			switch {
			case flags&8 != 0:
				s[0], s[3] = f(i), f(i)
				i += 2
			case flags&0x40 != 0:
				s[0], s[3] = f(i), f(i+2)
				i += 4
			case flags&0x80 != 0:
				s[0], s[1], s[2], s[3] = f(i), f(i+2), f(i+4), f(i+6)
				i += 8
			}
			t.draw(sub, s.mul(m), out, deep+1)
			if flags&0x20 == 0 || i >= len(b) {
				return
			}
		}
		return
	}
	i := 10 + 2*n
	np := 0
	if n > 0 {
		np = u16(b, 10+2*(n-1)) + 1
	}
	i += 2 + u16(b, i)
	flags := make([]byte, 0, np)
	for len(flags) < np {
		if i >= len(b) {
			return
		}
		f := b[i]
		i++
		flags = append(flags, f)
		if f&8 != 0 && i < len(b) {
			for k := int(b[i]); k > 0 && len(flags) < np; k-- {
				flags = append(flags, f)
			}
			i++
		}
	}
	xs, ys := make([]float64, np), make([]float64, np)
	read := func(v []float64, short, same byte) {
		at := 0
		for k := range v {
			f := flags[k]
			switch {
			case f&short != 0:
				if i >= len(b) {
					return
				}
				d := int(b[i])
				i++
				if f&same == 0 {
					d = -d
				}
				at += d
			case f&same == 0:
				at += i16(b, i)
				i += 2
			}
			v[k] = float64(at)
		}
	}
	read(xs, 2, 16)
	read(ys, 4, 32)
	for k := range xs {
		xs[k], ys[k] = m.at(xs[k], ys[k])
	}
	from := 0
	for c := 0; c < n; c++ {
		end := u16(b, 10+2*c)
		if end < from || end >= np {
			return
		}
		quads(xs[from:end+1], ys[from:end+1], flags[from:end+1], out)
		from = end + 1
	}
}

// quads writes one closed line of TrueType's points.
func quads(x, y []float64, f []byte, out *path) {
	n := len(x)
	if n < 2 {
		return
	}
	on := func(i int) bool { return f[i%n]&1 != 0 }
	p := func(i int) point { return point{x[i%n], y[i%n]} }
	mid := func(a, b point) point { return point{(a.x + b.x) / 2, (a.y + b.y) / 2} }
	s := 0
	var start point
	for s < n && !on(s) {
		s++
	}
	if s == n {
		s = 0
		start = mid(p(n-1), p(0))
	} else {
		start = p(s)
		s++
	}
	out.move(start.x, start.y)
	cur := start
	quad := func(c, e point) {
		out.curve(cur.x+(c.x-cur.x)*2/3, cur.y+(c.y-cur.y)*2/3, e.x+(c.x-e.x)*2/3, e.y+(c.y-e.y)*2/3, e.x, e.y)
		cur = e
	}
	var ctl point
	have := false
	for k := 0; k < n; k++ {
		i := s + k
		q := p(i)
		switch {
		case on(i) && have:
			quad(ctl, q)
			have = false
		case on(i):
			out.line(q.x, q.y)
			cur = q
		case have:
			quad(ctl, mid(ctl, q))
			ctl = q
		default:
			ctl, have = q, true
		}
	}
	if have {
		quad(ctl, start)
	}
	out.close()
}
