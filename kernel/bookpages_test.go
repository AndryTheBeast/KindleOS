package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"github.com/AndryTheBeast/KindleOS/kernel/pdf"
	"image/png"
	"math/rand"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"runtime"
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

func TestPDFBook(t *testing.T) {
	k, get := bookKernel(t, map[string][]byte{"m.pdf": testPDF(25, ""), "shop.pdf": testPDF(2, "/Encrypt<</Filter/Shop/V 1>>"), "bad.pdf": []byte("%PDF-1.4\nnothing"), "empty.pdf": nil})
	q := "?path=documents%2Fm.pdf"
	code, s := get("/api/book" + q)
	var b book
	if _ = json.Unmarshal([]byte(s), &b); code != 200 || b.Pages != 25 || len(b.Parts) != 25 || !b.Text || b.Lang != "en" || b.Title != "m" || len(b.TOC) != 3 || b.TOC[2].Part != 20 {
		t.Fatal(code, s)
	}
	part := func(i int) string {
		h, err := k.Books.part(nil, "documents/m.pdf", "", i)
		if err != nil {
			t.Fatal(err)
		}
		return h
	}
	h := part(1)
	if !strings.Contains(h, `class="ln pl" data-p="24"`) || strings.Count(h, "well-") > 1 || !strings.Contains(h, "\u00ad") {
		t.Error(h[:min(len(h), 900)])
	}
	if s := string(bookPartText(h).show); !strings.Contains(s, "wooden boats and a wellknown harbour.") {
		t.Errorf("its words: %.300q", s)
	}
	// every page is cut to the same, but the cover
	ink := regexp.MustCompile(`data-ink="([^"]+)"`)
	seen := map[string]int{}
	for i := 1; i < 25; i++ {
		seen[ink.FindStringSubmatch(part(i))[1]]++
	}
	if len(seen) > 2 {
		t.Error("cut in many ways:", seen)
	}
	if m := ink.FindStringSubmatch(part(0)); m[1] != "0.0000 0.0000 1.0000 1.0000" {
		t.Error("the cover is cut:", m)
	}
	// the picture: whole, a piece, darker, white on black
	pic := func(u string) (w, h int, sum float64) {
		code, s := get("/api/book/page" + q + u)
		if code != 200 {
			t.Fatal(u, code, s)
		}
		img, err := png.Decode(strings.NewReader(s))
		if err != nil {
			t.Fatal(u, err)
		}
		r := img.Bounds()
		for y := 0; y < r.Dy(); y++ {
			for x := 0; x < r.Dx(); x++ {
				v, _, _, _ := img.At(x, y).RGBA()
				sum += float64(v)
			}
		}
		return r.Dx(), r.Dy(), sum / float64(r.Dx()*r.Dy()) / 0xffff
	}
	const whole = "&n=3&k=600&x=0&y=0&w=600&h=776"
	w, hh, light := pic(whole)
	if w != 600 || hh != 776 || light < 0.6 || light > 0.99 {
		t.Error(w, hh, light)
	}
	if _, _, v := pic(whole + "&dark=1"); v >= light {
		t.Error("darker is lighter:", v, light)
	}
	// the contrast's steps: 2 is the page as it is, 1 lighter, each other one darker than the one before,
	// and Darker comes on top of each
	was := 2.0
	for step := 1; step <= 5; step++ {
		tone := fmt.Sprintf("&tone=%d", step)
		_, _, v := pic(whole + tone)
		if v >= was || step == 1 && v == light || step == 2 && v != light {
			t.Errorf("contrast %d: %.4f, the step before %.4f, the page as it is %.4f", step, v, was, light)
		}
		was = v
		if _, _, d := pic(whole + tone + "&dark=1"); d >= v {
			t.Errorf("contrast %d and Darker: %.4f, without Darker %.4f", step, d, v)
		}
	}
	for step := 1; step <= 5; step++ { // white stays white, and no gray is lighter than a lighter one
		for _, dark := range []bool{false, true} {
			if l := pageCurve(step, dark); l != nil {
				for i := 1; i < 256; i++ {
					if l[i] < l[i-1] || l[255] != 255 || step > 1 && l[0] != 0 || step == 1 && l[0] != 51 {
						t.Fatalf("contrast %d, darker %v: %v", step, dark, l)
					}
				}
			}
		}
	}
	if _, _, v := pic(whole + "&turn=1"); v > 0.4 {
		t.Error("white on black is light:", v)
	}
	if w, h, _ := pic("&n=3&k=2400&x=100&y=300&w=500&h=200"); w != 500 || h != 200 {
		t.Error(w, h)
	}
	// a large page comes in bands: the same dots as drawn whole
	z := k.Books.z.(*pdfBox)
	const big = 3000
	all, _ := z.d.Pages()[3].Draw(big/z.d.Pages()[3].W, 0, 0, big, 3883)
	for _, at := range [][2]int{{0, 0}, {1000, 0}, {0, 1200}, {2000, 1200}, {1000, 2400}, {0, 3600}} {
		g, err := z.draw(3, big, at[0], at[1], 1000, 1200)
		if err != nil || !bytes.Equal(g.Pix, cutGray(all, at[0], at[1], 1000, 1200).Pix) {
			t.Error("the band at", at, "differs", err)
		}
	}
	if len(z.kept) < 3 || z.kept[len(z.kept)-1].g.Rect.Dx() != big {
		t.Error("the bands aren't kept:", len(z.kept))
	}
	if w, h, v := pic("&n=3&k=600&x=590&y=770&w=100&h=100"); w != 100 || h != 100 || v < 0.99 {
		t.Error("beyond the edge:", w, h, v)
	}
	for _, u := range []string{"", "&n=25&k=600&x=0&y=0&w=9&h=9", "&n=-1&k=600&x=0&y=0&w=9&h=9", "&n=1&k=0&x=0&y=0&w=9&h=9", "&n=1&k=600&x=0&y=0&w=5000&h=5000", "&n=x&k=600&x=0&y=0&w=9&h=9"} {
		if code, _ := get("/api/book/page" + q + u); code < 400 || code > 499 {
			t.Error(u, code)
		}
	}
	// as text: a place for each page, the paragraphs whole
	code, s = get("/api/book" + q + "&as=text")
	var x book
	if _ = json.Unmarshal([]byte(s), &x); code != 200 || x.As != "text" || len(x.PageParts) != 25 || len(x.TOC) != 3 {
		t.Fatal(code, s)
	}
	for i, n := range x.PageParts {
		h, err := k.Books.part(nil, "documents/m.pdf", "text", n)
		if err != nil || !strings.Contains(h, fmt.Sprintf(`id="b-pg%d"`, i)) {
			t.Error("page", i, "isn't in part", n, err)
		}
	}
	// its words are found, in both
	for _, as := range []string{"", "&as=text"} {
		code, s = get("/api/book/search" + q + as + "&q=" + url.QueryEscape("page 17 has a line 3 "))
		if code != 200 || strings.Count(s, `"part"`) != 1 {
			t.Error(as, code, s)
		}
	}
	// a gone reader's page isn't drawn
	if _, _, err := k.Books.page(func() bool { return true }, "documents/m.pdf", 5, 600, 0, 0, 600, 776, 2, false, false); err == nil {
		t.Error("drawn for nobody")
	}
	if _, err := k.Books.part(func() bool { return true }, "documents/m.pdf", "", 9); err == nil {
		t.Error("written for nobody")
	}
	if h := part(9); !strings.Contains(h, "Page 10 has") {
		t.Error("and then not for somebody:", h[:100])
	}
	for p, want := range map[string]int{"shop.pdf": 423, "bad.pdf": 400, "empty.pdf": 400} {
		if code, s := get("/api/book?path=documents%2F" + p); code != want {
			t.Error(p, code, s)
		}
	}
	l := []FileEntry{{Name: "shop.pdf", Path: "documents/shop.pdf"}, {Name: "m.pdf", Path: "documents/m.pdf"}, {Name: "x", Path: "documents/x", Dir: true}, {Name: "n.kfx", Path: "documents/n.kfx"}}
	k.BookMetas.Mark(l)
	if !l[0].Locked || l[0].Opens || l[1].Locked || !l[1].Opens || l[2].Kind != "" || l[3].Opens {
		t.Errorf("%+v", l)
	}
	// The Library's list is what KindleOS reads: the locked one is left out and counted, with
	// one of Amazon's own kind beside it; and nothing opens a book in Amazon's reader any more
	// (that started Amazon's programs: over a minute on the Kindle, and slow from then on).
	if err := os.WriteFile(filepath.Join(k.userRoot(), "documents", "n.kfx"), []byte("\xeaDRMION\xee and more"), 0o644); err != nil {
		t.Fatal(err)
	}
	own, left := k.libraryBooks()
	others := len(left)
	names := ""
	for _, e := range own {
		names += e.Name + " "
	}
	if strings.Contains(names, "shop.pdf") || strings.Contains(names, "n.kfx") || !strings.Contains(names, "m.pdf") || others < 2 {
		t.Errorf("the list: %s; %d left out", names, others)
	}
	mux := newRouteMux()
	k.fsRoutes(mux)
	ask := func(method, u, body string) (int, string) {
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest(method, u, strings.NewReader(body)))
		return w.Code, w.Body.String()
	}
	if code, s := ask("GET", "/api/books", ""); code != 200 || strings.Contains(s, "shop.pdf") || strings.Contains(s, "n.kfx") || !strings.Contains(s, "m.pdf") {
		t.Errorf("/api/books: %d %s", code, s)
	}
	if code, s := ask("GET", "/api/books/others", ""); code != 200 || !strings.Contains(s, fmt.Sprintf(`"count":%d`, others)) || !strings.Contains(s, `"documents/shop.pdf"`) || !strings.Contains(s, `"documents/n.kfx"`) || strings.Contains(s, "m.pdf") {
		t.Errorf("/api/books/others: %d %s; %d", code, s, others)
	}
	// the book to go on with: one of those is forgotten when kosd starts, one of its own is kept
	for p, kept := range map[string]bool{"documents/n.kfx": false, "documents/shop.pdf": false, "documents/m.pdf": true, "documents/gone.epub": true} {
		_ = k.KV.Put("library", "lastBook", json.RawMessage(fmt.Sprintf(`{"title":"x","path":%q,"at":1}`, p)))
		k.forgetOtherBook()
		raw, _ := k.KV.Get("library", "lastBook")
		if is := strings.Contains(string(raw), p); is != kept {
			t.Errorf("%s: %s", p, raw)
		}
	}
	if code, s := ask("POST", "/api/books/open", `{"path":"documents/n.kfx"}`); code != 404 {
		t.Errorf("a book for Amazon's reader: %d %s", code, s)
	}
}

// A drawing that sticks out on one page moves only that page.
func TestPDFBookCrop(t *testing.T) {
	whole := pdf.Box{X1: 1, Y1: 1}
	frame := pdf.Box{X0: 0.15, Y0: 0.1, X1: 0.85, Y1: 0.9}
	out := pdf.Box{X0: 0.15, Y0: 0.1, X1: 0.88, Y1: 0.9}
	some := [2][]pdf.Box{{frame, out}, {frame, frame}}
	alone(some[0], some[1])
	if some[0][1] != frame {
		t.Error("the one that sticks out counts:", some)
	}
	book := [2][]pdf.Box{{{X0: 0.1, X1: 0.8, Y1: 1}, {X0: 0.1, X1: 0.8, Y1: 1}}, {{X0: 0.2, X1: 0.9, Y1: 1}, {X0: 0.2, X1: 0.9, Y1: 1}}}
	was := fmt.Sprint(book)
	if alone(book[0], book[1]); fmt.Sprint(book) != was {
		t.Error("left and right pages aren't alike, and stay so:", book)
	}
	k, _ := bookKernel(t, map[string][]byte{"m.pdf": testPDF(60, "")})
	if _, err := k.Books.part(nil, "documents/m.pdf", "", 1); err != nil {
		t.Fatal(err)
	}
	z := k.Books.z.(*pdfBox)
	z.settle([2][]pdf.Box{{frame, frame}, {frame, frame}})
	at := func(b pdf.Box) string { return fmt.Sprintf("%.3f %.3f", b.X0, b.X1) }
	usual := at(z.ink(2, frame, false))
	for n := 3; n < 40; n++ {
		own := frame
		if n%9 == 0 {
			own = out
		}
		if got := at(z.ink(n, own, false)); (got == usual) != (own == frame) {
			t.Error(n, got, usual)
		}
	}
	z.settle([2][]pdf.Box{{frame, frame}, {frame, frame}}) // a bad guess: nearly all need more
	for n := 3; n < 8; n++ {
		z.ink(n, out, false)
	}
	if got := at(z.ink(9, frame, false)); got == usual {
		t.Error("the others don't follow:", got)
	}
	if got := at(z.ink(10, whole, false)); got == at(whole) {
		t.Error("an empty page isn't cut like the others")
	}
}

// Pages gone through one after another stay in a few megabytes.
func TestPDFBookMemory(t *testing.T) {
	k, _ := bookKernel(t, map[string][]byte{"m.pdf": testPDF(300, "")})
	use := func() uint64 {
		runtime.GC()
		var m runtime.MemStats
		runtime.ReadMemStats(&m)
		return m.HeapAlloc
	}
	var after uint64
	no := func() bool { return false }
	for i := 0; i < 300; i++ {
		if _, err := k.Books.part(no, "documents/m.pdf", "", i); err != nil {
			t.Fatal(err)
		}
		if _, _, err := k.Books.page(no, "documents/m.pdf", i, 1072, 60, 60, 900, 1200, 2, false, false); err != nil {
			t.Fatal(err)
		}
		if i == 60 {
			after = use()
		}
	}
	end := use()
	k.Books.rest()
	t.Logf("%d KB after 60 pages, %d KB after 300, %d KB at rest", after>>10, end>>10, use()>>10)
	if end > after+4<<20 || end > 60<<20 {
		t.Error("it grows")
	}
}

func TestComicBook(t *testing.T) {
	ents := []bookEnt{{"ComicInfo.xml", "<ComicInfo><Title>The First</Title><Series>Boats</Series><Number>1</Number><Writer>Ada Finch</Writer></ComicInfo>"}}
	for _, n := range []string{"b/p10.png", "b/p2.png", "b/p1.png", "a/p1.png", "__MACOSX/a/._p1.png", "a/.hidden.png", "a/readme.txt"} {
		ents = append(ents, bookEnt{n, pagePNG(300, 400)})
	}
	ents = append(ents, bookEnt{"c/broken.png", "no picture"}, bookEnt{"c/wide.png", pagePNG(3000, 500)})
	k, get := bookKernel(t, map[string][]byte{"c.cbz": makeZip(t, ents), "none.cbz": makeZip(t, []bookEnt{{"a.txt", "x"}})})
	code, s := get("/api/book?path=documents%2Fc.cbz")
	var b book
	if _ = json.Unmarshal([]byte(s), &b); code != 200 || b.Pages != 6 || b.Kind != "cbz" || b.Text || len(b.TOC) != 3 || b.TOC[1].Part != 1 || b.Title != "Boats 1" || b.Author != "Ada Finch" {
		t.Fatal(code, s)
	}
	for i := 0; i < 6; i++ {
		h, err := k.Books.part(nil, "documents/c.cbz", "", i)
		if err != nil || !strings.Contains(h, `class="pg"`) {
			t.Error(i, err, h)
		}
		code, _ := get(fmt.Sprintf("/api/book/page?path=documents%%2Fc.cbz&n=%d&k=400&x=0&y=0&w=400&h=300", i))
		if want := map[bool]int{true: 400, false: 200}[i == 4]; code != want { // (the fifth is no picture)
			t.Error(i, code)
		}
	}
	if code, _ := get("/api/book?path=documents%2Fnone.cbz"); code != 400 {
		t.Error("no pictures:", code)
	}
}

// A picture that can't be shown is told, on its page only.
func TestPDFBookMissed(t *testing.T) {
	b := string(testPDF(3, ""))
	b = strings.Replace(b, "/Contents 13 0 R", "/Contents 90 0 R/Resources<</XObject<</I 91 0 R>>>>", 1)
	b = b[:strings.LastIndex(b, "xref\n0")] + "90 0 obj<</Length 30>>stream\nq 600 0 0 700 0 0 cm /I Do Q   \nendstream endobj\n91 0 obj<</Subtype/Image/Width 40/Height 40/BitsPerComponent 1/ColorSpace/DeviceGray/Filter/JBIG2Decode/Length 9>>stream\n123456789\nendstream endobj\ntrailer<</Root 1 0 R>>"
	k, _ := bookKernel(t, map[string][]byte{"m.pdf": []byte(b)})
	for i := 0; i < 3; i++ {
		h, err := k.Books.part(nil, "documents/m.pdf", "", i)
		if err != nil || strings.Contains(h, "data-miss") != (i == 1) {
			t.Error(i, err, h[:min(len(h), 300)])
		}
	}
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
			bk, z, err := openAny(f, as)
			if err != nil {
				continue
			}
			if pb, ok := z.(pageBox); ok {
				for n := 0; n < min(pb.pages(), 6); n++ {
					_ = pb.html(n)
					if _, err := pb.draw(n, 300, 0, 0, 300, 400); err != nil {
						t.Log(err)
					}
				}
			} else {
				for n := range bk.names {
					_, _, _ = bk.clean(z, n)
				}
			}
		}
		done()
		if d := time.Since(from); d > 8*time.Second {
			t.Error(i, "took", d)
		}
	}
}
