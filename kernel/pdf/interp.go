package pdf

import (
	"image"
	"math"
	"time"
)

// painter runs a page's commands: on a canvas, or for its text only.
type painter struct {
	d     *Doc
	c     *canvas
	text  *collector
	st    state
	stack []state
	deep  int
	until time.Time
	ops   int
	stop  bool
	flat  bool // a pattern or a glyph without colours of its own
	hide  int  // inside a part that isn't shown
	marks []bool
}

type state struct {
	ctm      matrix
	clip     clip
	fs, ss   *space
	fg, sg   float64
	fp, sp   *pattern
	fa, sa   float64
	blend    string
	soft     *mask
	pen      pen
	font     *font
	size     float64
	tc, tw   float64
	th, tl   float64
	rise     float64
	mode     int
	tcm, tlm matrix
}

type pattern struct {
	s     *Stream // tiling
	d     Dict    // shading
	m     matrix
	g     float64 // for a tiling without colours
	own   bool
	cell  *canvas
	cm    matrix
	xs    float64
	ys    float64
	tried bool
}

func (d *Doc) newPainter(c *canvas, m matrix, w, h int) *painter {
	return &painter{d: d, c: c, until: time.Now().Add(pageTime), st: state{ctm: m, clip: clip{box: [4]int{0, 0, w, h}}, fs: spGray, ss: spGray, fa: 1, sa: 1, th: 1,
		pen: pen{width: 1, miter: 10}, tcm: identity, tlm: identity}}
}

const pageTime = 40 * time.Second

// run runs the commands in b with the resources res.
func (p *painter) run(b []byte, res Dict) {
	if p.deep > 20 {
		return
	}
	p.deep++
	base := len(p.stack)
	defer func() {
		p.deep--
		if len(p.stack) > base {
			p.st = p.stack[base]
			p.stack = p.stack[:base]
		}
	}()
	l := &lexer{b: b}
	var a []any
	var cur path
	var clipping byte
	f := func(i int) float64 { // from the end: rubbish before is passed over
		if i < len(a) {
			v, _ := num(a[i])
			return v
		}
		return 0
	}
	floats := func() []float64 {
		var out []float64
		for _, x := range a {
			if v, ok := num(x); ok {
				out = append(out, v)
			}
		}
		return out
	}
	name := func(i int) string {
		if i < len(a) {
			n, _ := a[i].(Name)
			return string(n)
		}
		return ""
	}
	last := func(n int) { // only the last n count
		if len(a) > n {
			a = a[len(a)-n:]
		}
	}
	end := func() {
		if clipping != 0 {
			if p.c != nil {
				p.st.clip = p.clipTo(&cur, clipping == '*')
			}
			clipping = 0
		}
		cur = path{}
	}
	var here point
	for !p.stop {
		if p.d.Gone != nil && p.d.Gone() { // nobody waits for this page any more
			p.stop = true
			return
		}
		t := l.token()
		op, ok := t.(cmd)
		if !ok {
			if _, end := t.(eof); end {
				return
			}
			if _, c := t.(closer); !c && len(a) < 600 {
				a = append(a, t)
			}
			continue
		}
		if p.ops++; p.ops&255 == 0 && time.Now().After(p.until) || p.ops > 8<<20 {
			p.stop = true
			return
		}
		s := &p.st
		switch op {
		case "q":
			if len(p.stack) < 500 {
				p.stack = append(p.stack, p.st)
			}
		case "Q":
			if len(p.stack) > base {
				p.st = p.stack[len(p.stack)-1]
				p.stack = p.stack[:len(p.stack)-1]
			}
		case "cm":
			last(6)
			if len(a) == 6 {
				s.ctm = matrix{f(0), f(1), f(2), f(3), f(4), f(5)}.mul(s.ctm)
			}
		case "w":
			s.pen.width = math.Abs(f(0))
		case "J":
			s.pen.cap = int(f(0))
		case "j":
			s.pen.join = int(f(0))
		case "M":
			s.pen.miter = f(0)
		case "d":
			if len(a) > 0 {
				s.pen.dash = p.d.floats(a[0])
				s.pen.phase = f(1)
				if len(s.pen.dash) > 50 {
					s.pen.dash = nil
				}
			}
		case "gs":
			p.extState(p.d.dict(p.d.dict(res["ExtGState"])[name(0)]), res)

		case "m":
			last(2)
			here = point{f(0), f(1)}
			cur.move(here.x, here.y)
		case "l":
			last(2)
			here = point{f(0), f(1)}
			cur.line(here.x, here.y)
		case "c":
			last(6)
			cur.curve(f(0), f(1), f(2), f(3), f(4), f(5))
			here = point{f(4), f(5)}
		case "v":
			last(4)
			cur.curve(here.x, here.y, f(0), f(1), f(2), f(3))
			here = point{f(2), f(3)}
		case "y":
			last(4)
			cur.curve(f(0), f(1), f(2), f(3), f(2), f(3))
			here = point{f(2), f(3)}
		case "h":
			cur.close()
		case "re":
			last(4)
			cur.rect(f(0), f(1), f(2), f(3))
			here = point{f(0), f(1)}
		case "W":
			clipping = 'w'
		case "W*":
			clipping = '*'
		case "n":
			end()
		case "S", "s":
			if op == "s" {
				cur.close()
			}
			p.stroke(&cur)
			end()
		case "f", "F", "f*":
			p.fill(&cur, op == "f*")
			end()
		case "B", "B*", "b", "b*":
			if op[0] == 'b' {
				cur.close()
			}
			p.fill(&cur, len(op) == 2)
			p.stroke(&cur)
			end()
		case "sh":
			if p.c != nil && p.hide == 0 {
				if sh := p.d.get(p.d.dict(res["Shading"])[name(0)]); sh != nil {
					pt := &pattern{d: Dict{"Shading": sh}, m: s.ctm}
					p.shade(boxMask(s.clip.box), pt, s.fa, res)
				}
			}

		case "g", "G", "rg", "RG", "k", "K":
			sp := map[cmd]*space{"g": spGray, "G": spGray, "rg": spRGB, "RG": spRGB, "k": spCMYK, "K": spCMYK}[op]
			if op[0] >= 'a' {
				s.fs, s.fg, s.fp = sp, sp.gray(floats()), nil
			} else {
				s.ss, s.sg, s.sp = sp, sp.gray(floats()), nil
			}
		case "cs", "CS":
			if len(a) > 0 {
				sp := p.d.space(a[0], res, 0)
				g := sp.gray(sp.first)
				if op == "cs" {
					s.fs, s.fg, s.fp = sp, g, nil
				} else {
					s.ss, s.sg, s.sp = sp, g, nil
				}
			}
		case "sc", "scn", "SC", "SCN":
			sp := s.fs
			if op[0] == 'S' {
				sp = s.ss
			}
			var pt *pattern
			g := 0.0
			if len(a) > 0 {
				if n, ok := a[len(a)-1].(Name); ok {
					pt = p.pattern(p.d.get(p.d.dict(res["Pattern"])[string(n)]))
					if pt != nil && sp != nil && sp.base != nil {
						pt.g = sp.base.gray(floats())
					}
				}
			}
			if pt == nil {
				g = sp.gray(floats())
			}
			if op[0] == 's' {
				s.fg, s.fp = g, pt
			} else {
				s.sg, s.sp = g, pt
			}

		case "BT":
			s.tcm, s.tlm = identity, identity
		case "ET":
			p.clipText()
		case "Tc":
			s.tc = f(0)
		case "Tw":
			s.tw = f(0)
		case "Tz":
			s.th = f(0) / 100
		case "TL":
			s.tl = f(0)
		case "Ts":
			s.rise = f(0)
		case "Tr":
			s.mode = int(f(0)) & 7
		case "Tf":
			s.font = p.d.font(p.d.dict(res["Font"])[name(0)])
			s.size = f(1)
		case "Td":
			last(2)
			s.tlm = matrix{1, 0, 0, 1, f(0), f(1)}.mul(s.tlm)
			s.tcm = s.tlm
		case "TD":
			last(2)
			s.tl = -f(1)
			s.tlm = matrix{1, 0, 0, 1, f(0), f(1)}.mul(s.tlm)
			s.tcm = s.tlm
		case "Tm":
			last(6)
			if len(a) == 6 {
				s.tlm = matrix{f(0), f(1), f(2), f(3), f(4), f(5)}
				s.tcm = s.tlm
			}
		case "T*", "'", "\"":
			if op == "\"" {
				last(3)
				s.tw, s.tc = f(0), f(1)
			}
			s.tlm = matrix{1, 0, 0, 1, 0, -s.tl}.mul(s.tlm)
			s.tcm = s.tlm
			if op != "T*" && len(a) > 0 {
				if t, ok := a[len(a)-1].(Str); ok {
					p.show(t)
				}
			}
		case "Tj":
			if len(a) > 0 {
				if t, ok := a[len(a)-1].(Str); ok {
					p.show(t)
				}
			}
		case "TJ":
			if len(a) > 0 {
				l, _ := a[len(a)-1].(Arr)
				for _, x := range l {
					if t, ok := x.(Str); ok {
						p.show(t)
					} else if v, ok := num(x); ok {
						d := -v / 1000 * s.size
						if s.font != nil && s.font.vert {
							s.tcm = matrix{1, 0, 0, 1, 0, d}.mul(s.tcm)
						} else {
							s.tcm = matrix{1, 0, 0, 1, d * s.th, 0}.mul(s.tcm)
						}
					}
				}
			}

		case "Do":
			if x, ok := p.d.get(p.d.dict(res["XObject"])[name(0)]).(*Stream); ok && p.hide == 0 && !p.d.off1(x.D["OC"]) {
				switch p.d.name(x.D["Subtype"]) {
				case "Image":
					p.picture(x, res)
				case "Form":
					p.form(x, res)
				}
			}
		case "BI":
			p.inline(l, res)
		case "BMC", "BDC":
			off := false
			if op == "BDC" && name(0) == "OC" {
				off = p.d.off1(p.d.dict(res["Properties"])[name(1)])
			}
			if off {
				p.hide++
			}
			p.marks = append(p.marks, off)
		case "EMC":
			if n := len(p.marks); n > 0 {
				if p.marks[n-1] {
					p.hide--
				}
				p.marks = p.marks[:n-1]
			}
		case "d1":
			p.flat = true
		}
		a = a[:0]
	}
}

func (p *painter) clipTo(q *path, evenOdd bool) clip {
	ps := q.flat(p.st.ctm)
	// a plain box: no mask needed
	if len(ps) == 1 && len(ps[0].p) >= 4 && len(ps[0].p) <= 5 {
		r := ps[0].p
		if len(r) == 4 || r[4] == r[0] {
			if a, b := r[0].x == r[1].x && r[1].y == r[2].y && r[2].x == r[3].x && r[3].y == r[0].y, r[0].y == r[1].y && r[1].x == r[2].x && r[2].y == r[3].y && r[3].x == r[0].x; a || b {
				c := p.st.clip
				x0, x1 := math.Min(r[0].x, r[2].x), math.Max(r[0].x, r[2].x)
				y0, y1 := math.Min(r[0].y, r[2].y), math.Max(r[0].y, r[2].y)
				c.box = [4]int{max(c.box[0], int(math.Floor(x0+0.01))), max(c.box[1], int(math.Floor(y0+0.01))), min(c.box[2], int(math.Ceil(x1-0.01))), min(c.box[3], int(math.Ceil(y1-0.01)))}
				return c
			}
		}
	}
	return p.st.clip.and(fill(ps, evenOdd, p.st.clip.box))
}

func (p *painter) lay(m *mask, g float64, pt *pattern, alpha float64) {
	if m == nil || p.c == nil {
		return
	}
	cl := p.st.clip
	if p.st.soft != nil {
		cl = cl.and(p.st.soft)
	}
	if pt == nil {
		p.c.paint(m, cl, 0, 0, g, alpha, p.st.blend)
		return
	}
	was := p.st.clip
	p.st.clip = cl
	if pt.s != nil {
		p.tile(m, pt, alpha)
	} else {
		p.shade(m, pt, alpha, nil)
	}
	p.st.clip = was
}

func (p *painter) fill(q *path, evenOdd bool) {
	if p.c == nil || p.hide > 0 || len(q.op) == 0 || p.st.clip.empty() {
		return
	}
	ps := q.flat(p.st.ctm)
	for i := range ps { // a line drawn as a very thin box: a dot at least
		lx, ly, hx, hy := bounds(ps[i].p)
		if len(ps) < 50 && (hx-lx < 0.8 || hy-ly < 0.8) && len(ps[i].p) >= 4 {
			if hx-lx < 0.8 {
				m := math.Floor((lx + hx) / 2)
				lx, hx = m, m+1
			}
			if hy-ly < 0.8 {
				m := math.Floor((ly + hy) / 2)
				ly, hy = m, m+1
			}
			ps[i].p = []point{{lx, ly}, {hx, ly}, {hx, hy}, {lx, hy}}
		}
	}
	p.lay(fill(ps, evenOdd, p.st.clip.box), p.st.fg, p.st.fp, p.st.fa)
}

func bounds(l []point) (lx, ly, hx, hy float64) {
	lx, ly, hx, hy = math.Inf(1), math.Inf(1), math.Inf(-1), math.Inf(-1)
	for _, q := range l {
		lx, hx, ly, hy = math.Min(lx, q.x), math.Max(hx, q.x), math.Min(ly, q.y), math.Max(hy, q.y)
	}
	return
}

func (p *painter) stroke(q *path) {
	if p.c == nil || p.hide > 0 || len(q.op) == 0 || p.st.clip.empty() {
		return
	}
	p.lay(fill(stroke(q, p.st.ctm, p.st.pen), false, p.st.clip.box), p.st.sg, p.st.sp, p.st.sa)
}

func (p *painter) extState(g Dict, res Dict) {
	s := &p.st
	for k, v := range g {
		v = p.d.get(v)
		x, isNum := num(v)
		switch k {
		case "LW":
			s.pen.width = x
		case "LC":
			s.pen.cap = int(x)
		case "LJ":
			s.pen.join = int(x)
		case "ML":
			s.pen.miter = x
		case "D":
			if a, ok := v.(Arr); ok && len(a) == 2 {
				s.pen.dash, s.pen.phase = p.d.floats(a[0]), p.d.float(a[1])
			}
		case "Font":
			if a, ok := v.(Arr); ok && len(a) == 2 {
				s.font, s.size = p.d.font(a[0]), p.d.float(a[1])
			}
		case "ca":
			if isNum {
				s.fa = unit(x)
			}
		case "CA":
			if isNum {
				s.sa = unit(x)
			}
		case "BM":
			if a, ok := v.(Arr); ok && len(a) > 0 {
				v = p.d.get(a[0])
			}
			n, _ := v.(Name)
			if s.blend = string(n); s.blend == "Normal" || s.blend == "Compatible" {
				s.blend = ""
			}
		case "SMask":
			s.soft = nil
			if m, ok := v.(Dict); ok && p.c != nil {
				s.soft = p.softMask(m, res)
			}
		}
	}
}

// softMask draws a mask's own group and reads how light it is.
func (p *painter) softMask(m, res Dict) *mask {
	g, ok := p.d.get(m["G"]).(*Stream)
	if !ok || p.deep > 8 {
		return nil
	}
	lum := p.d.name(m["S"]) == "Luminosity"
	c := newCanvas(p.c.w, p.c.h, true)
	q := p.d.newPainter(c, p.st.ctm, c.w, c.h)
	q.deep, q.until, q.ops = p.deep+1, p.until, p.ops
	q.form(g, res)
	p.ops = q.ops
	out := boxMask([4]int{0, 0, c.w, c.h})
	back := 0.0
	if bc := p.d.floats(m["BC"]); lum && bc != nil {
		back = p.d.space(p.d.dict(g.D["Group"])["CS"], res, 0).gray(bc)
	}
	tr := p.d.function(m["TR"], 0)
	b := uint32(back*255 + 0.5)
	for i := range out.a {
		v := uint32(c.a[i])
		if lum {
			v = (uint32(c.pix[i])*v + b*(255-v)) / 255
		}
		if tr != nil {
			v = uint32(unit(at(tr([]float64{float64(v) / 255}), 0)) * 255)
		}
		out.a[i] = uint8(v)
	}
	return out
}

func (p *painter) form(x *Stream, res Dict) {
	if p.deep > 18 {
		return
	}
	b, _ := p.d.unpack(x, 64<<20, true)
	was := p.st
	stack := len(p.stack)
	defer func() {
		p.stack = p.stack[:min(stack, len(p.stack))]
		p.st = was
	}()
	if m := p.d.floats(x.D["Matrix"]); len(m) == 6 {
		p.st.ctm = toMatrix(m).mul(p.st.ctm)
	}
	if bb := p.d.floats(x.D["BBox"]); len(bb) == 4 && p.c != nil {
		var q path
		q.rect(bb[0], bb[1], bb[2]-bb[0], bb[3]-bb[1])
		p.st.clip = p.clipTo(&q, false)
		if p.st.clip.empty() {
			return
		}
	}
	r := p.d.dict(x.D["Resources"])
	if r == nil {
		r = res
	}
	group := p.d.dict(x.D["Group"]) != nil
	if group && p.c != nil && (was.fa < 1 || was.soft != nil) && p.c.a == nil {
		// as one piece: drawn, then laid over what was there by how much it covers
		cl := p.st.clip
		if was.soft != nil {
			cl = cl.and(was.soft)
		}
		old := append([]uint8(nil), p.c.pix...)
		p.st.fa, p.st.sa, p.st.soft = 1, 1, nil
		p.run(b, r)
		al := uint32(was.fa*256 + 0.5)
		for y := cl.box[1]; y < cl.box[3]; y++ {
			for x := cl.box[0]; x < cl.box[2]; x++ {
				i := y*p.c.w + x
				k := al
				if was.soft != nil {
					k = k * uint32(was.soft.at(x, y)) / 255
				}
				p.c.pix[i] = uint8((uint32(old[i])*(256-k) + uint32(p.c.pix[i])*k) >> 8)
			}
		}
		if was.soft != nil { // outside the mask nothing changed
			for i := range old {
				x, y := i%p.c.w, i/p.c.w
				if x < cl.box[0] || x >= cl.box[2] || y < cl.box[1] || y >= cl.box[3] {
					p.c.pix[i] = old[i]
				}
			}
		}
		return
	}
	p.run(b, r)
}

func (p *painter) picture(x *Stream, res Dict) {
	if p.text != nil {
		p.text.picture(p.st.ctm)
	}
	if p.c == nil || p.st.clip.empty() || p.hide > 0 {
		return
	}
	m := p.st.ctm
	if outside(m, p.st.clip.box) { // (not opened for the pieces of the page that don't show it)
		return
	}
	p.d.want = [2]int{int(math.Min(1<<20, math.Ceil(math.Hypot(m[0], m[1])))), int(math.Min(1<<20, math.Ceil(math.Hypot(m[2], m[3]))))}
	pic := p.d.picture(x, res, 0)
	p.d.want = [2]int{}
	if pic == nil {
		return
	}
	p.lit(pic)
}

func (p *painter) lit(pic *picture) {
	cl := p.st.clip
	if p.st.soft != nil {
		cl = cl.and(p.st.soft)
	}
	g := p.st.fg
	if pic.gray == nil && p.st.fp != nil { // a stencil filled with a pattern
		c := newCanvas(p.c.w, p.c.h, true)
		c.picture(pic, p.st.ctm, cl, 0, 1, "")
		p.lay(&mask{w: c.w, h: c.h, a: c.a}, 0, p.st.fp, p.st.fa)
		return
	}
	if pic.gray != nil && len(p.d.shown) < 100 {
		p.d.shown = append(p.d.shown, [2]image.Rectangle{reach(p.st.ctm, cl), reach(p.st.ctm, clip{box: [4]int{-1 << 20, -1 << 20, 1 << 20, 1 << 20}})})
	}
	p.c.picture(pic, p.st.ctm, cl, g, p.st.fa, p.st.blend)
}

// inline: a picture written between the commands.
func (p *painter) inline(l *lexer, res Dict) {
	d := Dict{}
	for {
		k := l.token()
		if k == cmd("ID") {
			break
		}
		n, ok := k.(Name)
		if !ok {
			return
		}
		d[string(n)] = l.token()
	}
	l.i++
	from := l.i
	if from > len(l.b) {
		return
	}
	// up to EI, with a space before it and nothing like a picture behind it
	for i := from; ; i++ {
		if i+2 > len(l.b) {
			l.i = len(l.b)
			return
		}
		if l.b[i] != 'E' || l.b[i+1] != 'I' || i > from && !isSpace(l.b[i-1]) || i+2 < len(l.b) && !isSpace(l.b[i+2]) {
			continue
		}
		plain := true
		for _, c := range l.b[i+2 : min(len(l.b), i+12)] {
			plain = plain && (c < 0x7f && c >= ' ' || isSpace(c) && c != 0)
		}
		if plain {
			l.i = i + 2
			if p.c == nil || p.hide > 0 || p.st.clip.empty() {
				return
			}
			if pic := p.d.makePicture(&Stream{D: d, raw: l.b[from:i]}, res, 1); pic != nil {
				p.lit(pic)
			}
			return
		}
	}
}

// ---------------------------------------------------------------- text

func (p *painter) show(t Str) {
	s := &p.st
	f := s.font
	if f == nil || p.hide > 0 {
		return
	}
	for _, g := range f.split(t) {
		if p.stop {
			return
		}
		if p.ops++; p.ops&255 == 0 && time.Now().After(p.until) {
			p.stop = true
			return
		}
		trm := matrix{s.size * s.th, 0, 0, s.size, 0, s.rise}.mul(s.tcm).mul(s.ctm)
		adv := g.adv*s.size + s.tc
		if g.space {
			adv += s.tw
		}
		if p.text != nil {
			p.text.add(g, trm, f, s.mode)
		}
		if p.c != nil {
			if f.vert {
				trm = matrix{1, 0, 0, 1, -g.adv / 2, -0.88}.mul(trm)
			}
			p.glyph(f, g, trm)
		}
		if f.vert {
			s.tcm = matrix{1, 0, 0, 1, 0, -s.size - s.tc}.mul(s.tcm)
		} else {
			s.tcm = matrix{1, 0, 0, 1, adv * s.th, 0}.mul(s.tcm)
		}
	}
}

func (p *painter) glyph(f *font, g glyph, m matrix) {
	s := &p.st
	if f.procs != nil {
		if g.code < len(f.procs) && f.procs[g.code] != nil && p.deep < 12 && s.mode != 3 {
			p.type3(f, f.procs[g.code], m)
		}
		return
	}
	if f.o == nil || s.mode == 3 {
		return
	}
	if g.fit != 1 {
		m = matrix{g.fit, 0, 0, 1, 0, 0}.mul(m)
	}
	gm := f.o.em.mul(m)
	// off the page: not drawn
	size := (math.Abs(m[0]) + math.Abs(m[1]) + math.Abs(m[2]) + math.Abs(m[3])) * 2
	if m[4]+size < float64(s.clip.box[0]) || m[4]-size > float64(s.clip.box[2]) || m[5]+size < float64(s.clip.box[1]) || m[5]-size > float64(s.clip.box[3]) {
		return
	}
	fillIt, strokeIt := s.mode == 0 || s.mode == 2 || s.mode == 4 || s.mode == 6, s.mode == 1 || s.mode == 2 || s.mode == 5 || s.mode == 6
	if fillIt {
		if size < 300 && s.fp == nil && size > 0 {
			// the same letter again and again: kept, at a quarter of a dot
			x, y := math.Floor(gm[4]*4+0.5)/4, math.Floor(gm[5]*4+0.5)/4
			ix, iy := math.Floor(x), math.Floor(y)
			k := maskKey{g.gid, float32(gm[0]), float32(gm[1]), float32(gm[2]), float32(gm[3]), uint8((x - ix) * 4), uint8((y - iy) * 4)}
			mk, ok := f.masks[k]
			if !ok {
				at := gm
				at[4], at[5] = x-ix, y-iy
				mk = fill(f.o.glyph(g.gid).flat(at), false, [4]int{-2000, -2000, 2000, 2000})
				if mk != nil {
					f.cost += len(mk.a) + 80
				}
				if f.cost > 1<<20 {
					f.masks, f.cost = map[maskKey]*mask{}, 0
				}
				f.masks[k] = mk
			}
			cl := s.clip
			if s.soft != nil {
				cl = cl.and(s.soft)
			}
			p.c.paint(mk, cl, int(ix), int(iy), s.fg, s.fa, s.blend)
		} else {
			p.lay(fill(f.o.glyph(g.gid).flat(gm), false, s.clip.box), s.fg, s.fp, s.fa)
		}
	}
	if strokeIt {
		// the pen is as wide as the page says, not the letter
		pn := s.pen
		if k := gm.scale(); k > 0 {
			pn.width = pn.width * s.ctm.scale() / k
			pn.dash = nil
			p.lay(fill(stroke(f.o.glyph(g.gid), gm, pn), false, s.clip.box), s.sg, s.sp, s.sa)
		}
	}
	if s.mode >= 4 && p.d.clipping != nil {
		*p.d.clipping = append(*p.d.clipping, f.o.glyph(g.gid).flat(gm)...)
	} else if s.mode >= 4 {
		l := f.o.glyph(g.gid).flat(gm)
		p.d.clipping = &l
	}
}

// clipText: what was written in mode 4 to 7 is what shows from here on.
func (p *painter) clipText() {
	if p.d.clipping != nil && p.c != nil {
		p.st.clip = p.st.clip.and(fill(*p.d.clipping, false, p.st.clip.box))
	}
	p.d.clipping = nil
}

func (p *painter) type3(f *font, s *Stream, m matrix) {
	b, _ := p.d.unpack(s, 8<<20, true)
	was, flat := p.st, p.flat
	stack := len(p.stack)
	p.st.ctm = f.m3.mul(m)
	p.st.sg, p.st.sp, p.st.ss = p.st.fg, p.st.fp, p.st.fs
	res := f.res
	p.run(b, res)
	p.stack = p.stack[:min(stack, len(p.stack))]
	p.st, p.flat = was, flat
}

// ---------------------------------------------------------------- patterns

func (p *painter) pattern(v any) *pattern {
	base := matrix{}
	base = p.d.base
	switch v := v.(type) {
	case *Stream:
		m := identity
		if a := p.d.floats(v.D["Matrix"]); len(a) == 6 {
			m = toMatrix(a)
		}
		return &pattern{s: v, m: m.mul(base), own: p.d.int(v.D["PaintType"]) != 2}
	case Dict:
		m := identity
		if a := p.d.floats(v["Matrix"]); len(a) == 6 {
			m = toMatrix(a)
		}
		return &pattern{d: v, m: m.mul(base)}
	}
	return nil
}

func (p *painter) tile(m *mask, pt *pattern, alpha float64) {
	if !pt.tried {
		pt.tried = true
		p.makeCell(pt)
	}
	if pt.cell == nil {
		return
	}
	inv, ok := pt.m.inv()
	if !ok {
		return
	}
	c := pt.cell
	p.c.paintBy(m, p.st.clip, alpha, p.st.blend, func(x, y int) (uint32, uint32) {
		u, v := inv.at(float64(x)+0.5, float64(y)+0.5)
		u, v = pt.cm.at(u, v)
		u, v = u-math.Floor(u), v-math.Floor(v)
		i := min(c.h-1, int(v*float64(c.h)))*c.w + min(c.w-1, int(u*float64(c.w)))
		return uint32(c.pix[i]), uint32(c.a[i])
	})
}

// makeCell draws one tile.
func (p *painter) makeCell(pt *pattern) {
	d := pt.s.D
	bb := p.d.floats(d["BBox"])
	pt.xs, pt.ys = p.d.float(d["XStep"]), p.d.float(d["YStep"])
	if len(bb) < 4 || p.deep > 6 {
		return
	}
	if pt.xs == 0 {
		pt.xs = bb[2] - bb[0]
	}
	if pt.ys == 0 {
		pt.ys = bb[3] - bb[1]
	}
	pt.xs, pt.ys = math.Abs(pt.xs), math.Abs(pt.ys)
	if pt.xs == 0 || pt.ys == 0 {
		return
	}
	w, h := pt.xs*math.Hypot(pt.m[0], pt.m[1]), pt.ys*math.Hypot(pt.m[2], pt.m[3])
	k := 1.0
	for w*k*h*k > 4e6 {
		k /= 2
	}
	cw, ch := max(1, min(4000, int(math.Round(w*k)))), max(1, min(4000, int(math.Round(h*k))))
	c := newCanvas(cw, ch, true)
	// the cell's own corner at 0, 0
	to := matrix{float64(cw) / pt.xs, 0, 0, float64(ch) / pt.ys, -bb[0] * float64(cw) / pt.xs, -bb[1] * float64(ch) / pt.ys}
	b, _ := p.d.unpack(pt.s, 16<<20, true)
	// what reaches over the edge is part of the tiles beside it
	nx, ny := min(3, int(math.Ceil((bb[2]-bb[0])/pt.xs))), min(3, int(math.Ceil((bb[3]-bb[1])/pt.ys)))
	for i := 0; i < max(1, nx); i++ {
		for j := 0; j < max(1, ny); j++ {
			q := p.d.newPainter(c, matrix{1, 0, 0, 1, -float64(i) * pt.xs, -float64(j) * pt.ys}.mul(to), cw, ch)
			q.deep, q.until, q.ops = p.deep+1, p.until, p.ops
			if !pt.own {
				q.st.fg, q.st.sg = pt.g, pt.g
			}
			was := p.d.base
			p.d.base = q.st.ctm
			q.run(b, p.d.dict(d["Resources"]))
			p.d.base = was
			p.ops = q.ops
		}
	}
	pt.cell = c
	pt.cm = matrix{1 / pt.xs, 0, 0, 1 / pt.ys, -bb[0] / pt.xs, -bb[1] / pt.ys}
}

// outside: a picture drawn with m has no dot in the box.
func outside(m matrix, box [4]int) bool {
	return math.Max(0, m[0])+math.Max(0, m[2])+m[4] < float64(box[0])-1 || math.Min(0, m[0])+math.Min(0, m[2])+m[4] > float64(box[2])+1 ||
		math.Max(0, m[1])+math.Max(0, m[3])+m[5] < float64(box[1])-1 || math.Min(0, m[1])+math.Min(0, m[3])+m[5] > float64(box[3])+1
}

// reach is the part of the page a picture drawn with m covers.
func reach(m matrix, cl clip) image.Rectangle {
	x0, x1 := math.Min(0, m[0])+math.Min(0, m[2])+m[4], math.Max(0, m[0])+math.Max(0, m[2])+m[4]
	y0, y1 := math.Min(0, m[1])+math.Min(0, m[3])+m[5], math.Max(0, m[1])+math.Max(0, m[3])+m[5]
	at := func(v float64) int { return int(math.Round(math.Max(-1e6, math.Min(1e6, v)))) }
	return image.Rect(at(x0), at(y0), at(x1), at(y1)).Intersect(image.Rect(cl.box[0], cl.box[1], cl.box[2], cl.box[3]))
}
