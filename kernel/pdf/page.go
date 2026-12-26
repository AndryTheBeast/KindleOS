package pdf

import (
	"image"
	"math"
	"strings"
	"unicode/utf16"
)

// Page is one page: W and H are its size in points as it is looked at.
type Page struct {
	W, H float64

	d    *Doc
	dic  Dict
	ref  Ref
	box  [4]float64
	turn int
	res  Dict
}

const maxPages = 50000

func (d *Doc) Pages() []*Page { return d.pages }

func (d *Doc) pageTree() {
	seen := map[int]bool{}
	type up struct {
		box, crop, turn, res any
	}
	var walk func(v any, u up, deep int)
	walk = func(v any, u up, deep int) {
		r, isRef := v.(Ref)
		if isRef {
			if seen[r.N] {
				return
			}
			seen[r.N] = true
		}
		n, _ := d.get(v).(Dict)
		if n == nil || deep > 60 || len(d.pages) >= maxPages {
			return
		}
		for k, p := range map[string]*any{"MediaBox": &u.box, "CropBox": &u.crop, "Rotate": &u.turn, "Resources": &u.res} {
			if n[k] != nil {
				*p = n[k]
			}
		}
		if kids := d.arr(n["Kids"]); kids != nil && d.name(n["Type"]) != "Page" {
			for _, k := range kids {
				walk(k, u, deep+1)
			}
			return
		}
		p := &Page{d: d, dic: n, ref: r, res: d.dict(u.res)}
		p.box = d.box(u.box, [4]float64{0, 0, 612, 792})
		if u.crop != nil {
			c := d.box(u.crop, p.box)
			c = [4]float64{math.Max(c[0], p.box[0]), math.Max(c[1], p.box[1]), math.Min(c[2], p.box[2]), math.Min(c[3], p.box[3])}
			if c[2]-c[0] > 1 && c[3]-c[1] > 1 {
				p.box = c
			}
		}
		p.turn = ((d.int(u.turn)/90)%4 + 4) % 4
		p.W, p.H = p.box[2]-p.box[0], p.box[3]-p.box[1]
		if p.turn%2 == 1 {
			p.W, p.H = p.H, p.W
		}
		d.pages = append(d.pages, p)
	}
	walk(d.root()["Pages"], up{}, 0)
}

func (d *Doc) box(v any, or [4]float64) [4]float64 {
	a := d.floats(v)
	if len(a) < 4 {
		return or
	}
	b := [4]float64{math.Min(a[0], a[2]), math.Min(a[1], a[3]), math.Max(a[0], a[2]), math.Max(a[1], a[3])}
	if b[2]-b[0] < 1 || b[3]-b[1] < 1 || b[2]-b[0] > 1e5 || b[3]-b[1] > 1e5 {
		return or
	}
	return b
}

// matrix is from the page's own points to dots, k dots a point, its top left at 0, 0.
func (p *Page) matrix(k float64) matrix {
	b := p.box
	switch p.turn {
	case 1:
		return matrix{0, k, k, 0, -b[1] * k, -b[0] * k}
	case 2:
		return matrix{-k, 0, 0, k, b[2] * k, -b[1] * k}
	case 3:
		return matrix{0, -k, -k, 0, b[3] * k, b[2] * k}
	}
	return matrix{k, 0, 0, -k, -b[0] * k, b[3] * k}
}

func (p *Page) commands() []byte {
	var out []byte
	one := func(v any) {
		if s, ok := p.d.get(v).(*Stream); ok {
			b, _ := p.d.unpack(s, 64<<20, true)
			out = append(append(out, b...), '\n')
		}
	}
	switch c := p.d.get(p.dic["Contents"]).(type) {
	case *Stream:
		one(c)
	case Arr:
		for i, x := range c {
			if i > 5000 || len(out) > 96<<20 {
				break
			}
			one(x)
		}
	}
	return out
}

// Draw draws the part of the page at x, y (in dots), w by h dots large, at k
// dots a point. half: pictures may be read at half their size.
func (p *Page) Draw(k float64, x, y, w, h int) (img *image.Gray, whole bool) {
	c := newCanvas(w, h, false)
	img = &image.Gray{Pix: c.pix, Stride: w, Rect: image.Rect(0, 0, w, h)}
	defer func() {
		if recover() != nil { // what is drawn so far
			whole = false
		}
	}()
	m := p.matrix(k).mul(matrix{1, 0, 0, 1, -float64(x), -float64(y)})
	p.d.base, p.d.clipping, p.d.shown = m, nil, nil
	q := p.d.newPainter(c, m, w, h)
	q.run(p.commands(), p.res)
	p.notes(q, m)
	return img, !q.stop
}

// notes draws what lies on the page: stamps, marks, filled fields.
func (p *Page) notes(q *painter, m matrix) {
	d := p.d
	for i, v := range d.arr(p.dic["Annots"]) {
		a := d.dict(v)
		if i > 2000 || q.stop {
			return
		}
		if fl := d.int(a["F"]); fl&(2|32) != 0 {
			continue
		}
		if k := d.name(a["Subtype"]); k == "Popup" || k == "Link" {
			continue
		}
		n := d.get(d.dict(a["AP"])["N"])
		if t, ok := n.(Dict); ok {
			n = d.get(t[d.name(a["AS"])])
		}
		s, ok := n.(*Stream)
		r := d.floats(a["Rect"])
		bb := []float64(nil)
		if ok {
			bb = d.floats(s.D["BBox"])
		}
		if !ok || len(r) < 4 || len(bb) < 4 {
			continue
		}
		fm := toMatrix(d.floats(s.D["Matrix"]))
		lx, ly, hx, hy := math.Inf(1), math.Inf(1), math.Inf(-1), math.Inf(-1)
		for _, c := range [][2]float64{{bb[0], bb[1]}, {bb[2], bb[1]}, {bb[0], bb[3]}, {bb[2], bb[3]}} {
			x, y := fm.at(c[0], c[1])
			lx, hx, ly, hy = math.Min(lx, x), math.Max(hx, x), math.Min(ly, y), math.Max(hy, y)
		}
		if hx <= lx || hy <= ly {
			continue
		}
		x0, y0, x1, y1 := math.Min(r[0], r[2]), math.Min(r[1], r[3]), math.Max(r[0], r[2]), math.Max(r[1], r[3])
		sx, sy := (x1-x0)/(hx-lx), (y1-y0)/(hy-ly)
		q.st = d.newPainter(q.c, matrix{sx, 0, 0, sy, x0 - lx*sx, y0 - ly*sy}.mul(m), q.c.w, q.c.h).st
		q.stack = nil
		q.form(s, p.res)
	}
}

// Ink is where the page's own margins end: the box around all that is drawn,
// from 0 to 1 of its width and height. Specks at the edges of a scan don't count.
func (p *Page) Ink() (x0, y0, x1, y1 float64) {
	const w = 240
	k := w / p.W
	h := int(math.Ceil(p.H * k))
	if h < 1 || h > 4000 {
		return 0, 0, 1, 1
	}
	g, _ := p.Draw(k, 0, 0, w, h)
	return inkOf(g, 45)
}

// faint: how much darker than the paper a dot is to count.
func inkOf(g *image.Gray, faint int) (x0, y0, x1, y1 float64) {
	w, h := g.Rect.Dx(), g.Rect.Dy()
	// paper isn't always white: its gray is the one there is most of
	var hist [256]int
	for _, v := range g.Pix {
		hist[v]++
	}
	paper, best := 255, 0
	for v := 100; v < 256; v++ {
		n := hist[v]
		if v > 100 {
			n += hist[v-1]
		}
		if n > best {
			paper, best = v, n
		}
	}
	lim := uint8(max(40, paper-faint))
	rows, cols := make([]int, h), make([]int, w)
	for y := 0; y < h; y++ {
		for x, v := range g.Pix[y*w : (y+1)*w] {
			if v < lim {
				rows[y]++
				cols[x]++
			}
		}
	}
	// from the outside in to the first line with ink that isn't alone
	edge := func(l []int, rev bool) int {
		n := len(l)
		at := func(i int) int {
			if rev {
				i = n - 1 - i
			}
			return l[i]
		}
		for i := 0; i < n; i++ {
			if at(i) == 0 {
				continue
			}
			sum, run := 0, 0
			for j := i; j < min(n, i+6); j++ {
				sum += at(j)
				if at(j) > 0 {
					run++
				}
			}
			if sum >= 4 && run >= 2 {
				return i
			}
		}
		return n
	}
	// a strip along the paper's edge is an ornament, or a scan's shadow
	strip := func(rev bool) {
		at := func(i int) *int {
			if rev {
				i = w - 1 - i
			}
			return &cols[i]
		}
		i := edge(cols, rev)
		if i > w/25 {
			return
		}
		j := i
		for j < w && *at(j) > 0 {
			j++
		}
		k := j
		for k < w && *at(k) == 0 {
			k++
		}
		if j-i <= w/40 && k-j >= w/40 {
			for x := 0; x < j; x++ {
				*at(x) = 0
			}
		}
	}
	strip(false)
	strip(true)
	a, b := edge(cols, false), w-edge(cols, true)
	c, d := edge(rows, false), h-edge(rows, true)
	if b-a < w/20 || d-c < h/50 {
		return 0, 0, 1, 1
	}
	return float64(a) / float64(w), float64(c) / float64(h), float64(b) / float64(w), float64(d) / float64(h)
}

// Rest lets go of what can be read again.
func (d *Doc) Rest() {
	d.pic, d.picOf, d.packs, d.objs = nil, Ref{}, nil, map[int]any{}
	d.fonts, d.stdF = map[Ref]*font{}, nil
}

// ---------------------------------------------------------------- layers that aren't shown

func (d *Doc) hidden() {
	d.layers = map[Ref]bool{}
	oc := d.dict(d.root()["OCProperties"])
	cfg := d.dict(oc["D"])
	if d.name(cfg["BaseState"]) == "OFF" {
		for _, v := range d.arr(oc["OCGs"]) {
			if r, ok := v.(Ref); ok {
				d.layers[r] = true
			}
		}
	}
	for _, v := range d.arr(cfg["ON"]) {
		if r, ok := v.(Ref); ok {
			delete(d.layers, r)
		}
	}
	for _, v := range d.arr(cfg["OFF"]) {
		if r, ok := v.(Ref); ok {
			d.layers[r] = true
		}
	}
}

func (d *Doc) off1(v any) bool {
	if v == nil || len(d.layers) == 0 {
		return false
	}
	if r, ok := v.(Ref); ok && d.layers[r] {
		return true
	}
	o := d.dict(v)
	if d.name(o["Type"]) != "OCMD" {
		return false
	}
	l := d.arr(o["OCGs"])
	if l == nil && o["OCGs"] != nil {
		l = Arr{o["OCGs"]}
	}
	off := 0
	for _, x := range l {
		if r, ok := x.(Ref); ok && d.layers[r] {
			off++
		}
	}
	switch d.name(o["P"]) {
	case "AllOn":
		return off > 0
	case "AnyOff":
		return off == 0
	case "AllOff":
		return off < len(l)
	}
	return len(l) > 0 && off == len(l)
}

// ---------------------------------------------------------------- what it is called, its contents

func text(s Str) string {
	b := string(s)
	switch {
	case strings.HasPrefix(b, "\xfe\xff"):
		return utf16BE(s[2:])
	case strings.HasPrefix(b, "\xff\xfe"):
		var u []uint16
		for i := 2; i+1 < len(b); i += 2 {
			u = append(u, uint16(b[i])|uint16(b[i+1])<<8)
		}
		return string(utf16.Decode(u))
	case strings.HasPrefix(b, "\xef\xbb\xbf"):
		return b[3:]
	}
	encOnce.Do(loadEncodings)
	out := make([]rune, 0, len(b))
	for i := 0; i < len(b); i++ {
		r := rune(b[i])
		if r >= 0x80 && r < 0xA1 { // PDFDocEncoding
			r = []rune("•†‡…—–ƒ⁄‹›−‰„“”‘’‚™ﬁﬂŁŒŠŸŽıłœšž\ufffd€")[r-0x80]
		}
		if r >= 32 || r == '\n' || r == '\t' {
			out = append(out, r)
		}
	}
	return string(out)
}

// Info is an entry of the file's own record: Title, Author.
func (d *Doc) Info(k string) string {
	s, _ := d.get(d.dict(d.Trailer["Info"])[k]).(Str)
	return strings.Join(strings.Fields(text(s)), " ")
}

// Item is a line of the contents.
type Item struct {
	Title string
	Level int
	Page  int     // from 0; -1: nowhere
	Y     float64 // how far down the page, 0 to 1
}

func (d *Doc) Outline() (out []Item) {
	defer func() { _ = recover() }()
	where := map[Ref]int{}
	for i, p := range d.pages {
		where[p.ref] = i
	}
	seen := map[int]bool{}
	var walk func(v any, level int)
	walk = func(v any, level int) {
		for v != nil && len(out) < 5000 && level < 8 {
			if r, ok := v.(Ref); ok {
				if seen[r.N] {
					return
				}
				seen[r.N] = true
			}
			n := d.dict(v)
			if n == nil {
				return
			}
			t, _ := d.get(n["Title"]).(Str)
			dest := n["Dest"]
			if dest == nil {
				if a := d.dict(n["A"]); d.name(a["S"]) == "GoTo" {
					dest = a["D"]
				}
			}
			pg, y := d.dest(dest, where)
			if s := strings.Join(strings.Fields(text(t)), " "); s != "" {
				out = append(out, Item{Title: s, Level: level, Page: pg, Y: y})
			}
			walk(n["First"], level+1)
			v = n["Next"]
		}
	}
	walk(d.dict(d.root()["Outlines"])["First"], 0)
	return out
}

// Link is a place on the page that leads to another page.
type Link struct {
	X0, Y0, X1, Y1 float64 // 0 to 1
	Page           int
	Y              float64
}

func (p *Page) Links() (out []Link) {
	defer func() { _ = recover() }()
	d := p.d
	var where map[Ref]int
	m := p.matrix(1)
	for i, v := range d.arr(p.dic["Annots"]) {
		a := d.dict(v)
		if i > 2000 {
			break
		}
		if d.name(a["Subtype"]) != "Link" {
			continue
		}
		dest := a["Dest"]
		if dest == nil {
			if x := d.dict(a["A"]); d.name(x["S"]) == "GoTo" {
				dest = x["D"]
			}
		}
		r := d.floats(a["Rect"])
		if dest == nil || len(r) < 4 {
			continue
		}
		if where == nil {
			where = map[Ref]int{}
			for i, q := range d.pages {
				where[q.ref] = i
			}
		}
		pg, y := d.dest(dest, where)
		if pg < 0 {
			continue
		}
		x0, y0 := m.at(r[0], r[1])
		x1, y1 := m.at(r[2], r[3])
		out = append(out, Link{unit(math.Min(x0, x1) / p.W), unit(math.Min(y0, y1) / p.H), unit(math.Max(x0, x1) / p.W), unit(math.Max(y0, y1) / p.H), pg, y})
	}
	return out
}

func (d *Doc) dest(v any, where map[Ref]int) (int, float64) {
	v = d.get(v)
	for i := 0; i < 5; i++ {
		switch t := v.(type) {
		case Name:
			v = d.get(d.dict(d.root()["Dests"])[string(t)])
		case Str:
			v = d.get(d.named(d.dict(d.root()["Names"])["Dests"], string(t), 0))
		case Dict:
			v = d.get(t["D"])
		}
	}
	a, _ := v.(Arr)
	if len(a) == 0 {
		return -1, 0
	}
	pg := -1
	switch t := a[0].(type) {
	case Ref:
		if i, ok := where[t]; ok {
			pg = i
		}
	case int:
		if t >= 0 && t < len(d.pages) {
			pg = t
		}
	}
	if pg < 0 {
		return -1, 0
	}
	y := 0.0
	p := d.pages[pg]
	k := 0
	if len(a) > 1 {
		switch d.name(a[1]) {
		case "XYZ":
			k = 3
		case "FitH", "FitBH":
			k = 2
		case "FitR":
			k = 5
		}
	}
	if k > 0 && k < len(a) {
		if v, ok := num(d.get(a[k])); ok {
			_, yy := p.matrix(1).at(p.box[0], v)
			if p.turn%2 == 0 {
				y = unit(yy / p.H)
			}
		}
	}
	return pg, y
}

// named finds a name in a tree of names.
func (d *Doc) named(v any, name string, deep int) any {
	n := d.dict(v)
	if n == nil || deep > 30 {
		return nil
	}
	l := d.arr(n["Names"])
	for i := 0; i+1 < len(l); i += 2 {
		if s, ok := d.get(l[i]).(Str); ok && string(s) == name {
			return l[i+1]
		}
	}
	for _, k := range d.arr(n["Kids"]) {
		if lim := d.arr(d.dict(k)["Limits"]); len(lim) == 2 {
			a, _ := d.get(lim[0]).(Str)
			z, _ := d.get(lim[1]).(Str)
			if name < string(a) || name > string(z) {
				continue
			}
		}
		if x := d.named(k, name, deep+1); x != nil {
			return x
		}
	}
	return nil
}

// Box is a place on the page, 0 to 1 of its width and height.
type Box struct{ X0, Y0, X1, Y1 float64 }

// Look reads the page's text and finds where its margins end, in one go.
func (p *Page) Look() (s *Sheet, ink Box) {
	if p.H*lookDots/p.W > 4000 || p.H*lookDots < p.W {
		return p.Text(), Box{0, 0, 1, 1}
	}
	s, ink, _ = p.LookAt(lookDots)
	return s, ink
}

const lookDots = 240

// LookAt is Look and Draw in one: the whole page, w dots wide.
func (p *Page) LookAt(w int) (s *Sheet, ink Box, img *image.Gray) {
	s, ink = &Sheet{W: p.W, H: p.H}, Box{0, 0, 1, 1}
	k := float64(w) / p.W
	h := int(math.Ceil(p.H * k))
	c := newCanvas(w, h, false)
	t := &collector{all: p.W * p.H, k: k}
	func() {
		defer func() { _ = recover() }()
		m := p.matrix(k)
		p.d.base, p.d.clipping, p.d.shown = m, nil, nil
		q := p.d.newPainter(c, m, w, h)
		q.text = t
		q.run(p.commands(), p.res)
		q.text = nil
		p.notes(q, m)
	}()
	func() {
		defer func() { _ = recover() }()
		s.read(t)
	}()
	faint := 45
	if !s.Scan { // nothing on it by accident
		faint = 12
	}
	img = &image.Gray{Pix: c.pix, Stride: w, Rect: image.Rect(0, 0, w, h)}
	small := img
	if w > 2*lookDots {
		lh := max(1, h*lookDots/w)
		small = Resize(img, lookDots, lh, 0, 0, lookDots, lh)
	}
	ink.X0, ink.Y0, ink.X1, ink.Y1 = inkOf(small, faint)
	return s, ink, img
}

// InkOf is where a picture's own margins end.
func InkOf(g *image.Gray) (b Box) {
	b.X0, b.Y0, b.X1, b.Y1 = inkOf(g, 45)
	return b
}

// Resize draws the piece x, y, w, h of g made kw by kh dots.
func Resize(g *image.Gray, kw, kh, x, y, w, h int) *image.Gray {
	c := newCanvas(w, h, false)
	p := &picture{w: g.Rect.Dx(), h: g.Rect.Dy(), gray: func(y int, out []uint8) {
		copy(out[:g.Rect.Dx()], g.Pix[y*g.Stride:])
	}}
	c.picture(p, matrix{float64(kw), 0, 0, -float64(kh), -float64(x), float64(kh - y)}, clip{box: [4]int{0, 0, w, h}}, 0, 1, "")
	return &image.Gray{Pix: c.pix, Stride: w, Rect: image.Rect(0, 0, w, h)}
}

func (d *Doc) miss(what string) {
	if d.missed == nil {
		d.missed = map[string]int{}
	}
	d.missed[what]++
}

// Missed is what couldn't be shown since it was last asked.
func (d *Doc) Missed() map[string]int {
	m := d.missed
	d.missed = nil
	return m
}

// Lang is the language the file says it is in ("en-GB"), or "".
func (d *Doc) Lang() string {
	s, _ := d.get(d.root()["Lang"]).(Str)
	if t := text(s); len(t) >= 2 && len(t) <= 12 {
		return t
	}
	return ""
}

// Shown is where the page drawn last has pictures, in its dots; not one that
// covers most of it (a scan, a background).
// w, h: the whole page, also when only a band of it was drawn.
func (d *Doc) Shown(w, h int) (out []image.Rectangle) {
	for _, r := range d.shown {
		if a := min(r[1].Dx(), w) * min(r[1].Dy(), h); a > w*h/200 && a < w*h*7/10 && !r[0].Empty() {
			out = append(out, r[0])
		}
	}
	return out
}
