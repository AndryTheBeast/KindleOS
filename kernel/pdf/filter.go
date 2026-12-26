package pdf

import (
	"bytes"
	"compress/flate"
	"io"
	"os"
)

// raw is the stream's bytes as they lie in the file, without the lock.
func (d *Doc) raw(s *Stream) []byte {
	if s.raw != nil {
		return s.raw
	}
	if s.n > maxStream {
		return nil
	}
	b := d.window(s.at, int(s.n))
	if d.crypt != nil && s.ref.N > 0 && d.name(s.D["Type"]) != "XRef" {
		if d.crypt.plainMD && d.name(s.D["Type"]) == "Metadata" {
			return b
		}
		for _, f := range d.filters(s) {
			if f.name == "Crypt" {
				return b
			}
		}
		b = d.crypt.bytes(b, d.crypt.stm, s.ref.N, s.ref.G)
	}
	return b
}

type filter struct {
	name string
	p    Dict
}

func (d *Doc) filters(s *Stream) []filter {
	f, p := d.get(s.D["Filter"]), d.get(s.D["DecodeParms"])
	if f == nil {
		f = d.get(s.D["F"]) // an inline picture's short name
	}
	if p == nil {
		p = d.get(s.D["DP"])
	}
	long := map[string]string{"A85": "ASCII85Decode", "AHx": "ASCIIHexDecode", "Fl": "FlateDecode", "LZW": "LZWDecode", "RL": "RunLengthDecode", "CCF": "CCITTFaxDecode", "DCT": "DCTDecode"}
	one := func(v any, p any) filter {
		n := d.name(v)
		if l := long[n]; l != "" {
			n = l
		}
		return filter{n, d.dict(p)}
	}
	switch f := f.(type) {
	case Name:
		if a, ok := p.(Arr); ok && len(a) > 0 {
			p = a[0]
		}
		return []filter{one(f, p)}
	case Arr:
		var out []filter
		pa, _ := p.(Arr)
		for i, x := range f {
			if i >= 10 {
				break
			}
			var q any
			if i < len(pa) {
				q = pa[i]
			} else if pa == nil && len(f) == 1 {
				q = p
			}
			out = append(out, one(x, q))
		}
		return out
	}
	return nil
}

// unpack gives the stream's contents, at most max bytes. What could be read
// before an error comes with it.
func (d *Doc) unpack(s *Stream, max int, crypted bool) ([]byte, error) {
	b, rest, err := d.unpackTo(s, max)
	if len(rest) > 0 {
		return nil, errPicture
	}
	return b, err
}

var errPicture = &os.PathError{Op: "pdf", Path: "stream", Err: io.ErrUnexpectedEOF}

// unpackTo stops at a filter that makes pictures: rest is that one.
func (d *Doc) unpackTo(s *Stream, max int) (b []byte, rest []filter, err error) {
	b = d.raw(s)
	fs := d.filters(s)
	for i, f := range fs {
		switch f.name {
		case "FlateDecode":
			b, err = inflate(b, max)
			b = d.predict(b, f.p)
		case "LZWDecode":
			early := 1
			if v, ok := d.get(f.p["EarlyChange"]).(int); ok {
				early = v
			}
			b = unlzw(b, early, max)
			b = d.predict(b, f.p)
		case "ASCII85Decode":
			b = un85(b)
		case "ASCIIHexDecode":
			l := &lexer{b: append([]byte("<"), b...)}
			h, _ := l.hex().(Str)
			b = []byte(h)
		case "RunLengthDecode":
			b = unrun(b, max)
		case "DCTDecode", "JPXDecode", "CCITTFaxDecode", "JBIG2Decode":
			return b, fs[i:], err
		}
	}
	return b, nil, err
}

func inflate(b []byte, max int) ([]byte, error) {
	try := func(b []byte) ([]byte, error) {
		r := flate.NewReader(bytes.NewReader(b))
		var out bytes.Buffer
		n, err := io.Copy(&out, io.LimitReader(r, int64(max)+1))
		if n > int64(max) {
			return out.Bytes()[:max], errBig
		}
		return out.Bytes(), err
	}
	for len(b) > 0 && isSpace(b[0]) && b[0] != 0 { // a line end too many before the data
		b = b[1:]
	}
	if len(b) < 2 {
		return nil, ErrBad
	}
	if b[0]&0x0f == 8 && (int(b[0])<<8|int(b[1]))%31 == 0 {
		out, err := try(b[2:])
		if len(out) > 0 {
			return out, nil // (its checksum isn't looked at; a cut one gives what it has)
		}
		if err == nil {
			return out, nil
		}
	}
	out, err := try(b[2:])
	if len(out) == 0 {
		out, err = try(b)
	}
	return out, err
}

func unlzw(b []byte, early, max int) []byte {
	type ent struct {
		prev uint16
		c    byte
		n    uint16
	}
	var tab [4096]ent
	next, width := 258, 9
	var out []byte
	prev := -1
	bits, have := uint32(0), 0
	var first func(c int) byte
	first = func(c int) byte {
		for c >= 258 {
			c = int(tab[c].prev)
		}
		return byte(c)
	}
	put := func(c int) {
		n := 1
		if c >= 258 {
			n = int(tab[c].n)
		}
		at := len(out)
		for i := 0; i < n; i++ {
			out = append(out, 0)
		}
		for i := at + n - 1; i >= at; i-- {
			if c < 258 {
				out[i] = byte(c)
				break
			}
			out[i] = tab[c].c
			c = int(tab[c].prev)
		}
	}
	size := func(c int) uint16 {
		if c < 258 {
			return 1
		}
		return tab[c].n
	}
	for i := 0; i < len(b) && len(out) < max; {
		for have < width && i < len(b) {
			bits = bits<<8 | uint32(b[i])
			have += 8
			i++
		}
		if have < width {
			break
		}
		c := int(bits >> uint(have-width) & (1<<uint(width) - 1))
		have -= width
		switch {
		case c == 256:
			next, width, prev = 258, 9, -1
			continue
		case c == 257:
			return out
		case prev < 0:
			if c > 255 {
				return out
			}
			put(c)
		case c < next:
			put(c)
			if next < 4096 {
				tab[next] = ent{uint16(prev), first(c), size(prev) + 1}
				next++
			}
		case c == next && next < 4096:
			tab[next] = ent{uint16(prev), first(prev), size(prev) + 1}
			next++
			put(c)
		default:
			return out
		}
		prev = c
		for width < 12 && next+early >= 1<<uint(width) {
			width++
		}
	}
	return out
}

func un85(b []byte) []byte {
	var out []byte
	var v uint32
	n := 0
	for i, c := range b {
		switch {
		case c == '~':
			b = b[:i]
		case c == 'z' && n == 0:
			out = append(out, 0, 0, 0, 0)
			continue
		case c < '!' || c > 'u':
			continue
		default:
			v = v*85 + uint32(c-'!')
			if n++; n == 5 {
				out = append(out, byte(v>>24), byte(v>>16), byte(v>>8), byte(v))
				v, n = 0, 0
			}
			continue
		}
		break
	}
	if n > 1 {
		for k := n; k < 5; k++ {
			v = v*85 + 84
		}
		out = append(out, []byte{byte(v >> 24), byte(v >> 16), byte(v >> 8)}[:n-1]...)
	}
	return out
}

func unrun(b []byte, max int) []byte {
	var out []byte
	for i := 0; i < len(b) && len(out) < max; {
		c := int(b[i])
		i++
		switch {
		case c == 128:
			return out
		case c < 128:
			e := min(i+c+1, len(b))
			out = append(out, b[i:e]...)
			i = e
		case i < len(b):
			for k := 0; k < 257-c; k++ {
				out = append(out, b[i])
			}
			i++
		}
	}
	return out
}

// predict undoes what was done to the rows to pack them better.
func (d *Doc) predict(b []byte, p Dict) []byte {
	kind := d.int(p["Predictor"])
	if kind < 2 {
		return b
	}
	get := func(k string, def int) int {
		if v, ok := d.get(p[k]).(int); ok && v > 0 {
			return v
		}
		return def
	}
	colors, bpc, cols := get("Colors", 1), get("BitsPerComponent", 8), get("Columns", 1)
	if colors > 32 || bpc > 16 || cols > 1<<20 {
		return b
	}
	bpp := max(1, colors*bpc/8)
	row := (colors*bpc*cols + 7) / 8
	if kind == 2 {
		if bpc == 8 {
			for at := 0; at+row <= len(b); at += row {
				for i := bpp; i < row; i++ {
					b[at+i] += b[at+i-bpp]
				}
			}
		}
		return b
	}
	out := make([]byte, 0, len(b)/(row+1)*row+row)
	prev := make([]byte, row)
	for len(b) > 1 {
		t := b[0]
		line := b[1:min(len(b), row+1)]
		b = b[1+len(line):]
		at := len(out)
		out = append(out, line...)
		cur := out[at:]
		switch t {
		case 1:
			for i := bpp; i < len(cur); i++ {
				cur[i] += cur[i-bpp]
			}
		case 2:
			for i := range cur {
				cur[i] += prev[i]
			}
		case 3:
			for i := range cur {
				l := 0
				if i >= bpp {
					l = int(cur[i-bpp])
				}
				cur[i] += byte((l + int(prev[i])) / 2)
			}
		case 4:
			for i := range cur {
				l, ul := 0, 0
				if i >= bpp {
					l, ul = int(cur[i-bpp]), int(prev[i-bpp])
				}
				u := int(prev[i])
				pa, pb, pc := abs(u-ul), abs(l-ul), abs(l+u-2*ul)
				switch {
				case pa <= pb && pa <= pc:
					cur[i] += byte(l)
				case pb <= pc:
					cur[i] += byte(u)
				default:
					cur[i] += byte(ul)
				}
			}
		}
		if len(cur) < row {
			break
		}
		prev = cur
	}
	return out
}

func abs(a int) int {
	if a < 0 {
		return -a
	}
	return a
}
