package pdf

import (
	"math"
	"strings"
)

type font struct {
	o      *outline
	name   string
	bold   bool
	italic bool
	serif  bool
	mono   bool
	made   bool // not in the file: another font stands in

	// simple fonts, by their 256 codes
	gid  [256]int
	uni  [256]string
	w    [256]float64
	hasW bool

	// fonts with thousands of signs
	cm    *cmap
	to    *cmap // ToUnicode
	cidW  map[int]float64
	defW  float64
	c2g   []byte
	ident bool
	vert  bool

	// drawn by commands
	procs []*Stream
	m3    matrix
	res   Dict

	masks map[maskKey]*mask
	cost  int
}

type maskKey struct {
	gid        int
	a, b, c, d float32
	sx, sy     uint8
}

// glyphs is one character of a text: what to draw and how far it moves on.
type glyph struct {
	gid   int
	code  int
	adv   float64 // for size 1
	uni   string
	space bool // the code 32 of one byte: word spacing
	fit   float64
}

func (d *Doc) font(v any) *font {
	r, isRef := v.(Ref)
	if isRef {
		if f, ok := d.fonts[r]; ok {
			return f
		}
	}
	f := d.loadFont(d.dict(v))
	if isRef {
		if len(d.fonts) > 60 { // a long book: the fonts of its first pages go
			d.fonts = map[Ref]*font{}
		}
		d.fonts[r] = f
	}
	return f
}

func (d *Doc) fontFile(desc Dict) *outline {
	for _, k := range []string{"FontFile2", "FontFile3", "FontFile"} {
		if s, ok := d.get(desc[k]).(*Stream); ok {
			if b, _ := d.unpack(s, 40<<20, true); len(b) > 0 {
				if o := openFont(b); o != nil {
					return o
				}
			}
		}
	}
	return nil
}

func (d *Doc) loadFont(dic Dict) *font {
	f := &font{masks: map[maskKey]*mask{}, m3: matrix{0.001, 0, 0, 0.001, 0, 0}}
	if dic == nil {
		dic = Dict{}
	}
	encOnce.Do(loadEncodings)
	f.name = d.name(dic["BaseFont"])
	if len(f.name) > 7 && f.name[6] == '+' {
		f.name = f.name[7:]
	}
	if t := dic["ToUnicode"]; t != nil {
		if _, ok := d.get(t).(*Stream); ok {
			f.to = d.cmap(t, 0)
		}
	}
	kind := d.name(dic["Subtype"])
	desc := d.dict(dic["FontDescriptor"])
	if kind == "Type0" {
		if a := d.arr(dic["DescendantFonts"]); len(a) > 0 {
			d.cidFont(f, dic, d.dict(a[0]))
			return f
		}
	}
	f.looks(d.int(desc["Flags"]))
	// the codes' names
	var base *encoding
	diff := map[int]string{}
	flags := d.int(desc["Flags"])
	symbolic := flags&4 != 0 && flags&32 == 0
	e := d.get(dic["Encoding"])
	named := false
	switch e := e.(type) {
	case Name:
		base = encodingNamed(string(e))
		named = base != nil
	case Dict:
		if n := d.name(e["BaseEncoding"]); n != "" {
			base = encodingNamed(n)
			named = base != nil
		}
		c := 0
		for _, x := range d.arr(e["Differences"]) {
			switch x := d.get(x).(type) {
			case int:
				c = x
			case Name:
				if c >= 0 && c < 256 {
					diff[c] = string(x)
				}
				c++
			}
		}
	}
	first := d.int(dic["FirstChar"])
	miss := d.float(desc["MissingWidth"])
	for i := range f.w {
		f.w[i] = miss / 1000
	}
	for i, x := range d.arr(dic["Widths"]) {
		if c := first + i; c >= 0 && c < 256 {
			f.w[c] = d.float(x) / 1000
			f.hasW = true
		}
	}
	if kind == "Type3" {
		f.m3 = toMatrix(d.floats(dic["FontMatrix"]))
		f.res = d.dict(dic["Resources"])
		pr := d.dict(dic["CharProcs"])
		f.procs = make([]*Stream, 256)
		for c := range f.procs {
			if n := diff[c]; n != "" {
				f.procs[c], _ = d.get(pr[n]).(*Stream)
				f.uni[c] = letters(n)
			}
			f.w[c] *= 1000 * f.m3[0] // in the glyphs' own units
			f.gid[c] = c
		}
		f.texts()
		return f
	}
	f.o = d.fontFile(desc)
	stock := strings.ToLower(f.name)
	sym, ding := strings.HasPrefix(stock, "symbol"), strings.HasPrefix(stock, "zapfdingbats")
	if f.o == nil {
		f.made = true
		f.o = d.standIn(f)
	}
	if base == nil {
		switch {
		case f.o != nil && !f.made && f.o.enc != nil:
			base = f.o.enc
		case !f.made && f.o != nil && f.o.tt != nil && symbolic:
			base = &encoding{}
		default:
			base = &encStd
		}
	}
	for c := 0; c < 256; c++ {
		n := base[c]
		if x := diff[c]; x != "" {
			n = x
		}
		var r rune
		if n != "" {
			r = runeOf(n)
		}
		if f.made && (sym || ding) && diff[c] == "" {
			if r = symRunes[c]; ding {
				r = dingbats[c]
			}
		}
		if r > 0 {
			f.uni[c] = letters1(r)
		}
		if f.o == nil {
			continue
		}
		g := 0
		tt := f.o.tt
		if n != "" && f.o.names != nil && !f.made {
			g = f.o.names[n]
		}
		if g == 0 && tt != nil {
			if (named || len(diff) > 0 && !symbolic || f.made) && r > 0 {
				if tt.uni != nil {
					g = tt.uni(r)
				}
				if g == 0 && tt.mac != nil && !f.made {
					for k, m := range encMac {
						if m == n && n != "" {
							g = tt.mac(rune(k))
						}
					}
				}
				if g == 0 && f.made {
					g = f.near(r)
				}
			}
			if g == 0 && !f.made {
				if tt.sym != nil {
					if g = tt.sym(rune(0xF000 + c)); g == 0 {
						g = tt.sym(rune(c))
					}
				}
				if g == 0 && tt.mac != nil {
					g = tt.mac(rune(c))
				}
				if g == 0 && tt.uni != nil {
					if r > 0 {
						g = tt.uni(r)
					} else {
						g = tt.uni(rune(c))
					}
				}
				if g == 0 && tt.uni == nil && tt.sym == nil && tt.mac == nil && c < f.o.n {
					g = c // no table at all: the codes are the glyphs
				}
			}
		} else if g == 0 && f.o.enc != nil && n == "" {
			g = f.o.names[f.o.enc[c]]
		}
		f.gid[c] = g
	}
	if !f.hasW {
		for c := range f.w {
			f.w[c] = f.natural(f.gid[c], 0.5)
		}
	}
	f.texts()
	return f
}

// natural is how wide the glyph itself is.
func (f *font) natural(g int, or float64) float64 {
	if f.o == nil {
		return or
	}
	if t := f.o.tt; t != nil {
		if hm := t.tab("hmtx"); len(hm) >= 4 {
			n, upm := u16(t.tab("hhea"), 34), u16(t.tab("head"), 18)
			if n > 0 && upm > 0 {
				return float64(u16(hm, 4*min(g, n-1))) / float64(upm)
			}
		}
	}
	if w := f.o.adv(g); w >= 0 {
		return w * math.Abs(f.o.em[0])
	}
	return or
}

// near is another way to draw a letter the stand-in font lacks.
func (f *font) near(r rune) int {
	for _, a := range map[rune][]rune{0x2219: {0xB7}, 0x2212: {'-'}, 0x3BC: {0xB5}, 0x2126: {0x3A9}, 0x25A0: {0x25AA}, 0x25CF: {0x2022}, 0xF0B7: {0x2022}, 0x2010: {'-'}, 0xA0: {' '}, 0x2217: {'*'}, 0x223C: {'~'}, 0x2215: {'/'}}[r] {
		if g := f.o.tt.uni(a); g > 0 {
			return g
		}
	}
	return 0
}

// texts: what each code says comes from ToUnicode first.
func (f *font) texts() {
	if f.to == nil {
		return
	}
	for c := range f.uni {
		if t := f.to.text(uint32(c), 1); t != "" {
			f.uni[c] = t
		}
	}
}

func letters(name string) string {
	if a, b, ok := strings.Cut(name, "_"); ok && a != "" { // f_f_i
		return letters(a) + letters(b)
	}
	if r := runeOf(name); r > 0 {
		return letters1(r)
	}
	return ""
}

func letters1(r rune) string {
	switch r {
	case 0xFB00:
		return "ff"
	case 0xFB01:
		return "fi"
	case 0xFB02:
		return "fl"
	case 0xFB03:
		return "ffi"
	case 0xFB04:
		return "ffl"
	}
	return string(r)
}

// looks reads what the font is like from its name and its flags.
func (f *font) looks(flags int) {
	n := strings.ToLower(f.name)
	has := func(l ...string) bool {
		for _, s := range l {
			if strings.Contains(n, s) {
				return true
			}
		}
		return false
	}
	f.bold = has("bold", "black", "heavy", "semibold", "demi") || flags&(1<<18) != 0
	f.italic = has("italic", "oblique", "kursiv") || flags&64 != 0
	f.mono = has("courier", "mono", "consol", "typewriter") || flags&1 != 0
	f.serif = flags&2 != 0 || has("times", "serif", "roman", "georgia", "garamond", "palatino", "bookman", "schoolbook", "minion", "caslon", "baskerville")
	if has("sans", "arial", "helvetica") {
		f.serif = false
	}
}

func (d *Doc) standIn(f *font) *outline {
	if d.std == nil {
		return nil
	}
	b := d.std(f.name, f.serif, f.bold, f.italic, f.mono)
	if len(b) == 0 {
		return nil
	}
	key := itoa(len(b))
	if o := d.stdF[key]; o != nil {
		return o
	}
	o := openFont(b)
	if o == nil || o.tt == nil || o.tt.uni == nil {
		return nil
	}
	if d.stdF == nil {
		d.stdF = map[string]*outline{}
	}
	d.stdF[key] = o
	return o
}

func (d *Doc) cidFont(f *font, dic, cf Dict) {
	desc := d.dict(cf["FontDescriptor"])
	f.looks(d.int(desc["Flags"]))
	f.cm = d.cmap(dic["Encoding"], 0)
	if f.cm == nil {
		f.cm = &cmap{wide: true}
	}
	f.vert = f.cm.vert
	f.o = d.fontFile(desc)
	f.defW = 1
	if v, ok := num(d.get(cf["DW"])); ok {
		f.defW = v / 1000
	}
	f.cidW = map[int]float64{}
	w := d.arr(cf["W"])
	for i := 0; i < len(w) && len(f.cidW) < 100000; {
		a := d.int(w[i])
		if i+1 >= len(w) {
			break
		}
		if l := d.arr(w[i+1]); l != nil {
			for k, x := range l {
				f.cidW[a+k] = d.float(x) / 1000
			}
			i += 2
		} else if i+2 < len(w) {
			v := d.float(w[i+2]) / 1000
			for c := a; c <= d.int(w[i+1]) && len(f.cidW) < 100000; c++ {
				f.cidW[c] = v
			}
			i += 3
		} else {
			break
		}
	}
	if s, ok := d.get(cf["CIDToGIDMap"]).(*Stream); ok {
		f.c2g, _ = d.unpack(s, 1<<20, true)
	}
	if f.o == nil {
		f.made = true
		f.o = d.standIn(f)
	}
}

// split turns the bytes of a text into glyphs.
func (f *font) split(s Str) []glyph {
	var out []glyph
	if f.cm == nil {
		out = make([]glyph, 0, len(s))
		for i := 0; i < len(s); i++ {
			c := int(s[i])
			g := glyph{gid: f.gid[c], code: c, adv: f.w[c], uni: f.uni[c], space: c == 32, fit: 1}
			if f.made && f.hasW && f.o != nil && g.adv > 0 {
				if n := f.natural(g.gid, 0); n > 0 {
					g.fit = max(0.6, min(1.3, g.adv/n))
				}
			}
			out = append(out, g)
		}
		return out
	}
	for len(s) > 0 {
		c, n := f.cm.next(s)
		s = s[n:]
		cid := f.cm.cid(c, n)
		g := glyph{gid: cid, code: int(c), adv: f.defW, space: n == 1 && c == 32, fit: 1}
		if w, ok := f.cidW[cid]; ok {
			g.adv = w
		}
		if f.to != nil {
			g.uni = f.to.text(c, n)
		}
		switch {
		case f.made:
			g.gid = 0
			if r := []rune(g.uni); len(r) == 1 && f.o != nil {
				g.gid = f.o.tt.uni(r[0])
			}
		case f.c2g != nil:
			g.gid = u16(f.c2g, 2*cid)
		case f.o != nil && f.o.cids != nil:
			g.gid = f.o.cids[cid]
		}
		out = append(out, g)
	}
	return out
}
