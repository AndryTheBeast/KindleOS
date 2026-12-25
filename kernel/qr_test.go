package main

import (
	"fmt"
	"image"
	"strings"
	"testing"
	"unicode/utf8"
)

// Reed-Solomon against the published example: "HELLO WORLD" at 1-M
// (alphanumeric data codewords from the ISO 18004 tutorial at thonky.com).
func TestRSKnownVector(t *testing.T) {
	data := []byte{32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17}
	want := []byte{196, 35, 39, 119, 235, 215, 231, 226, 93, 23}
	got := rsRemainder(data, 10)
	if fmt.Sprint(got) != fmt.Sprint(want) {
		t.Fatalf("EC codewords %v, want %v", got, want)
	}
}

// Format strings for level M from the specification's table (bits 14..0).
func TestFormatBits(t *testing.T) {
	want := []string{"101010000010010", "101000100100101", "101111001111100", "101101101001011",
		"100010111111001", "100000011001110", "100111110010111", "100101010100000"}
	for m, w := range want {
		q := &QR{Version: 1, Size: 21}
		q.mod = make([][]bool, 21)
		q.fn = make([][]bool, 21)
		for i := range q.mod {
			q.mod[i] = make([]bool, 21)
			q.fn[i] = make([]bool, 21)
		}
		q.drawFormat(m)
		if got := readFormat(q, 1); got != w {
			t.Errorf("mask %d copy 1: %s, want %s", m, got, w)
		}
		if got := readFormat(q, 2); got != w {
			t.Errorf("mask %d copy 2: %s, want %s", m, got, w)
		}
	}
}

// readFormat reads one copy of the format bits as a string, bit 14 first.
// It walks the modules in the order the specification lists them.
func readFormat(q *QR, copyN int) string {
	n := q.Size
	var pos [15][2]int // [bit] = {x, y}
	if copyN == 1 {
		// bits 0..7 run up column 8 (rows 0-5, 7, 8), bits 8..14 left along row 8 (cols 7, 5..0)
		ys := []int{0, 1, 2, 3, 4, 5, 7, 8}
		for i := 0; i < 8; i++ {
			pos[i] = [2]int{8, ys[i]}
		}
		xs := []int{7, 5, 4, 3, 2, 1, 0}
		for i := 0; i < 7; i++ {
			pos[8+i] = [2]int{xs[i], 8}
		}
	} else {
		for i := 0; i < 8; i++ {
			pos[i] = [2]int{n - 1 - i, 8}
		}
		for i := 8; i < 15; i++ {
			pos[i] = [2]int{8, n - 15 + i}
		}
	}
	var b strings.Builder
	for i := 14; i >= 0; i-- {
		if q.Dark(pos[i][0], pos[i][1]) {
			b.WriteByte('1')
		} else {
			b.WriteByte('0')
		}
	}
	return b.String()
}

// Version 7's information block is 000111110010010100 (specification annex D).
func TestVersionInfo(t *testing.T) {
	q, err := EncodeQR(strings.Repeat("x", 110)) // 107+ bytes need version 7
	if err != nil {
		t.Fatal(err)
	}
	if q.Version != 7 {
		t.Fatalf("version %d, want 7", q.Version)
	}
	var b strings.Builder
	for i := 17; i >= 0; i-- {
		// bit i sits at column i/3, row size-11+i%3 (bottom-left block)
		if q.Dark(i/3, q.Size-11+i%3) {
			b.WriteByte('1')
		} else {
			b.WriteByte('0')
		}
	}
	if b.String() != "000111110010010100" {
		t.Fatalf("version info %s", b.String())
	}
}

func TestQRRoundTrip(t *testing.T) {
	for _, s := range []string{
		"",
		"Hi",
		"If found, please return to Andry · +30 690 000 0000",
		"mailto:someone@example.com",
		strings.Repeat("KindleOS ", 13),
		strings.Repeat("é", 100), // 200 bytes of UTF-8: version 10
	} {
		q, err := EncodeQR(s)
		if err != nil {
			t.Fatalf("%q: %v", s, err)
		}
		got, err := decodeQR(q)
		if err != nil {
			t.Fatalf("%q (v%d mask %d): %v", s, q.Version, q.Mask, err)
		}
		if got != s {
			t.Fatalf("decoded %q, want %q", got, s)
		}
	}
	if _, err := EncodeQR(strings.Repeat("x", 214)); err == nil {
		t.Fatal("214 bytes should not fit")
	}
}

func TestFinderAndTiming(t *testing.T) {
	q, _ := EncodeQR("finder")
	n := q.Size
	for _, c := range [][2]int{{0, 0}, {n - 7, 0}, {0, n - 7}} {
		for dy := 0; dy < 7; dy++ {
			for dx := 0; dx < 7; dx++ {
				ring := max(abs(dx-3), abs(dy-3))
				if q.Dark(c[0]+dx, c[1]+dy) != (ring != 2) {
					t.Fatalf("finder at %v wrong at %d,%d", c, dx, dy)
				}
			}
		}
	}
	for i := 8; i < n-8; i++ {
		if q.Dark(i, 6) != (i%2 == 0) || q.Dark(6, i) != (i%2 == 0) {
			t.Fatalf("timing pattern wrong at %d", i)
		}
	}
	if !q.Dark(8, n-8) {
		t.Fatal("dark module missing")
	}
}

// decodeQR reads a symbol back: format bits, unmask, zigzag, de-interleave,
// check every block's Reed-Solomon syndromes, then parse byte mode. The data
// area is found from first principles (finders, timing, alignment, format
// and version areas), not from the encoder's own bookkeeping.
func decodeQR(q *QR) (string, error) {
	n := q.Size
	ver := (n - 17) / 4
	format := readFormat(q, 1)
	mask := -1
	for m := 0; m < 8; m++ {
		ref := &QR{Size: 21}
		ref.mod = make([][]bool, 21)
		ref.fn = make([][]bool, 21)
		for i := range ref.mod {
			ref.mod[i] = make([]bool, 21)
			ref.fn[i] = make([]bool, 21)
		}
		ref.drawFormat(m)
		if readFormat(ref, 1) == format {
			mask = m
		}
	}
	if mask < 0 {
		return "", fmt.Errorf("unknown format bits %s", format)
	}
	reserved := func(x, y int) bool {
		if (x < 9 && y < 9) || (x >= n-8 && y < 9) || (x < 9 && y >= n-8) {
			return true // finders, separators, format
		}
		if x == 6 || y == 6 {
			return true
		}
		if ver >= 7 && ((x >= n-11 && x < n-8 && y < 6) || (y >= n-11 && y < n-8 && x < 6)) {
			return true
		}
		al := qrAlign[ver]
		for i, a := range al {
			for j, b := range al {
				last := len(al) - 1
				if (i == 0 && j == 0) || (i == 0 && j == last) || (i == last && j == 0) {
					continue
				}
				if abs(x-a) <= 2 && abs(y-b) <= 2 {
					return true
				}
			}
		}
		return false
	}
	var bits []bool
	upward := true
	for right := n - 1; right >= 1; right -= 2 {
		if right == 6 {
			right--
		}
		for k := 0; k < n; k++ {
			y := k
			if upward {
				y = n - 1 - k
			}
			for _, x := range []int{right, right - 1} {
				if reserved(x, y) {
					continue
				}
				bits = append(bits, q.Dark(x, y) != qrMaskBit(mask, x, y))
			}
		}
		upward = !upward
	}
	all := make([]byte, len(bits)/8)
	for i := range all {
		for j := 0; j < 8; j++ {
			if bits[i*8+j] {
				all[i] |= 0x80 >> uint(j)
			}
		}
	}
	bl := qrBlocks[ver]
	var sizes []int
	for g := 0; g < 2; g++ {
		for i := 0; i < bl[1+2*g]; i++ {
			sizes = append(sizes, bl[2+2*g])
		}
	}
	blocks := make([][]byte, len(sizes))
	p := 0
	for i := 0; i < bl[4]+1 || i < bl[2]; i++ {
		for b, s := range sizes {
			if i < s {
				blocks[b] = append(blocks[b], all[p])
				p++
			}
		}
	}
	for i := 0; i < bl[0]; i++ {
		for b := range blocks {
			blocks[b] = append(blocks[b], all[p])
			p++
		}
	}
	var data []byte
	for b, blk := range blocks {
		// syndromes: the codeword polynomial must vanish at α^0..α^(ec-1)
		for i := 0; i < bl[0]; i++ {
			s := 0
			for _, c := range blk {
				s = gfMul(s, gfExp[i]) ^ int(c)
			}
			if s != 0 {
				return "", fmt.Errorf("block %d fails RS check", b)
			}
		}
		data = append(data, blk[:sizes[b]]...)
	}
	rd := func(pos, n int) int {
		v := 0
		for i := 0; i < n; i++ {
			v = v<<1 | int((data[(pos+i)/8]>>uint(7-(pos+i)%8))&1)
		}
		return v
	}
	if rd(0, 4) != 4 {
		return "", fmt.Errorf("mode %d, want byte mode", rd(0, 4))
	}
	cb := 8
	if ver >= 10 {
		cb = 16
	}
	cnt := rd(4, cb)
	out := make([]byte, cnt)
	for i := range out {
		out[i] = byte(rd(4+cb+8*i, 8))
	}
	return string(out), nil
}

// TestLockscreenQRScans renders the real lockscreen with the "If found" card
// on and reads the code back from the pixels: it finds the symbol from its
// dark bounding box and the finder's width, samples every module's centre
// and decodes the result.
func TestLockscreenQRScans(t *testing.T) {
	for _, style := range []string{"tab", "classic", "minimal", "big", "ink", "word"} {
		k := newTestKernel(t)
		_ = k.Settings.Merge(map[string]any{"lockscreen": map[string]any{
			"style": style, "qr": true, "qrText": "Ann · +30 690 000 0000",
		}})
		img := k.Lock.Render(1072, 1448)
		g, ok := img.(*image.Gray)
		if !ok {
			t.Fatalf("%s: not a gray image", style)
		}
		dark := func(x, y int) bool { return g.GrayAt(x, y).Y < 128 }
		// The card's white square sits 24 px inside the card. The card is
		// 264 px tall; Tab and Word put it 200+168 px above the bottom with a
		// 64 px margin, the classic styles 160+264 px up with a 72 px margin.
		margin, top := 72, classicCardTop(1448, func(v float64) int { return int(v) })
		if style == "tab" || style == "word" {
			margin, top = 64, 1448-200-(foundCardH-96)
		}
		x0, y0, side := margin+24, top+24, foundCardH-48
		minX, minY, maxX, maxY := 1<<30, 1<<30, -1, -1
		for y := y0 + 4; y < y0+side-4; y++ {
			for x := x0 + 4; x < x0+side-4; x++ {
				if dark(x, y) {
					minX, minY = min(minX, x), min(minY, y)
					maxX, maxY = max(maxX, x), max(maxY, y)
				}
			}
		}
		if maxX < 0 {
			t.Fatalf("%s: no code drawn", style)
		}
		run := 0
		for x := minX; dark(x, minY); x++ {
			run++
		}
		mod := run / 7
		if mod == 0 {
			t.Fatalf("%s: no finder at the top-left (%d,%d), qr on: %v", style, minX, minY, k.Lock.foundOn())
		}
		size := (maxX - minX + 1) / mod
		if mod < 3 || size < 21 || (size-17)%4 != 0 || maxY-minY != maxX-minX {
			t.Fatalf("%s: odd symbol: module %d px, %d modules, box %dx%d", style, mod, size, maxX-minX+1, maxY-minY+1)
		}
		q := &QR{Size: size, Version: (size - 17) / 4}
		q.mod = make([][]bool, size)
		for y := range q.mod {
			q.mod[y] = make([]bool, size)
			for x := range q.mod[y] {
				q.mod[y][x] = dark(minX+x*mod+mod/2, minY+y*mod+mod/2)
			}
		}
		got, err := decodeQR(q)
		if err != nil {
			t.Fatalf("%s: %v", style, err)
		}
		if want := foundPayload("Ann · +30 690 000 0000"); got != want {
			t.Fatalf("%s: decoded %q", style, got)
		}
	}
}

// The longest allowed text still gives modules of at least 4 px.
func TestFoundTextCap(t *testing.T) {
	long := strings.Repeat("é", 200)
	if got := foundText(long); len(got) != foundMaxText || !utf8.ValidString(got) {
		t.Fatalf("capped to %d bytes (valid %v), want %d", len(got), utf8.ValidString(got), foundMaxText)
	}
	if got := foundText(strings.Repeat("a", 79) + "é"); got != strings.Repeat("a", 79) {
		t.Fatalf("a 2-byte letter at the edge must be dropped whole, got %q", got)
	}
	q, err := EncodeQR(foundPayload(foundText(long)))
	if err != nil {
		t.Fatal(err)
	}
	if mod := (foundCardH - 48) / (q.Size + 4); mod < 4 {
		t.Fatalf("version %d gives %d px modules", q.Version, mod)
	}
	if got := foundText("  Ann \n  Smith  "); got != "Ann Smith" {
		t.Fatalf("got %q", got)
	}
}
