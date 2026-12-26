package main

import (
	"bytes"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"math/rand"
	"net/url"
	"strings"
	"testing"
	"time"
)

// A MOBI made here, as a shop's tools make them: its text packed in records,
// its indexes in TAGX tables.

func palm(recs [][]byte) []byte {
	head := make([]byte, 78+8*len(recs)+2)
	copy(head, "a_book")
	copy(head[60:], "BOOKMOBI")
	binary.BigEndian.PutUint16(head[76:], uint16(len(recs)))
	at := len(head)
	for i, r := range recs {
		binary.BigEndian.PutUint32(head[78+8*i:], uint32(at))
		at += len(r)
	}
	return append(head, bytes.Join(recs, nil)...)
}

// packPalm: PalmDOC with a repeat where it finds one, or a letter after a space.
func packPalm(in []byte) (out []byte) {
	for i := 0; i < len(in); {
		best, back := 0, 0
		for d := 1; d < 2047 && d <= i; d++ {
			n := 0
			for n < 10 && i+n < len(in) && in[i+n-d] == in[i+n] {
				n++
			}
			if n > best {
				best, back = n, d
			}
		}
		switch {
		case best >= 3:
			v := back<<3 | (best - 3) | 0x8000
			out = append(out, byte(v>>8), byte(v))
			i += best
		case in[i] == ' ' && i+1 < len(in) && in[i+1] >= 0x40 && in[i+1] < 0x80:
			out = append(out, in[i+1]|0x80)
			i += 2
		case in[i] >= 0x80 || in[i] > 0 && in[i] <= 8:
			out = append(out, 1, in[i])
			i++
		default:
			out = append(out, in[i])
			i++
		}
	}
	return out
}

type ix struct {
	name string
	ctl  []byte
	vals []int
}

func vwi(v int) []byte {
	b := []byte{byte(v&0x7f) | 0x80}
	for v >>= 7; v > 0; v >>= 7 {
		b = append([]byte{byte(v & 0x7f)}, b...)
	}
	return b
}

func indx(tags [][4]byte, ents []ix, texts []string) (recs [][]byte, offs []int) {
	word := binary.BigEndian.PutUint32
	head := make([]byte, 192)
	copy(head, "INDX")
	word(head[4:], 192)
	word(head[24:], 1)
	word(head[52:], 1)
	tagx := make([]byte, 12)
	copy(tagx, "TAGX")
	word(tagx[4:], uint32(12+4*len(tags)))
	word(tagx[8:], 1)
	for _, t := range tags {
		tagx = append(tagx, t[:]...)
	}
	body := make([]byte, 192)
	copy(body, "INDX")
	word(body[4:], 192)
	idxt := []byte("IDXT")
	for _, e := range ents {
		idxt = binary.BigEndian.AppendUint16(idxt, uint16(len(body)))
		body = append(append(append(body, byte(len(e.name))), e.name...), e.ctl...)
		for _, v := range e.vals {
			body = append(body, vwi(v)...)
		}
	}
	for len(body)%4 != 0 {
		body = append(body, 0)
	}
	word(body[20:], uint32(len(body)))
	word(body[24:], uint32(len(ents)))
	var cncx []byte
	for _, t := range texts {
		offs = append(offs, len(cncx))
		cncx = append(append(cncx, vwi(len(t))...), t...)
	}
	return [][]byte{append(head, tagx...), append(body, idxt...), append(cncx, 0)}, offs
}

type mobiMade struct {
	version  uint32
	enc      uint32
	comp     int // 1, 2 or 17480
	trail    bool
	text     string
	pics     []string
	ncx      func(at uint32) [][]byte
	skel     [][]byte
	frag     [][]byte
	fdst     [][2]int
	drm      bool
	exth     map[uint32]string
	k8       []byte // unused here
	fullName string
}

func (m mobiMade) records() [][]byte {
	word := binary.BigEndian.PutUint32
	h := make([]byte, 16+264)
	binary.BigEndian.PutUint16(h, uint16(m.comp))
	word(h[4:], uint32(len(m.text)))
	if m.drm {
		h[13] = 2
	}
	copy(h[16:], "MOBI")
	word(h[20:], 264)
	word(h[28:], m.enc)
	word(h[36:], m.version)
	word(h[92:], 9)
	for _, o := range []int{108, 0xc0, 0xf4, 0xf8, 0xfc} {
		word(h[o:], none32)
	}
	if m.trail {
		h[243] = 3 // one block of indexes behind each record, and a letter cut in two
	}
	recs := [][]byte{h}
	add := func(o int, r ...[]byte) {
		word(h[o:], uint32(len(recs)))
		recs = append(recs, r...)
	}
	n := 0
	for i := 0; i < len(m.text); i += 4096 {
		b := []byte(m.text[i:min(len(m.text), i+4096)])
		switch m.comp {
		case 2:
			b = packPalm(b)
		case 17480: // one code of 8 bits for each byte, 255 minus it
			c := make([]byte, len(b))
			for j := range b {
				c[j] = b[j]
			}
			b = c
		}
		if m.trail {
			b = append(append(b, 0), 'x', 'y', 0x83) // three bytes with their own length, one of a letter
		}
		recs = append(recs, b)
		n++
	}
	binary.BigEndian.PutUint16(h[8:], uint16(n))
	binary.BigEndian.PutUint16(h[10:], 4096)
	if m.comp == 17480 {
		huff := make([]byte, 24+1024+256)
		copy(huff, "HUFF\x00\x00\x00\x18")
		word(huff[8:], 24)
		word(huff[12:], 24+1024)
		for i := 0; i < 256; i++ {
			word(huff[24+4*i:], 255<<8|0x80|8)
		}
		cdic := []byte("CDIC\x00\x00\x00\x10\x00\x00\x01\x00\x00\x00\x00\x08")
		var off, body []byte
		for i := 0; i < 256; i++ {
			off = binary.BigEndian.AppendUint16(off, uint16(512+len(body)))
			if i == 255-'e' { // a phrase packed again: code 1 is the letter
				body = append(body, 0, 1, 1)
				continue
			}
			c := byte(255 - i)
			if c == 1 {
				c = 'e'
			}
			body = append(body, 0x80, 1, c)
		}
		add(112, huff, append(append(cdic, off...), body...))
		word(h[116:], 2)
	}
	if m.ncx != nil {
		add(0xf4, m.ncx(uint32(len(recs)))...)
	}
	if m.skel != nil {
		add(0xf8, m.frag...)
		add(0xfc, m.skel...)
	}
	if m.fdst != nil {
		b := []byte("FDST\x00\x00\x00\x0c")
		b = binary.BigEndian.AppendUint32(b, uint32(len(m.fdst)))
		for _, f := range m.fdst {
			b = binary.BigEndian.AppendUint32(binary.BigEndian.AppendUint32(b, uint32(f[0])), uint32(f[1]))
		}
		add(0xc0, b)
		word(h[0xc4:], uint32(len(m.fdst)))
	}
	if len(m.pics) > 0 {
		var p [][]byte
		for _, x := range m.pics {
			p = append(p, []byte(x))
		}
		add(108, p...)
	}
	word(h[128:], 0x40)
	ex := []byte("EXTH\x00\x00\x00\x00")
	ex = binary.BigEndian.AppendUint32(ex, uint32(len(m.exth)))
	for k, v := range m.exth {
		ex = append(binary.BigEndian.AppendUint32(binary.BigEndian.AppendUint32(ex, k), uint32(8+len(v))), v...)
	}
	recs[0] = append(h, ex...)
	word(recs[0][84:], uint32(len(recs[0])))
	word(recs[0][88:], uint32(len(m.fullName)))
	recs[0] = append(recs[0], m.fullName...)
	return recs
}

func kf7(comp int, trail bool, chapters int, enc uint32) ([]byte, string) {
	head := `<html><head><guide><reference type="toc" title="Contents" filepos=TTTTTTTTTT /></guide></head><body>`
	var sb strings.Builder
	sb.WriteString(head + `<p align="center"><font size="6"><b>The Lamp</b></font></p><img recindex="00001"><mbp:pagebreak/>`)
	var starts []int
	for i := 1; i <= chapters; i++ {
		starts = append(starts, sb.Len())
		fmt.Fprintf(&sb, `<h2>Chapter %d</h2><p width="1em">It was caf%s number %d, <i>late</i>.</p><p width="0">See <a filepos=%010d>the next one</a>.</p>`, i, map[uint32]string{1252: "\xe9", 65001: "é"}[enc], i, i)
		for j := 0; j < 40; j++ {
			fmt.Fprintf(&sb, "<p>Line %d of chapter %d, where the lamp went round and nothing else moved.</p>", j, i)
		}
		sb.WriteString("<mbp:pagebreak/>")
	}
	toc := sb.Len()
	sb.WriteString("<h2>Contents</h2>")
	for i, s := range starts {
		fmt.Fprintf(&sb, `<p><a filepos=%010d>The %d. chapter</a></p>`, s, i+1)
	}
	sb.WriteString("</body></html>")
	t := strings.Replace(sb.String(), "TTTTTTTTTT", fmt.Sprintf("%010d", toc), 1)
	for i := 1; i <= chapters; i++ {
		t = strings.Replace(t, fmt.Sprintf("filepos=%010d>the next", i), fmt.Sprintf("filepos=%010d>the next", starts[i%chapters]), 1)
	}
	m := mobiMade{version: 6, enc: enc, comp: comp, trail: trail, text: t, pics: []string{pagePNG(30, 40)}, fullName: "The Lamp", exth: map[uint32]string{100: "Ada Finch"}}
	return palm(m.records()), t
}

func openMade(t testing.TB, b []byte) (*book, bookBox) {
	t.Helper()
	f, done := madeFile(t, "a.mobi", b)
	t.Cleanup(done)
	bk, z, err := openAny(f, "")
	if err != nil {
		t.Fatal(err)
	}
	return bk, z
}

func partsOf(t testing.TB, bk *book, z bookBox) (out []string) {
	t.Helper()
	for i := range bk.names {
		p, _, err := bk.clean(z, i)
		if err != nil {
			t.Fatalf("%s: %v", bk.names[i], err)
		}
		out = append(out, p...)
	}
	return out
}

func TestMobiKF7(t *testing.T) {
	for _, c := range []struct {
		comp  int
		trail bool
		n     int
		enc   uint32
	}{{1, false, 3, 65001}, {2, false, 30, 65001}, {2, true, 30, 1252}, {17480, true, 12, 65001}, {17480, false, 3, 1252}} {
		b, _ := kf7(c.comp, c.trail, c.n, c.enc)
		bk, z := openMade(t, b)
		want := fmt.Sprint(c)
		if bk.Title != "The Lamp" || bk.Author != "Ada Finch" || bk.Lang != "en" || bk.Kind != kindMOBI {
			t.Errorf("%s: %q by %q in %q (%s)", want, bk.Title, bk.Author, bk.Lang, bk.Kind)
		}
		if len(bk.TOC) != c.n || bk.TOC[1].Title != "The 2. chapter" {
			t.Fatalf("%s: contents %+v", want, bk.TOC)
		}
		l := partsOf(t, bk, z)
		if len(l) != c.n+2 { // the title page, the chapters, the contents
			t.Fatalf("%s: %d parts", want, len(l))
		}
		if e := `<img data-f="img/1" data-w="30" data-h="40"`; !strings.Contains(l[0], e) {
			t.Errorf("%s: no picture in %s", want, l[0])
		}
		for i := 1; i <= c.n; i++ {
			p := l[i]
			for _, e := range []string{fmt.Sprintf(">Chapter %d</h2>", i), fmt.Sprintf("It was café number %d, <i>late</i>.", i), fmt.Sprintf(`<a class="ln" data-p="%d" data-i="at0">the next one</a>`, i%c.n+1), fmt.Sprintf("Line 39 of chapter %d,", i), `<a id="b-at0"></a>`} {
				if !strings.Contains(p, e) {
					t.Fatalf("%s: part %d has no %s:\n%.900s", want, i, e, p)
				}
			}
			if bk.TOC[i-1].Part != i || bk.TOC[i-1].ID != "at0" {
				t.Errorf("%s: contents %+v", want, bk.TOC[i-1])
			}
		}
	}
}

// a novel without a page break is cut between paragraphs, and nothing is lost
func TestMobiNoBreaks(t *testing.T) {
	var sb strings.Builder
	sb.WriteString("<html><body>")
	for i := 0; i < 24000; i++ {
		fmt.Fprintf(&sb, "<p>Paragraph %d, which goes on for a little while and then stops.</p>", i)
	}
	sb.WriteString("</body></html>")
	bk, z := openMade(t, palm(mobiMade{version: 6, enc: 65001, comp: 1, text: sb.String(), fullName: "Long"}.records()))
	all := strings.Join(partsOf(t, bk, z), "")
	if n := strings.Count(all, "<p>Paragraph "); n != 24000 {
		t.Errorf("%d paragraphs", n)
	}
	if len(bk.names) < 3 {
		t.Errorf("%d files", len(bk.names))
	}
	for _, n := range bk.names {
		if z.Size(n) > 3*mobiCut {
			t.Errorf("%s is %d long", n, z.Size(n))
		}
	}
}

func kf8(combo bool) []byte {
	// two files; the second has two pieces, put into its skeleton
	sk1, fr1 := `<html><head><link rel="stylesheet" href="kindle:flow:0001?mime=text/css"/></head><body class="b"></body></html>`, `<h1>One</h1><p class="it">First, <a href="kindle:pos:fid:0002:off:000000000D">on to the end</a>.</p><img src="kindle:embed:0001?mime=image/png"/>`
	sk2 := `<html><head></head><body><div></div></body></html>`
	fr2, fr3 := `<h1>Two</h1><p>Second.</p>`, `<p>Third.</p><p id="x">The end.</p><img src="kindle:flow:0002?mime=image/svg+xml"/>`
	css, svg := `.it{font-style:italic}`, `<svg xmlns="http://www.w3.org/2000/svg"><image xlink:href="kindle:embed:0002?mime=image/png"/></svg>`
	a := len(sk1) + len(fr1)
	flow0 := sk1 + fr1 + sk2 + fr2 + fr3
	ins1 := strings.Index(sk1, "</body>")
	ins2 := a + strings.Index(sk2, "</div>")
	m := mobiMade{version: 8, enc: 65001, comp: 2, text: flow0 + css + svg, fullName: "The Eighth", exth: map[uint32]string{100: "Ada Finch", 524: "it"}}
	m.fdst = [][2]int{{0, len(flow0)}, {len(flow0), len(flow0) + len(css)}, {len(flow0) + len(css), len(flow0) + len(css) + len(svg)}}
	m.skel, _ = indx([][4]byte{{1, 1, 3, 0}, {6, 2, 12, 0}, {0, 0, 0, 1}}, []ix{
		{"SKEL0000000000", []byte{0x0a}, []int{1, 1, 0, len(sk1), 0, len(sk1)}},
		{"SKEL0000000001", []byte{0x0a}, []int{2, 2, a, len(sk2), a, len(sk2)}},
	}, nil)
	ft := [][4]byte{{2, 1, 1, 0}, {3, 1, 2, 0}, {4, 1, 4, 0}, {6, 2, 8, 0}, {0, 0, 0, 1}}
	m.frag, _ = indx(ft, []ix{
		{fmt.Sprintf("%010d", ins1), []byte{0x0f}, []int{0, 0, 0, 0, len(fr1)}},
		{fmt.Sprintf("%010d", ins2), []byte{0x0f}, []int{0, 1, 1, 0, len(fr2)}},
		{fmt.Sprintf("%010d", ins2+len(fr2)), []byte{0x0f}, []int{0, 1, 2, len(fr2), len(fr3)}},
	}, []string{"P-//*[@aid='0']"})
	m.ncx = func(uint32) [][]byte {
		tags := [][4]byte{{1, 1, 1, 0}, {2, 1, 2, 0}, {3, 1, 4, 0}, {4, 1, 8, 0}, {6, 2, 16, 0}, {0, 0, 0, 1}}
		_, o := indx(tags, nil, []string{"One &amp; only", "The end"})
		r, _ := indx(tags, []ix{{"000", []byte{0x1f}, []int{ins1, 10, o[0], 0, 0, 0}}, {"001", []byte{0x1f}, []int{ins2, 10, o[1], 1, 2, 13}}}, []string{"One &amp; only", "The end"})
		return r
	}
	if !combo {
		m.pics = []string{pagePNG(30, 40), pagePNG(50, 60)}
		return palm(m.records())
	}
	old := mobiMade{version: 6, enc: 65001, comp: 1, text: "<html><body><p>The old half.</p></body></html>", pics: []string{pagePNG(30, 40), pagePNG(50, 60)}, fullName: "The Eighth", exth: map[uint32]string{100: "Ada Finch", 121: "\x00\x00\x00\x00"}}
	r := append(old.records(), []byte("BOUNDARY"))
	i := bytes.Index(r[0], []byte{0, 0, 0, 121, 0, 0, 0, 12})
	binary.BigEndian.PutUint32(r[0][i+8:], uint32(len(r)))
	return palm(append(r, m.records()...))
}

func TestMobiKF8(t *testing.T) {
	for _, combo := range []bool{false, true} {
		bk, z := openMade(t, kf8(combo))
		l := partsOf(t, bk, z)
		if len(l) != 2 {
			t.Fatalf("%v: %d parts: %q", combo, len(l), l)
		}
		for i, want := range [][]string{
			{`One</h1><p><i>First, <a class="ln" data-p="1" data-i="at`, `<img data-f="img/1" data-w="30" data-h="40"`},
			{`Two</h1><p>Second.</p>`, `<p>Third.</p><p><a id="b-at`, `"></a>The end.</p>`, `<img data-f="img/2" data-w="50" data-h="60"`},
		} {
			for _, w := range want {
				if !strings.Contains(l[i], w) {
					t.Errorf("%v: part %d has no %s:\n%s", combo, i, w, l[i])
				}
			}
		}
		if len(bk.TOC) != 2 || bk.TOC[0].Title != "One & only" || bk.TOC[1].Part != 1 || bk.TOC[1].Level != 1 || !strings.Contains(l[1], `b-`+bk.TOC[1].ID+`"`) {
			t.Errorf("%v: contents %+v", combo, bk.TOC)
		}
		if bk.Title != "The Eighth" {
			t.Errorf("%q", bk.Title)
		}
	}
}

func TestMobiLocked(t *testing.T) {
	b := palm(mobiMade{version: 6, enc: 65001, comp: 1, text: "secret", drm: true, fullName: "Bought"}.records())
	f, done := madeFile(t, "a.azw", b)
	defer done()
	if _, _, err := openAny(f, ""); err != errBookLocked {
		t.Errorf("a locked MOBI: %v", err)
	}
	for _, c := range []struct {
		name, head, kind string
		locked           bool
	}{
		{"a.kfx", "\xeaDRMION\xee and more", kindKFX, true}, {"a.kfx", "CONT\x02\x00", kindKFX, false}, {"a.azw", "TPZ0", kindTopaz, true},
		{"a.azw", "%PDF-1.4\n", kindPDF, false}, {"a.mobi", string(b), kindMOBI, true}, {"a.txt", "Hello", kindTXT, false}, {"a.cbz", "PK\x03\x04", kindCBZ, false}, {"a.cbr", "PK\x03\x04", kindCBZ, false},
		{"a.cbz", "Rar!\x1a\x07\x00", kindCBR, false}, {"story.fb2.zip", "PK\x03\x04", kindFBZ, false}, {"a.doc", "x", "", false}, {"a.mobi", "", kindMOBI, false},
	} {
		if k, l := bookLook(strings.NewReader(c.head), int64(len(c.head)), fileExt(c.name)); k != c.kind || l != c.locked {
			t.Errorf("%s %.8q: %q %v", c.name, c.head, k, l)
		}
	}
}

// broken and hostile files: an answer or an error, never a crash, never long
func TestMobiHostile(t *testing.T) {
	seven, _ := kf7(2, true, 6, 65001)
	huff, _ := kf7(17480, true, 3, 65001)
	rnd := rand.New(rand.NewSource(1))
	try := func(what string, b []byte) {
		t0 := time.Now()
		f, done := madeFile(t, "a.mobi", b)
		defer done()
		bk, z, err := openAny(f, "")
		if err == nil {
			for i := range bk.names {
				_, _, _ = bk.clean(z, i)
			}
			for _, n := range z.List() {
				_, _ = readEntry(z, n, bookPicMax)
			}
		}
		if d := time.Since(t0); d > 5*time.Second {
			t.Errorf("%s took %v", what, d)
		}
	}
	for name, whole := range map[string][]byte{"KF7": seven, "HUFF": huff, "KF8": kf8(false), "both": kf8(true)} {
		for i := 0; i < 40; i++ {
			try(name+" cut", whole[:rnd.Intn(len(whole))])
		}
		for i := 0; i < 250; i++ {
			b := append([]byte(nil), whole...)
			for k := 0; k < 1+i%12; k++ {
				at := rnd.Intn(len(b))
				if k%2 == 0 {
					at = rnd.Intn(min(len(b), 2600)) // the headers
				}
				b[at] = []byte{0, 0xff, 0x7f, 0x80, byte(rnd.Intn(256))}[rnd.Intn(5)]
			}
			try(name+" changed", b)
		}
	}
}

func TestMobiOverHTTP(t *testing.T) {
	b, _ := kf7(2, true, 5, 65001)
	_, get := bookKernel(t, map[string][]byte{"lamp.azw": b, "bought.azw3": palm(mobiMade{version: 8, enc: 65001, comp: 1, text: "x", drm: true, fullName: "Bought"}.records())})
	code, s := get("/api/book?path=documents/lamp.azw")
	var bk book
	if code != 200 || json.Unmarshal([]byte(s), &bk) != nil || bk.Kind != kindMOBI || len(bk.TOC) != 5 {
		t.Fatalf("%d %s", code, s)
	}
	if code, s = get("/api/book/image?path=documents/lamp.azw&f=" + url.QueryEscape("img/1")); code != 200 || !strings.HasPrefix(s, "\x89PNG") {
		t.Errorf("picture: %d %.20q", code, s)
	}
	if code, s = get("/api/book/search?path=documents/lamp.azw&q=cafe"); code != 200 || !strings.Contains(s, "number 5") {
		t.Errorf("search: %d %s", code, s)
	}
	if code, s = get("/api/book?path=documents/bought.azw3"); code != 423 || !strings.Contains(s, "locked") {
		t.Errorf("locked: %d %s", code, s)
	}
}
