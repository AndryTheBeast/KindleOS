package main

// What the things of the Companion look like (item 75, part 3): what it wears
// (a hat, glasses, something round its neck), what stands in its room (a
// wallpaper, a rug, something on the shelf, something at the window) and what
// it plays with. Drawn as the pet is: in the panel's own pixels, black, white
// and dot tones.

import (
	"math"
	"strconv"
)

// petHeads is where each kind wears a hat: the middle of the top of its head
// in its own box, and how large a hat is there. (The tortoise wears it on its
// head, before its shell; the ink drop on its tip.)
var petHeads = map[string][3]float64{"owl": {200, 86, 0.9}, "fox": {200, 91, 0.92}, "blot": {226, 92, 0.86}, "cat": {200, 89, 0.92}, "hedgehog": {200, 108, 1},
	"tortoise": {200, 268, 0.8}, "worm": {154, 103, 1}, "bird": {200, 93, 0.95}, "hamster": {200, 89, 0.92}, "rabbit": {200, 109, 0.95}}

// petWearing is what of its things is seen on it now: nothing in the bath,
// and asleep only its nightcap (its glasses lie beside the bed, as anyone's).
func petWearing(on map[string]string, asleep, tub bool) (hat, specs, neck string) {
	if tub {
		return "", "", ""
	}
	hat, specs, neck = on["hat"], on["glasses"], on["neck"]
	if asleep {
		specs = ""
		if hat != "nightcap" {
			hat = ""
		}
	}
	return hat, specs, neck
}

// The ink drop's head ends in a tip. A hat that covers a head sits where the
// tip begins, and the tip is under it (the drop is drawn round there); a
// flower sits beside the tip, and a crown round it.
func petTucked(kind, hat string) bool {
	return kind == "blot" && hat != "" && hat != "flower" && hat != "crown"
}

// petHeadOf is where a kind wears that hat: x, y, and how large.
func petHeadOf(kind, hat string) ([3]float64, bool) {
	h, ok := petHeads[kind]
	switch {
	case petTucked(kind, hat):
		h = [3]float64{212, 90, 0.9}
	case kind == "blot" && hat == "crown":
		h = [3]float64{236, 84, 0.86}
	}
	return h, ok
}

// hat draws a hat round (0, 0), the middle of the top of a head: it sits a
// little into the head, whose top curves away to both sides. On the ink drop
// (onInk) a white line runs round it, so that the two are told apart.
func (p *petInk) hat(id string, onInk bool) {
	g25, g50, g75 := p.tone("g25"), p.tone("g50"), p.tone("g75")
	edge := func(d ...string) {
		if onInk {
			for _, s := range d {
				p.path(s, petP, petP, 17)
			}
		}
	}
	switch id {
	case "cap":
		dome, peak := "M -48 10 Q -52 -46 0 -48 Q 52 -46 48 10 Q 0 -6 -48 10 Z", "M 34 4 Q 82 -4 96 14 Q 66 10 40 16 Z"
		edge(dome, peak)
		p.path(peak, petK, petK, 6)
		p.path(dome, g25, petK, 7)
		p.path("M 0 -46 L 0 2 M -27 -38 Q -31 -14 -29 5 M 27 -38 Q 31 -14 29 5", "", petK, 4)
		p.circ(0, -49, 7, petK, "", 0)
	case "party":
		cone := "M -36 10 L 0 -70 L 36 10 Q 0 -6 -36 10 Z"
		edge(cone)
		p.path(cone, petP, petK, 7)
		p.path("M -26 -12 L 26 -12 L 18 -30 L -18 -30 Z M -11 -46 L 11 -46 L 5 -59 L -5 -59 Z", g50, petK, 4)
		if onInk {
			p.circ(0, -72, 14, petP, "", 0)
		}
		p.circ(0, -72, 9, petK, "", 0)
	case "nightcap":
		cone := "M -46 10 C -46 -32 -18 -66 16 -66 C 50 -66 76 -50 86 -26 C 68 -38 52 -36 46 -12 L 46 10 Q 0 -6 -46 10 Z"
		cuff := "M -50 12 Q 0 -6 50 12 L 50 -4 Q 0 -22 -50 -4 Z"
		edge(cone, cuff)
		p.path(cone, g25, petK, 7)
		p.path(cuff, petP, petK, 6)
		if onInk {
			p.circ(88, -18, 16, petP, "", 0)
		}
		p.circ(88, -18, 11, petP, petK, 6)
	case "flower":
		if onInk {
			p.circ(26, -12, 34, petP, "", 0)
		}
		p.path("M 6 6 Q -18 -14 -34 0 Q -14 12 6 6 Z", petK, petK, 4)
		for i := 0; i < 6; i++ {
			a := float64(i) * math.Pi / 3
			p.circ(26+17*math.Cos(a), -12+17*math.Sin(a), 11, petP, petK, 5)
		}
		p.circ(26, -12, 10, g50, petK, 5)
	case "straw":
		crown := "M -44 2 Q -46 -50 0 -50 Q 46 -50 44 2 Z"
		edge(crown)
		if onInk {
			p.ell(0, 5, 94, 20, petP, "", 0)
		}
		p.ell(0, 5, 88, 14, petP, petK, 7)
		p.path(crown, petP, petK, 7)
		p.path("M -45 -14 Q 0 -2 45 -14 L 44 0 Q 0 12 -44 0 Z", petK, petK, 4)
		p.path("M -22 -40 L -12 -30 M 8 -42 L 18 -32 M -6 -26 L 4 -16", "", petK, 3)
	case "beanie":
		dome, cuff := "M -50 8 Q -54 -52 0 -54 Q 54 -52 50 8 Q 0 -8 -50 8 Z", "M -54 12 Q 0 -6 54 12 L 54 -8 Q 0 -26 -54 -8 Z"
		edge(dome, cuff)
		if onInk {
			p.circ(0, -62, 18, petP, "", 0)
		}
		p.path(dome, g50, petK, 7)
		p.path(cuff, petP, petK, 6)
		p.path("M -36 -12 L -36 5 M -18 -16 L -18 1 M 0 -17 L 0 0 M 18 -16 L 18 1 M 36 -12 L 36 5", "", petK, 4)
		p.circ(0, -62, 13, petP, petK, 6)
	case "tophat":
		brim, body := "M -62 12 Q 0 -6 62 12 L 62 0 Q 0 -18 -62 0 Z", "M -38 2 L -42 -74 Q 0 -82 42 -74 L 38 2 Q 0 -12 -38 2 Z"
		edge(brim, body)
		p.path(body, g75, petK, 7)
		p.path("M -39 -8 Q 0 -22 39 -8 L 40 -24 Q 0 -38 -40 -24 Z", petP, petK, 5)
		p.path(brim, petK, petK, 6)
	case "wizard":
		brim, cone := "M -70 8 Q 0 -12 70 8 Q 0 26 -70 8 Z", "M -44 4 Q 0 -10 44 4 L 16 -58 Q 12 -74 30 -78 Q 6 -84 -6 -66 Z"
		edge(brim, cone)
		p.path(brim, g75, petK, 7)
		p.path(cone, g75, petK, 7)
		for _, s := range [][3]float64{{-10, -22, 8}, {14, -42, 6}, {12, -8, 5}} {
			p.path(pts("M", s[0], s[1]-s[2], "L", s[0], s[1]+s[2], "M", s[0]-s[2], s[1], "L", s[0]+s[2], s[1]), "", petP, 4)
		}
	case "crown":
		crown := "M -46 10 Q 0 -6 46 10 L 54 -40 L 27 -18 L 0 -50 L -27 -18 L -54 -40 Z"
		edge(crown)
		p.path(crown, petP, petK, 7)
		p.path("M -47 -4 Q 0 -20 47 -4", "", petK, 5)
		for _, x := range []float64{-54, 0, 54} {
			y := -40.0
			if x == 0 {
				y = -50
			}
			if onInk {
				p.circ(x, y, 12, petP, "", 0)
			}
			p.circ(x, y, 8, petK, "", 0)
		}
		p.circ(-22, 0, 5, g50, petK, 3)
		p.circ(0, -4, 5, g50, petK, 3)
		p.circ(22, 0, 5, g50, petK, 3)
	}
}

// specsOn draws the glasses it wears (p.specs) before two eyes: their middles,
// the frame's size, the ink they are drawn in and what fills the lenses.
func (p *petInk) specsOn(xs [2]float64, y, r float64, ink, fill string) {
	mid := (xs[0] + xs[1]) / 2
	switch p.specs {
	case "square":
		for _, x := range xs {
			p.rect(x-r, y-r*0.85, 2*r, r*1.7, r*0.3, fill, ink, 5)
		}
		p.path(pts("M", xs[0]+r, y-r*0.2, "Q", mid, y-r*0.2-8, xs[1]-r, y-r*0.2), "", ink, 5)
		p.path(pts("M", xs[0]-r, y-r*0.3, "L", xs[0]-r-12, y-r*0.3-6, "M", xs[1]+r, y-r*0.3, "L", xs[1]+r+12, y-r*0.3-6), "", ink, 5)
	case "winged":
		for i, x := range xs {
			o := -1.0 // the side the wing points to: away from the middle
			if i == 1 {
				o = 1
			}
			p.path(pts("M", x+o*(r+11), y-r-6, "L", x-o*r*0.7, y-r*0.8, "Q", x-o*r, y-r*0.8, x-o*r, y-r*0.3, "L", x-o*r, y+r*0.2,
				"Q", x-o*r, y+r*0.85, x, y+r*0.85, "Q", x+o*r, y+r*0.85, x+o*r, y+r*0.1, "Z"), fill, ink, 5)
		}
		p.path(pts("M", xs[0]+r, y-r*0.3, "Q", mid, y-r*0.3-8, xs[1]-r, y-r*0.3), "", ink, 5)
	case "halfmoon":
		low := y + r*0.3
		for _, x := range xs {
			p.path(pts("M", x-r, low, "L", x+r, low, "A", r, r, 0, 0, 1, x-r, low, "Z"), fill, ink, 5)
		}
		p.path(pts("M", xs[0]+r, low, "Q", mid, low-8, xs[1]-r, low), "", ink, 5)
		p.path(pts("M", xs[0]-r, low, "L", xs[0]-r-12, low-8, "M", xs[1]+r, low, "L", xs[1]+r+12, low-8), "", ink, 5)
	case "monocle":
		x := xs[1]
		p.circ(x, y, r+2, fill, ink, 6)
		p.path(pts("M", x+r*0.75, y+r*0.75, "q", 16, 30, 2, 58), "", ink, 4)
	}
}

// neck draws what it wears round its neck, round (0, 0) as its emblem is. On
// the ink drop in white.
func (p *petInk) neck(id string, onInk bool) {
	ink, paper := petK, petP
	if onInk {
		ink, paper = petP, petK
	}
	g50 := p.tone("g50")
	switch id {
	case "bell":
		p.path("M -30 -16 Q 0 0 30 -16", "", ink, 7)
		p.path("M -14 16 Q -15 -8 0 -9 Q 15 -8 14 16 Z", paper, ink, 5)
		p.path("M -17 16 L 17 16", "", ink, 5)
		p.circ(0, 23, 5, ink, "", 0)
	case "kerchief":
		p.path("M -34 -16 Q 0 -4 34 -16 L 0 30 Z", g50, ink, 5)
		p.circ(-10, -2, 4, petP, "", 0)
		p.circ(10, -2, 4, petP, "", 0)
		p.circ(0, 12, 4, petP, "", 0)
	case "key":
		p.path("M -28 -18 Q 0 2 28 -18", "", ink, 4)
		p.circ(0, 4, 9, paper, ink, 5)
		p.path("M 0 13 L 0 38 M 0 27 L 10 27 M 0 36 L 8 36", "", ink, 5)
	case "scarf":
		p.path("M 6 0 L 30 -4 L 36 38 L 12 42 Z", petP, ink, 5)
		p.path("M 10 14 L 32 10 M 11 28 L 34 24", "", ink, 5)
		p.path("M -38 -20 Q 0 -4 38 -20 L 38 -4 Q 0 12 -38 -4 Z", petP, ink, 5)
		p.path("M -20 -13 L -20 3 M 0 -9 L 0 7 M 20 -13 L 20 3", "", ink, 5)
	case "garland":
		p.path("M -36 -16 Q 0 6 36 -16", "", ink, 4)
		for _, l := range [][2]float64{{-27, -10}, {-14, -4}, {0, -2}, {14, -4}, {27, -10}} {
			p.path(pts("M", l[0], l[1], "q", -9, 11, 0, 22, "q", 9, -11, 0, -22, "Z"), ink, "", 0)
		}
	}
}

// worn draws what it wears on its head and round its neck, over the kind's
// own drawing and in its numbers. (Its glasses are drawn with its eyes.)
func (p *petInk) worn(l petLook, neck bool) {
	if neck {
		if n, ok := petNecks[l.Kind]; ok {
			switch {
			case l.Neck != "":
				p.at(n[0], n[1], n[2], func() { p.neck(l.Neck, l.Kind == "blot") })
			case l.Shape != "" && l.Age != "child":
				p.at(n[0], n[1], n[2], func() { p.emblem(l.Shape, l.Kind == "blot") })
			}
		}
	}
	if h, ok := petHeadOf(l.Kind, l.Hat); ok && l.Hat != "" {
		p.at(h[0], h[1], h[2], func() { p.hat(l.Hat, l.Kind == "blot") })
	}
}

// petHatBox is how far a hat reaches round the middle of the top of a head:
// left, top, right, bottom, with its lines. (TestPetThingsBoxes measures them.)
var petHatBox = map[string][4]float64{
	"cap": {-52, -56, 99, 19}, "party": {-40, -81, 40, 14}, "nightcap": {-53, -70, 102, 15}, "flower": {-36, -40, 57, 16},
	"straw": {-92, -54, 92, 23}, "beanie": {-57, -78, 57, 15}, "tophat": {-65, -82, 65, 15}, "wizard": {-74, -83, 74, 21}, "crown": {-62, -58, 62, 14},
}

// petBoxOf is where a pet's ink lies in its box with what it wears: its own
// (petBoxes), and its hat's.
func petBoxOf(l petLook) ([4]int, bool) {
	b, ok := petBoxes[l.Kind+"/"+l.Age]
	if !ok {
		return [4]int{0, 0, 400, 440}, false
	}
	h, hasHead := petHeadOf(l.Kind, l.Hat)
	hb, hasHat := petHatBox[l.Hat]
	if l.Age == "egg" || !hasHead || !hasHat {
		return b, true
	}
	// (as body places a kind in its box)
	ox, oy, k := 64.0, 36.0, 0.68
	if l.Age != "baby" {
		k = petScale(l.Kind, l.Age)
		ox, oy = 200*(1-k), 432*(1-k)
	}
	x0, y0 := ox+k*(h[0]+h[2]*hb[0]), oy+k*(h[1]+h[2]*hb[1])
	x1, y1 := ox+k*(h[0]+h[2]*hb[2]), oy+k*(h[1]+h[2]*hb[3])
	if v := int(math.Floor(x0)); v < b[0] {
		b[0] = v
	}
	if v := int(math.Floor(y0)); v < b[1] || petTucked(l.Kind, l.Hat) { // (a tucked tip is not there)
		b[1] = v
	}
	if v := int(math.Ceil(x1)); v > b[2] {
		b[2] = v
	}
	if v := int(math.Ceil(y1)); v > b[3] {
		b[3] = v
	}
	return b, true
}

// ---------------------------------------------------------------- its room

// wall is the wallpaper of a lit room: a pattern of whole pixels, so sparse
// that what is drawn on the wall still reads. It says what to fill the wall
// with ("" for a bare one). The pattern begins at (ox, oy): a tile in the shop
// shows a piece of four steps, with every dot and star of it whole.
func (p *petInk) wall(id string, u float64, ox, oy int) string {
	n := int(math.Round(14*u)) * 2 // the pattern's step, even
	if n < 12 {
		n = 12
	}
	t, d := 2, 4 // a line's width, a dot's side
	if u < 0.6 {
		d = 2
	}
	s := strconv.Itoa
	sq := func(x, y, w, h int) string {
		return `<rect x="` + s(x) + `" y="` + s(y) + `" width="` + s(w) + `" height="` + s(h) + `"/>`
	}
	// (a name of its own for each pattern at each size: a page may show several pictures, and they share their names)
	name, from := "wall-"+id+"-"+s(n)+"-"+s(d), ""
	if ox != 0 || oy != 0 {
		name, from = name+"-"+s(ox)+"-"+s(oy), ` x="`+s(ox)+`" y="`+s(oy)+`"`
	}
	pat := func(w, h int, body string) string {
		return `<pattern id="` + name + `"` + from + ` width="` + s(w) + `" height="` + s(h) + `" patternUnits="userSpaceOnUse"><rect width="` + s(w) + `" height="` + s(h) + `" fill="#fff"/>` + body + `</pattern>`
	}
	def := ""
	switch id {
	case "stripes":
		def = pat(n, n, sq(n/2-1, 0, t, n))
	case "dots":
		def = pat(n, n, sq(n/4-d/2, n/4-d/2, d, d)+sq(3*n/4-d/2, 3*n/4-d/2, d, d))
	case "checks": // (squares of two steps: at one, the wall was a sheet of graph paper)
		def = pat(2*n, 2*n, sq(n-1, 0, t, 2*n)+sq(0, n-1, 2*n, t))
	case "stars":
		a := int(math.Round(5 * u))
		if a < 3 {
			a = 3
		}
		star := func(x, y int) string { return sq(x-a, y-1, 2*a, 2) + sq(x-1, y-a, 2, 2*a) }
		def = pat(2*n, 2*n, star(n/2, n/2)+star(n+n/2, n+n/2))
	case "waves":
		h := n / 2
		q := n / 4
		def = pat(n, n, `<path d="M 0 `+s(h)+` q `+s(q)+` -`+s(q)+` `+s(h)+` 0 t `+s(h)+` 0" fill="none" stroke="#000" stroke-width="3"/>`)
	default:
		return ""
	}
	p.pats = append(p.pats, def)
	return "url(#" + name + ")"
}

// rugOf draws the rug's own pattern into the rug, round its middle (0, 0), in
// the room's unit: the rug is 262 wide and 36 high from there.
func (p *petInk) rugOf(id string, dark bool, rx, ry float64) {
	// (the room's rug is wide and flat; the one of a tile in the shop is rounder, with less on it)
	step, dotX, dotY, star, flat := 40.0, 10.0, 5.0, 40.0, 0.5
	if rx < 200 {
		step, dotX, dotY, star, flat = 24, 8, 5, 22, 0.62
	}
	in := func(x, y float64) bool { return (x/rx)*(x/rx)+(y/ry)*(y/ry) < 0.86 }
	most := math.Floor((rx-12)/step) * step
	switch id {
	case "rugstripes":
		for x := -most; x <= most; x += step {
			y := ry * math.Sqrt(1-(x/rx)*(x/rx))
			p.path(pts("M", x, -y, "L", x, y), "", petK, 6)
		}
	case "rugdots":
		across, y := 1.5*step, math.Round(0.47*ry)
		n := math.Floor(most / across)
		for i := -n; i <= n; i++ {
			for _, at := range [][2]float64{{i * across, -y}, {i * across, y}, {(i + 0.5) * across, 0}} {
				if in(at[0], at[1]) && at[0] <= most {
					p.ell(at[0], at[1], dotX, dotY, petK, "", 0)
				}
			}
		}
	case "rugstar":
		fill := petP
		if dark {
			fill = p.tone("g25")
		}
		away := math.Round(0.748 * rx)
		if rx < 200 {
			away = math.Round(0.6 * rx)
		}
		for _, cx := range []float64{-away, away} {
			var d []any
			for i := 0; i < 10; i++ {
				r := star
				if i%2 == 1 {
					r = 0.425 * star
				}
				a := (float64(i)*36 - 90) * math.Pi / 180
				cmd := "L"
				if i == 0 {
					cmd = "M"
				}
				d = append(d, cmd, cx+r*math.Cos(a), flat*r*math.Sin(a))
			}
			p.path(pts(append(d, "Z")...), fill, petK, 4)
		}
	}
}

// onShelf draws what stands on the shelf of its own, into a place of 100 x 100.
func (p *petInk) onShelf(id string) {
	g25, g50 := p.tone("g25"), p.tone("g50")
	switch id {
	case "cactus":
		p.path("M 64 54 q 18 0 18 -20", "", petK, 15)
		p.path("M 64 54 q 18 0 18 -20", "", g50, 6)
		p.path("M 36 58 q -18 0 -18 -16", "", petK, 15)
		p.path("M 36 58 q -18 0 -18 -16", "", g50, 6)
		p.path("M 36 70 L 36 26 Q 36 8 50 8 Q 64 8 64 26 L 64 70 Z", g50, petK, 5)
		p.path("M 50 16 L 50 64", "", petK, 3)
		p.path("M 30 68 L 70 68 L 64 98 L 36 98 Z", petP, petK, 5)
		p.rect(26, 62, 48, 10, 3, petP, petK, 5)
	case "globe":
		p.ell(50, 94, 26, 5, petK, "", 0)
		p.path("M 50 92 L 50 80", "", petK, 6)
		p.path("M 26 16 A 38 38 0 0 0 54 82", "", petK, 5)
		p.circ(54, 44, 29, petP, petK, 5)
		p.path("M 38 28 Q 50 22 56 32 Q 52 44 40 42 Q 34 36 38 28 Z M 60 46 Q 74 44 74 56 Q 66 66 58 58 Z", g50, petK, 3)
	case "clock":
		p.path("M 24 92 L 34 78 M 76 92 L 66 78", "", petK, 6)
		p.circ(50, 48, 38, petP, petK, 6)
		p.path("M 50 16 L 50 24 M 50 72 L 50 80 M 18 48 L 26 48 M 74 48 L 82 48", "", petK, 5)
		p.path("M 50 48 L 36 34 M 50 48 L 68 36", "", petK, 5)
		p.circ(50, 48, 5, petK, "", 0)
	case "cup":
		p.path("M 30 22 Q 8 20 12 36 Q 16 50 34 46 M 70 22 Q 92 20 88 36 Q 84 50 66 46", "", petK, 5)
		p.path("M 28 10 L 72 10 Q 72 54 50 58 Q 28 54 28 10 Z", g25, petK, 5)
		p.rect(45, 58, 10, 18, 0, petK, "", 0)
		p.rect(30, 76, 40, 9, 3, petK, "", 0)
		p.rect(24, 85, 52, 11, 3, petP, petK, 5)
		p.path("M 50 20 L 54 30 L 64 30 L 56 37 L 59 47 L 50 41 L 41 47 L 44 37 L 36 30 L 46 30 Z", petK, "", 0)
	}
}

// atWindow draws what hangs or stands at the window, in the window's own
// numbers (120 x 190 from its corner).
func (p *petInk) atWindow(id string) {
	g25, g50 := p.tone("g25"), p.tone("g50")
	switch id {
	case "curtains":
		// (no further out than 22: the window stands 30 from where the wall ends)
		drape := "M -10 -8 L 36 -8 Q 34 66 12 108 Q 2 150 -10 198 Z"
		for _, d := range []string{drape, petMirrorIn(drape, 120)} {
			p.path(d, g25, petK, 6)
		}
		p.path("M 8 -4 Q 6 60 -3 100 M 23 -4 Q 23 50 8 96", "", petK, 4)
		p.path(petMirrorIn("M 8 -4 Q 6 60 -3 100 M 23 -4 Q 23 50 8 96", 120), "", petK, 4)
		p.path("M -11 100 L 15 112 M 131 100 L 105 112", "", petK, 9)
		p.path("M -15 -12 L 135 -12", "", petK, 7)
		p.circ(-15, -12, 7, petK, "", 0)
		p.circ(135, -12, 7, petK, "", 0)
	case "box":
		for _, x := range []float64{24, 60, 96} {
			p.path(pts("M", x, 188, "L", x, 162, "M", x, 180, "q", 12, -2, 14, -12, "M", x, 176, "q", -12, -2, -14, -12), "", petK, 4)
			for i := 0; i < 5; i++ {
				a := (float64(i)*72 - 90) * math.Pi / 180
				p.circ(x+10*math.Cos(a), 154+10*math.Sin(a), 7, petP, petK, 3)
			}
			p.circ(x, 154, 5, petK, "", 0)
		}
		p.rect(2, 186, 116, 26, 5, g50, petK, 5)
	case "lights":
		p.path("M -10 -10 Q 26 12 60 -4 Q 94 12 130 -10", "", petK, 3)
		for _, b := range [][2]float64{{6, -1}, {26, 4}, {46, 2}, {74, 2}, {94, 4}, {114, -1}} {
			p.path(pts("M", b[0], b[1], "L", b[0], b[1]+5), "", petK, 3)
			p.circ(b[0], b[1]+11, 7, petP, petK, 4)
		}
	}
}

// toy draws what it plays with into a place of 100 x 100.
func (p *petInk) toy(id string) {
	g25, g50 := p.tone("g25"), p.tone("g50")
	switch id {
	case "blocks":
		p.rect(8, 54, 40, 40, 4, petP, petK, 5)
		p.rect(52, 54, 40, 40, 4, g25, petK, 5)
		p.rect(30, 12, 40, 40, 4, petP, petK, 5)
		p.circ(28, 74, 9, petK, "", 0)
		p.path("M 62 74 L 82 74 M 72 64 L 72 84", "", petK, 6)
		p.path("M 50 22 L 60 42 L 40 42 Z", g50, petK, 4)
	case "kite":
		p.path("M 50 80 q 16 6 2 14 q -12 6 4 4", "", petK, 4)
		p.path("M 50 4 L 82 38 L 50 80 L 18 38 Z", petP, petK, 5)
		p.path("M 50 4 L 82 38 L 50 38 Z M 50 38 L 50 80 L 18 38 Z", g50, "", 0)
		p.path("M 50 4 L 50 80 M 18 38 L 82 38", "", petK, 4)
		p.path("M 50 4 L 82 38 L 50 80 L 18 38 Z", "", petK, 5)
	case "teddy":
		p.circ(31, 16, 10, g25, petK, 5)
		p.circ(69, 16, 10, g25, petK, 5)
		p.circ(22, 62, 10, g25, petK, 5)
		p.circ(78, 62, 10, g25, petK, 5)
		p.circ(34, 90, 11, g25, petK, 5)
		p.circ(66, 90, 11, g25, petK, 5)
		p.ell(50, 68, 25, 26, g25, petK, 5)
		p.circ(50, 32, 22, g25, petK, 5)
		p.ell(50, 38, 10, 8, petP, petK, 3)
		p.circ(50, 35, 3, petK, "", 0)
		p.circ(41, 27, 3, petK, "", 0)
		p.circ(59, 27, 3, petK, "", 0)
	}
}

// ---------------------------------------------------------------- a thing alone

// petGoodPicture is one thing alone, w pixels wide and high, for the shop's
// and the wardrobe's tiles: its ink in the middle.
func petGoodPicture(w int, id, label string) string {
	w = petSize(w, 24, 800)
	g, _ := petGoodOf(id)
	var p petInk
	fw := float64(w)
	// each thing is drawn into a square of its own numbers, of which box says
	// where its ink lies; the tile shows that box in its middle, with air round it
	draw, box := func() {}, [4]float64{0, 0, 100, 100}
	switch g.Slot {
	case "hat":
		draw, box = func() { p.hat(id, false) }, petHatBox[id]
	case "glasses":
		p.specs = id
		draw = func() { p.specsOn([2]float64{-34, 34}, 0, 26, petK, "") }
		box = petSpecsBox[id]
	case "neck":
		draw, box = func() { p.neck(id, false) }, petNeckBox[id]
	case "shelf":
		draw, box = func() { p.onShelf(id) }, petShelfBox[id]
	case "toy":
		draw, box = func() { p.toy(id) }, petToyBox[id]
	case "window":
		draw = func() {
			p.rect(0, 0, 120, 190, 10, petP, petK, 6)
			p.rect(0, 92, 120, 6, 0, petK, "", 0)
			p.atWindow(id)
		}
		box = petWindowBox[id]
	case "wall":
		// a piece of the wall: the pattern as the room has it at its usual size
		n := 2 * int(math.Round(fw*0.72/8)) // four steps of the pattern, each of whole pixels
		if n < 12 {
			n = 12
		}
		in := (w - 4*n) / 2
		fill := p.wall(id, float64(n)/28, in, in)
		p.rect(float64(in), float64(in), float64(4*n), float64(4*n), math.Round(fw*0.06), fill, petK, math.Max(2, math.Round(fw*0.03)))
		return petSVG(w, w, label, p.defs(), p.b.String())
	case "rug":
		// (rounder than it lies in the room, where it is seen from the side: what is on it should be seen)
		draw = func() {
			p.ell(0, 0, 100, 46, petP, petK, 6)
			p.ell(0, 0, 84, 33, petRugIn(&p, id, false), "", 0)
			p.rugOf(id, false, 84, 33)
		}
		box = [4]float64{-103, -49, 103, 49}
	}
	bw, bh := box[2]-box[0], box[3]-box[1]
	// One scale for the things of a kind, so a flower is smaller than a top hat
	// and their lines are as thick; only what is larger than its kind's measure
	// (a straw hat's brim) is made to fit.
	most := math.Max(petSlotMost[g.Slot], math.Max(bw, bh))
	k := fw * 0.76 / most
	p.at(fw/2-k*(box[0]+bw/2), fw/2-k*(box[1]+bh/2), k, draw)
	return petSVG(w, w, label, p.defs(), p.b.String())
}

// petRugIn is what the middle of a rug is filled with.
func petRugIn(p *petInk, id string, dark bool) string {
	switch {
	case id == "rugstripes" || id == "rugdots":
		if dark {
			return p.tone("g25")
		}
		return petP
	case dark:
		return p.tone("g50")
	}
	return p.tone("g25")
}

// Where the ink of each thing lies in its own numbers (TestPetThingsBoxes
// measures them), and the measure of each kind: a tile is 1.3 times as wide
// as that, so the lines of a hat, a bell and a cactus are about as thick.
var (
	petSpecsBox  = map[string][4]float64{"square": {-75, -25, 75, 25}, "winged": {-74, -35, 74, 25}, "halfmoon": {-75, -3, 75, 37}, "monocle": {3, -31, 65, 80}}
	petNeckBox   = map[string][4]float64{"bell": {-34, -20, 34, 28}, "kerchief": {-37, -19, 37, 33}, "key": {-30, -20, 30, 41}, "scarf": {-41, -23, 41, 45}, "garland": {-38, -18, 38, 20}}
	petShelfBox  = map[string][4]float64{"cactus": {10, 5, 90, 101}, "globe": {11, 12, 86, 99}, "clock": {9, 7, 91, 95}, "cup": {9, 7, 91, 99}}
	petToyBox    = map[string][4]float64{"blocks": {5, 9, 95, 97}, "kite": {14, 0, 86, 101}, "teddy": {9, 3, 91, 104}}
	petWindowBox = map[string][4]float64{"curtains": {-22, -19, 142, 201}, "box": {-3, -3, 123, 215}, "lights": {-11, -12, 131, 193}}
	petSlotMost  = map[string]float64{"hat": 150, "glasses": 150, "neck": 116, "shelf": 124, "toy": 124, "window": 196}
)
