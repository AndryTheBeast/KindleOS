package main

// MOBI, AZW and AZW3 without a lock, for KindleOS's own reader. Inside is
// HTML, in one long text packed in records of 4096 bytes:
//
//   KF7 (MOBI, PRC, old AZW): one text, cut here at its page breaks; links say
//     how many bytes into it they lead (filepos), pictures have a number.
//   KF8 (AZW3, and the second half of many MOBIs): the skeletons of the
//     book's files and the pieces that go into each, listed in two indexes;
//     links say piece and place in it (kindle:pos:fid).
//
// The text is never unpacked whole: the start of each record is noted in one
// pass (which also finds the page breaks and where links lead), and a chapter
// is unpacked when it is read. It is somebody else's file: every offset is
// checked, and what it unpacks to is limited.

import (
	"bytes"
	"encoding/binary"
	"fmt"
	"io"
	"math/bits"
	"os"
	"regexp"
	"sort"
	"strconv"
	"strings"

	"golang.org/x/net/html"
	"golang.org/x/net/html/atom"
	"golang.org/x/text/encoding/charmap"
)

const (
	mobiTextMax = 200 << 20 // the whole text, unpacked
	mobiRecMax  = 64 << 10  // one record of it
	mobiCut     = 400 << 10 // a text without page breaks is cut about here
)

const none32 = 0xffffffff

// ---------------------------------------------------------------- records

type palmDB struct {
	f    *bookFile
	recs []uint32
}

func openPalm(f *bookFile) (*palmDB, error) {
	head := f.at(0, 78)
	if len(head) < 78 {
		return nil, errBookBad
	}
	n := int(binary.BigEndian.Uint16(head[76:]))
	l := f.at(78, n*8)
	if n == 0 || len(l) < n*8 {
		return nil, errBookBad
	}
	db := &palmDB{f: f, recs: make([]uint32, n+1)}
	for i := range db.recs[:n] {
		db.recs[i] = binary.BigEndian.Uint32(l[i*8:])
	}
	db.recs[n] = uint32(min(f.size, none32))
	return db, nil
}

func (db *palmDB) size(i int) int {
	if i < 0 || i >= len(db.recs)-1 || db.recs[i+1] < db.recs[i] {
		return 0
	}
	return int(db.recs[i+1] - db.recs[i])
}

// rec is a record, at most max bytes of it.
func (db *palmDB) rec(i, max int) []byte {
	n := db.size(i)
	if n == 0 {
		return nil
	}
	return db.f.at(int64(db.recs[i]), min(n, max))
}

func be32(b []byte, i int) uint32 {
	if i < 0 || i+4 > len(b) {
		return none32
	}
	return binary.BigEndian.Uint32(b[i:])
}

func be16(b []byte, i int) int {
	if i < 0 || i+2 > len(b) {
		return 0
	}
	return int(binary.BigEndian.Uint16(b[i:]))
}

// ---------------------------------------------------------------- the text's records

// palmDoc unpacks PalmDOC's simple compression.
func palmDoc(in []byte) []byte {
	out := make([]byte, 0, 4200)
	for i := 0; i < len(in) && len(out) < mobiRecMax; {
		c := in[i]
		i++
		switch {
		case c >= 1 && c <= 8:
			n := min(int(c), len(in)-i)
			out = append(out, in[i:i+n]...)
			i += n
		case c < 0x80:
			out = append(out, c)
		case c >= 0xc0:
			out = append(out, ' ', c^0x80)
		default:
			if i >= len(in) {
				return out
			}
			v := int(c)<<8 | int(in[i])
			i++
			back, n := v>>3&0x7ff, v&7+3
			if back == 0 || back > len(out) {
				continue
			}
			for ; n > 0; n-- {
				out = append(out, out[len(out)-back])
			}
		}
	}
	return out
}

// huffCdic is the other compression: codes for whole phrases, whose text may
// be packed the same way again.
type huffCdic struct {
	first        [256]uint32
	minc, maxc   [33]uint32
	dict         [][]byte // two bytes of length and flag before each phrase, as stored
	done         [][]byte
	busy         []bool
	depth, spent int
}

func newHuff(db *palmDB, at, n int) (*huffCdic, error) {
	if n < 2 || n > 200 {
		return nil, errBookBad
	}
	b := db.rec(at, 1<<20)
	if !bytes.HasPrefix(b, []byte("HUFF")) {
		return nil, errBookBad
	}
	h := &huffCdic{}
	o1, o2 := int(be32(b, 8)), int(be32(b, 12))
	if o1 < 0 || o2 < 0 || o1+1024 > len(b) || o2+256 > len(b) {
		return nil, errBookBad
	}
	for i := range h.first {
		h.first[i] = be32(b, o1+4*i)
	}
	for i := 1; i <= 32; i++ {
		lo, hi := be32(b, o2+8*(i-1)), be32(b, o2+8*(i-1)+4)
		h.minc[i] = lo << (32 - i)
		h.maxc[i] = uint32((uint64(hi)+1)<<(32-i) - 1)
	}
	for r := at + 1; r < at+n; r++ {
		b := db.rec(r, 1<<20)
		if !bytes.HasPrefix(b, []byte("CDIC")) {
			return nil, errBookBad
		}
		total, width := int(be32(b, 8)), be32(b, 12)
		if width > 20 || total > 1<<20 {
			return nil, errBookBad
		}
		for i, n := 0, min(1<<width, total-len(h.dict)); i < n; i++ {
			o := 16 + be16(b, 16+2*i)
			l := be16(b, o)
			end := o + 2 + l&0x7fff
			if o+2 > len(b) || end > len(b) {
				h.dict = append(h.dict, []byte{0x80, 0})
				continue
			}
			h.dict = append(h.dict, b[o:end:end])
		}
	}
	h.done, h.busy = make([][]byte, len(h.dict)), make([]bool, len(h.dict))
	return h, nil
}

func (h *huffCdic) unpack(in []byte) []byte {
	h.depth, h.spent = 0, 0
	return h.run(in)
}

func (h *huffCdic) run(in []byte) []byte {
	out := make([]byte, 0, 256)
	left := len(in) * 8
	u64 := func(p int) uint64 {
		var v uint64
		for i := p; i < p+8; i++ {
			v <<= 8
			if i < len(in) {
				v |= uint64(in[i])
			}
		}
		return v
	}
	pos, x, n := 0, u64(0), 32
	for h.spent < mobiRecMax {
		if n <= 0 {
			pos += 4
			x = u64(pos)
			n += 32
		}
		code := uint32(x >> uint(n))
		v := h.first[code>>24]
		l, hi := int(v&0x1f), uint32(0)
		if l == 0 {
			break
		}
		if v&0x80 != 0 {
			hi = uint32((uint64(v>>8)+1)<<(32-l) - 1)
		} else {
			for l < 32 && code < h.minc[l] {
				l++
			}
			hi = h.maxc[l]
		}
		n -= l
		if left -= l; left < 0 {
			break
		}
		r := int((hi - code) >> (32 - l))
		if r < 0 || r >= len(h.dict) {
			break
		}
		p := h.done[r]
		if p == nil {
			raw := h.dict[r]
			if raw[0]&0x80 != 0 {
				p = raw[2:]
			} else if !h.busy[r] && h.depth < 20 {
				h.busy[r] = true
				h.depth++
				was := h.spent
				p = h.run(raw[2:])
				h.spent = was
				h.depth--
				h.busy[r] = false
				if p == nil {
					p = []byte{}
				}
			}
			h.done[r] = p
		}
		out = append(out, p...)
		h.spent += len(p) + 1
	}
	return out
}

type mobiHead struct {
	base        int // its first record (KF8 behind KF7 has its own)
	comp        int
	n           int // records of text
	enc         uint32
	version     uint32
	flags       int
	img         uint32
	ncx         uint32
	frag, skel  uint32
	fdst, fdstN uint32
	k8          uint32 // EXTH 121: where the KF8 half begins
	cover       uint32
	title, who  string
	lang        string
	huff, huffN uint32
	drm         bool
	text        bool // plain Palm text, no MOBI header
}

func readMobiHead(db *palmDB, base int) (*mobiHead, error) {
	b := db.rec(base, 256<<10)
	if len(b) < 16 {
		return nil, errBookBad
	}
	h := &mobiHead{base: base, comp: be16(b, 0), n: be16(b, 8), drm: be16(b, 12) != 0, enc: 1252, img: none32, ncx: none32, frag: none32, skel: none32, fdst: none32, k8: none32, cover: none32}
	if len(b) < 20 || string(b[16:20]) != "MOBI" {
		h.text = true
		return h, nil
	}
	l := int(min(be32(b, 20), 1<<16))
	field := func(o int) uint32 {
		if o+4 > 16+l {
			return none32
		}
		return be32(b, o)
	}
	h.enc, h.version, h.img, h.huff, h.huffN = field(28), field(36), field(108), field(112), field(116)
	if l >= 0xe4 {
		h.flags = be16(b, 242)
	}
	h.ncx = field(0xf4)
	if h.version >= 8 {
		h.frag, h.skel, h.fdst, h.fdstN = field(0xf8), field(0xfc), field(0xc0), field(0xc4)
	}
	x := 16 + l
	if be32(b, 128)&0x40 != 0 && x+12 <= len(b) && string(b[x:x+4]) == "EXTH" {
		i := x + 12
		for k := be32(b, x+8); k > 0 && i+8 <= len(b); k-- {
			kind, n := be32(b, i), int(be32(b, i+4))
			if n < 8 || i+n > len(b) || i+n < i {
				break
			}
			v := b[i+8 : i+n]
			switch {
			case kind == 121 && n == 12:
				h.k8 = be32(v, 0)
			case kind == 201 && n == 12:
				h.cover = be32(v, 0)
			case kind == 524 && n < 40:
				h.lang = string(v)
			}
			i += n
		}
	}
	if h.lang == "" {
		h.lang = mobiLang[be32(b, 92)&0xff]
	}
	return h, nil
}

// the languages of the old header's number (the ones KindleOS has words for, and their neighbours)
var mobiLang = map[uint32]string{4: "zh", 5: "cs", 6: "da", 7: "de", 8: "el", 9: "en", 10: "es", 11: "fi", 12: "fr", 14: "hu", 16: "it", 17: "ja", 18: "ko", 19: "nl", 20: "no", 21: "pl", 22: "pt", 24: "ro", 25: "ru", 29: "sv", 31: "tr"}

// mobiText is the long text, read by the byte.
type mobiText struct {
	db    *palmDB
	h     *mobiHead
	huff  *huffCdic
	start []uint32 // where each record's text begins, and the end of all

	last  int // the record unpacked last
	bytes []byte
}

func (t *mobiText) unpack(i int) []byte {
	if t.last == i && t.bytes != nil {
		return t.bytes
	}
	b := t.db.rec(t.h.base+1+i, mobiRecMax)
	// what is behind the text of each record: indexes, and a letter cut in two
	for f := t.h.flags >> 1; f != 0; f >>= 1 {
		if f&1 == 0 {
			continue
		}
		n, sh := 0, 0
		for j := len(b) - 1; j >= 0 && sh < 28; j-- {
			n |= int(b[j]&0x7f) << sh
			sh += 7
			if b[j]&0x80 != 0 {
				break
			}
		}
		if n > len(b) {
			n = len(b)
		}
		b = b[:len(b)-n]
	}
	if t.h.flags&1 != 0 && len(b) > 0 {
		b = b[:max(0, len(b)-int(b[len(b)-1]&3)-1)]
	}
	switch t.h.comp {
	case 2:
		b = palmDoc(b)
	case 17480:
		b = t.huff.unpack(b)
	}
	t.last, t.bytes = i, b
	return b
}

func openMobiText(db *palmDB, h *mobiHead) (*mobiText, error) {
	t := &mobiText{db: db, h: h, last: -1}
	switch h.comp {
	case 1, 2:
	case 17480:
		var err error
		if t.huff, err = newHuff(db, h.base+int(min(h.huff, 1<<17)), int(min(h.huffN, 1<<17))); err != nil {
			return nil, err
		}
	default:
		return nil, errBookBad
	}
	return t, nil
}

// scan unpacks the text once, record by record, and notes where each begins.
// see gets it in stretches that overlap by 300 bytes, with where each begins.
func (t *mobiText) scan(see func(b []byte, at int)) error {
	at := uint32(0)
	var win []byte
	from := 0
	for i := 0; i < t.h.n; i++ {
		t.start = append(t.start, at)
		b := t.unpack(i)
		if at += uint32(len(b)); at > mobiTextMax {
			return errBookBad
		}
		win = append(win, b...)
		if len(win) >= 64<<10 || i == t.h.n-1 {
			see(win, from)
			keep := min(300, len(win))
			from += len(win) - keep
			win = append(win[:0:0], win[len(win)-keep:]...)
		}
	}
	t.start = append(t.start, at)
	if at == 0 {
		return errBookBad
	}
	return nil
}

func (t *mobiText) len() int { return int(t.start[len(t.start)-1]) }

// get is the text from..to.
func (t *mobiText) get(from, to int) []byte {
	from, to = max(0, from), min(to, t.len())
	if from >= to {
		return nil
	}
	out := make([]byte, 0, to-from)
	i := sort.Search(len(t.start), func(i int) bool { return int(t.start[i]) > from }) - 1
	for ; i < len(t.start)-1 && int(t.start[i]) < to; i++ {
		b := t.unpack(i)
		a, z := max(0, from-int(t.start[i])), min(len(b), to-int(t.start[i]))
		if a < z {
			out = append(out, b[a:z]...)
		}
	}
	return out
}

// ---------------------------------------------------------------- indexes

type mobiEntry struct {
	text string
	tags map[int][]int
}

func fwdInt(b []byte, i int) (v, n int) {
	for n < 5 && i+n < len(b) {
		c := b[i+n]
		n++
		v = v<<7 | int(c&0x7f)
		if c&0x80 != 0 {
			break
		}
	}
	return v, max(n, 1)
}

// index reads an INDX record and those behind it: its entries, and the texts
// they point to.
func (db *palmDB) index(at int) (out []mobiEntry, texts map[int]string) {
	head := db.rec(at, 1<<20)
	if !bytes.HasPrefix(head, []byte("INDX")) {
		return nil, nil
	}
	texts = map[int]string{}
	count, nText := int(min(be32(head, 24), 1<<14)), int(min(be32(head, 52), 64))
	for j := 0; j < nText; j++ {
		b := db.rec(at+count+1+j, 1<<20)
		for i := 0; i < len(b) && b[i] != 0; {
			n, w := fwdInt(b, i)
			if n > len(b)-i-w {
				break
			}
			texts[j<<16+i] = string(b[i+w : i+w+n])
			i += w + n
		}
	}
	type tag struct {
		id, vals int
		mask     byte
		end      bool
	}
	var tags []tag
	x := int(min(be32(head, 4), 1<<20))
	if x+12 > len(head) || string(head[x:x+4]) != "TAGX" {
		return nil, texts
	}
	first, control := int(min(be32(head, x+4), 1<<16)), int(min(be32(head, x+8), 64))
	for i := x + 12; i+4 <= min(len(head), x+first); i += 4 {
		tags = append(tags, tag{int(head[i]), int(head[i+1]), head[i+2], head[i+3] == 1})
	}
	for r := at + 1; r <= at+count; r++ {
		b := db.rec(r, 1<<20)
		if !bytes.HasPrefix(b, []byte("INDX")) {
			break
		}
		idxt, n := int(min(be32(b, 20), 1<<20)), int(min(be32(b, 24), 1<<16))
		for j := 0; j < n && len(out) < 200000; j++ {
			s, e := be16(b, idxt+4+2*j), idxt
			if j+1 < n {
				e = be16(b, idxt+6+2*j)
			}
			if s >= e || e > len(b) {
				continue
			}
			ent := b[s:e]
			l := int(ent[0])
			if 1+l+control > len(ent) {
				continue
			}
			en := mobiEntry{text: string(ent[1 : 1+l]), tags: map[int][]int{}}
			ctl, p := ent[1+l:1+l+control], 1+l+control
			type want struct{ id, vals, count, bytes int }
			var wants []want
			ci := 0
			for _, t := range tags {
				if t.end {
					ci++
					continue
				}
				if ci >= len(ctl) || t.mask == 0 {
					break
				}
				v := ctl[ci] & t.mask
				switch {
				case v == 0:
				case v == t.mask && bits.OnesCount8(t.mask) > 1:
					n, w := fwdInt(ent, p)
					p += w
					wants = append(wants, want{t.id, t.vals, 0, n})
				default:
					wants = append(wants, want{t.id, t.vals, int(v) >> bits.TrailingZeros8(t.mask), 0})
				}
			}
			for _, w := range wants {
				var l []int
				if w.bytes > 0 {
					for end := p + w.bytes; p < min(end, len(ent)); {
						v, n := fwdInt(ent, p)
						l = append(l, v)
						p += n
					}
				} else {
					for k := 0; k < w.count*w.vals && p < len(ent); k++ {
						v, n := fwdInt(ent, p)
						l = append(l, v)
						p += n
					}
				}
				en.tags[w.id] = l
			}
			out = append(out, en)
		}
	}
	return out, texts
}

func (e *mobiEntry) val(tag, i int) (int, bool) {
	l := e.tags[tag]
	if i >= len(l) {
		return 0, false
	}
	return l[i], true
}

// ---------------------------------------------------------------- the box

// mobiPiece is one text file of the book: from..to of the long text. In KF8
// it is a skeleton and the pieces that go into it.
type mobiPiece struct {
	from, to int
	skel     int // the skeleton's length; 0: as it is
	frags    []mobiFrag
	marks    []int // the places in it that links lead to
}

type mobiFrag struct{ at, n int } // where in the file it goes (of the finished file), and how long it is

type mobiBox struct {
	db     *palmDB
	t      *mobiText
	latin  bool
	k8     bool
	list   []string
	pieces []mobiPiece
	img    int // the record of picture 1
	imgs   int
	flows  [][2]int
	frags  []int // KF8: where each piece begins in the long text, finished
	cover  int   // the picture that is the cover, from 1
}

func (z *mobiBox) List() []string { return z.list }

func (z *mobiBox) num(name, dir string) int {
	s, ok := strings.CutPrefix(name, dir)
	if !ok {
		return -1
	}
	n, err := strconv.Atoi(strings.TrimSuffix(s, ".html"))
	if err != nil || n < 0 {
		return -1
	}
	return n
}

func (z *mobiBox) Size(name string) int64 {
	if name == "cover.html" && z.cover > 0 {
		return 100
	}
	if n := z.num(name, "text/"); n >= 0 && n < len(z.pieces) && strings.HasSuffix(name, ".html") {
		return int64(z.pieces[n].to - z.pieces[n].from)
	}
	if n := z.num(name, "img/"); n > 0 && n <= z.imgs {
		if s := z.db.size(z.img + n - 1); s > 0 {
			return int64(s)
		}
	}
	return -1
}

func (z *mobiBox) Open(name string) (io.ReadCloser, error) {
	if z.Size(name) < 0 {
		return nil, os.ErrNotExist
	}
	if name == "cover.html" {
		return io.NopCloser(strings.NewReader(fmt.Sprintf(`<p align="center"><img src="/img/%d"></p>`, z.cover))), nil
	}
	if n := z.num(name, "img/"); n > 0 {
		r := z.img + n - 1
		return io.NopCloser(io.NewSectionReader(z.db.f, int64(z.db.recs[r]), int64(z.db.size(r)))), nil
	}
	p := &z.pieces[z.num(name, "text/")]
	if p.to-p.from > bookTextMax {
		return nil, errBookBad
	}
	b := z.t.get(p.from, p.to)
	if z.k8 {
		b = z.rewrite8(p.build(b), p)
	} else {
		b = z.rewrite7(b, p)
	}
	return io.NopCloser(bytes.NewReader(b)), nil
}

// build puts the pieces into the skeleton.
func (p *mobiPiece) build(raw []byte) []byte {
	if p.skel == 0 || p.skel > len(raw) {
		return raw
	}
	out := append(make([]byte, 0, len(raw)), raw[:p.skel]...)
	from := p.skel
	for _, f := range p.frags {
		if from+f.n > len(raw) {
			break
		}
		at := min(max(0, f.at), len(out))
		out = append(out, raw[from:from+f.n]...)
		// (moved into its place, without a second copy of the file)
		tail := append([]byte(nil), out[len(out)-f.n:]...)
		copy(out[at+f.n:], out[at:len(out)-f.n])
		copy(out[at:], tail)
		from += f.n
	}
	return out
}

// marked writes an empty anchor at each place a link leads to. In the middle
// of a tag it goes before the tag.
func (p *mobiPiece) marked(b []byte) []byte {
	if len(p.marks) == 0 {
		return b
	}
	out := make([]byte, 0, len(b)+len(p.marks)*24)
	last := 0
	for _, m := range p.marks {
		at := min(max(m, 0), len(b))
		if i := bytes.LastIndexByte(b[last:at], '<'); i >= 0 && bytes.IndexByte(b[last+i:at], '>') < 0 {
			at = last + i
		}
		out = append(out, b[last:at]...)
		out = append(out, fmt.Sprintf(`<a id="at%d"></a>`, m)...)
		last = at
	}
	return append(out, b[last:]...)
}

var (
	mobiPos    = regexp.MustCompile(`(?i)filepos=["']?(\d{1,10})["']?`)
	mobiBreak  = regexp.MustCompile(`(?i)</?mbp:[^>]*>`)
	mobiPage   = regexp.MustCompile(`(?i)<mbp:pagebreak[^>]*>`)
	mobiRec    = regexp.MustCompile(`(?i)\b(?:hi|lo)?recindex=["']?0*(\d{1,6})["']?`)
	mobiFlat   = regexp.MustCompile(`(?i)(<p\b[^>]*?)\swidth=["']?0(?:pt|em|px)?["']?`)
	mobiBlock  = regexp.MustCompile(`(?i)<(?:p|div|h[1-6]|table|ul|ol|blockquote)\b`)
	mobiGuide  = regexp.MustCompile(`(?i)<reference\b[^>]*>`)
	kindlePos  = regexp.MustCompile(`kindle:pos:fid:([0-9A-Va-v]{4}):off:([0-9A-Va-v]{10})`)
	kindleImg  = regexp.MustCompile(`kindle:embed:([0-9A-Va-v]{4})(?:\?mime=[a-zA-Z0-9/+\-]*)?`)
	kindleFlow = regexp.MustCompile(`kindle:flow:([0-9A-Va-v]{4})(?:\?mime=[a-zA-Z0-9/+\-]*)?`)
)

func (z *mobiBox) utf8(b []byte) []byte {
	if !z.latin {
		return b
	}
	if u, err := charmap.Windows1252.NewDecoder().Bytes(b); err == nil {
		return u
	}
	return b
}

// where is the piece the place at of the long text is in.
func (z *mobiBox) where(at int) int {
	i := sort.Search(len(z.pieces), func(i int) bool { return z.pieces[i].from > at }) - 1
	if i < 0 || at > z.pieces[i].to {
		return -1
	}
	return i
}

// link is the address of a place in the long text, "" when there is none.
func (z *mobiBox) link(at int) string {
	i := z.where(at)
	if i < 0 {
		return ""
	}
	return fmt.Sprintf("/text/%d.html#at%d", i, at-z.pieces[i].from)
}

func (z *mobiBox) rewrite7(b []byte, p *mobiPiece) []byte {
	b = z.utf8(p.marked(b)) // (the marks are counted in the text as it is stored)
	b = mobiBreak.ReplaceAll(b, nil)
	b = mobiPos.ReplaceAllFunc(b, func(m []byte) []byte {
		n, _ := strconv.Atoi(string(mobiPos.FindSubmatch(m)[1]))
		return []byte(`href="` + z.link(n) + `"`)
	})
	b = mobiRec.ReplaceAll(b, []byte(`src="/img/$1"`))
	return mobiFlat.ReplaceAll(b, []byte(`$1 style="text-indent:0"`))
}

func base32(s []byte) int {
	n, err := strconv.ParseInt(string(s), 32, 64)
	if err != nil {
		return -1
	}
	return int(min(n, 1<<31-1))
}

func (z *mobiBox) target(fid, off []byte) int {
	f, o := base32(fid), base32(off)
	if f < 0 || f >= len(z.frags) || o < 0 {
		return -1
	}
	return z.frags[f] + o
}

func (z *mobiBox) rewrite8(b []byte, p *mobiPiece) []byte {
	b = z.utf8(p.marked(b))
	b = kindlePos.ReplaceAllFunc(b, func(m []byte) []byte {
		s := kindlePos.FindSubmatch(m)
		return []byte(z.link(z.target(s[1], s[2])))
	})
	img := func(b []byte) []byte {
		return kindleImg.ReplaceAllFunc(b, func(m []byte) []byte {
			return []byte("/img/" + strconv.Itoa(base32(kindleImg.FindSubmatch(m)[1])))
		})
	}
	b = kindleFlow.ReplaceAllFunc(b, func(m []byte) []byte {
		// a drawing (SVG) around a picture, as covers are made: the picture
		if n := base32(kindleFlow.FindSubmatch(m)[1]); n > 0 && n < len(z.flows) && bytes.Contains(m, []byte("svg")) {
			if s := kindleImg.Find(z.t.get(z.flows[n][0], min(z.flows[n][1], z.flows[n][0]+64<<10))); s != nil {
				return img(s)
			}
		}
		return nil
	})
	return img(b)
}

// ---------------------------------------------------------------- opening

func openMobi(f *bookFile) (*book, bookBox, error) {
	db, err := openPalm(f)
	if err != nil {
		return nil, nil, err
	}
	h, err := readMobiHead(db, 0)
	if err != nil {
		return nil, nil, err
	}
	if h.drm {
		return nil, nil, errBookLocked
	}
	img := h.img
	bound := len(db.recs) - 1
	if h.k8 != none32 && h.k8 > 0 && int(h.k8) < bound && string(db.rec(int(h.k8)-1, 8)) == "BOUNDARY" {
		if h8, err := readMobiHead(db, int(h.k8)); err == nil && !h8.drm && h8.version >= 8 {
			if b, z, err := openKF8(db, h8, img, h.cover); err == nil {
				return b, z, nil
			}
		}
	}
	if h.version >= 8 && !h.text {
		return openKF8(db, h, img, h.cover)
	}
	return openKF7(db, h)
}

func (z *mobiBox) pictures(img uint32, cover uint32) {
	if img != none32 && int(img) < len(z.db.recs)-1 {
		z.img, z.imgs = int(img), len(z.db.recs)-1-int(img)
	}
	if cover != none32 && int(cover) < z.imgs {
		z.cover = int(cover) + 1
	}
}

// finish lists the pieces and sets up the book.
func (z *mobiBox) finish(bk *book, toc []bookTOC) (*book, bookBox, error) {
	bk.Title, bk.Author, _ = mobiMeta(z.db.f)
	bk.Lang = z.t.h.lang
	names := make([]string, 0, len(z.pieces)+1)
	if z.cover > 0 {
		names = append(names, "cover.html")
	}
	for i := range z.pieces {
		z.list = append(z.list, fmt.Sprintf("text/%d.html", i))
	}
	names = append(names, z.list...)
	z.list = names
	if err := bk.lay(z, names); err != nil {
		return nil, nil, err
	}
	bk.TOC = toc
	bk.place("")
	return bk, z, nil
}

func sortedMarks(l []int) []int {
	sort.Ints(l)
	out := l[:0]
	for i, m := range l {
		if i == 0 || m != l[i-1] {
			out = append(out, m)
		}
	}
	return out
}

// mark notes the places links lead to, each in its piece.
func (z *mobiBox) mark(places []int) {
	for _, at := range places {
		if i := z.where(at); i >= 0 && len(z.pieces[i].marks) < 50000 {
			z.pieces[i].marks = append(z.pieces[i].marks, at-z.pieces[i].from)
		}
	}
	for i := range z.pieces {
		z.pieces[i].marks = sortedMarks(z.pieces[i].marks)
	}
}

// ncxOf is the list of chapters in the book's index: where turns an entry
// into a place in the long text.
func (z *mobiBox) ncxOf(at uint32, where func(*mobiEntry) int) (toc []bookTOC, places []int) {
	if at == none32 {
		return nil, nil
	}
	l, texts := z.db.index(z.t.h.base + int(min(at, 1<<17)))
	type line struct {
		bookTOC
		at int
	}
	var out []line
	for i := range l {
		e := &l[i]
		o, ok := e.val(3, 0)
		if !ok {
			continue
		}
		name := strings.Join(strings.Fields(html.UnescapeString(string(z.utf8([]byte(texts[o]))))), " ")
		p := where(e)
		if name == "" || p < 0 {
			continue
		}
		level, _ := e.val(4, 0)
		out = append(out, line{bookTOC{Title: name, Level: min(level, 5)}, p})
	}
	sort.SliceStable(out, func(i, j int) bool { return out[i].at < out[j].at }) // (they come level by level)
	for _, x := range out {
		places = append(places, x.at)
		x.href = strconv.Itoa(x.at) // (made an address once the text is cut)
		toc = append(toc, x.bookTOC)
	}
	return toc, places
}

func (z *mobiBox) addresses(toc []bookTOC) {
	for i := range toc {
		if n, err := strconv.Atoi(toc[i].href); err == nil {
			toc[i].href = z.link(n)
		}
	}
}

func openKF7(db *palmDB, h *mobiHead) (*book, bookBox, error) {
	t, err := openMobiText(db, h)
	if err != nil {
		return nil, nil, err
	}
	z := &mobiBox{db: db, t: t, latin: h.enc != 65001}
	z.pictures(h.img, h.cover)
	var breaks, places, blocks []int
	if err = t.scan(func(b []byte, at int) {
		for _, m := range mobiPage.FindAllIndex(b, -1) {
			breaks = append(breaks, at+m[1])
		}
		for _, m := range mobiPos.FindAllSubmatch(b, -1) {
			if n, _ := strconv.Atoi(string(m[1])); len(places) < 200000 {
				places = append(places, n)
			}
		}
		if m := mobiBlock.FindIndex(b); m != nil {
			blocks = append(blocks, at+m[0]) // a place to cut, every 64 KB
		}
	}); err != nil {
		return nil, nil, err
	}
	if h.text { // no HTML: one block of plain text
		return openPalmText(z)
	}
	breaks = sortedMarks(append(breaks, 0, t.len()))
	bi := 0
	for i := 0; i+1 < len(breaks); i++ {
		from, to := breaks[i], breaks[i+1]
		for to-from > 2*mobiCut {
			for bi < len(blocks) && blocks[bi] < from+mobiCut {
				bi++
			}
			if bi == len(blocks) || blocks[bi] >= to {
				break
			}
			z.pieces = append(z.pieces, mobiPiece{from: from, to: blocks[bi]})
			from = blocks[bi]
		}
		if to-from > 60 || len(bytes.TrimSpace(mobiBreak.ReplaceAll(t.get(from, to), nil))) > 0 {
			z.pieces = append(z.pieces, mobiPiece{from: from, to: to})
		}
		if len(z.pieces) > bookEntries {
			return nil, nil, errBookBad
		}
	}
	toc, more := z.ncxOf(h.ncx, func(e *mobiEntry) int {
		if v, ok := e.val(1, 0); ok {
			return v
		}
		return -1
	})
	if len(toc) == 0 {
		toc = z.contentsPage()
	}
	z.mark(append(places, more...))
	z.addresses(toc)
	return z.finish(newBook(), toc)
}

// contentsPage reads the book's own page of contents, when the guide at its
// top says where that is.
func (z *mobiBox) contentsPage() (toc []bookTOC) {
	at := -1
	for _, m := range mobiGuide.FindAll(z.t.get(0, 32<<10), -1) {
		if bytes.Contains(bytes.ToLower(m), []byte(`type="toc"`)) {
			if p := mobiPos.FindSubmatch(m); p != nil {
				at, _ = strconv.Atoi(string(p[1]))
			}
		}
	}
	if at < 0 {
		return nil
	}
	b := z.t.get(at, at+256<<10)
	if m := mobiPage.FindIndex(b); m != nil && m[0] > 100 {
		b = b[:m[0]]
	}
	b = mobiPos.ReplaceAll(z.utf8(b), []byte(`href="$1"`))
	doc, err := html.Parse(bytes.NewReader(b))
	if err != nil {
		return nil
	}
	for _, a := range find(doc, atom.A) {
		if t := textOf(a); t != "" && attr(a, "href") != "" {
			n, err := strconv.Atoi(attr(a, "href"))
			if err == nil {
				toc = append(toc, bookTOC{Title: t, href: strconv.Itoa(n)})
			}
		}
	}
	return toc
}

// openPalmText: a Palm text without any HTML in it.
func openPalmText(z *mobiBox) (*book, bookBox, error) {
	if z.t.len() > bookTextMax {
		return nil, nil, errBookBad
	}
	b := z.utf8(z.t.get(0, z.t.len()))
	if bytes.Contains(bytes.ToLower(b[:min(len(b), 2000)]), []byte("<html")) {
		z.pieces = []mobiPiece{{from: 0, to: z.t.len()}}
		return z.finish(newBook(), nil)
	}
	return nil, nil, errBookNew
}

func openKF8(db *palmDB, h *mobiHead, img, cover uint32) (*book, bookBox, error) {
	t, err := openMobiText(db, h)
	if err != nil {
		return nil, nil, err
	}
	z := &mobiBox{db: db, t: t, latin: h.enc == 1252, k8: true}
	if img == none32 {
		img = h.img
	}
	z.pictures(img, cover)
	z.cover = 0 // (its own first page has it)
	type jump struct{ fid, off []byte }
	var jumps []jump
	if err = t.scan(func(b []byte, _ int) {
		for _, m := range kindlePos.FindAllSubmatch(b, -1) {
			if len(jumps) < 200000 {
				jumps = append(jumps, jump{append([]byte(nil), m[1]...), append([]byte(nil), m[2]...)})
			}
		}
	}); err != nil {
		return nil, nil, err
	}
	// the flows: the text, and behind it the styles and the drawings
	z.flows = [][2]int{{0, t.len()}}
	if b := db.rec(h.base+int(min(h.fdst, 1<<17)), 1<<20); h.fdst != none32 && h.fdstN > 1 && bytes.HasPrefix(b, []byte("FDST")) {
		z.flows = nil
		for i := 0; i < int(min(be32(b, 8), 5000)) && 12+8*i+8 <= len(b); i++ {
			a, e := int(be32(b, 12+8*i)), int(be32(b, 16+8*i))
			if a > e || e > t.len() {
				return nil, nil, errBookBad
			}
			z.flows = append(z.flows, [2]int{a, e})
		}
		if len(z.flows) == 0 {
			return nil, nil, errBookBad
		}
	}
	bk := newBook()
	for _, f := range z.flows[1:] {
		if f[1]-f[0] <= 512<<10 {
			if b := bytes.TrimSpace(t.get(f[0], f[1])); len(b) > 0 && b[0] != '<' {
				bk.css.add(string(b))
			}
		}
	}
	var skels, frags []mobiEntry
	if h.skel != none32 {
		skels, _ = db.index(h.base + int(min(h.skel, 1<<17)))
	}
	if h.frag != none32 {
		frags, _ = db.index(h.base + int(min(h.frag, 1<<17)))
	}
	fi, end := 0, z.flows[0][1]
	for i := range skels {
		n, _ := skels[i].val(1, 0)
		at, ok := skels[i].val(6, 0)
		l, _ := skels[i].val(6, 1)
		if !ok || at+l > end || l <= 0 || len(z.pieces) > bookEntries {
			break
		}
		p := mobiPiece{from: at, to: at + l, skel: l}
		for ; n > 0 && fi < len(frags); n-- {
			e := &frags[fi]
			fi++
			ins, err := strconv.Atoi(strings.TrimLeft(e.text, "\x00 "))
			fl, _ := e.val(6, 1)
			if err != nil || p.to+fl > end {
				z.frags = append(z.frags, at)
				continue
			}
			z.frags = append(z.frags, ins)
			p.frags = append(p.frags, mobiFrag{ins - at, fl})
			p.to += fl
		}
		z.pieces = append(z.pieces, p)
	}
	if len(z.pieces) == 0 { // no list of its files: in one
		z.pieces = []mobiPiece{{from: 0, to: end}}
	}
	toc, places := z.ncxOf(h.ncx, func(e *mobiEntry) int {
		if f, ok := e.val(6, 0); ok && f < len(z.frags) {
			o, _ := e.val(6, 1)
			return z.frags[f] + o
		}
		if v, ok := e.val(1, 0); ok {
			return v
		}
		return -1
	})
	for _, j := range jumps {
		if at := z.target(j.fid, j.off); at >= 0 {
			places = append(places, at)
		}
	}
	z.mark(places)
	z.addresses(toc)
	return z.finish(bk, toc)
}
