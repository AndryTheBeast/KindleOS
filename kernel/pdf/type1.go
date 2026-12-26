package pdf

import (
	"bytes"
)

// Type 1 fonts: half PostScript in clear, half scrambled.

func descramble(b []byte, r uint16, skip int) []byte {
	out := make([]byte, len(b))
	for i, c := range b {
		out[i] = c ^ byte(r>>8)
		r = (uint16(c)+r)*52845 + 22719
	}
	if skip > len(out) {
		return nil
	}
	return out[skip:]
}

func openType1(b []byte) *outline {
	if len(b) > 6 && b[0] == 0x80 { // a PFB: without the marks between its pieces
		var out []byte
		for i := 0; i+6 <= len(b) && b[i] == 0x80 && b[i+1] != 3; {
			n := int(b[i+2]) | int(b[i+3])<<8 | int(b[i+4])<<16 | int(b[i+5])<<24
			if n < 0 || i+6+n > len(b) {
				n = len(b) - i - 6
			}
			out = append(out, b[i+6:i+6+n]...)
			i += 6 + n
		}
		b = out
	}
	e := bytes.Index(b, []byte("eexec"))
	if e < 0 {
		return nil
	}
	clear, sec := b[:e], b[e+5:]
	for len(sec) > 0 && isSpace(sec[0]) {
		sec = sec[1:]
	}
	hex := len(sec) >= 4
	for i := 0; i < 4 && i < len(sec); i++ {
		hex = hex && unhex(sec[i]) >= 0
	}
	if hex {
		l := &lexer{b: append([]byte("<"), sec...)}
		s, _ := l.hex().(Str)
		sec = []byte(s)
	}
	sec = descramble(sec, 55665, 4)
	o := &outline{em: matrix{0.001, 0, 0, 0.001, 0, 0}, names: map[string]int{}, enc: &encoding{}}
	if i := bytes.Index(clear, []byte("/FontMatrix")); i >= 0 {
		l := &lexer{b: clear, i: i + 11}
		if a, ok := l.token().(Arr); ok && len(a) == 6 {
			var m matrix
			for k := range a {
				m[k], _ = num(a[k])
			}
			if m[0] != 0 {
				o.em = m
			}
		}
	}
	if i := bytes.Index(clear, []byte("/Encoding")); i >= 0 {
		rest := clear[i+9:]
		if bytes.HasPrefix(bytes.TrimLeft(rest, " \r\n\t"), []byte("StandardEncoding")) {
			encOnce.Do(loadEncodings)
			*o.enc = encStd
		} else {
			l := &lexer{b: rest}
			for n := 0; n < 5000; n++ { // dup 65 /A put
				t := l.token()
				if _, end := t.(eof); end || t == cmd("def") || t == cmd("readonly") {
					break
				}
				if t == cmd("dup") {
					c, ok := l.token().(int)
					n, ok2 := l.token().(Name)
					if ok && ok2 && c >= 0 && c < 256 {
						o.enc[c] = string(n)
					}
				}
			}
		}
	}
	iv := 4
	if i := bytes.Index(sec, []byte("/lenIV")); i >= 0 {
		l := &lexer{b: sec, i: i + 6}
		if v, ok := l.token().(int); ok {
			iv = v
		}
	}
	open := func(b []byte) []byte {
		if iv < 0 {
			return b
		}
		return descramble(b, 4330, iv)
	}
	var subrs [][]byte
	var glyphs [][]byte
	// "12 34 RD ~34 bytes~ NP" and "/A 56 RD ~56 bytes~ ND"
	body := func(l *lexer) ([]byte, bool) {
		n, ok := l.token().(int)
		if !ok || n < 0 {
			return nil, false
		}
		if _, ok := l.token().(cmd); !ok || l.i+1+n > len(l.b) {
			return nil, false
		}
		v := l.b[l.i+1 : l.i+1+n]
		l.i += 1 + n
		return v, true
	}
	cs := bytes.Index(sec, []byte("/CharStrings"))
	if i := bytes.Index(sec, []byte("/Subrs")); i >= 0 {
		l := &lexer{b: sec, i: i + 6}
		n, _ := l.token().(int)
		subrs = make([][]byte, max(0, min(n, 65536)))
		for l.i < len(sec) {
			t := l.token()
			if t == cmd("dup") {
				k, ok := l.token().(int)
				v, ok2 := body(l)
				if !ok || !ok2 {
					break
				}
				if k >= 0 && k < len(subrs) {
					subrs[k] = open(v)
				}
			} else if _, isName := t.(Name); isName || t == cmd("def") || t == cmd("ND") || t == cmd("|-") {
				break
			}
		}
	}
	if cs < 0 {
		return nil
	}
	l := &lexer{b: sec, i: cs + 12}
	for l.i < len(sec) && len(glyphs) < 65536 {
		t := l.token()
		if n, ok := t.(Name); ok {
			v, ok := body(l)
			if !ok {
				break
			}
			if _, twice := o.names[string(n)]; !twice {
				o.names[string(n)] = len(glyphs)
				glyphs = append(glyphs, open(v))
			}
		} else if t == cmd("end") {
			if len(glyphs) > 0 {
				break
			}
		} else if _, end := t.(eof); end {
			break
		}
	}
	if len(glyphs) == 0 {
		return nil
	}
	o.n = len(glyphs)
	wid := map[int]float64{}
	o.draw = func(g int, p *path) {
		if g < 0 || g >= len(glyphs) {
			return
		}
		t := &type1{subrs: subrs, p: p, glyph: func(code int) []byte {
			encOnce.Do(loadEncodings)
			if g, ok := o.names[encStd[code&255]]; ok {
				return glyphs[g]
			}
			return nil
		}}
		t.run(glyphs[g], 0)
		wid[g] = t.w
	}
	o.adv = func(g int) float64 {
		o.glyph(g)
		if w, ok := wid[g]; ok {
			return w
		}
		return -1
	}
	return o
}

type type1 struct {
	subrs    [][]byte
	p        *path
	st, ps   []float64
	x, y, w  float64
	flex     []point
	inFlex   bool
	done     bool
	steps    int
	glyph    func(int) []byte
	keepSide bool // the accent of a seac: where it goes is set already
}

func (t *type1) run(b []byte, deep int) {
	if deep > 12 {
		return
	}
	at := func(i int) float64 {
		if i < len(t.st) {
			return t.st[i]
		}
		return 0
	}
	move := func(dx, dy float64) {
		t.x += dx
		t.y += dy
		if t.inFlex {
			t.flex = append(t.flex, point{t.x, t.y})
		} else {
			t.p.move(t.x, t.y)
		}
	}
	line := func(dx, dy float64) {
		t.x += dx
		t.y += dy
		t.p.line(t.x, t.y)
	}
	curve := func(a, b, c, d, e, f float64) {
		x1, y1 := t.x+a, t.y+b
		x2, y2 := x1+c, y1+d
		t.x, t.y = x2+e, y2+f
		t.p.curve(x1, y1, x2, y2, t.x, t.y)
	}
	for i := 0; i < len(b) && !t.done; {
		if t.steps++; t.steps > 200000 {
			t.done = true
			return
		}
		c := int(b[i])
		i++
		switch {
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
			if i+4 > len(b) {
				return
			}
			t.st = append(t.st, float64(int32(uint32(b[i])<<24|uint32(b[i+1])<<16|uint32(b[i+2])<<8|uint32(b[i+3]))))
			i += 4
			continue
		}
		if len(t.st) > 200 {
			t.done = true
			return
		}
		clear := true
		switch c {
		case 13:
			if !t.keepSide {
				t.x, t.w = at(0), at(1)
			}
		case 9:
			t.p.close()
		case 5:
			line(at(0), at(1))
		case 6:
			line(at(0), 0)
		case 7:
			line(0, at(0))
		case 21:
			move(at(0), at(1))
		case 22:
			move(at(0), 0)
		case 4:
			move(0, at(0))
		case 8:
			curve(at(0), at(1), at(2), at(3), at(4), at(5))
		case 30:
			curve(0, at(0), at(1), at(2), at(3), 0)
		case 31:
			curve(at(0), 0, at(1), at(2), 0, at(3))
		case 10:
			clear = false
			if len(t.st) == 0 {
				return
			}
			k := int(t.st[len(t.st)-1])
			t.st = t.st[:len(t.st)-1]
			if k >= 0 && k < len(t.subrs) {
				t.run(t.subrs[k], deep+1)
			}
		case 11:
			return
		case 14:
			t.p.close()
			t.done = true
			return
		case 12:
			if i >= len(b) {
				return
			}
			e := b[i]
			i++
			switch e {
			case 7:
				if !t.keepSide {
					t.x, t.y, t.w = at(0), at(1), at(2)
				}
			case 6: // seac: a letter and its accent
				if len(t.st) >= 5 && deep < 5 {
					adx, ady := at(1), at(2)
					base, acc := t.glyph(int(at(3))), t.glyph(int(at(4)))
					sb := t.x
					for k, g := range [][]byte{base, acc} {
						u := &type1{subrs: t.subrs, p: t.p, glyph: func(int) []byte { return nil }}
						if k == 1 {
							u.x, u.y, u.keepSide = sb+adx, ady, true
						}
						u.run(g, deep+1)
					}
				}
				t.done = true
				return
			case 12:
				clear = false
				if n := len(t.st); n >= 2 && t.st[n-1] != 0 {
					t.st = append(t.st[:n-2], t.st[n-2]/t.st[n-1])
				}
			case 16: // callothersubr
				clear = false
				n := len(t.st)
				if n < 2 {
					t.st = t.st[:0]
					break
				}
				k, cnt := int(t.st[n-1]), int(t.st[n-2])
				t.st = t.st[:n-2]
				if cnt < 0 || cnt > len(t.st) {
					cnt = len(t.st)
				}
				args := append([]float64(nil), t.st[len(t.st)-cnt:]...)
				t.st = t.st[:len(t.st)-cnt]
				t.ps = t.ps[:0]
				switch k {
				case 1:
					t.inFlex, t.flex = true, nil
				case 2:
				case 0:
					t.inFlex = false
					if f := t.flex; len(f) >= 7 {
						t.p.curve(f[1].x, f[1].y, f[2].x, f[2].y, f[3].x, f[3].y)
						t.p.curve(f[4].x, f[4].y, f[5].x, f[5].y, f[6].x, f[6].y)
						t.x, t.y = f[6].x, f[6].y
					}
					t.ps = append(t.ps, t.y, t.x)
				case 3:
					t.ps = append(t.ps, 3)
				default:
					for j := len(args) - 1; j >= 0; j-- {
						t.ps = append(t.ps, args[j])
					}
				}
			case 17: // pop
				clear = false
				v := 0.0
				if n := len(t.ps); n > 0 {
					v = t.ps[n-1]
					t.ps = t.ps[:n-1]
				}
				t.st = append(t.st, v)
			case 33:
				t.x, t.y = at(0), at(1)
			}
		}
		if clear {
			t.st = t.st[:0]
		}
	}
}
