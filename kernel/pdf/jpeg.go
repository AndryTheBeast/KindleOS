package pdf

// JPEG for a gray screen. Go's own decoder gives up a whole picture for one
// bad byte in it, and always unpacks all of it, in colour. This one reads on
// after a fault, keeps only how light a dot is where the file says that apart
// (nearly every JPEG does), and unpacks to a half, a quarter or an eighth of
// the size when no more will be seen: a page scanned at 600 dots an inch costs
// what one at 150 does.

const (
	jpegDots = 120 << 20 // of the picture as it is in the file
	jpegKept = 48 << 20  // what a progressive one may keep while it is read, in bytes
)

type jpegHuff struct {
	quick [512]uint16 // the next 9 bits → length<<8 | value
	max   [18]int32   // per length: the largest code, -1: none
	at    [17]int32   // per length: value index less code
	vals  [256]uint8
	set   bool
}

type jpegComp struct {
	id, h, v, tq uint8
	td, ta       uint8
	dc           int32
	bw, bh       int // blocks across and down, whole MCUs
	pix          []uint8
	stride       int
	coef         []int16 // progressive: all blocks
	want         bool
}

type jpegReader struct {
	b       []byte
	i       int
	acc     uint32
	nb      uint
	marker  bool // the data has ended at a marker (or the file's end)
	w, h    int
	comp    []jpegComp
	hm, vm  int
	qt      [4][64]int32
	hf      [2][4]jpegHuff
	ri      int
	prog    bool
	adobe   int // -1: not said
	n       int // dots of a block that are kept: 8, 4, 2, 1
	eob     int
	scans   int
	started bool
}

var jpegZig = [64]uint8{
	0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28,
	35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63,
}

// jpegPic is what is read: one plane (gray), or three or four.
type jpegPic struct {
	w, h   int
	planes [][]uint8 // each w by h, spread out where the file has fewer dots
	stride []int
	sub    [][2]int // how many dots of the picture one of the plane's covers
	adobe  int
}

// readJPEG reads b, no smaller than wantW by wantH dots if the file has them.
func readJPEG(b []byte, wantW, wantH int) (p *jpegPic, why string) {
	j := &jpegReader{b: b, adobe: -1, n: 8}
	defer func() {
		if x := recover(); x != nil {
			p, why = nil, "broken"
		}
	}()
	if why = j.read(wantW, wantH); !j.started {
		if why == "" {
			why = "empty"
		}
		return nil, why
	}
	if j.prog {
		j.finish()
	}
	p = &jpegPic{w: (j.w*j.n + 7) / 8, h: (j.h*j.n + 7) / 8, adobe: j.adobe}
	for i := range j.comp {
		if c := &j.comp[i]; c.want {
			p.planes = append(p.planes, c.pix)
			p.stride = append(p.stride, c.stride)
			p.sub = append(p.sub, [2]int{j.hm / int(c.h), j.vm / int(c.v)})
		}
	}
	return p, ""
}

func (j *jpegReader) u16() int {
	if j.i+2 > len(j.b) {
		j.i = len(j.b)
		return 0
	}
	v := int(j.b[j.i])<<8 | int(j.b[j.i+1])
	j.i += 2
	return v
}

func (j *jpegReader) read(wantW, wantH int) string {
	for j.i < len(j.b) {
		// to the next marker, past whatever is there
		for j.i < len(j.b) && j.b[j.i] != 0xff {
			j.i++
		}
		for j.i < len(j.b) && j.b[j.i] == 0xff {
			j.i++
		}
		if j.i >= len(j.b) {
			break
		}
		m := j.b[j.i]
		j.i++
		if m == 0 || m == 1 || m >= 0xd0 && m <= 0xd8 {
			continue
		}
		if m == 0xd9 {
			if j.started {
				return ""
			}
			continue
		}
		at := j.i
		n := j.u16()
		if n < 2 {
			continue
		}
		seg := j.b[min(len(j.b), at+2):min(len(j.b), at+n)]
		j.i = min(len(j.b), at+n)
		switch {
		case m == 0xdb:
			j.quant(seg)
		case m == 0xc4:
			j.huffs(seg)
		case m == 0xdd:
			if len(seg) >= 2 {
				j.ri = int(seg[0])<<8 | int(seg[1])
			}
		case m == 0xee:
			if len(seg) >= 12 && string(seg[:5]) == "Adobe" {
				j.adobe = int(seg[11])
			}
		case m >= 0xc0 && m <= 0xc2:
			if j.comp != nil {
				continue // (a second picture inside: the first counts)
			}
			j.prog = m == 0xc2
			if why := j.frame(seg, wantW, wantH); why != "" {
				return why
			}
		case m == 0xc3 || m >= 0xc5 && m <= 0xcf && m != 0xc8 && m != 0xcc:
			return "sof" + string("0123456789abcdef"[m&15])
		case m == 0xda:
			if j.comp == nil {
				return "no frame"
			}
			if j.scans++; j.scans > 300 {
				return ""
			}
			j.scan(seg)
		}
	}
	return ""
}

func (j *jpegReader) quant(s []byte) {
	for len(s) > 0 {
		t, wide := s[0]&3, s[0]>>4 != 0
		s = s[1:]
		for i := 0; i < 64; i++ {
			if wide {
				if len(s) < 2 {
					return
				}
				j.qt[t][jpegZig[i]] = int32(s[0])<<8 | int32(s[1])
				s = s[2:]
			} else {
				if len(s) < 1 {
					return
				}
				j.qt[t][jpegZig[i]] = int32(s[0])
				s = s[1:]
			}
		}
	}
}

func (j *jpegReader) huffs(s []byte) {
	for len(s) >= 17 {
		h := &j.hf[s[0]>>4&1][s[0]&3]
		*h = jpegHuff{set: true}
		n := s[1:17]
		total := 0
		for _, k := range n {
			total += int(k)
		}
		s = s[17:]
		if total > 256 || total > len(s) {
			h.set = false
			return
		}
		copy(h.vals[:], s[:total])
		s = s[total:]
		code, k := int32(0), int32(0)
		for l := 1; l <= 16; l++ {
			c := int32(n[l-1])
			h.at[l] = k - code
			if h.max[l] = -1; c > 0 {
				h.max[l] = code + c - 1
				for x := int32(0); x < c && l <= 9; x++ {
					from := int(code+x) << (9 - l)
					for y := from; y < from+1<<(9-l) && y < 512; y++ {
						h.quick[y] = uint16(l)<<8 | uint16(h.vals[k+x])
					}
				}
			}
			code = (code + c) << 1
			k += c
		}
	}
}

func (j *jpegReader) frame(s []byte, wantW, wantH int) string {
	if len(s) < 6 || s[0] != 8 {
		return "not 8 bits"
	}
	j.h, j.w = int(s[1])<<8|int(s[2]), int(s[3])<<8|int(s[4])
	n := int(s[5])
	if n < 1 || n > 4 || len(s) < 6+3*n || j.w == 0 {
		return "frame"
	}
	if j.h == 0 { // said after the picture: found now
		for i := j.i; i+6 < len(j.b) && j.h == 0; i++ {
			if j.b[i] == 0xff && j.b[i+1] == 0xdc {
				j.h = int(j.b[i+4])<<8 | int(j.b[i+5])
			}
		}
	}
	if j.h == 0 || j.w*j.h > jpegDots {
		return "size"
	}
	comp := make([]jpegComp, n)
	for i := range comp {
		c := &comp[i]
		c.id, c.h, c.v, c.tq = s[6+3*i], s[7+3*i]>>4, s[7+3*i]&15, s[8+3*i]&3
		if c.h < 1 || c.h > 4 || c.v < 1 || c.v > 4 {
			return "sampling"
		}
		j.hm, j.vm = max(j.hm, int(c.h)), max(j.vm, int(c.v))
	}
	if n == 1 { // its sampling means nothing
		comp[0].h, comp[0].v, j.hm, j.vm = 1, 1, 1, 1
	}
	for i := range comp {
		if j.hm%int(comp[i].h) != 0 || j.vm%int(comp[i].v) != 0 {
			return "sampling"
		}
	}
	// how light it is stands apart, unless it is red, green and blue, or inks
	light := n == 1 || n == 2 || n == 3 && !(j.adobe == 0 || j.adobe < 0 && comp[0].id == 'R' && comp[1].id == 'G' && comp[2].id == 'B')
	for i := range comp {
		c := &comp[i]
		if c.want = i == 0 || !light; c.want { // a plane with fewer dots than the picture can spare less
			wantW, wantH = max(wantW, min(wantW*j.hm/int(c.h), j.w)), max(wantH, min(wantH*j.vm/int(c.v), j.h))
		}
	}
	// no smaller than it will be seen
	for j.n > 1 && (j.w*(j.n/2)+7)/8 >= wantW && (j.h*(j.n/2)+7)/8 >= wantH {
		j.n /= 2
	}
	mw, mh := (j.w+8*j.hm-1)/(8*j.hm), (j.h+8*j.vm-1)/(8*j.vm)
	kept := 0
	for i := range comp {
		c := &comp[i]
		c.bw, c.bh = mw*int(c.h), mh*int(c.v)
		if c.want {
			kept += c.bw * c.bh * 128
		}
	}
	if j.prog && kept > jpegKept*2 {
		return "size"
	}
	for i := range comp {
		c := &comp[i]
		if !c.want {
			continue
		}
		c.stride = c.bw * j.n
		c.pix = make([]uint8, c.stride*c.bh*j.n)
		for k := range c.pix { // what is missing is paper
			c.pix[k] = 255
		}
		if j.prog {
			c.coef = make([]int16, c.bw*c.bh*64)
		}
	}
	j.comp = comp
	return ""
}

// ---------------------------------------------------------------- bits

func (j *jpegReader) fill() {
	for j.nb <= 24 {
		var c byte
		if !j.marker {
			if j.i >= len(j.b) {
				j.marker = true
			} else if c = j.b[j.i]; c != 0xff {
				j.i++
			} else if j.i+1 < len(j.b) && j.b[j.i+1] == 0 {
				j.i += 2
			} else {
				c, j.marker = 0, true
			}
		}
		j.acc |= uint32(c) << (24 - j.nb)
		j.nb += 8
	}
}

func (j *jpegReader) bits(n uint) int32 {
	if n == 0 {
		return 0
	}
	if j.nb < n {
		j.fill()
	}
	v := j.acc >> (32 - n)
	j.acc <<= n
	j.nb -= n
	return int32(v)
}

// signed: n bits, the way JPEG writes a number.
func (j *jpegReader) signed(n uint) int32 {
	v := j.bits(n)
	if n > 0 && v < 1<<(n-1) {
		v += -1<<n + 1
	}
	return v
}

func (j *jpegReader) sym(h *jpegHuff) int32 { // -1: no such code
	if j.nb < 16 {
		j.fill()
	}
	if q := h.quick[j.acc>>23]; q != 0 {
		l := uint(q >> 8)
		j.acc <<= l
		j.nb -= l
		return int32(q & 255)
	}
	for l := uint(1); l <= 16; l++ {
		if c := int32(j.acc >> (32 - l)); c <= h.max[l] {
			j.acc <<= l
			j.nb -= l
			return int32(h.vals[(c+h.at[l])&255])
		}
	}
	return -1
}

// ---------------------------------------------------------------- a scan

func (j *jpegReader) scan(s []byte) {
	if len(s) < 1 || len(s) < 4+2*int(s[0]) || s[0] < 1 || s[0] > 4 {
		return
	}
	var in []*jpegComp
	for i := 0; i < int(s[0]); i++ {
		for k := range j.comp {
			if c := &j.comp[k]; c.id == s[1+2*i] {
				c.td, c.ta = s[2+2*i]>>4&3, s[2+2*i]&3
				in = append(in, c)
				break
			}
		}
	}
	if len(in) != int(s[0]) {
		return
	}
	t := s[1+2*int(s[0]):]
	ss, se, ah, al := int(t[0]), int(t[1]), uint(t[2]>>4), uint(t[2]&15)
	if !j.prog {
		ss, se, ah, al = 0, 63, 0, 0
	}
	if ss > se || se > 63 || al > 13 || j.prog && ss > 0 && len(in) > 1 {
		return
	}
	j.started = true
	if len(in) == 1 && !in[0].want {
		return // (the search for the next marker passes over it)
	}
	j.acc, j.nb, j.marker, j.eob = 0, 0, false, 0
	for _, c := range in {
		c.dc = 0
	}
	mw, mh := in[0].bw, in[0].bh
	if len(in) > 1 {
		mw, mh = mw/int(in[0].h), mh/int(in[0].v)
	} else { // one alone: only the blocks that have something of the picture
		c := in[0]
		mw = (j.w*int(c.h) + 8*j.hm - 1) / (8 * j.hm)
		mh = (j.h*int(c.v) + 8*j.vm - 1) / (8 * j.vm)
	}
	var block [64]int32
	total := mw * mh
	for m, sync := 0, 0; m < total; m++ {
		if j.ri > 0 && m > 0 && m%j.ri == 0 {
			sync++
			if !j.restart(&m, &sync, total) {
				return
			}
			for _, c := range in {
				c.dc = 0
			}
			j.eob = 0
		} else if j.marker && j.nb <= 24 && j.acc == 0 && j.ri == 0 {
			return // it was cut off here
		}
		mx, my := m%mw, m/mw
		for _, c := range in {
			nh, nv := 1, 1
			if len(in) > 1 {
				nh, nv = int(c.h), int(c.v)
			}
			for v := 0; v < nv; v++ {
				for h := 0; h < nh; h++ {
					bx, by := mx*nh+h, my*nv+v
					ok := true
					if j.prog {
						var co *[64]int16
						if c.want {
							at := (by*c.bw + bx) * 64
							co = (*[64]int16)(c.coef[at : at+64])
						} else {
							co = new([64]int16)
						}
						ok = j.progBlock(c, co, ss, se, ah, al)
					} else if ok = j.baseBlock(c, &block); ok && c.want {
						j.put(c, bx, by, &block)
					}
					if !ok && !j.lost(&m, total) {
						return
					}
					if !ok {
						goto next
					}
				}
			}
		}
	next:
	}
}

// lost: a code that doesn't exist. On to the next restart mark, if the file has them.
func (j *jpegReader) lost(m *int, total int) bool {
	if j.ri == 0 {
		return false
	}
	*m = (*m/j.ri+1)*j.ri - 1 // (the loop goes on at the mark)
	return *m < total
}

// restart passes over the next restart mark; one that is missing is counted.
func (j *jpegReader) restart(m, sync *int, total int) bool {
	j.acc, j.nb, j.marker = 0, 0, false
	for j.i+1 < len(j.b) {
		if j.b[j.i] != 0xff || j.b[j.i+1] == 0 || j.b[j.i+1] == 0xff {
			j.i++
			continue
		}
		k := j.b[j.i+1]
		if k < 0xd0 || k > 0xd7 {
			return false
		}
		j.i += 2
		// marks 0 to 7 in turn: a later one says how much is missing
		skip := (int(k-0xd0) - (*sync-1)%8 + 8) % 8
		if skip > 0 && skip < 4 {
			*m += skip * j.ri
			*sync += skip
		}
		return *m < total
	}
	return false
}

func (j *jpegReader) baseBlock(c *jpegComp, b *[64]int32) bool {
	*b = [64]int32{}
	t := j.sym(&j.hf[0][c.td])
	if t < 0 || t > 16 {
		return false
	}
	c.dc += j.signed(uint(t))
	q := &j.qt[c.tq]
	b[0] = c.dc * q[0]
	h := &j.hf[1][c.ta]
	for k := 1; k < 64; k++ {
		v := j.sym(h)
		if v < 0 {
			return false
		}
		r, s := v>>4, uint(v&15)
		if s == 0 {
			if r != 15 {
				break
			}
			k += 15
			continue
		}
		if k += int(r); k > 63 {
			return false
		}
		z := jpegZig[k]
		b[z] = j.signed(s) * q[z]
	}
	return true
}

func (j *jpegReader) progBlock(c *jpegComp, b *[64]int16, ss, se int, ah, al uint) bool {
	if ah > 0 {
		return j.refine(c, b, ss, se, int16(1)<<al)
	}
	k := ss
	if k == 0 {
		t := j.sym(&j.hf[0][c.td])
		if t < 0 || t > 16 {
			return false
		}
		c.dc += j.signed(uint(t))
		b[0] = int16(c.dc << al)
		k++
	}
	if k > se {
		return true
	}
	if j.eob > 0 {
		j.eob--
		return true
	}
	h := &j.hf[1][c.ta]
	for ; k <= se; k++ {
		v := j.sym(h)
		if v < 0 {
			return false
		}
		r, s := v>>4, uint(v&15)
		if s == 0 {
			if r != 15 {
				j.eob = 1<<uint(r) - 1 + int(j.bits(uint(r)))
				break
			}
			k += 15
			continue
		}
		if k += int(r); k > se {
			return false
		}
		b[jpegZig[k]] = int16(j.signed(s) << al)
	}
	return true
}

func (j *jpegReader) refine(c *jpegComp, b *[64]int16, ss, se int, d int16) bool {
	if ss == 0 {
		if j.bits(1) == 1 {
			b[0] |= d
		}
		return true
	}
	k := ss
	if j.eob == 0 {
		h := &j.hf[1][c.ta]
	loop:
		for ; k <= se; k++ {
			v := j.sym(h)
			if v < 0 {
				return false
			}
			r, s := int(v>>4), v&15
			var z int16
			switch s {
			case 0:
				if r != 15 {
					j.eob = 1<<uint(r) + int(j.bits(uint(r)))
					break loop
				}
			case 1:
				if z = d; j.bits(1) == 0 {
					z = -d
				}
			default:
				return false
			}
			if k = j.known(b, k, se, r, d); k > se {
				return z == 0
			}
			if z != 0 {
				b[jpegZig[k]] = z
			}
		}
	}
	if j.eob > 0 {
		j.eob--
		j.known(b, k, se, -1, d)
	}
	return true
}

// known: one more bit for each number there already is, up to the nth empty place.
func (j *jpegReader) known(b *[64]int16, k, se, n int, d int16) int {
	for ; k <= se; k++ {
		p := &b[jpegZig[k]]
		if *p == 0 {
			if n == 0 {
				break
			}
			n--
			continue
		}
		if j.bits(1) == 1 {
			if *p > 0 {
				*p += d
			} else {
				*p -= d
			}
		}
	}
	return k
}

func (j *jpegReader) finish() {
	var b [64]int32
	for i := range j.comp {
		c := &j.comp[i]
		if !c.want {
			continue
		}
		q := &j.qt[c.tq]
		for y := 0; y < c.bh; y++ {
			for x := 0; x < c.bw; x++ {
				co := (*[64]int16)(c.coef[(y*c.bw+x)*64:])
				for k, v := range co {
					b[k] = int32(v) * q[k]
				}
				j.put(c, x, y, &b)
			}
		}
		c.coef = nil
	}
}

// ---------------------------------------------------------------- from waves to dots

func byte255(v int32) uint8 {
	if uint32(v) > 255 {
		if v < 0 {
			return 0
		}
		return 255
	}
	return uint8(v)
}

func (j *jpegReader) put(c *jpegComp, bx, by int, b *[64]int32) {
	n := j.n
	at := by*n*c.stride + bx*n
	d := c.pix[at:]
	if n == 1 {
		d[0] = byte255((b[0]+4)>>3 + 128)
		return
	}
	any := int32(0)
	for y := 0; y < n; y++ {
		for x := 0; x < n; x++ {
			if x|y != 0 {
				any |= b[y*8+x]
			}
		}
	}
	if any == 0 { // one gray
		v := byte255((b[0]+4)>>3 + 128)
		for y := 0; y < n; y++ {
			r := d[y*c.stride:][:n]
			for x := range r {
				r[x] = v
			}
		}
		return
	}
	switch n {
	case 2:
		p, q, r, s := b[0], b[1], b[8], b[9]
		// cos(45°)·√2 = 1: only sums. (1/8)(a ± b ± c ± d) with a's weight 1, the others' √2·cos(π/4) = 1
		d[0] = byte255((p+q+r+s+4)>>3 + 128)
		d[1] = byte255((p-q+r-s+4)>>3 + 128)
		d[c.stride] = byte255((p+q-r-s+4)>>3 + 128)
		d[c.stride+1] = byte255((p-q-r+s+4)>>3 + 128)
	case 4:
		var t [16]int32
		for x := 0; x < 4; x++ {
			b0, b1, b2, b3 := b[x], b[8+x], b[16+x], b[24+x]
			// √2·cos(kπ/8): 1.306563 and 0.541196, times 2^12
			e0, e1 := (b0+b2)<<12, (b0-b2)<<12
			o0, o1 := b1*5352+b3*2217, b1*2217-b3*5352
			t[x], t[4+x], t[8+x], t[12+x] = (e0+o0)>>9, (e1+o1)>>9, (e1-o1)>>9, (e0-o0)>>9
		}
		for y := 0; y < 4; y++ {
			b0, b1, b2, b3 := t[4*y], t[4*y+1], t[4*y+2], t[4*y+3]
			e0, e1 := (b0+b2)<<12, (b0-b2)<<12
			o0, o1 := b1*5352+b3*2217, b1*2217-b3*5352
			r := d[y*c.stride:][:4]
			const h = 1 << 17
			r[0], r[1], r[2], r[3] = byte255((e0+o0+h)>>18+128), byte255((e1+o1+h)>>18+128), byte255((e1-o1+h)>>18+128), byte255((e0-o0+h)>>18+128)
		}
	default:
		idct8(b, d, c.stride)
	}
}

// idct8 is the exact one of the Independent JPEG Group's library, in whole numbers.
func idct8(b *[64]int32, d []uint8, stride int) {
	const (
		f0298 = 2446
		f0390 = 3196
		f0541 = 4433
		f0765 = 6270
		f0899 = 7373
		f1175 = 9633
		f1501 = 12299
		f1847 = 15137
		f1961 = 16069
		f2053 = 16819
		f2562 = 20995
		f3072 = 25172
	)
	var w [64]int32
	for x := 0; x < 8; x++ {
		if b[8+x]|b[16+x]|b[24+x]|b[32+x]|b[40+x]|b[48+x]|b[56+x] == 0 {
			v := b[x] << 2
			w[x], w[8+x], w[16+x], w[24+x], w[32+x], w[40+x], w[48+x], w[56+x] = v, v, v, v, v, v, v, v
			continue
		}
		z2, z3 := b[16+x], b[48+x]
		z1 := (z2 + z3) * f0541
		t2, t3 := z1-z3*f1847, z1+z2*f0765
		t0, t1 := (b[x]+b[32+x])<<13, (b[x]-b[32+x])<<13
		t10, t13, t11, t12 := t0+t3, t0-t3, t1+t2, t1-t2
		t0, t1, t2, t3 = b[56+x], b[40+x], b[24+x], b[8+x]
		z1, z2, z3 = t0+t3, t1+t2, t0+t2
		z4 := t1 + t3
		z5 := (z3 + z4) * f1175
		t0, t1, t2, t3 = t0*f0298, t1*f2053, t2*f3072, t3*f1501
		z1, z2, z3, z4 = -z1*f0899, -z2*f2562, -z3*f1961+z5, -z4*f0390+z5
		t0, t1, t2, t3 = t0+z1+z3, t1+z2+z4, t2+z2+z3, t3+z1+z4
		const r = 1 << 10
		w[x], w[56+x] = (t10+t3+r)>>11, (t10-t3+r)>>11
		w[8+x], w[48+x] = (t11+t2+r)>>11, (t11-t2+r)>>11
		w[16+x], w[40+x] = (t12+t1+r)>>11, (t12-t1+r)>>11
		w[24+x], w[32+x] = (t13+t0+r)>>11, (t13-t0+r)>>11
	}
	for y := 0; y < 8; y++ {
		s := w[8*y : 8*y+8 : 8*y+8]
		o := d[y*stride:][:8:8]
		z2, z3 := s[2], s[6]
		z1 := (z2 + z3) * f0541
		t2, t3 := z1-z3*f1847, z1+z2*f0765
		t0, t1 := (s[0]+s[4])<<13, (s[0]-s[4])<<13
		t10, t13, t11, t12 := t0+t3, t0-t3, t1+t2, t1-t2
		t0, t1, t2, t3 = s[7], s[5], s[3], s[1]
		z1, z2, z3 = t0+t3, t1+t2, t0+t2
		z4 := t1 + t3
		z5 := (z3 + z4) * f1175
		t0, t1, t2, t3 = t0*f0298, t1*f2053, t2*f3072, t3*f1501
		z1, z2, z3, z4 = -z1*f0899, -z2*f2562, -z3*f1961+z5, -z4*f0390+z5
		t0, t1, t2, t3 = t0+z1+z3, t1+z2+z4, t2+z2+z3, t3+z1+z4
		const r = 1<<17 + 128<<18
		o[0], o[7] = byte255((t10+t3+r)>>18), byte255((t10-t3+r)>>18)
		o[1], o[6] = byte255((t11+t2+r)>>18), byte255((t11-t2+r)>>18)
		o[2], o[5] = byte255((t12+t1+r)>>18), byte255((t12-t1+r)>>18)
		o[3], o[4] = byte255((t13+t0+r)>>18), byte255((t13-t0+r)>>18)
	}
}
