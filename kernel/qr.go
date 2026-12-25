package main

import "errors"

// A small QR Code encoder (ISO/IEC 18004) with no dependencies, for the
// lockscreen's "If found, please return to…" code.
//
// It supports byte mode, error-correction level M (15% recovery) and
// versions 1 to 10 (21x21 to 57x57 modules, up to 213 bytes), and picks the
// mask with the lowest penalty, like every encoder does. That covers a name,
// a phone number, an e-mail address or a short URL.

// qrBlocks describes level M for each version: EC codewords per block, then
// (count, data codewords) for the two block groups.
var qrBlocks = [11][5]int{
	{},
	{10, 1, 16, 0, 0},
	{16, 1, 28, 0, 0},
	{26, 1, 44, 0, 0},
	{18, 2, 32, 0, 0},
	{24, 2, 43, 0, 0},
	{16, 4, 27, 0, 0},
	{18, 4, 31, 0, 0},
	{22, 2, 38, 2, 39},
	{22, 3, 36, 2, 37},
	{26, 4, 43, 1, 44},
}

var qrAlign = [11][]int{
	{}, {}, {6, 18}, {6, 22}, {6, 26}, {6, 30}, {6, 34},
	{6, 22, 38}, {6, 24, 42}, {6, 26, 46}, {6, 28, 50},
}

// QR is an encoded symbol: Size x Size modules, true = dark.
type QR struct {
	Size    int
	Version int
	Mask    int
	mod     [][]bool
	fn      [][]bool // function patterns (not data)
}

// Dark reports whether the module at column x, row y is dark.
func (q *QR) Dark(x, y int) bool { return q.mod[y][x] }

func qrDataCodewords(v int) int {
	b := qrBlocks[v]
	return b[1]*b[2] + b[3]*b[4]
}

// EncodeQR encodes text in byte mode at level M, in the smallest version
// that holds it.
func EncodeQR(text string) (*QR, error) {
	data := []byte(text)
	ver := 0
	for v := 1; v <= 10; v++ {
		countBits := 8
		if v >= 10 {
			countBits = 16
		}
		if 4+countBits+8*len(data) <= 8*qrDataCodewords(v) {
			ver = v
			break
		}
	}
	if ver == 0 {
		return nil, errors.New("text too long for a QR code (213 bytes at most)")
	}

	// ---- bit stream: mode, count, data, terminator, padding
	var bits []bool
	put := func(v, n int) {
		for i := n - 1; i >= 0; i-- {
			bits = append(bits, (v>>uint(i))&1 == 1)
		}
	}
	put(0x4, 4) // byte mode
	if ver >= 10 {
		put(len(data), 16)
	} else {
		put(len(data), 8)
	}
	for _, b := range data {
		put(int(b), 8)
	}
	capBits := 8 * qrDataCodewords(ver)
	for i := 0; i < 4 && len(bits) < capBits; i++ {
		bits = append(bits, false)
	}
	for len(bits)%8 != 0 {
		bits = append(bits, false)
	}
	for pad := 0xEC; len(bits) < capBits; pad ^= 0xEC ^ 0x11 {
		put(pad, 8)
	}
	cw := make([]byte, len(bits)/8)
	for i, b := range bits {
		if b {
			cw[i/8] |= 0x80 >> uint(i%8)
		}
	}

	// ---- split into blocks, add error correction, interleave
	bl := qrBlocks[ver]
	var blocks, ecs [][]byte
	off := 0
	for g := 0; g < 2; g++ {
		for i := 0; i < bl[1+2*g]; i++ {
			d := cw[off : off+bl[2+2*g]]
			off += len(d)
			blocks = append(blocks, d)
			ecs = append(ecs, rsRemainder(d, bl[0]))
		}
	}
	var final []byte
	for i := 0; ; i++ {
		any := false
		for _, d := range blocks {
			if i < len(d) {
				final = append(final, d[i])
				any = true
			}
		}
		if !any {
			break
		}
	}
	for i := 0; i < bl[0]; i++ {
		for _, e := range ecs {
			final = append(final, e[i])
		}
	}

	// ---- matrix
	q := &QR{Version: ver, Size: 17 + 4*ver}
	q.mod = make([][]bool, q.Size)
	q.fn = make([][]bool, q.Size)
	for i := range q.mod {
		q.mod[i] = make([]bool, q.Size)
		q.fn[i] = make([]bool, q.Size)
	}
	q.drawFunctionPatterns()
	q.placeData(final)

	best, bestScore := 0, -1
	for m := 0; m < 8; m++ {
		q.applyMask(m)
		q.drawFormat(m)
		if s := q.penalty(); bestScore < 0 || s < bestScore {
			best, bestScore = m, s
		}
		q.applyMask(m) // undo (XOR)
	}
	q.applyMask(best)
	q.drawFormat(best)
	q.Mask = best
	return q, nil
}

func (q *QR) set(x, y int, dark bool) {
	q.mod[y][x] = dark
	q.fn[y][x] = true
}

func (q *QR) drawFunctionPatterns() {
	n := q.Size
	for i := 0; i < n; i++ { // timing patterns
		q.set(6, i, i%2 == 0)
		q.set(i, 6, i%2 == 0)
	}
	q.finder(3, 3)
	q.finder(n-4, 3)
	q.finder(3, n-4)
	al := qrAlign[q.Version]
	for i, a := range al {
		for j, b := range al {
			last := len(al) - 1
			if (i == 0 && j == 0) || (i == 0 && j == last) || (i == last && j == 0) {
				continue // overlaps a finder
			}
			for dy := -2; dy <= 2; dy++ {
				for dx := -2; dx <= 2; dx++ {
					q.set(a+dx, b+dy, max(abs(dx), abs(dy)) != 1)
				}
			}
		}
	}
	q.drawFormat(0) // reserves the format areas (redrawn with the real mask)
	if q.Version >= 7 {
		rem := q.Version
		for i := 0; i < 12; i++ {
			rem = (rem << 1) ^ ((rem >> 11) * 0x1F25)
		}
		bits := q.Version<<12 | rem
		for i := 0; i < 18; i++ {
			dark := (bits>>uint(i))&1 == 1
			a, b := n-11+i%3, i/3
			q.set(a, b, dark)
			q.set(b, a, dark)
		}
	}
}

// finder draws a finder pattern centred at (cx, cy) with its white separator.
func (q *QR) finder(cx, cy int) {
	for dy := -4; dy <= 4; dy++ {
		for dx := -4; dx <= 4; dx++ {
			x, y := cx+dx, cy+dy
			if x < 0 || y < 0 || x >= q.Size || y >= q.Size {
				continue
			}
			d := max(abs(dx), abs(dy))
			q.set(x, y, d != 2 && d != 4)
		}
	}
}

// drawFormat writes the 15 format bits (level M, mask) in both copies.
func (q *QR) drawFormat(mask int) {
	data := 0<<3 | mask // level M = 00
	rem := data
	for i := 0; i < 10; i++ {
		rem = (rem << 1) ^ ((rem >> 9) * 0x537)
	}
	bits := (data<<10 | rem) ^ 0x5412
	bit := func(i int) bool { return (bits>>uint(i))&1 == 1 }
	n := q.Size
	for i := 0; i <= 5; i++ {
		q.set(8, i, bit(i))
	}
	q.set(8, 7, bit(6))
	q.set(8, 8, bit(7))
	q.set(7, 8, bit(8))
	for i := 9; i < 15; i++ {
		q.set(14-i, 8, bit(i))
	}
	for i := 0; i < 8; i++ {
		q.set(n-1-i, 8, bit(i))
	}
	for i := 8; i < 15; i++ {
		q.set(8, n-15+i, bit(i))
	}
	q.set(8, n-8, true) // the dark module
}

// placeData fills the data area in the standard two-column zigzag.
func (q *QR) placeData(data []byte) {
	n, i := q.Size, 0
	for right := n - 1; right >= 1; right -= 2 {
		if right == 6 {
			right = 5 // skip the vertical timing pattern
		}
		for vert := 0; vert < n; vert++ {
			for j := 0; j < 2; j++ {
				x := right - j
				y := vert
				if (right+1)&2 == 0 {
					y = n - 1 - vert // upward
				}
				if q.fn[y][x] {
					continue
				}
				if i < len(data)*8 {
					q.mod[y][x] = (data[i>>3]>>uint(7-i&7))&1 == 1
					i++
				}
			}
		}
	}
}

func qrMaskBit(m, x, y int) bool {
	switch m {
	case 0:
		return (x+y)%2 == 0
	case 1:
		return y%2 == 0
	case 2:
		return x%3 == 0
	case 3:
		return (x+y)%3 == 0
	case 4:
		return (x/3+y/2)%2 == 0
	case 5:
		return x*y%2+x*y%3 == 0
	case 6:
		return (x*y%2+x*y%3)%2 == 0
	default:
		return ((x+y)%2+x*y%3)%2 == 0
	}
}

func (q *QR) applyMask(m int) {
	for y := 0; y < q.Size; y++ {
		for x := 0; x < q.Size; x++ {
			if !q.fn[y][x] && qrMaskBit(m, x, y) {
				q.mod[y][x] = !q.mod[y][x]
			}
		}
	}
}

// penalty scores a masked symbol (lower is easier to scan): runs of one
// colour, 2x2 blocks, finder-like patterns and the dark/light balance.
func (q *QR) penalty() int {
	n, score := q.Size, 0
	line := func(get func(i int) bool) {
		run, prev := 0, false
		var hist []bool
		for i := 0; i < n; i++ {
			c := get(i)
			hist = append(hist, c)
			if i > 0 && c == prev {
				run++
			} else {
				if run >= 5 {
					score += 3 + run - 5
				}
				run = 1
			}
			prev = c
		}
		if run >= 5 {
			score += 3 + run - 5
		}
		// 1:1:3:1:1 finder-like pattern with 4 light modules on one side
		pat := []bool{true, false, true, true, true, false, true}
		for i := 0; i+7 <= n; i++ {
			ok := true
			for j := 0; j < 7; j++ {
				if hist[i+j] != pat[j] {
					ok = false
					break
				}
			}
			if !ok {
				continue
			}
			lightBefore, lightAfter := i >= 4, i+11 <= n
			for j := 1; j <= 4 && lightBefore; j++ {
				lightBefore = !hist[i-j]
			}
			for j := 0; j < 4 && lightAfter; j++ {
				lightAfter = !hist[i+7+j]
			}
			if lightBefore || lightAfter {
				score += 40
			}
		}
	}
	for y := 0; y < n; y++ {
		line(func(i int) bool { return q.mod[y][i] })
	}
	for x := 0; x < n; x++ {
		line(func(i int) bool { return q.mod[i][x] })
	}
	dark := 0
	for y := 0; y < n; y++ {
		for x := 0; x < n; x++ {
			if q.mod[y][x] {
				dark++
			}
			if x < n-1 && y < n-1 {
				c := q.mod[y][x]
				if q.mod[y][x+1] == c && q.mod[y+1][x] == c && q.mod[y+1][x+1] == c {
					score += 3
				}
			}
		}
	}
	total := n * n
	k := abs(dark*20-total*10) / total // 5% steps away from 50%
	return score + k*10
}

// ---- Reed-Solomon over GF(256), polynomial 0x11D

var gfExp, gfLog [512]int

func init() {
	x := 1
	for i := 0; i < 255; i++ {
		gfExp[i] = x
		gfLog[x] = i
		x <<= 1
		if x&0x100 != 0 {
			x ^= 0x11D
		}
	}
	for i := 255; i < 512; i++ {
		gfExp[i] = gfExp[i-255]
	}
}

func gfMul(a, b int) int {
	if a == 0 || b == 0 {
		return 0
	}
	return gfExp[gfLog[a]+gfLog[b]]
}

// rsRemainder returns the n error-correction codewords for data.
func rsRemainder(data []byte, n int) []byte {
	// generator: product of (x - α^i), i = 0..n-1, highest term first
	gen := []int{1}
	for i := 0; i < n; i++ {
		next := make([]int, len(gen)+1)
		for j, g := range gen {
			next[j] ^= g
			next[j+1] ^= gfMul(g, gfExp[i])
		}
		gen = next
	}
	rem := make([]int, n)
	for _, d := range data {
		f := int(d) ^ rem[0]
		copy(rem, rem[1:])
		rem[n-1] = 0
		for j := 0; j < n; j++ {
			rem[j] ^= gfMul(gen[j+1], f)
		}
	}
	out := make([]byte, n)
	for i, r := range rem {
		out[i] = byte(r)
	}
	return out
}

func abs(v int) int {
	if v < 0 {
		return -v
	}
	return v
}
