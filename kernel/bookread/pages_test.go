package bookread

import (
	"bytes"
	"fmt"
	"math/rand"
	"strings"
	"testing"
	"time"
)

// testPDF: n pages with a head, lines and the page's number, contents with a
// line for every tenth page, a link on the second page to the last.
func testPDF(n int, more string) []byte {
	var b bytes.Buffer
	b.WriteString("%PDF-1.4\n")
	at := map[int]int{}
	obj := func(i int, s string) {
		at[i] = b.Len()
		fmt.Fprintf(&b, "%d 0 obj\n%s\nendobj\n", i, s)
	}
	var kids []string
	for i := 0; i < n; i++ {
		s := "BT /F1 9 Tf 90 760 Td (A running head) Tj ET BT /F1 12 Tf 90 700 Td 15 TL "
		for j := 0; j < 30; j++ {
			s += fmt.Sprintf("(Page %d has a line %d with quiet lanterns, wooden boats and a well-) Tj T* (known harbour.) Tj T* ", i+1, j+1)
		}
		s += fmt.Sprintf("ET BT /F1 9 Tf 300 40 Td (%d) Tj ET", i+1)
		link := ""
		if i == 1 {
			link = fmt.Sprintf("/Annots[<</Subtype/Link/Rect[90 700 200 715]/Dest[%d 0 R/Fit]>>]", 10+2*(n-1))
		}
		obj(10+2*i, fmt.Sprintf("<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Resources<</Font<</F1 3 0 R>>>>/Contents %d 0 R%s>>", 11+2*i, link))
		obj(11+2*i, fmt.Sprintf("<</Length %d>>stream\n%s\nendstream", len(s), s))
		kids = append(kids, fmt.Sprintf("%d 0 R", 10+2*i))
	}
	last := 9 + 2*n
	outs := (n + 9) / 10
	for i := 0; i < outs; i++ {
		next := ""
		if i+1 < outs {
			next = fmt.Sprintf("/Next %d 0 R", last+i+2)
		}
		obj(last+1+i, fmt.Sprintf("<</Title(Chapter %d)/Parent 4 0 R%s/Dest[%d 0 R/Fit]>>", i+1, next, 10+20*i))
	}
	obj(1, "<</Type/Catalog/Pages 2 0 R/Outlines 4 0 R/Lang(en)>>")
	obj(2, fmt.Sprintf("<</Type/Pages/Kids[%s]/Count %d>>", strings.Join(kids, " "), n))
	obj(3, "<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>")
	obj(4, fmt.Sprintf("<</First %d 0 R/Count %d>>", last+1, outs))
	size := last + outs + 1
	x := b.Len()
	fmt.Fprintf(&b, "xref\n0 %d\n0000000000 65535 f \n", size)
	for i := 1; i < size; i++ {
		if at[i] > 0 {
			fmt.Fprintf(&b, "%010d 00000 n \n", at[i])
		} else {
			b.WriteString("0000000000 00000 f \n")
		}
	}
	fmt.Fprintf(&b, "trailer<</Size %d/Root 1 0 R%s>>\nstartxref\n%d\n%%%%EOF\n", size, more, x)
	return b.Bytes()
}

func TestPDFBookBroken(t *testing.T) {
	rnd := rand.New(rand.NewSource(7))
	good := testPDF(12, "")
	for i := 0; i < 120; i++ {
		b := append([]byte(nil), good...)
		if i%3 == 0 {
			b = b[:rnd.Intn(len(b))]
		}
		for j := 0; len(b) > 0 && j < i; j++ {
			b[rnd.Intn(len(b))] = byte(rnd.Intn(256))
		}
		f, done := madeFile(t, "x.pdf", b)
		from := time.Now()
		for _, as := range []string{"", "text"} {
			bk, z, err := Open(f, as)
			if err != nil {
				continue
			}
			if pb, ok := z.(PageBox); ok {
				for n := 0; n < min(pb.Pages(), 6); n++ {
					_ = pb.HTML(n)
					if _, err := pb.Draw(n, 300, 0, 0, 300, 400); err != nil {
						t.Log(err)
					}
				}
			} else {
				for n := range bk.names {
					_, _, _ = bk.Clean(z, n)
				}
			}
		}
		done()
		if d := time.Since(from); d > 8*time.Second {
			t.Error(i, "took", d)
		}
	}
}
