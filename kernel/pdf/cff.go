package pdf

import (
	"math"
	"strconv"
)

// CFF fonts (Type 1C, CIDFontType0C, OpenType) and their charstrings.

type cffIndex struct {
	b    []byte
	offs []int
}

func (x *cffIndex) at(i int) []byte {
	if i < 0 || i+1 >= len(x.offs) || x.offs[i+1] < x.offs[i] || x.offs[i+1] > len(x.b) {
		return nil
	}
	return x.b[x.offs[i]:x.offs[i+1]]
}
func (x *cffIndex) len() int { return max(0, len(x.offs)-1) }

func readIndex(b []byte, i int) (*cffIndex, int) {
	n := u16(b, i)
	if n == 0 {
		return &cffIndex{}, i + 2
	}
	if i+3 > len(b) {
		return &cffIndex{}, len(b)
	}
	size := int(b[i+2])
	x := &cffIndex{b: b}
	base := i + 3 + (n+1)*size - 1
	if size < 1 || size > 4 || base > len(b) {
		return &cffIndex{}, len(b)
	}
	for k := 0; k <= n; k++ {
		v := 0
		for _, c := range b[i+3+k*size : i+3+(k+1)*size] {
			v = v<<8 | int(c)
		}
		x.offs = append(x.offs, min(base+v, len(b)))
	}
	return x, x.offs[n]
}

type cffDict map[int][]float64 // operator (12 x: 1200+x)

func readCFFDict(b []byte) cffDict {
	d := cffDict{}
	var st []float64
	for i := 0; i < len(b); {
		c := int(b[i])
		i++
		switch {
		case c <= 21:
			if c == 12 && i < len(b) {
				c = 1200 + int(b[i])
				i++
			}
			d[c] = st
			st = nil
		case c == 28:
			st = append(st, float64(i16(b, i)))
			i += 2
		case c == 29:
			if i+4 > len(b) {
				return d
			}
			st = append(st, float64(int32(uint32(b[i])<<24|uint32(b[i+1])<<16|uint32(b[i+2])<<8|uint32(b[i+3]))))
			i += 4
		case c == 30:
			s := ""
			for end := false; !end && i < len(b); i++ {
				for _, h := range []byte{b[i] >> 4, b[i] & 15} {
					switch {
					case h < 10:
						s += string('0' + rune(h))
					case h == 10:
						s += "."
					case h == 11:
						s += "E"
					case h == 12:
						s += "E-"
					case h == 14:
						s += "-"
					case h == 15:
						end = true
					}
					if end {
						break
					}
				}
			}
			v, _ := strconv.ParseFloat(s, 64)
			st = append(st, v)
		case c >= 32 && c <= 246:
			st = append(st, float64(c-139))
		case c >= 247 && c <= 254 && i < len(b):
			if c <= 250 {
				st = append(st, float64((c-247)*256+int(b[i])+108))
			} else {
				st = append(st, float64(-(c-251)*256-int(b[i])-108))
			}
			i++
		}
		if len(st) > 100 {
			return d
		}
	}
	return d
}

func (d cffDict) one(op, def int) int {
	if v := d[op]; len(v) > 0 {
		return int(v[0])
	}
	return def
}

type cffPriv struct {
	subrs    *cffIndex
	def, nom float64
}

func openCFF(b []byte) *outline {
	if len(b) < 4 {
		return nil
	}
	_, i := readIndex(b, int(b[2]))
	tops, i := readIndex(b, i)
	strs, i := readIndex(b, i)
	gsubrs, _ := readIndex(b, i)
	top := readCFFDict(tops.at(0))
	cs, _ := readIndex(b, top.one(17, len(b)))
	if cs.len() == 0 {
		return nil
	}
	priv := func(d cffDict) *cffPriv {
		p := &cffPriv{subrs: &cffIndex{}}
		if v := d[18]; len(v) == 2 {
			n, at := int(v[0]), int(v[1])
			if at >= 0 && n >= 0 && at+n <= len(b) {
				pd := readCFFDict(b[at : at+n])
				if v := pd[20]; len(v) > 0 {
					p.def = v[0]
				}
				if v := pd[21]; len(v) > 0 {
					p.nom = v[0]
				}
				if o := pd.one(19, 0); o > 0 {
					p.subrs, _ = readIndex(b, at+o)
				}
			}
		}
		return p
	}
	o := &outline{n: cs.len(), em: matrix{0.001, 0, 0, 0.001, 0, 0}}
	if m := top[1207]; len(m) == 6 {
		o.em = toMatrix(m)
	}
	name := func(sid int) string {
		if sid < len(cffNames) {
			return cffNames[sid]
		}
		return string(strs.at(sid - len(cffNames)))
	}
	// which name (or CID) each glyph has
	charset := make([]int, cs.len())
	cid := top[1230] != nil
	switch at := top.one(15, 0); {
	case at <= 2:
		for g := range charset {
			charset[g] = g
		}
	case at < len(b):
		f := b[at]
		at++
		for g := 1; g < len(charset) && at < len(b); {
			if f == 0 {
				charset[g] = u16(b, at)
				at += 2
				g++
				continue
			}
			first, left := u16(b, at), 0
			at += 2
			if f == 1 {
				if at >= len(b) {
					break
				}
				left = int(b[at])
				at++
			} else {
				left = u16(b, at)
				at += 2
			}
			for ; left >= 0 && g < len(charset); left-- {
				charset[g] = first
				first++
				g++
			}
		}
	}
	var fds []*cffPriv
	var ems []matrix
	sel := func(int) int { return 0 }
	if cid {
		o.cids = map[int]int{}
		for g, c := range charset {
			if _, ok := o.cids[c]; !ok || g > 0 && c > 0 {
				o.cids[c] = g
			}
		}
		fa, _ := readIndex(b, top.one(1236, len(b)))
		for k := 0; k < fa.len(); k++ {
			fd := readCFFDict(fa.at(k))
			fds = append(fds, priv(fd))
			em := identity
			if m := fd[1207]; len(m) == 6 {
				em = toMatrix(m)
				if top[1207] == nil { // the size is said here, not above
					em = em.mul(matrix{1000, 0, 0, 1000, 0, 0})
				}
			}
			ems = append(ems, em)
		}
		at := top.one(1237, 0)
		if at > 0 && at < len(b) {
			if b[at] == 0 {
				sel = func(g int) int {
					if at+1+g < len(b) {
						return int(b[at+1+g])
					}
					return 0
				}
			} else {
				n := u16(b, at+1)
				sel = func(g int) int {
					lo, hi := 0, n
					for lo < hi {
						m := (lo + hi) / 2
						if u16(b, at+3+3*m) <= g {
							lo = m + 1
						} else {
							hi = m
						}
					}
					if k := at + 3 + 3*(lo-1) + 2; lo > 0 && k < len(b) {
						return int(b[k])
					}
					return 0
				}
			}
		}
	} else {
		fds = []*cffPriv{priv(top)}
		o.names = map[string]int{}
		for g := len(charset) - 1; g >= 0; g-- {
			o.names[name(charset[g])] = g
		}
		o.enc = &encoding{}
		at := top.one(16, 0)
		if at <= 1 {
			encOnce.Do(loadEncodings)
			*o.enc = encStd
		} else if at < len(b) {
			f := b[at]
			n := 0
			if at+1 < len(b) {
				n = int(b[at+1])
			}
			at += 2
			g := 1
			for k := 0; k < n; k++ {
				if f&0x7f == 0 {
					if at < len(b) && g < len(charset) {
						o.enc[b[at]] = name(charset[g])
					}
					at++
					g++
				} else if at+1 < len(b) {
					for c := int(b[at]); c <= int(b[at])+int(b[at+1]) && c < 256 && g < len(charset); c++ {
						o.enc[c] = name(charset[g])
						g++
					}
					at += 2
				}
			}
			if f&0x80 != 0 && at < len(b) {
				n := int(b[at])
				for k := 0; k < n && at+3+3*k < len(b); k++ {
					o.enc[b[at+1+3*k]] = name(u16(b, at+2+3*k))
				}
			}
		}
	}
	if len(fds) == 0 {
		fds = []*cffPriv{{subrs: &cffIndex{}}}
	}
	o.draw = func(g int, p *path) {
		k := sel(g)
		if k >= len(fds) {
			k = 0
		}
		t := &type2{global: gsubrs, local: fds[k].subrs, p: p}
		t.seac = func(code int) []byte {
			encOnce.Do(loadEncodings)
			if g, ok := o.names[encStd[code&255]]; ok {
				return cs.at(g)
			}
			return nil
		}
		t.run(cs.at(g), 0)
		p.close()
		if k < len(ems) && ems[k] != identity {
			for i := range p.pt {
				p.pt[i].x, p.pt[i].y = ems[k].at(p.pt[i].x, p.pt[i].y)
			}
		}
	}
	o.adv = func(g int) float64 { return -1 }
	return o
}

type type2 struct {
	global, local *cffIndex
	p             *path
	st            []float64
	x, y          float64
	hints         int
	width, open   bool
	done          bool
	steps         int
	trans         [32]float64
	seac          func(int) []byte
}

func bias(x *cffIndex) int {
	switch n := x.len(); {
	case n < 1240:
		return 107
	case n < 33900:
		return 1131
	}
	return 32768
}

func (t *type2) move(dx, dy float64) {
	if t.open {
		t.p.close()
	}
	t.open = true
	t.x += dx
	t.y += dy
	t.p.move(t.x, t.y)
}
func (t *type2) line(dx, dy float64) {
	t.x += dx
	t.y += dy
	t.p.line(t.x, t.y)
}
func (t *type2) curve(a, b, c, d, e, f float64) {
	x1, y1 := t.x+a, t.y+b
	x2, y2 := x1+c, y1+d
	t.x, t.y = x2+e, y2+f
	t.p.curve(x1, y1, x2, y2, t.x, t.y)
}

func (t *type2) run(b []byte, deep int) {
	if deep > 12 {
		return
	}
	odd := func(n int) { // the width stands before the first command, when it does
		if !t.width {
			t.width = true
			if len(t.st) > n {
				t.st = t.st[len(t.st)-n:]
			}
		}
	}
	pop := func() float64 {
		if len(t.st) == 0 {
			return 0
		}
		v := t.st[len(t.st)-1]
		t.st = t.st[:len(t.st)-1]
		return v
	}
	for i := 0; i < len(b) && !t.done; {
		if t.steps++; t.steps > 200000 {
			t.done = true
			return
		}
		c := int(b[i])
		i++
		s := t.st
		switch {
		case c == 28:
			t.st = append(t.st, float64(i16(b, i)))
			i += 2
			continue
		case c >= 32 && c <= 246:
			t.st = append(t.st, float64(c-139))
			continue
		case c >= 247 && c <= 254:
			if i >= len(b) {
				return
			}
			if c <= 250 {
				t.st = append(t.st, float64((c-247)*256+int(b[i])+108))
			} else {
				t.st = append(t.st, float64(-(c-251)*256-int(b[i])-108))
			}
			i++
			continue
		case c == 255:
			t.st = append(t.st, float64(i16(b, i))+float64(u16(b, i+2))/65536)
			i += 4
			continue
		}
		if len(t.st) > 200 {
			t.done = true
			return
		}
		switch c {
		case 1, 3, 18, 23: // hints
			if !t.width {
				t.width = true
			}
			t.hints += len(s) / 2
			t.st = t.st[:0]
		case 19, 20:
			t.width = true
			t.hints += len(s) / 2
			i += (t.hints + 7) / 8
			t.st = t.st[:0]
		case 21:
			odd(2)
			if s = t.st; len(s) >= 2 {
				t.move(s[0], s[1])
			}
			t.st = t.st[:0]
		case 22:
			odd(1)
			if s = t.st; len(s) >= 1 {
				t.move(s[0], 0)
			}
			t.st = t.st[:0]
		case 4:
			odd(1)
			if s = t.st; len(s) >= 1 {
				t.move(0, s[0])
			}
			t.st = t.st[:0]
		case 5:
			for ; len(s) >= 2; s = s[2:] {
				t.line(s[0], s[1])
			}
			t.st = t.st[:0]
		case 6, 7:
			for h := c == 6; len(s) > 0; s, h = s[1:], !h {
				if h {
					t.line(s[0], 0)
				} else {
					t.line(0, s[0])
				}
			}
			t.st = t.st[:0]
		case 8:
			for ; len(s) >= 6; s = s[6:] {
				t.curve(s[0], s[1], s[2], s[3], s[4], s[5])
			}
			t.st = t.st[:0]
		case 24:
			for ; len(s) >= 8; s = s[6:] {
				t.curve(s[0], s[1], s[2], s[3], s[4], s[5])
			}
			if len(s) >= 2 {
				t.line(s[0], s[1])
			}
			t.st = t.st[:0]
		case 25:
			for ; len(s) >= 8; s = s[2:] {
				t.line(s[0], s[1])
			}
			if len(s) >= 6 {
				t.curve(s[0], s[1], s[2], s[3], s[4], s[5])
			}
			t.st = t.st[:0]
		case 26:
			d := 0.0
			if len(s)%4 == 1 {
				d, s = s[0], s[1:]
			}
			for ; len(s) >= 4; s = s[4:] {
				t.curve(d, s[0], s[1], s[2], 0, s[3])
				d = 0
			}
			t.st = t.st[:0]
		case 27:
			d := 0.0
			if len(s)%4 == 1 {
				d, s = s[0], s[1:]
			}
			for ; len(s) >= 4; s = s[4:] {
				t.curve(s[0], d, s[1], s[2], s[3], 0)
				d = 0
			}
			t.st = t.st[:0]
		case 30, 31:
			for h := c == 31; len(s) >= 4; s, h = s[4:], !h {
				last := 0.0
				if len(s) == 5 {
					last = s[4]
				}
				if h {
					t.curve(s[0], 0, s[1], s[2], last, s[3])
				} else {
					t.curve(0, s[0], s[1], s[2], s[3], last)
				}
			}
			t.st = t.st[:0]
		case 10, 29:
			x := t.local
			if c == 29 {
				x = t.global
			}
			t.run(x.at(int(pop())+bias(x)), deep+1)
		case 11:
			return
		case 14:
			if n := len(t.st); n >= 4 && t.seac != nil { // two glyphs, one the accent
				s := t.st[n-4:]
				base, acc := t.seac(int(s[2])), t.seac(int(s[3]))
				dx, dy := s[0], s[1]
				f := t.seac
				for k, g := range [][]byte{base, acc} {
					u := &type2{global: t.global, local: t.local, p: t.p, seac: nil}
					if k == 1 {
						u.x, u.y = dx, dy
					}
					u.run(g, deep+1)
					t.p.close()
				}
				t.seac = f
			}
			t.done = true
			return
		case 12:
			if i >= len(b) {
				return
			}
			e := b[i]
			i++
			switch e {
			case 34:
				if len(s) >= 7 {
					y := t.y
					t.curve(s[0], 0, s[1], s[2], s[3], 0)
					t.curve(s[4], 0, s[5], y-t.y, s[6], 0)
				}
				t.st = t.st[:0]
			case 35:
				if len(s) >= 12 {
					t.curve(s[0], s[1], s[2], s[3], s[4], s[5])
					t.curve(s[6], s[7], s[8], s[9], s[10], s[11])
				}
				t.st = t.st[:0]
			case 36:
				if len(s) >= 9 {
					y := t.y
					t.curve(s[0], s[1], s[2], s[3], s[4], 0)
					t.curve(s[5], 0, s[6], s[7], s[8], y-(t.y+s[7]))
				}
				t.st = t.st[:0]
			case 37:
				if len(s) >= 11 {
					x, y := t.x, t.y
					dx := s[0] + s[2] + s[4] + s[6] + s[8]
					dy := s[1] + s[3] + s[5] + s[7] + s[9]
					t.curve(s[0], s[1], s[2], s[3], s[4], s[5])
					if math.Abs(dx) > math.Abs(dy) {
						t.curve(s[6], s[7], s[8], s[9], s[10], y-(t.y+s[7]+s[9]))
					} else {
						t.curve(s[6], s[7], s[8], s[9], x-(t.x+s[6]+s[8]), s[10])
					}
				}
				t.st = t.st[:0]
			case 9:
				t.st = append(t.st, math.Abs(pop()))
			case 10, 11, 12, 24:
				b, a := pop(), pop()
				v := a + b
				switch e {
				case 11:
					v = a - b
				case 12:
					v = 0
					if b != 0 {
						v = a / b
					}
				case 24:
					v = a * b
				}
				t.st = append(t.st, v)
			case 14:
				t.st = append(t.st, -pop())
			case 18:
				pop()
			case 20:
				k, v := int(pop()), pop()
				if k >= 0 && k < len(t.trans) {
					t.trans[k] = v
				}
			case 21:
				k := int(pop())
				if k >= 0 && k < len(t.trans) {
					t.st = append(t.st, t.trans[k])
				}
			case 27:
				v := pop()
				t.st = append(t.st, v, v)
			case 28:
				b, a := pop(), pop()
				t.st = append(t.st, b, a)
			case 22:
				v2, v1, s2, s1 := pop(), pop(), pop(), pop()
				if v1 <= v2 {
					t.st = append(t.st, s1)
				} else {
					t.st = append(t.st, s2)
				}
			default:
				t.st = t.st[:0]
			}
		default:
			t.st = t.st[:0]
		}
	}
}
