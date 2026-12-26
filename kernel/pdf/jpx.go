package pdf

import (
	"encoding/binary"
	"math"
	"math/bits"
)

// JPEG 2000, as scanned books have it: read for a gray screen. A picture is
// kept in it at its full size, half, a quarter and so on; only what will be
// seen is unpacked, and only how light it is where the file keeps that apart.

const jpxDots = 60 << 20 // unpacked

type jpxComp struct {
	prec   int
	signed bool
	dx, dy int
	cod    jpxCod
	qcd    jpxQuant
	codSet bool
	qcdSet bool
	roi    int
}

type jpxCod struct {
	levels   int
	xcb, ycb int
	style    uint8
	wave53   bool
	pp       [33]uint8
}

type jpxQuant struct {
	style, guard int
	v            []uint16
}

type jpxTile struct {
	n              int
	x0, y0, x1, y1 int
	comp           []jpxTileComp
	cod            bool
	prog, layers   int
	mct            bool
	sop, eph       bool
	data           [][]byte
	c              []jpxComp // the main header's, and what the tile's says otherwise
	poc            [][6]int
}

type jpxTileComp struct {
	x0, y0, x1, y1 int
	res            []jpxRes
	skip           bool
	out            []int32
	outf           []float32
	ow, oh         int
	ox, oy         int
}

type jpxRes struct {
	x0, y0, x1, y1 int
	pw, ph         int // precincts
	ppx, ppy       uint
	bands          []jpxBand
}

type jpxBand struct {
	x0, y0, x1, y1 int
	orient         int // 0 LL, 1 HL, 2 LH, 3 HH
	bits           int
	step           float32
	prec           []jpxPrec
}

type jpxPrec struct {
	cw, ch   int
	blocks   []jpxBlock
	incl, zb *tagTree
}

type jpxSeg struct {
	data   []byte
	passes int
	max    int
}

type jpxBlock struct {
	x0, y0, x1, y1 int
	in             bool
	bits           int
	lblock         int
	passes         int
	segs           []jpxSeg
}

type jpx struct {
	x0, y0, x1, y1   int
	tx0, ty0, tw, th int
	comps            []jpxComp
	prog, layers     int
	mct, sop, eph    bool
	poc              [][6]int
	tiles            map[int]*jpxTile
	reduce           int
	space            int // of the file around it: 16 colour, 17 gray, 18 light and colour
	palette          [][]int
	cmap             [][3]int
	alphaAt          int
	planes           []jpxPlane
	need             []bool
	light            bool
}

type jpxPlane struct {
	w, h int
	pix  []uint8
}

func decodeJPX(b []byte, wantW, wantH int) (p *picture) {
	defer func() {
		if recover() != nil {
			p = nil
		}
	}()
	j := &jpx{tiles: map[int]*jpxTile{}, alphaAt: -1}
	b = j.boxes(b)
	if b == nil || !j.head(b, wantW, wantH) {
		return nil
	}
	return j.picture()
}

func ceilDiv(a, b int) int { return (a + b - 1) / b }
func ceilShift(a int, n uint) int {
	return (a + 1<<n - 1) >> n
}

// boxes finds the picture in a .jp2: b itself when it is bare.
func (j *jpx) boxes(b []byte) []byte {
	if len(b) > 4 && b[0] == 0xff && b[1] == 0x4f {
		return b
	}
	var out []byte
	var walk func(b []byte, deep int)
	walk = func(b []byte, deep int) {
		for len(b) >= 8 {
			n, k := int(binary.BigEndian.Uint32(b)), string(b[4:8])
			h := 8
			if n == 1 && len(b) >= 16 {
				n, h = int(binary.BigEndian.Uint64(b[8:])), 16
			}
			if n == 0 || n > len(b) || n < h {
				n = len(b)
			}
			if n < h {
				return
			}
			c := b[h:n]
			switch k {
			case "jp2h":
				if deep == 0 {
					walk(c, 1)
				}
			case "colr":
				if len(c) >= 7 && c[0] == 1 && j.space == 0 {
					j.space = int(binary.BigEndian.Uint32(c[3:]))
				}
			case "pclr":
				if len(c) > 3 {
					ne, nc := int(c[0])<<8|int(c[1]), int(c[2])
					at := 3 + nc
					for i := 0; i < ne && len(c) >= at+nc; i++ { // (8 bits each: more isn't met)
						row := make([]int, nc)
						for q := range row {
							row[q] = int(c[at+q])
						}
						at += nc
						j.palette = append(j.palette, row)
					}
				}
			case "cdef":
				if len(c) >= 2 {
					for i, at := 0, 2; i < int(c[0])<<8|int(c[1]) && at+6 <= len(c); i, at = i+1, at+6 {
						if typ := int(c[at+2])<<8 | int(c[at+3]); typ == 1 || typ == 2 {
							j.alphaAt = int(c[at])<<8 | int(c[at+1])
						}
					}
				}
			case "jp2c":
				if out == nil {
					out = c
				}
			}
			b = b[n:]
		}
	}
	walk(b, 0)
	if out == nil { // the boxes are broken: the picture itself may not be
		for i := 0; i+4 < len(b); i++ {
			if b[i] == 0xff && b[i+1] == 0x4f && b[i+2] == 0xff && b[i+3] == 0x51 {
				return b[i:]
			}
		}
	}
	return out
}

func (j *jpx) head(b []byte, wantW, wantH int) bool {
	i := 2
	var t *jpxTile
	for i+4 <= len(b) {
		m := int(b[i])<<8 | int(b[i+1])
		if m == 0xffd9 {
			break
		}
		n := int(b[i+2])<<8 | int(b[i+3])
		if n < 2 || i+2+n > len(b) {
			break
		}
		s := b[i+4 : i+2+n]
		comps := j.comps
		if t != nil {
			comps = t.c
		}
		switch m {
		case 0xff51:
			if j.comps != nil || !j.siz(s) {
				return false
			}
		case 0xff52: // COD
			if len(s) < 10 || comps == nil {
				return false
			}
			mct, prog, layers := s[4] != 0, int(s[1]), int(s[2])<<8|int(s[3])
			if t != nil {
				t.sop, t.eph, t.prog, t.layers, t.mct = s[0]&2 != 0, s[0]&4 != 0, prog, layers, mct
			} else {
				j.sop, j.eph, j.prog, j.layers, j.mct = s[0]&2 != 0, s[0]&4 != 0, prog, layers, mct
			}
			c, ok := codOf(s[5:], s[0]&1 != 0)
			if !ok {
				return false
			}
			for k := range comps {
				if !comps[k].codSet || t != nil {
					comps[k].cod = c
				}
			}
		case 0xff53: // COC
			k, r := compOf(s, len(comps))
			if k < 0 || len(r) < 6 {
				break
			}
			c, ok := codOf(r[1:], r[0]&1 != 0)
			if !ok {
				return false
			}
			comps[k].cod, comps[k].codSet = c, true
		case 0xff5c: // QCD
			q, ok := quantOf(s)
			if !ok {
				return false
			}
			for k := range comps {
				if !comps[k].qcdSet || t != nil {
					comps[k].qcd = q
				}
			}
		case 0xff5d: // QCC
			k, r := compOf(s, len(comps))
			if k < 0 {
				break
			}
			q, ok := quantOf(r)
			if !ok {
				return false
			}
			comps[k].qcd, comps[k].qcdSet = q, true
		case 0xff5e: // RGN
			if k, r := compOf(s, len(comps)); k >= 0 && len(r) >= 2 {
				comps[k].roi = int(r[1])
			}
		case 0xff5f: // POC
			var l [][6]int
			big := len(comps) > 256
			for {
				var e [6]int
				if big && len(s) >= 9 {
					e = [6]int{int(s[0]), int(s[1])<<8 | int(s[2]), int(s[3])<<8 | int(s[4]), int(s[5]), int(s[6])<<8 | int(s[7]), int(s[8])}
					s = s[9:]
				} else if !big && len(s) >= 7 {
					e = [6]int{int(s[0]), int(s[1]), int(s[2])<<8 | int(s[3]), int(s[4]), int(s[5]), int(s[6])}
					s = s[7:]
				} else {
					break
				}
				l = append(l, e)
			}
			if t != nil {
				t.poc = append(t.poc, l...)
			} else {
				j.poc = l
			}
		case 0xff60, 0xff61: // the packets' heads apart: not met in books
			return false
		case 0xff90: // SOT
			if len(s) < 8 || j.comps == nil || j.layers == 0 {
				return false
			}
			if len(j.tiles) == 0 {
				j.choose(wantW, wantH)
			}
			k, l := int(s[0])<<8|int(s[1]), int(binary.BigEndian.Uint32(s[2:]))
			end := i + l
			if l == 0 || end > len(b) {
				end = len(b)
			}
			if t = j.tiles[k]; t == nil {
				if t = j.tile(k); t == nil {
					return len(j.tiles) > 0
				}
				j.tiles[k] = t
			}
			// its own markers, up to SOD
			q := i + 2 + n
			for q+4 <= end && !(b[q] == 0xff && b[q+1] == 0x93) {
				q += 2 + (int(b[q+2])<<8 | int(b[q+3]))
			}
			if q+2 <= end {
				if q > i+2+n && !j.part(b[i+2+n:q], t) {
					return false
				}
				t.data = append(t.data, b[q+2:end])
			}
			t = nil
			i = max(end, i+12)
			continue
		}
		i += 2 + n
	}
	return len(j.tiles) > 0
}

// part reads a tile's own markers.
func (j *jpx) part(b []byte, t *jpxTile) bool {
	q := &jpx{comps: t.c, tiles: map[int]*jpxTile{0: t}, prog: t.prog, layers: t.layers, mct: t.mct, sop: t.sop, eph: t.eph}
	for i := range q.comps {
		q.comps[i].codSet, q.comps[i].qcdSet = false, false
	}
	q.head(append([]byte{0, 0}, b...), 0, 0)
	t.prog, t.layers, t.mct, t.sop, t.eph = q.prog, q.layers, q.mct, q.sop, q.eph
	t.poc = append(t.poc, q.poc...)
	return true
}

func compOf(s []byte, n int) (int, []byte) {
	if n > 256 {
		if len(s) < 2 {
			return -1, nil
		}
		k := int(s[0])<<8 | int(s[1])
		if k >= n {
			return -1, nil
		}
		return k, s[2:]
	}
	if len(s) < 1 || int(s[0]) >= n {
		return -1, nil
	}
	return int(s[0]), s[1:]
}

func codOf(s []byte, own bool) (c jpxCod, ok bool) {
	if len(s) < 5 {
		return c, false
	}
	c.levels, c.xcb, c.ycb, c.style, c.wave53 = int(s[0]), int(s[1]&15)+2, int(s[2]&15)+2, s[3], s[4] == 1
	if c.levels > 32 || c.xcb > 10 || c.ycb > 10 || c.xcb+c.ycb > 12 {
		return c, false
	}
	for i := range c.pp {
		c.pp[i] = 0xff
		if own && i <= c.levels && 5+i < len(s) {
			c.pp[i] = s[5+i]
		}
	}
	return c, true
}

func quantOf(s []byte) (q jpxQuant, ok bool) {
	if len(s) < 2 {
		return q, false
	}
	q.style, q.guard = int(s[0]&31), int(s[0]>>5)
	s = s[1:]
	if q.style == 0 {
		for _, v := range s {
			q.v = append(q.v, uint16(v>>3)<<11)
		}
	} else {
		for ; len(s) >= 2; s = s[2:] {
			q.v = append(q.v, uint16(s[0])<<8|uint16(s[1]))
		}
	}
	return q, len(q.v) > 0 && q.style < 3
}

func (j *jpx) siz(s []byte) bool {
	if len(s) < 36 {
		return false
	}
	u := func(i int) int { return int(binary.BigEndian.Uint32(s[i:])) }
	j.x1, j.y1, j.x0, j.y0, j.tw, j.th, j.tx0, j.ty0 = u(2), u(6), u(10), u(14), u(18), u(22), u(26), u(30)
	n := int(s[34])<<8 | int(s[35])
	const far = 1 << 20
	if n < 1 || n > 64 || len(s) < 36+3*n || j.x1 <= j.x0 || j.y1 <= j.y0 || j.x1 > far || j.y1 > far || j.tw < 1 || j.th < 1 || j.tx0 > j.x0 || j.ty0 > j.y0 || j.tx0+j.tw <= j.x0 || j.ty0+j.th <= j.y0 {
		return false
	}
	j.tw, j.th = min(j.tw, far), min(j.th, far)
	if ceilDiv(j.x1-j.tx0, j.tw)*ceilDiv(j.y1-j.ty0, j.th) > 65535 {
		return false
	}
	for i := 0; i < n; i++ {
		q := s[36+3*i:]
		c := jpxComp{prec: int(q[0]&127) + 1, signed: q[0]&128 != 0, dx: int(q[1]), dy: int(q[2])}
		if c.dx < 1 || c.dy < 1 || c.prec > 16 {
			return false
		}
		j.comps = append(j.comps, c)
	}
	return true
}

// choose says which planes are needed, and how small.
func (j *jpx) choose(wantW, wantH int) {
	n := len(j.comps)
	j.need = make([]bool, n)
	colours := n
	if j.alphaAt >= 0 && j.alphaAt < n {
		colours--
	}
	j.light = colours < 3 || j.mct || j.space == 18 || j.palette != nil
	for i := range j.need {
		j.need[i] = i == j.alphaAt || i == 0 || !j.light && i < min(colours, 4)
	}
	least := 32
	for _, c := range j.comps {
		least = min(least, c.cod.levels)
	}
	w, h := j.x1-j.x0, j.y1-j.y0
	for j.reduce < least && w>>(j.reduce+1) >= wantW && h>>(j.reduce+1) >= wantH && j.palette == nil {
		j.reduce++
	}
}

func (j *jpx) tile(k int) *jpxTile {
	nx := ceilDiv(j.x1-j.tx0, j.tw)
	p, q := k%nx, k/nx
	t := &jpxTile{n: k, prog: j.prog, layers: j.layers, mct: j.mct, sop: j.sop, eph: j.eph, c: append([]jpxComp(nil), j.comps...), poc: j.poc}
	t.x0, t.y0 = max(j.tx0+p*j.tw, j.x0), max(j.ty0+q*j.th, j.y0)
	t.x1, t.y1 = min(j.tx0+(p+1)*j.tw, j.x1), min(j.ty0+(q+1)*j.th, j.y1)
	if t.x1 <= t.x0 || t.y1 <= t.y0 {
		return nil
	}
	return t
}

// ---------------------------------------------------------------- how a tile is divided

func (j *jpx) divide(t *jpxTile) bool {
	blocks := 0
	t.comp = make([]jpxTileComp, len(t.c))
	for ci := range t.c {
		c := &t.c[ci]
		tc := &t.comp[ci]
		tc.skip = !j.need[ci]
		tc.x0, tc.y0, tc.x1, tc.y1 = ceilDiv(t.x0, c.dx), ceilDiv(t.y0, c.dy), ceilDiv(t.x1, c.dx), ceilDiv(t.y1, c.dy)
		nl := c.cod.levels
		tc.res = make([]jpxRes, nl+1)
		for r := range tc.res {
			rs := &tc.res[r]
			d := uint(nl - r)
			rs.x0, rs.y0, rs.x1, rs.y1 = ceilShift(tc.x0, d), ceilShift(tc.y0, d), ceilShift(tc.x1, d), ceilShift(tc.y1, d)
			rs.ppx, rs.ppy = uint(c.cod.pp[r]&15), uint(c.cod.pp[r]>>4)
			if r > 0 && (rs.ppx == 0 || rs.ppy == 0) {
				return false
			}
			if rs.x1 > rs.x0 {
				rs.pw = ceilShift(rs.x1, rs.ppx) - rs.x0>>rs.ppx
			}
			if rs.y1 > rs.y0 {
				rs.ph = ceilShift(rs.y1, rs.ppy) - rs.y0>>rs.ppy
			}
			if rs.pw*rs.ph > 1<<18 {
				return false
			}
			from, to := 1, 3
			if r == 0 {
				from, to = 0, 0
			}
			for o := from; o <= to; o++ {
				b := jpxBand{orient: o}
				nb := d
				px, py := rs.ppx, rs.ppy
				if r > 0 {
					nb++
					px, py = px-1, py-1
				}
				xo, yo := o&1, o>>1
				off := func(v, k int) int {
					if nb == 0 {
						return v
					}
					return ceilShift(v-k<<(nb-1), nb)
				}
				b.x0, b.y0, b.x1, b.y1 = off(tc.x0, xo), off(tc.y0, yo), off(tc.x1, xo), off(tc.y1, yo)
				// how fine its numbers are
				at := 0
				if r > 0 {
					at = 3*(r-1) + o
				}
				var v uint16
				if c.qcd.style == 1 {
					v = c.qcd.v[0]
					v = uint16(max(0, int(v>>11)-max(0, r-1)))<<11 | v&2047
				} else if at < len(c.qcd.v) {
					v = c.qcd.v[at]
				} else {
					return false
				}
				e := int(v >> 11)
				gain := [4]int{0, 1, 1, 2}[o]
				b.bits = e + c.qcd.guard - 1 + c.roi
				b.step = 1
				if !c.cod.wave53 {
					b.step = float32((1 + float64(v&2047)/2048) * math.Pow(2, float64(c.prec+gain-e)))
				}
				xcb, ycb := min(uint(c.cod.xcb), px), min(uint(c.cod.ycb), py)
				gx, gy := rs.x0>>rs.ppx, rs.y0>>rs.ppy
				b.prec = make([]jpxPrec, rs.pw*rs.ph)
				for pi := range b.prec {
					p := &b.prec[pi]
					ax, ay := gx+pi%rs.pw, gy+pi/rs.pw
					x0, y0, x1, y1 := max(b.x0, ax<<px), max(b.y0, ay<<py), min(b.x1, (ax+1)<<px), min(b.y1, (ay+1)<<py)
					if x1 <= x0 || y1 <= y0 {
						continue
					}
					cx, cy := x0>>xcb, y0>>ycb
					p.cw, p.ch = ceilShift(x1, xcb)-cx, ceilShift(y1, ycb)-cy
					if blocks += p.cw * p.ch; blocks > 1<<20 {
						return false
					}
					p.blocks = make([]jpxBlock, p.cw*p.ch)
					for i := range p.blocks {
						k := &p.blocks[i]
						u, w := cx+i%p.cw, cy+i/p.cw
						k.x0, k.y0, k.x1, k.y1 = max(x0, u<<xcb), max(y0, w<<ycb), min(x1, (u+1)<<xcb), min(y1, (w+1)<<ycb)
					}
					p.incl, p.zb = newTagTree(p.cw, p.ch), newTagTree(p.cw, p.ch)
				}
				rs.bands = append(rs.bands, b)
			}
		}
	}
	return true
}

type tagTree struct {
	w, h []int
	at   []int
	val  []int32
	low  []int32
	done []bool
}

func newTagTree(w, h int) *tagTree {
	t := &tagTree{}
	n := 0
	for {
		t.w, t.h, t.at = append(t.w, w), append(t.h, h), append(t.at, n)
		n += w * h
		if w*h <= 1 {
			break
		}
		w, h = (w+1)/2, (h+1)/2
	}
	t.val, t.low, t.done = make([]int32, n), make([]int32, n), make([]bool, n)
	return t
}

// under reads whether the leaf x, y is less than lim.
func (t *tagTree) under(r *jpxBits, x, y int, lim int32) bool {
	low := int32(0)
	for l := len(t.w) - 1; l >= 0; l-- {
		i := t.at[l] + (y>>l)*t.w[l] + x>>l
		if t.low[i] < low {
			t.low[i] = low
		}
		for !t.done[i] && t.low[i] < lim {
			if r.bit() == 1 {
				t.done[i] = true
			} else {
				t.low[i]++
			}
		}
		if low = t.low[i]; !t.done[i] {
			return false
		}
	}
	return low < lim
}

type jpxBits struct {
	b   []byte
	i   int
	cur byte
	n   int
	end bool
}

func (r *jpxBits) bit() int {
	if r.n == 0 {
		r.n = 8
		if r.cur == 0xff {
			r.n = 7
		}
		if r.i >= len(r.b) {
			r.end = true
			r.cur = 0
		} else {
			r.cur = r.b[r.i]
			r.i++
		}
	}
	r.n--
	return int(r.cur>>r.n) & 1
}

func (r *jpxBits) bits(n int) int {
	v := 0
	for ; n > 0; n-- {
		v = v<<1 | r.bit()
	}
	return v
}

func (r *jpxBits) align() {
	if r.cur == 0xff && r.i < len(r.b) { // a full byte is followed by a stuffed one
		r.i++
	}
	r.n, r.cur = 0, 0
}

// ---------------------------------------------------------------- packets

func (j *jpx) packets(t *jpxTile) {
	var b []byte
	if len(t.data) == 1 {
		b = t.data[0]
	} else {
		for _, d := range t.data {
			b = append(b, d...)
		}
	}
	t.data = nil
	most := 0
	for i := range t.comp {
		most = max(most, len(t.comp[i].res))
	}
	done := map[[4]int]int{} // comp, res, precinct → layers read (only with POC)
	one := func(ci, r, p, l int) bool {
		if t.poc != nil {
			k := [4]int{ci, r, p}
			if l < done[k] {
				return true
			}
			done[k] = l + 1
		}
		var ok bool
		b, ok = j.packet(t, ci, r, p, l, b)
		return ok
	}
	list := t.poc
	if list == nil {
		list = [][6]int{{0, 0, t.layers, most, len(t.comp), t.prog}}
	}
	for _, e := range list {
		if !j.order(t, e[0], min(e[3], most), e[1], min(max(e[4], 1), len(t.comp)), min(e[2], t.layers), e[5], one) {
			return
		}
	}
}

// order goes through a tile's packets in the order prog says.
func (j *jpx) order(t *jpxTile, r0, r1, c0, c1, layers, prog int, one func(ci, r, p, l int) bool) bool {
	all := func(ci, r int) int { return t.comp[ci].res[r].pw * t.comp[ci].res[r].ph }
	// by place: which precinct begins at x, y
	place := func(ci, r, x, y int) int {
		c, tc := &t.c[ci], &t.comp[ci]
		rs := &tc.res[r]
		if rs.pw == 0 || rs.ph == 0 {
			return -1
		}
		d := uint(len(tc.res) - 1 - r)
		if y%(c.dy<<(rs.ppy+d)) != 0 && !(y == t.y0 && (rs.y0<<d)%(1<<(rs.ppy+d)) != 0) {
			return -1
		}
		if x%(c.dx<<(rs.ppx+d)) != 0 && !(x == t.x0 && (rs.x0<<d)%(1<<(rs.ppx+d)) != 0) {
			return -1
		}
		px := ceilShift(ceilDiv(x, c.dx), d)>>rs.ppx - rs.x0>>rs.ppx
		py := ceilShift(ceilDiv(y, c.dy), d)>>rs.ppy - rs.y0>>rs.ppy
		if px < 0 || py < 0 || px >= rs.pw || py >= rs.ph {
			return -1
		}
		return py*rs.pw + px
	}
	steps := func(ca, cb, ra, rb int) (int, int) {
		sx, sy := 1<<30, 1<<30
		for ci := ca; ci < cb; ci++ {
			for r := ra; r < min(rb, len(t.comp[ci].res)); r++ {
				rs := &t.comp[ci].res[r]
				d := uint(len(t.comp[ci].res) - 1 - r)
				sx, sy = min(sx, t.c[ci].dx<<min(24, rs.ppx+d)), min(sy, t.c[ci].dy<<min(24, rs.ppy+d))
			}
		}
		return sx, sy
	}
	next := func(v, s int) int { return v - v%s + s }
	switch prog {
	case 0:
		for l := 0; l < layers; l++ {
			for r := r0; r < r1; r++ {
				for ci := c0; ci < c1; ci++ {
					if r < len(t.comp[ci].res) {
						for p := 0; p < all(ci, r); p++ {
							if !one(ci, r, p, l) {
								return false
							}
						}
					}
				}
			}
		}
	case 1:
		for r := r0; r < r1; r++ {
			for l := 0; l < layers; l++ {
				for ci := c0; ci < c1; ci++ {
					if r < len(t.comp[ci].res) {
						for p := 0; p < all(ci, r); p++ {
							if !one(ci, r, p, l) {
								return false
							}
						}
					}
				}
			}
		}
	case 2:
		for r := r0; r < r1; r++ {
			sx, sy := steps(c0, c1, r, r+1)
			for y := t.y0; y < t.y1; y = next(y, sy) {
				for x := t.x0; x < t.x1; x = next(x, sx) {
					for ci := c0; ci < c1; ci++ {
						if r < len(t.comp[ci].res) {
							if p := place(ci, r, x, y); p >= 0 {
								for l := 0; l < layers; l++ {
									if !one(ci, r, p, l) {
										return false
									}
								}
							}
						}
					}
				}
			}
		}
	case 3:
		sx, sy := steps(c0, c1, r0, r1)
		for y := t.y0; y < t.y1; y = next(y, sy) {
			for x := t.x0; x < t.x1; x = next(x, sx) {
				for ci := c0; ci < c1; ci++ {
					for r := r0; r < min(r1, len(t.comp[ci].res)); r++ {
						if p := place(ci, r, x, y); p >= 0 {
							for l := 0; l < layers; l++ {
								if !one(ci, r, p, l) {
									return false
								}
							}
						}
					}
				}
			}
		}
	default:
		for ci := c0; ci < c1; ci++ {
			sx, sy := steps(ci, ci+1, r0, r1)
			for y := t.y0; y < t.y1; y = next(y, sy) {
				for x := t.x0; x < t.x1; x = next(x, sx) {
					for r := r0; r < min(r1, len(t.comp[ci].res)); r++ {
						if p := place(ci, r, x, y); p >= 0 {
							for l := 0; l < layers; l++ {
								if !one(ci, r, p, l) {
									return false
								}
							}
						}
					}
				}
			}
		}
	}
	return true
}

func (j *jpx) packet(t *jpxTile, ci, r, pi, layer int, b []byte) ([]byte, bool) {
	if len(b) == 0 {
		return b, false
	}
	if len(b) >= 6 && b[0] == 0xff && b[1] == 0x91 {
		b = b[6:]
	}
	tc := &t.comp[ci]
	rs := &tc.res[r]
	style := t.c[ci].cod.style
	keep := !tc.skip && r <= len(tc.res)-1-j.reduce
	rd := &jpxBits{b: b}
	type piece struct {
		k   *jpxBlock
		seg int
		n   int
	}
	var body []piece
	if rd.bit() == 1 {
		for bi := range rs.bands {
			band := &rs.bands[bi]
			p := &band.prec[pi]
			for i := range p.blocks {
				k := &p.blocks[i]
				x, y := i%p.cw, i/p.cw
				var in bool
				if !k.in {
					in = p.incl.under(rd, x, y, int32(layer+1))
				} else {
					in = rd.bit() == 1
				}
				if !in {
					continue
				}
				if !k.in {
					z := int32(1)
					for !p.zb.under(rd, x, y, z) {
						if z++; z > 80 || rd.end {
							return b, false
						}
					}
					k.in, k.bits, k.lblock = true, band.bits-int(z)+1, 3
				}
				n := 1
				if rd.bit() == 1 {
					n = 2
					if rd.bit() == 1 {
						if v := rd.bits(2); v < 3 {
							n = 3 + v
						} else if v := rd.bits(5); v < 31 {
							n = 6 + v
						} else {
							n = 37 + rd.bits(7)
						}
					}
				}
				for rd.bit() == 1 {
					if k.lblock++; k.lblock > 40 {
						return b, false
					}
				}
				for n > 0 {
					if s := len(k.segs); s == 0 || k.segs[s-1].passes >= k.segs[s-1].max {
						k.segs = append(k.segs, jpxSeg{max: segMax(k.segs, style)})
					}
					s := &k.segs[len(k.segs)-1]
					m := min(n, s.max-s.passes)
					l := rd.bits(k.lblock + bits.Len(uint(m)) - 1)
					s.passes += m
					n -= m
					body = append(body, piece{k, len(k.segs) - 1, l})
				}
				if rd.end {
					return b, false
				}
			}
		}
	}
	rd.align()
	b = b[rd.i:]
	if len(b) >= 2 && b[0] == 0xff && b[1] == 0x92 {
		b = b[2:]
	}
	for _, p := range body {
		short := p.n > len(b)
		n := min(p.n, len(b))
		if keep {
			s := &p.k.segs[p.seg]
			if s.data == nil {
				s.data = b[:n:n]
			} else {
				s.data = append(s.data, b[:n]...)
			}
		}
		if b = b[n:]; short {
			return b, false
		}
	}
	return b, true
}

// segMax is how many passes the next stretch of a block's data holds.
func segMax(s []jpxSeg, style uint8) int {
	if style&4 != 0 { // each on its own
		return 1
	}
	if style&1 != 0 { // some of them bare bits
		if len(s) == 0 {
			return 10
		}
		if s[len(s)-1].max == 1 || s[len(s)-1].max == 10 {
			return 2
		}
		return 1
	}
	return 1 << 20
}

// ---------------------------------------------------------------- a block's bits

const (
	jN = 1 << iota
	jS
	jW
	jE
	jNW
	jNE
	jSW
	jSE
	jnN // the neighbour is negative
	jnS
	jnW
	jnE
	jSig
	jSeen
	jFine
)

var (
	jpxZero [3][256]uint8 // neighbours → context: LL and LH, HL, HH
	jpxSign [256]uint8    // the four beside it and their signs → context | turn<<7
)

func init() {
	for f := 0; f < 256; f++ {
		b := func(m int) int {
			if f&m != 0 {
				return 1
			}
			return 0
		}
		h, v, d := b(jW)+b(jE), b(jN)+b(jS), b(jNW)+b(jNE)+b(jSW)+b(jSE)
		side := func(h, v, d int) uint8 {
			switch {
			case h == 2:
				return 8
			case h == 1 && v >= 1:
				return 7
			case h == 1 && d >= 1:
				return 6
			case h == 1:
				return 5
			case v == 2:
				return 4
			case v == 1:
				return 3
			case d >= 2:
				return 2
			}
			return uint8(d)
		}
		jpxZero[0][f], jpxZero[1][f] = side(h, v, d), side(v, h, d)
		hv := h + v
		switch {
		case d >= 3:
			jpxZero[2][f] = 8
		case d == 2:
			jpxZero[2][f] = 6 + uint8(min(1, hv))
		case d == 1:
			jpxZero[2][f] = 3 + uint8(min(2, hv))
		default:
			jpxZero[2][f] = uint8(min(2, hv))
		}
		// N S W E, then their signs
		sg := func(on, neg int) int {
			if f>>on&1 == 0 {
				return 0
			}
			if f>>neg&1 == 1 {
				return -1
			}
			return 1
		}
		hc := max(-1, min(1, sg(2, 6)+sg(3, 7)))
		vc := max(-1, min(1, sg(0, 4)+sg(1, 5)))
		turn := uint8(0)
		if hc < 0 || hc == 0 && vc < 0 {
			hc, vc, turn = -hc, -vc, 128
		}
		cx := uint8(9)
		if hc == 1 {
			cx = uint8(12 + vc)
		} else if vc == 1 {
			cx = 10
		}
		jpxSign[f] = cx | turn
	}
}

type jpxCoder struct {
	f    []uint16
	v    []int32
	w, h int
	cx   [19]mqCx
	m    mq
	raw  rawBits
}

type rawBits struct {
	b   []byte
	i   int
	cur byte
	n   int
}

func (r *rawBits) bit() uint32 {
	if r.n == 0 {
		full := r.cur == 0xff
		if r.i < len(r.b) {
			r.cur = r.b[r.i]
			r.i++
		} else {
			r.cur = 0xff
		}
		if r.n = 8; full {
			r.n = 7
		}
	}
	r.n--
	return uint32(r.cur>>r.n) & 1
}

func (c *jpxCoder) resetCx() {
	c.cx = [19]mqCx{0: 4 << 1, 17: 3 << 1, 18: 46 << 1}
}

// block unpacks one block; its numbers are in c.v, twice as large (a half bit more).
func (c *jpxCoder) block(k *jpxBlock, orient int, style uint8, roi int) bool {
	c.w, c.h = k.x1-k.x0, k.y1-k.y0
	n, m := c.w*c.h, (c.w+2)*(c.h+2)
	if cap(c.v) < n {
		c.v = make([]int32, n)
	}
	if cap(c.f) < m {
		c.f = make([]uint16, m)
	}
	c.v, c.f = c.v[:n], c.f[:m]
	clear(c.v)
	clear(c.f)
	c.resetCx()
	zero := &jpxZero[[4]int{0, 1, 0, 2}[orient]]
	bp := k.bits // (with the half bit below)
	if bp > 30 || bp < 1 {
		return false
	}
	pass, kind := 0, 2
	for _, s := range k.segs {
		raw := style&1 != 0 && pass >= 10 && kind < 2
		if raw {
			c.raw = rawBits{b: s.data}
		} else {
			c.m.start(s.data)
		}
		for i := 0; i < s.passes && bp >= 1; i++ {
			switch kind {
			case 0:
				c.first(uint(bp), zero, raw, style&8 != 0)
			case 1:
				c.finer(uint(bp), raw, style&8 != 0)
			default:
				c.clean(uint(bp), zero, style&8 != 0)
				if style&32 != 0 { // a mark to notice faults by
					for q := 0; q < 4; q++ {
						c.m.bit(&c.cx[18])
					}
				}
			}
			if style&2 != 0 {
				c.resetCx()
			}
			pass++
			if kind++; kind == 3 {
				kind = 0
				bp--
			}
		}
	}
	if roi > 0 {
		for i, v := range c.v {
			a := v
			if a < 0 {
				a = -a
			}
			if a >= 2<<roi {
				if a >>= roi; v < 0 {
					a = -a
				}
				c.v[i] = a
			}
		}
	}
	return true
}

// on: the number at i begins here; its neighbours are told.
func (c *jpxCoder) on(i int, neg uint32) {
	f, w := c.f, c.w+2
	f[i] |= jSig
	f[i-w-1] |= jSE
	f[i-w+1] |= jSW
	f[i+w-1] |= jNE
	f[i+w+1] |= jNW
	s := uint16(neg)
	f[i-w] |= jS | s*jnS
	f[i+w] |= jN | s*jnN
	f[i-1] |= jE | s*jnE
	f[i+1] |= jW | s*jnW
}

func (c *jpxCoder) sign(fl uint16) uint32 {
	t := jpxSign[fl&15|fl>>4&0xf0]
	return c.m.bit(&c.cx[t&127]) ^ uint32(t>>7)
}

const jCausal = ^uint16(jS | jSW | jSE | jnS)

func (c *jpxCoder) first(bp uint, zero *[256]uint8, raw, causal bool) {
	one := int32(3) << (bp - 1)
	for y0 := 0; y0 < c.h; y0 += 4 {
		for x := 0; x < c.w; x++ {
			for y := y0; y < min(c.h, y0+4); y++ {
				i := (y+1)*(c.w+2) + x + 1
				fl := c.f[i]
				if causal && y == y0+3 {
					fl &= jCausal
				}
				if fl&0xff == 0 || fl&jSig != 0 {
					continue
				}
				if raw {
					if c.raw.bit() == 1 {
						c.set(i, x, y, one, c.raw.bit())
					}
				} else if c.m.bit(&c.cx[zero[fl&0xff]]) == 1 {
					c.set(i, x, y, one, c.sign(fl))
				}
				c.f[i] |= jSeen
			}
		}
	}
}

func (c *jpxCoder) set(i, x, y int, v int32, neg uint32) {
	if neg == 1 {
		v = -v
	}
	c.v[y*c.w+x] = v
	c.on(i, neg)
}

func (c *jpxCoder) finer(bp uint, raw, causal bool) {
	half := int32(1) << (bp - 1)
	for y0 := 0; y0 < c.h; y0 += 4 {
		for x := 0; x < c.w; x++ {
			for y := y0; y < min(c.h, y0+4); y++ {
				i := (y+1)*(c.w+2) + x + 1
				fl := c.f[i]
				if fl&(jSig|jSeen) != jSig {
					continue
				}
				if causal && y == y0+3 {
					fl &= jCausal
				}
				var b uint32
				if raw {
					b = c.raw.bit()
				} else {
					cx := 16
					if fl&jFine == 0 {
						if cx = 14; fl&0xff != 0 {
							cx = 15
						}
					}
					b = c.m.bit(&c.cx[cx])
				}
				p := &c.v[y*c.w+x]
				if (b == 1) == (*p > 0) {
					*p += half
				} else {
					*p -= half
				}
				c.f[i] |= jFine
			}
		}
	}
}

func (c *jpxCoder) clean(bp uint, zero *[256]uint8, causal bool) {
	one := int32(3) << (bp - 1)
	w := c.w + 2
	for y0 := 0; y0 < c.h; y0 += 4 {
		for x := 0; x < c.w; x++ {
			i := (y0+1)*w + x + 1
			y := y0
			partly := false
			if y0+4 <= c.h {
				last := c.f[i+3*w]
				if causal {
					last &= jCausal
				}
				if (c.f[i]|c.f[i+w]|c.f[i+2*w]|last)&(0xff|jSig|jSeen) == 0 {
					if c.m.bit(&c.cx[17]) == 0 {
						continue
					}
					k := c.m.bit(&c.cx[18]) << 1
					k |= c.m.bit(&c.cx[18])
					y, partly = y0+int(k), true
				}
			}
			for ; y < min(c.h, y0+4); y++ {
				i := (y+1)*w + x + 1
				fl := c.f[i]
				if fl&(jSig|jSeen) == 0 || partly {
					if causal && y == y0+3 {
						fl &= jCausal
					}
					if partly || c.m.bit(&c.cx[zero[fl&0xff]]) == 1 {
						c.set(i, x, y, one, c.sign(fl))
					}
					partly = false
				}
			}
			for q := 0; q < 4 && y0+q < c.h; q++ {
				c.f[i+q*w] &^= jSeen
			}
		}
	}
}

// ---------------------------------------------------------------- waves

type jpxNum interface{ int32 | float32 }

// weave puts the four quarters together: x0, y0 say which rows and columns are the even ones.
func weave[T jpxNum](ll, hl, lh, hh []T, x0, y0, x1, y1 int) []T {
	w, h := x1-x0, y1-y0
	out := make([]T, w*h)
	lw := ceilShift(x1, 1) - ceilShift(x0, 1)
	hw := w - lw
	li, hi := 0, 0
	for y := 0; y < h; y++ {
		row := out[y*w : (y+1)*w]
		var a, b []T
		if (y0+y)&1 == 0 {
			a, b = ll[li*lw:(li+1)*lw], hl[li*hw:(li+1)*hw]
			li++
		} else {
			a, b = lh[hi*lw:(hi+1)*lw], hh[hi*hw:(hi+1)*hw]
			hi++
		}
		e := x0 & 1
		for i, v := range a {
			row[e+2*i] = v
		}
		for i, v := range b {
			row[1-e+2*i] = v
		}
	}
	return out
}

func waves53(a []int32, x0, y0, x1, y1 int) {
	w, h := x1-x0, y1-y0
	at := func(i, n int) int { // mirrored at the ends
		if i < 0 {
			i = -i
		}
		if i >= n {
			i = 2*(n-1) - i
		}
		return i
	}
	for y := 0; y < h; y++ {
		r := a[y*w : (y+1)*w]
		if w == 1 {
			if x0&1 == 1 {
				r[0] >>= 1
			}
			continue
		}
		for i := x0 & 1; i < w; i += 2 {
			r[i] -= (r[at(i-1, w)] + r[at(i+1, w)] + 2) >> 2
		}
		for i := 1 - x0&1; i < w; i += 2 {
			r[i] += (r[at(i-1, w)] + r[at(i+1, w)]) >> 1
		}
	}
	if h == 1 {
		if y0&1 == 1 {
			for x := range a {
				a[x] >>= 1
			}
		}
		return
	}
	row := func(i int) []int32 { i = at(i, h); return a[i*w : (i+1)*w] }
	for i := y0 & 1; i < h; i += 2 {
		r, p, q := row(i), row(i-1), row(i+1)
		for x := range r {
			r[x] -= (p[x] + q[x] + 2) >> 2
		}
	}
	for i := 1 - y0&1; i < h; i += 2 {
		r, p, q := row(i), row(i-1), row(i+1)
		for x := range r {
			r[x] += (p[x] + q[x]) >> 1
		}
	}
}

func waves97(a []float32, x0, y0, x1, y1 int) {
	const (
		k0 = float32(1.230174104914001)
		k1 = 1 / k0
	)
	steps := [4]float32{0.443506852043971, 0.882911075530934, -0.052980118572961, -1.586134342059924}
	w, h := x1-x0, y1-y0
	at := func(i, n int) int {
		if i < 0 {
			i = -i
		}
		if i >= n {
			i = 2*(n-1) - i
		}
		return i
	}
	for y := 0; y < h; y++ {
		r := a[y*w : (y+1)*w]
		if w == 1 {
			if x0&1 == 1 {
				r[0] /= 2
			}
			continue
		}
		e := x0 & 1
		for i := e; i < w; i += 2 {
			r[i] *= k0
		}
		for i := 1 - e; i < w; i += 2 {
			r[i] *= k1
		}
		for s, c := range steps {
			i := e
			if s&1 == 1 {
				i = 1 - e
			}
			if i == 0 {
				r[0] -= 2 * c * r[1]
				i = 2
			}
			for ; i+1 < w; i += 2 {
				r[i] -= c * (r[i-1] + r[i+1])
			}
			if i < w {
				r[i] -= 2 * c * r[i-1]
			}
		}
	}
	if h == 1 {
		if y0&1 == 1 {
			for x := range a {
				a[x] /= 2
			}
		}
		return
	}
	row := func(i int) []float32 { i = at(i, h); return a[i*w : (i+1)*w] }
	for i := 0; i < h; i++ {
		k := k0
		if (y0+i)&1 == 1 {
			k = k1
		}
		r := row(i)
		for x := range r {
			r[x] *= k
		}
	}
	for s, c := range steps {
		i := y0 & 1
		if s&1 == 1 {
			i = 1 - i
		}
		for ; i < h; i += 2 {
			r, p, q := row(i), row(i-1), row(i+1)
			for x := range r {
				r[x] -= c * (p[x] + q[x])
			}
		}
	}
}

// ---------------------------------------------------------------- a tile's planes

func (j *jpx) unwave(t *jpxTile, ci int) {
	tc, c := &t.comp[ci], &t.c[ci]
	co := &jpxCoder{}
	last := len(tc.res) - 1 - min(j.reduce, len(tc.res)-1)
	bandI := func(b *jpxBand) (iv []int32, fv []float32) {
		w, h := b.x1-b.x0, b.y1-b.y0
		if c.cod.wave53 {
			iv = make([]int32, max(0, w*h))
		} else {
			fv = make([]float32, max(0, w*h))
		}
		for pi := range b.prec {
			for ki := range b.prec[pi].blocks {
				k := &b.prec[pi].blocks[ki]
				if !k.in || len(k.segs) == 0 || !co.block(k, b.orient, c.cod.style, c.roi) {
					continue
				}
				for y := 0; y < co.h; y++ {
					src := co.v[y*co.w : (y+1)*co.w]
					at := (k.y0-b.y0+y)*w + k.x0 - b.x0
					if iv != nil {
						d := iv[at : at+co.w]
						for x, v := range src {
							d[x] = v / 2
						}
					} else {
						d, s := fv[at:at+co.w], b.step/2
						for x, v := range src {
							d[x] = float32(v) * s
						}
					}
				}
				k.segs = nil
			}
		}
		return
	}
	i0, f0 := bandI(&tc.res[0].bands[0])
	for r := 1; r <= last; r++ {
		rs := &tc.res[r]
		if rs.x1 <= rs.x0 || rs.y1 <= rs.y0 {
			continue
		}
		var iv [3][]int32
		var fv [3][]float32
		for q := range iv {
			iv[q], fv[q] = bandI(&rs.bands[q])
		}
		if c.cod.wave53 {
			i0 = weave(i0, iv[0], iv[1], iv[2], rs.x0, rs.y0, rs.x1, rs.y1)
			waves53(i0, rs.x0, rs.y0, rs.x1, rs.y1)
		} else {
			f0 = weave(f0, fv[0], fv[1], fv[2], rs.x0, rs.y0, rs.x1, rs.y1)
			waves97(f0, rs.x0, rs.y0, rs.x1, rs.y1)
		}
	}
	rs := &tc.res[last]
	tc.out, tc.outf, tc.ox, tc.oy, tc.ow, tc.oh = i0, f0, rs.x0, rs.y0, rs.x1-rs.x0, rs.y1-rs.y0
	tc.res = nil
}

func (j *jpx) picture() *picture {
	j.planes = make([]jpxPlane, len(j.comps))
	org := make([][2]int, len(j.comps))
	total := 0
	for i := range j.comps {
		if !j.need[i] {
			continue
		}
		c := &j.comps[i]
		d := uint(min(j.reduce, c.cod.levels))
		x0, y0, x1, y1 := ceilShift(ceilDiv(j.x0, c.dx), d), ceilShift(ceilDiv(j.y0, c.dy), d), ceilShift(ceilDiv(j.x1, c.dx), d), ceilShift(ceilDiv(j.y1, c.dy), d)
		w, h := x1-x0, y1-y0
		if total += w * h; w < 1 || h < 1 || total > jpxDots {
			return nil
		}
		org[i] = [2]int{x0, y0}
		j.planes[i] = jpxPlane{w: w, h: h, pix: make([]uint8, w*h)}
		for k := range j.planes[i].pix {
			j.planes[i].pix[k] = 255
		}
	}
	nx := ceilDiv(j.x1-j.tx0, j.tw)
	for n := 0; n < nx*ceilDiv(j.y1-j.ty0, j.th); n++ {
		t := j.tiles[n]
		if t == nil {
			continue
		}
		if !j.divide(t) {
			return nil
		}
		j.packets(t)
		for ci := range t.comp {
			if !j.need[ci] {
				continue
			}
			j.unwave(t, ci)
			tc, c, pl := &t.comp[ci], &t.c[ci], &j.planes[ci]
			up := float32(0)
			if !c.signed {
				up = float32(int(1) << (c.prec - 1))
			} else if j.palette == nil {
				up = 0
			}
			k := 255 / float32(int(1)<<c.prec-1)
			if j.palette != nil {
				k = 1
			}
			iu := int32(up)
			for y := 0; y < tc.oh; y++ {
				dy := tc.oy - org[ci][1] + y
				if dy < 0 || dy >= pl.h {
					continue
				}
				d := pl.pix[dy*pl.w:][:pl.w]
				at := tc.ox - org[ci][0]
				if at < 0 || at+tc.ow > pl.w {
					continue
				}
				d = d[at : at+tc.ow]
				if tc.out != nil {
					for x, v := range tc.out[y*tc.ow : (y+1)*tc.ow] {
						if c.prec == 8 {
							d[x] = byte255(v + iu)
						} else {
							d[x] = byte255(int32(float32(v+iu)*k + 0.5))
						}
					}
				} else {
					for x, v := range tc.outf[y*tc.ow : (y+1)*tc.ow] {
						d[x] = byte255(int32((v+up)*k + 0.5))
					}
				}
			}
			tc.out, tc.outf = nil, nil
		}
		delete(j.tiles, n)
	}
	return j.gray()
}

func (j *jpx) gray() *picture {
	p := &picture{w: j.planes[0].w, h: j.planes[0].h}
	at := func(pl *jpxPlane, y int) func(x int) int32 { // planes of other sizes laid over the first
		row := pl.pix[min(pl.h-1, y*pl.h/p.h)*pl.w:][:pl.w]
		if pl.w == p.w {
			return func(x int) int32 { return int32(row[x]) }
		}
		return func(x int) int32 { return int32(row[min(pl.w-1, x*pl.w/p.w)]) }
	}
	first := &j.planes[0]
	switch {
	case j.palette != nil:
		var lut [256]uint8
		for i := range lut {
			r := j.palette[min(i, len(j.palette)-1)]
			if lut[i] = uint8(r[0]); len(r) >= 3 {
				lut[i] = uint8((r[0]*77 + r[1]*150 + r[2]*29) >> 8)
			}
		}
		p.gray = func(y int, out []uint8) {
			for x, v := range first.pix[y*p.w : (y+1)*p.w] {
				out[x] = lut[v]
			}
		}
	case j.light:
		p.gray = func(y int, out []uint8) { copy(out[:p.w], first.pix[y*p.w:]) }
	case len(j.planes) >= 4 && j.need[3] && j.alphaAt != 3: // inks
		p.gray = func(y int, out []uint8) {
			c, m, ye, k := at(first, y), at(&j.planes[1], y), at(&j.planes[2], y), at(&j.planes[3], y)
			for x := 0; x < p.w; x++ {
				out[x] = uint8((((255-c(x))*77 + (255-m(x))*150 + (255-ye(x))*29) >> 8) * (255 - k(x)) / 255)
			}
		}
	default:
		p.gray = func(y int, out []uint8) {
			r, g, b := at(first, y), at(&j.planes[1], y), at(&j.planes[2], y)
			for x := 0; x < p.w; x++ {
				out[x] = uint8((r(x)*77 + g(x)*150 + b(x)*29) >> 8)
			}
		}
	}
	return p
}
