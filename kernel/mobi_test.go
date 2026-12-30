package main

import (
	"bytes"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"net/url"
	"strings"
	"testing"

	"github.com/AndryTheBeast/KindleOS/kernel/bookread"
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
		word(h[o:], bookread.None32)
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

func TestMobiOverHTTP(t *testing.T) {
	b, _ := kf7(2, true, 5, 65001)
	_, get := bookKernel(t, map[string][]byte{"lamp.azw": b, "bought.azw3": palm(mobiMade{version: 8, enc: 65001, comp: 1, text: "x", drm: true, fullName: "Bought"}.records())})
	code, s := get("/api/book?path=documents/lamp.azw")
	var bk bookread.Book
	if code != 200 || json.Unmarshal([]byte(s), &bk) != nil || bk.Kind != bookread.KindMOBI || len(bk.TOC) != 5 {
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
