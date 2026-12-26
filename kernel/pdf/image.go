package pdf

import (
	"bytes"
	"io"
	"math"

	"golang.org/x/image/ccitt"
)

// picture is a picture's rows in gray, made one at a time: the Kindle never
// holds a scan of a page more than once.
type picture struct {
	w, h  int
	gray  func(y int, out []uint8) // nil: a stencil, only alpha counts
	alpha func(y int, out []uint8) // nil: all of it shows
	soft  *picture                 // its alpha, of another size
}

const maxDots = 60 << 20

func (d *Doc) picture(s *Stream, res Dict, deep int) *picture {
	if s.ref.N > 0 && d.pic != nil && d.picOf == s.ref && d.want[0] <= d.picWant[0] && d.want[1] <= d.picWant[1] {
		return d.pic
	}
	p := d.makePicture(s, res, deep)
	if s.ref.N > 0 && deep == 0 {
		d.pic, d.picOf, d.picWant = p, s.ref, d.want // the last one is kept: a page is drawn more than once
	}
	return p
}

func (d *Doc) makePicture(s *Stream, res Dict, deep int) *picture {
	get := func(a, b string) any {
		if v := d.get(s.D[a]); v != nil {
			return v
		}
		return d.get(s.D[b])
	}
	w, h := d.int(get("Width", "W")), d.int(get("Height", "H"))
	bpc := d.int(get("BitsPerComponent", "BPC"))
	stencil, _ := get("ImageMask", "IM").(bool)
	dec := d.floats(get("Decode", "D"))
	if w < 1 || h < 1 || w > 1<<17 || h > 1<<17 || float64(w)*float64(h) > maxDots*4 {
		return nil
	}
	if bpc < 1 || bpc > 16 {
		bpc = 8
	}
	if stencil {
		bpc = 1
	}
	b, rest, _ := d.unpackTo(s, maxStream)
	var sp *space
	if cs := get("ColorSpace", "CS"); cs != nil && !stencil {
		sp = d.space(cs, res, 0)
	}
	p := &picture{w: w, h: h}
	if len(rest) > 0 {
		f := rest[0]
		switch f.name {
		case "DCTDecode":
			if w*h > maxDots {
				return nil
			}
			q := d.jpeg(b, sp, dec)
			if q == nil {
				return nil
			}
			p.w, p.h, p.gray = q.w, q.h, q.gray
			d.masked(p, s, deep, nil)
			return p
		case "JPXDecode":
			q := decodeJPX(b, d.want[0], d.want[1])
			if q == nil {
				d.miss("jpeg2000")
				return nil
			}
			p.w, p.h, p.gray, p.alpha = q.w, q.h, q.gray, q.alpha
			d.masked(p, s, deep, nil)
			return p
		case "CCITTFaxDecode":
			k := d.int(f.p["K"])
			cols := 1728
			if v := d.int(f.p["Columns"]); v > 0 {
				cols = v
			}
			rows := h
			if v := d.int(f.p["Rows"]); v > 0 {
				rows = v
			}
			black1, _ := d.get(f.p["BlackIs1"]).(bool)
			align, _ := d.get(f.p["EncodedByteAlign"]).(bool)
			if cols > 1<<16 || rows > 1<<17 {
				return nil
			}
			b = faxed(b, k, cols, rows, black1, align)
			w, bpc = cols, 1
			p.w = min(p.w, cols)
		case "JBIG2Decode":
			var glob []byte
			if g, ok := d.get(f.p["JBIG2Globals"]).(*Stream); ok {
				glob, _ = d.unpack(g, 32<<20, true)
			}
			b = decodeJBIG2(b, glob, w, h)
			if b == nil {
				d.miss("jbig2")
				return nil
			}
			bpc = 1
		}
	}
	if stencil {
		row := (w + 7) / 8
		var on uint8 // the bit that paints
		if len(dec) > 0 && dec[0] == 1 {
			on = 1
		}
		pw := p.w
		p.alpha = func(y int, out []uint8) {
			r := rowOf(b, y, row)
			for x := 0; x < pw; x++ {
				out[x] = 0
				if x>>3 < len(r) && r[x>>3]>>(7-uint(x)&7)&1 == on {
					out[x] = 255
				}
			}
		}
		return p
	}
	if sp == nil {
		sp = spGray
	}
	n := max(1, sp.n)
	row := (w*n*bpc + 7) / 8
	if len(b) == 0 {
		return nil
	}
	top := float64(int(1)<<bpc - 1)
	decode := make([]float64, 0, 2*n)
	for i := 0; i < n; i++ {
		a, z := 0.0, 1.0
		if sp.kind == "index" {
			z = top
		} else if sp.kind == "lab" {
			a, z = 0, 100
			if i > 0 {
				a, z = sp.limits[2*i-2], sp.limits[2*i-1]
			}
		}
		if len(dec) >= 2*n {
			a, z = dec[2*i], dec[2*i+1]
		}
		decode = append(decode, a, z)
	}
	pw := p.w
	if n == 1 { // every value once
		lut := make([]uint8, 1<<min(bpc, 8))
		for i := range lut {
			v := decode[0] + float64(i)/float64(len(lut)-1)*(decode[1]-decode[0])
			lut[i] = uint8(unit(sp.gray([]float64{v}))*255 + 0.5)
		}
		p.gray = func(y int, out []uint8) {
			r := rowOf(b, y, row)
			unbits(r, bpc, out[:pw])
			for x := range out[:pw] {
				out[x] = lut[int(out[x])&(len(lut)-1)]
			}
		}
	} else {
		plain := true
		for i := 0; i < n; i++ {
			plain = plain && decode[2*i] == 0 && decode[2*i+1] == 1
		}
		vals := make([]uint8, w*n)
		c := make([]float64, n)
		memo := map[uint32]uint8{}
		p.gray = func(y int, out []uint8) {
			r := rowOf(b, y, row)
			if bpc == 8 && plain && sp.kind == "rgb" {
				for x := 0; x < pw; x++ {
					if 3*x+2 >= len(r) {
						out[x] = 255
						continue
					}
					out[x] = uint8((uint32(r[3*x])*77 + uint32(r[3*x+1])*150 + uint32(r[3*x+2])*29) >> 8)
				}
				return
			}
			unbits(r, bpc, vals)
			full := float64(255)
			if bpc < 8 {
				full = top
			}
			for x := 0; x < pw; x++ {
				var key uint32
				for i := 0; i < n; i++ {
					key = key*257 + uint32(vals[x*n+i])
				}
				if n <= 4 {
					if v, ok := memo[key]; ok {
						out[x] = v
						continue
					}
				}
				for i := range c {
					c[i] = decode[2*i] + float64(vals[x*n+i])/full*(decode[2*i+1]-decode[2*i])
				}
				out[x] = uint8(unit(sp.gray(c))*255 + 0.5)
				if n <= 4 {
					if len(memo) > 50000 {
						memo = map[uint32]uint8{}
					}
					memo[key] = out[x]
				}
			}
		}
	}
	d.masked(p, s, deep, func(key []int) func(int, []uint8) { // one colour that doesn't show
		vals := make([]uint8, w*n)
		return func(y int, out []uint8) {
			unbits(rowOf(b, y, row), bpc, vals)
			for x := 0; x < pw; x++ {
				hide := true
				for i := 0; i < n; i++ {
					v := int(vals[x*n+i])
					hide = hide && v >= key[2*i] && v <= key[2*i+1]
				}
				out[x] = 255
				if hide {
					out[x] = 0
				}
			}
		}
	})
	return p
}

func rowOf(b []byte, y, row int) []byte {
	a := y * row
	if a >= len(b) {
		return nil
	}
	return b[a:min(len(b), a+row)]
}

// unbits: one value a byte; of 16 bits the upper 8 are enough.
func unbits(r []byte, bpc int, out []uint8) {
	switch bpc {
	case 8:
		n := copy(out, r)
		clear(out[n:])
	case 16:
		for i := range out {
			out[i] = 0
			if 2*i < len(r) {
				out[i] = r[2*i]
			}
		}
	case 1:
		for i := range out {
			out[i] = 0
			if i>>3 < len(r) {
				out[i] = r[i>>3] >> (7 - uint(i)&7) & 1
			}
		}
	default:
		bit := 0
		for i := range out {
			v := 0
			for k := 0; k < bpc; k++ {
				v <<= 1
				if bit>>3 < len(r) {
					v |= int(r[bit>>3]>>(7-uint(bit)&7)) & 1
				}
				bit++
			}
			out[i] = uint8(v)
		}
	}
}

// masked adds what says which parts of the picture show.
func (d *Doc) masked(p *picture, s *Stream, deep int, keyed func([]int) func(int, []uint8)) {
	if deep > 0 {
		return
	}
	if m, ok := d.get(s.D["SMask"]).(*Stream); ok {
		if q := d.makePicture(m, nil, 1); q != nil && q.gray != nil {
			p.soft = &picture{w: q.w, h: q.h, alpha: q.gray}
		}
		return
	}
	switch m := d.get(s.D["Mask"]).(type) {
	case *Stream:
		if q := d.makePicture(m, nil, 1); q != nil {
			if q.alpha != nil {
				p.soft = q
			} else if q.gray != nil {
				p.soft = &picture{w: q.w, h: q.h, alpha: func(y int, out []uint8) {
					q.gray(y, out)
					for i := range out[:q.w] {
						out[i] = 255 - out[i]
					}
				}}
			}
		}
	case Arr:
		if keyed == nil {
			return
		}
		key := make([]int, len(m))
		for i := range m {
			key[i] = d.int(m[i])
		}
		n := max(1, d.space(s.D["ColorSpace"], nil, 0).n)
		if len(key) >= 2*n {
			p.alpha = keyed(key)
		}
	}
}

func faxed(b []byte, k, cols, rows int, black1, align bool) []byte {
	sf := ccitt.Group3
	if k < 0 {
		sf = ccitt.Group4
	}
	if k > 0 { // lines of both kinds: not known to the reader of Go
		return mixedFax(b, k, cols, rows, black1, align)
	}
	r := ccitt.NewReader(bytes.NewReader(b), ccitt.MSB, sf, cols, ccitt.AutoDetectHeight, &ccitt.Options{Invert: black1, Align: align})
	out, _ := io.ReadAll(io.LimitReader(r, int64((cols+7)/8*rows)))
	return whiteTail(out, (cols+7)/8*rows, black1)
}

func whiteTail(out []byte, n int, black1 bool) []byte {
	for len(out) < n {
		if black1 {
			out = append(out, 0)
		} else {
			out = append(out, 0xff)
		}
	}
	return out
}

// jpeg reads a JPEG no larger than it will be seen (Doc.want).
func (d *Doc) jpeg(b []byte, sp *space, dec []float64) *picture {
	if k := bytes.Index(b, []byte{0xff, 0xd8}); k > 0 {
		b = b[k:]
	}
	w, h := d.want[0], d.want[1]
	if w == 0 {
		w, h = 1<<20, 1<<20
	}
	j, why := readJPEG(b, w, h)
	if j == nil {
		d.miss("jpeg: " + why)
		return nil
	}
	p := &picture{w: j.w, h: j.h}
	turn := len(dec) >= 2 && dec[0] > dec[1]
	// a row of plane k, as wide as the picture
	row := func(k, y int) func(x int) int32 {
		q, sx := j.planes[k][min(y/j.sub[k][1]*j.stride[k], len(j.planes[k])-j.stride[k]):], j.sub[k][0]
		if sx == 1 {
			return func(x int) int32 { return int32(q[x]) }
		}
		return func(x int) int32 { return int32(q[x/sx]) }
	}
	var lut [256]uint8
	for i := range lut {
		v := i
		if turn {
			v = 255 - i
		}
		lut[i] = uint8(v)
		if sp != nil && sp.n == 1 && sp.kind != "gray" && len(j.planes) == 1 {
			x := float64(v)
			if sp.kind != "index" {
				x /= 255
			}
			lut[i] = uint8(unit(sp.gray([]float64{x}))*255 + 0.5)
		}
	}
	switch len(j.planes) {
	case 1:
		p.gray = func(y int, out []uint8) {
			if j.sub[0][0] == 1 {
				for x, v := range j.planes[0][y/j.sub[0][1]*j.stride[0]:][:p.w] {
					out[x] = lut[v]
				}
				return
			}
			f := row(0, y)
			for x := 0; x < p.w; x++ {
				out[x] = lut[f(x)]
			}
		}
	case 3:
		p.gray = func(y int, out []uint8) {
			r, g, b := row(0, y), row(1, y), row(2, y)
			for x := 0; x < p.w; x++ {
				out[x] = lut[(r(x)*77+g(x)*150+b(x)*29)>>8]
			}
		}
	default:
		p.gray = func(y int, out []uint8) {
			c, m, ye, k := row(0, y), row(1, y), row(2, y), row(3, y)
			for x := 0; x < p.w; x++ {
				a, b, e, l := c(x), m(x), ye(x), k(x)
				if j.adobe == 2 { // written as light and colour, each ink the other way round
					cb, cr := b-128, e-128
					a, b, e = 255-int32(byte255(a+(91881*cr)>>16)), 255-int32(byte255(a-(22554*cb+46802*cr)>>16)), 255-int32(byte255(a+(116130*cb)>>16))
				}
				if turn {
					a, b, e, l = 255-a, 255-b, 255-e, 255-l
				}
				out[x] = uint8((((255-a)*77 + (255-b)*150 + (255-e)*29) >> 8) * (255 - l) / 255)
			}
		}
	}
	return p
}

// ---------------------------------------------------------------- smaller

// shrink makes gray and alpha rows of w by h dots, each the average of what it
// covers; never larger than the picture.
func (p *picture) shrink(w, h int) (g, a []uint8, gw, gh int) {
	gw, gh = max(1, min(w, p.w)), max(1, min(h, p.h))
	one := func(row func(int, []uint8)) []uint8 {
		if row == nil {
			return nil
		}
		out := make([]uint8, gw*gh)
		line := make([]uint8, p.w+8)
		if gw == p.w && gh == p.h {
			for y := 0; y < gh; y++ {
				row(y, line)
				copy(out[y*gw:(y+1)*gw], line)
			}
			return out
		}
		// across: which dots a new dot covers, in 1/256
		type part struct {
			from, to int
			a, z     uint32
		}
		parts := make([]part, gw)
		for x := range parts {
			s, e := uint64(x)*uint64(p.w)<<8/uint64(gw), uint64(x+1)*uint64(p.w)<<8/uint64(gw)
			q := part{from: int(s >> 8), to: int(e >> 8), a: 256 - uint32(s&255), z: uint32(e & 255)}
			parts[x] = q
		}
		across := uint32(uint64(p.w) << 8 / uint64(gw))
		sum := make([]uint32, gw)
		thin := make([]uint32, gw)
		flat := gw == p.w
		full := uint32(uint64(p.h) << 8 / uint64(gh))
		oy := 0
		left := full
		put := func() {
			o := out[oy*gw : (oy+1)*gw]
			for x, v := range sum {
				o[x] = uint8(min((v+full/2)/full, 255))
				sum[x] = 0
			}
			oy++
			left = full
		}
		for y := 0; y < p.h && oy < gh; y++ {
			row(y, line)
			if flat {
				for x := range thin {
					thin[x] = uint32(line[x])
				}
			} else {
				for x := range parts {
					q := &parts[x]
					v := uint32(line[q.from]) * q.a
					for i := q.from + 1; i < q.to; i++ {
						v += uint32(line[i]) << 8
					}
					if q.z > 0 && q.to > q.from && q.to < p.w {
						v += uint32(line[q.to]) * q.z
					}
					thin[x] = min(v/across, 255)
				}
			}
			for have := uint32(256); have > 0 && oy < gh; {
				k := min(have, left)
				for x, v := range thin {
					sum[x] += v * k
				}
				have -= k
				if left -= k; left == 0 {
					put()
				}
			}
		}
		if oy < gh {
			put()
		}
		return out
	}
	return one(p.gray), one(p.alpha), gw, gh
}

// draw puts the picture on the page: m turns the unit square into its place.
func (c *canvas) picture(p *picture, m matrix, cl clip, g float64, alpha float64, blend string) {
	lx, ly, hx, hy := math.Inf(1), math.Inf(1), math.Inf(-1), math.Inf(-1)
	for _, q := range [][2]float64{{0, 0}, {1, 0}, {0, 1}, {1, 1}} {
		x, y := m.at(q[0], q[1])
		x, y = tame(x), tame(y)
		lx, hx, ly, hy = math.Min(lx, x), math.Max(hx, x), math.Min(ly, y), math.Max(hy, y)
	}
	// straight on the page: its edges on whole dots, so that nothing blurs
	straight := math.Abs(m[1]) < 1e-3*math.Abs(m[0]) && math.Abs(m[2]) < 1e-3*math.Abs(m[3])
	turned := math.Abs(m[0]) < 1e-3*math.Abs(m[1]) && math.Abs(m[3]) < 1e-3*math.Abs(m[2])
	if straight || turned {
		x0, y0, x1, y1 := math.Round(lx), math.Round(ly), math.Round(hx), math.Round(hy)
		if x1 <= x0 {
			x0 = math.Floor(lx)
			x1 = x0 + 1
		}
		if y1 <= y0 {
			y0 = math.Floor(ly)
			y1 = y0 + 1
		}
		edge := func(neg bool, a, z float64) (float64, float64) { // where it starts, how far it goes
			if neg {
				return z, a - z
			}
			return a, z - a
		}
		if straight {
			m[4], m[0] = edge(m[0] < 0, x0, x1)
			m[5], m[3] = edge(m[3] < 0, y0, y1)
			m[1], m[2] = 0, 0
		} else {
			m[4], m[2] = edge(m[2] < 0, x0, x1)
			m[5], m[1] = edge(m[1] < 0, y0, y1)
			m[0], m[3] = 0, 0
		}
		lx, ly, hx, hy = x0, y0, x1, y1
	}
	bx := [4]int{max(cl.box[0], int(math.Floor(lx))), max(cl.box[1], int(math.Floor(ly))), min(cl.box[2], int(math.Ceil(hx))), min(cl.box[3], int(math.Ceil(hy)))}
	if bx[2] <= bx[0] || bx[3] <= bx[1] {
		return
	}
	inv, ok := m.inv()
	if !ok {
		return
	}
	dw, dh := math.Hypot(m[0], m[1]), math.Hypot(m[2], m[3])
	want := func(v float64) int { return int(min(max(1, math.Round(v)), 1<<17)) }
	gp, ap, gw, gh := p.shrink(want(dw), want(dh))
	smooth := dw > 1.3*float64(gw) || dh > 1.3*float64(gh)
	var sp []uint8
	var sw, sh int
	if p.soft != nil {
		_, sp, sw, sh = p.soft.shrink(want(dw), want(dh))
	}
	// from a dot of the page to one of the picture; its first row is at the top (y = 1)
	xs := make([]float64, bx[2]-bx[0])
	flatRow := inv[1] == 0
	if flatRow {
		for i := range xs {
			xs[i] = inv[0]*(float64(bx[0]+i)+0.5) + inv[4]
		}
	}
	base := uint32(unit(g)*255 + 0.5)
	al := uint32(unit(alpha)*256 + 0.5)
	pick := func(b []uint8, w, h int, u, v float64) uint32 {
		if !smooth {
			return uint32(b[min(h-1, max(0, int(v*float64(h))))*w+min(w-1, max(0, int(u*float64(w))))])
		}
		x, y := u*float64(w)-0.5, v*float64(h)-0.5
		x, y = max(0, min(float64(w-1), x)), max(0, min(float64(h-1), y))
		i, j := int(x), int(y)
		fx, fy := x-float64(i), y-float64(j)
		i2, j2 := min(i+1, w-1), min(j+1, h-1)
		t := float64(b[j*w+i])*(1-fx) + float64(b[j*w+i2])*fx
		n := float64(b[j2*w+i])*(1-fx) + float64(b[j2*w+i2])*fx
		return uint32(t*(1-fy) + n*fy + 0.5)
	}
	for y := bx[1]; y < bx[3]; y++ {
		fy := float64(y) + 0.5
		for x := bx[0]; x < bx[2]; x++ {
			var u, v float64
			if flatRow {
				u = xs[x-bx[0]] + inv[2]*fy
				v = 1 - (inv[3]*fy + inv[5])
			} else {
				fx := float64(x) + 0.5
				u, v = inv.at(fx, fy)
				v = 1 - v
			}
			if u < 0 || v < 0 || u >= 1 || v >= 1 {
				continue
			}
			cov := uint32(255)
			if cl.m != nil {
				if cov = uint32(cl.m.at(x, y)); cov == 0 {
					continue
				}
			}
			if ap != nil {
				cov = cov * pick(ap, gw, gh, u, v) / 255
			}
			if sp != nil {
				cov = cov * pick(sp, sw, sh, u, v) / 255
			}
			if cov = cov * al >> 8; cov == 0 {
				continue
			}
			col := base
			if gp != nil {
				col = pick(gp, gw, gh, u, v)
			}
			c.dot(x, y, col, cov, blend)
		}
	}
}
