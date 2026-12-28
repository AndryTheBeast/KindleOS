package main

// How the Companion looks (item 75). One description for every place that
// shows it: the page gets it as an SVG, and kosd draws the same for its own
// pictures (the lock screen). Black, white and dot tones only, as E-Ink shows
// them best; every animal is put together from the same kinds of parts (body,
// eyes, mouth, what belongs to its mood), so that kind, mood and age combine
// without a picture for each.
//
// A pet is drawn in a box of 400 x 440 and placed with a scale. The numbers of
// a picture are the panel's own pixels, and the page shows it at exactly that
// size. Every shape is written out in those pixels here: nothing in a picture
// is scaled by whoever draws it. The Kindle's browser draws a tone's dots
// whole only where nothing is scaled; inside a scaled group they came out
// blurred, in a beat of sharp and soft ones (measured on its own picture,
// 27 Dec 2026: 19 % of a face's pixels were neither black nor white, 0.7 % of
// the floor's, which was drawn 1:1).

import (
	"math"
	"regexp"
	"strconv"
	"strings"
)

const (
	petK = "#000" // ink
	petP = "#fff" // paper
)

// petKind is one of the animals to choose from.
type petKind struct {
	ID   string `json:"id"`
	Name string `json:"name"` // "owl": as in "the owl"
	Line string `json:"line"` // what it is like, in one line
}

var petKinds = []petKind{
	{"owl", "owl", "Bookish and calm. Big eyes that follow the page; awake when you read at night."},
	{"fox", "fox", "Curious and cheeky. Its ears and tail say how it is; it hides things and finds them."},
	{"blot", "ink drop", "A creature of its own, made of the screen’s ink. The strongest shape on E-Ink."},
	{"cat", "cat", "Its own master, and warm. Sleeps on your book, and brings you what it found."},
	{"hedgehog", "hedgehog", "Shy and loyal. Rolls up when startled; opens up the more it is cared for."},
	{"tortoise", "tortoise", "Slow and wise, like the screen itself. Never in a hurry, and forgets nothing."},
	{"worm", "bookworm", "A real one, with glasses. Has pages for breakfast and grows with what you read."},
	{"bird", "songbird", "Light and chatty. Sings when the Kindle wakes, and brings news from the window."},
	{"hamster", "hamster", "Small, round and busy. Keeps what it finds in its cheeks; runs while you focus."},
	{"rabbit", "rabbit", "Gentle and quick. Ears up when something is new, and never far from your side."},
}

// petAges are the ages of its life, in their order.
var petAges = []string{"egg", "baby", "child", "young", "grown", "wise"}

func petKindOf(id string) (petKind, bool) {
	for _, k := range petKinds {
		if k.ID == id {
			return k, true
		}
	}
	return petKind{}, false
}

// petLook is all that decides a pet's picture.
type petLook struct {
	Kind  string
	Mood  string // calm | glad | asleep | wants, and what care brings: sleepy | grumpy | sick | needs | eating | playing | held | bath
	Age   string // egg | baby | child | young | grown | wise
	Crack int    // of the egg: 0 (whole) to 3
	Wish  string // what a wanting one thinks of: food | wash | play | cuddle
	Shape string // what it grew up to be (petShapes): worn at its neck
	Dusty bool   // it wants a wash
	Foam  int    // in the tub: how much foam it wears
	Hat   string // what it wears (petGoods): on its head,
	Specs string // before its eyes,
	Neck  string // and round its neck, in place of what it grew up to be
}

// petFaceOf is the face a mood is drawn with: every kind has four of its own.
func petFaceOf(mood string) string {
	switch mood {
	case "glad", "eating", "playing", "held":
		return "glad"
	case "asleep", "sleepy":
		return "asleep"
	case "wants", "grumpy", "sick", "needs":
		return "wants"
	}
	return "calm"
}

// petInk gathers a picture's shapes and the tones they use. x, y and s are the
// place that is being drawn into: what is said in a place's own numbers is
// written in the picture's.
type petInk struct {
	b       strings.Builder
	tones   []string // in the order they were first used
	x, y, s float64
	pats    []string // the patterns of its own that a picture uses (a wallpaper)
	specs   string   // the glasses it wears (petGoods)
	tuck    bool     // the ink drop's tip is under its hat
	wise    bool     // a wise one wears glasses (or what its kind has for them)
	cross   bool     // grumpy: its brows fall towards the middle. Any other unhappy face asks, and its brows rise there
	dark    bool     // the lamp is off: what is drawn on the wall is drawn in white
	eyeLow  float64  // how far down its eyes reach, in the picture's own numbers: the tub's rim stays below that
	bare    bool     // a test's: a place without what stands at its sides (side)
}

// side draws what stands at a side of a place: its furniture, and what is in
// its sky. What is drawn outside it (a floor, tiles, a fence) may lie behind
// the pet; the tests leave the sides away to tell the two apart, and hold
// every pixel of them clear of the pet and inside the room.
func (p *petInk) side(fn func()) {
	if !p.bare {
		fn()
	}
}

func pn(v float64) string { return strconv.FormatFloat(math.Round(v*10)/10, 'f', -1, 64) }

// at draws fn in a place of its own: moved by (x, y) and scaled by k, in the
// numbers of the place it is called in.
func (p *petInk) at(x, y, k float64, fn func()) {
	ox, oy, os := p.x, p.y, p.s
	if p.s == 0 {
		p.s, os = 1, 1
	}
	p.x, p.y, p.s = p.x+p.s*x, p.y+p.s*y, p.s*k
	fn()
	p.x, p.y, p.s = ox, oy, os
}

func (p *petInk) k() float64 {
	if p.s == 0 {
		return 1
	}
	return p.s
}
func (p *petInk) px(v float64) string { return pn(p.x + p.k()*v) }
func (p *petInk) py(v float64) string { return pn(p.y + p.k()*v) }
func (p *petInk) pl(v float64) string { return pn(p.k() * v) }

// tone is a fill of dots: "g12", "g25", "g50", "g75" (how much of it is ink).
// Its dots are two pixels of the panel, wherever and however large it is used.
func (p *petInk) tone(name string) string {
	for _, t := range p.tones {
		if t == name {
			return "url(#" + name + ")"
		}
	}
	p.tones = append(p.tones, name)
	return "url(#" + name + ")"
}

// defs are the patterns of the tones that were used.
func (p *petInk) defs() string {
	var b strings.Builder
	for _, id := range p.tones {
		switch id {
		case "g12":
			b.WriteString(`<pattern id="g12" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="#fff"/><rect width="2" height="2"/><rect x="4" y="4" width="2" height="2"/></pattern>`)
		case "g25":
			b.WriteString(`<pattern id="g25" width="4" height="4" patternUnits="userSpaceOnUse"><rect width="4" height="4" fill="#fff"/><rect width="2" height="2"/></pattern>`)
		case "g50":
			b.WriteString(`<pattern id="g50" width="4" height="4" patternUnits="userSpaceOnUse"><rect width="4" height="4" fill="#fff"/><rect width="2" height="2"/><rect x="2" y="2" width="2" height="2"/></pattern>`)
		case "g75":
			b.WriteString(`<pattern id="g75" width="4" height="4" patternUnits="userSpaceOnUse"><rect width="4" height="4"/><rect width="2" height="2" fill="#fff"/></pattern>`)
		}
	}
	for _, d := range p.pats {
		b.WriteString(d)
	}
	return b.String()
}

func (p *petInk) add(s string) { p.b.WriteString(s) }

func (p *petInk) paint(fill, stroke string, w float64) string {
	if fill == "" {
		fill = "none"
	}
	out := ` fill="` + fill + `"`
	if stroke != "" {
		if w == 0 {
			w = 8
		}
		out += ` stroke="` + stroke + `" stroke-width="` + p.pl(w) + `" stroke-linejoin="round" stroke-linecap="round"`
	}
	return out
}

func (p *petInk) path(d, fill, stroke string, w float64) {
	p.add(`<path d="` + petPlace(d, p.x, p.y, p.k()) + `"` + p.paint(fill, stroke, w) + `/>`)
}

func (p *petInk) circ(x, y, r float64, fill, stroke string, w float64) {
	p.add(`<circle cx="` + p.px(x) + `" cy="` + p.py(y) + `" r="` + p.pl(r) + `"` + p.paint(fill, stroke, w) + `/>`)
}

func (p *petInk) ell(x, y, rx, ry float64, fill, stroke string, w float64) {
	p.add(`<ellipse cx="` + p.px(x) + `" cy="` + p.py(y) + `" rx="` + p.pl(rx) + `" ry="` + p.pl(ry) + `"` + p.paint(fill, stroke, w) + `/>`)
}

func (p *petInk) rect(x, y, w, h, rx float64, fill, stroke string, sw float64) {
	r := ""
	if rx > 0 {
		r = ` rx="` + p.pl(rx) + `"`
	}
	p.add(`<rect x="` + p.px(x) + `" y="` + p.py(y) + `" width="` + p.pl(w) + `" height="` + p.pl(h) + `"` + r + p.paint(fill, stroke, sw) + `/>`)
}

// petArgs is how many numbers each of a path's commands takes.
var petArgs = map[byte]int{'M': 2, 'L': 2, 'T': 2, 'H': 1, 'V': 1, 'C': 6, 'S': 4, 'Q': 4, 'A': 7, 'Z': 0}

// petPlace is a path moved by (x, y) and scaled by k: its numbers are written
// out anew. Small letters are steps from where the pen is, and are only scaled.
func petPlace(d string, x, y, k float64) string {
	if x == 0 && y == 0 && k == 1 {
		return d
	}
	isCmd := func(t string) bool { _, ok := petArgs[t[0]&^0x20]; return ok && len(t) == 1 }
	var b strings.Builder
	f := strings.Fields(d)
	for i := 0; i < len(f); {
		if !isCmd(f[i]) {
			return d // nothing this file writes
		}
		c := f[i][0]
		up := c &^ 0x20
		n := petArgs[up]
		i++
		if b.Len() > 0 {
			b.WriteByte(' ')
		}
		b.WriteByte(c)
		for n > 0 && i+n <= len(f) && !isCmd(f[i]) {
			for j := 0; j < n; j++ {
				v, _ := strconv.ParseFloat(f[i+j], 64)
				isX := j%2 == 0
				if up == 'V' {
					isX = false
				}
				if up == 'A' {
					if j >= 2 && j < 5 { // the turn and the two flags
						b.WriteString(" " + f[i+j])
						continue
					}
					if j < 2 { // radii
						b.WriteString(" " + pn(v*k))
						continue
					}
					isX = j == 5
				}
				switch {
				case c != up:
					v *= k
				case isX:
					v = x + v*k
				default:
					v = y + v*k
				}
				b.WriteString(" " + pn(v))
			}
			i += n
		}
	}
	return b.String()
}

var petCmd = regexp.MustCompile(`([MLCQ])([^MLCQZ]*)`)

// petMirror is a path's other side: the box is 400 wide. Only M, L, C and Q.
func petMirror(d string) string { return petMirrorIn(d, 400) }

// petMirrorIn is a path's other side in something w wide.
func petMirrorIn(d string, w float64) string {
	return petCmd.ReplaceAllStringFunc(d, func(m string) string {
		f := strings.Fields(m[1:])
		for i := range f {
			if i%2 == 0 {
				v, _ := strconv.ParseFloat(f[i], 64)
				f[i] = pn(w - v)
			}
		}
		return m[:1] + " " + strings.Join(f, " ") + " "
	})
}

// both draws a path and its mirror.
func (p *petInk) both(d, fill, stroke string, w float64) {
	p.path(d, fill, stroke, w)
	p.path(petMirror(d), fill, stroke, w)
}

func pts(parts ...any) string { // "M", 12.5, 3, "L", … as a path's words
	var b strings.Builder
	for i, v := range parts {
		if i > 0 {
			b.WriteByte(' ')
		}
		switch t := v.(type) {
		case string:
			b.WriteString(t)
		case float64:
			b.WriteString(pn(t))
		case int:
			b.WriteString(strconv.Itoa(t))
		}
	}
	return b.String()
}

// eyes are dark on a light face; xs are the two middles.
func (p *petInk) eyes(mood string, xs [2]float64, y, rx, ry float64) {
	w := rx + 5
	p.eyesTo(y + ry + 6)
	for i, x := range xs {
		switch mood {
		case "glad":
			p.path(pts("M", x-w, y+8, "Q", x, y-20, x+w, y+8), "", petK, 9)
		case "asleep":
			p.path(pts("M", x-w, y, "Q", x, y+20, x+w, y), "", petK, 9)
		case "wants":
			p.ell(x, y+6, rx-1, ry-3, petK, "", 0)
			p.circ(x-rx*0.3, y+6-ry*0.35, rx*0.34, petP, "", 0)
			// (i is 0 for the eye on the left: the middle of the face lies to its right)
			in, out := x+w, x-w-4
			if i == 1 {
				in, out = x-w, x+w+4
			}
			if p.cross { // cross: the brows fall towards the middle
				p.path(pts("M", out, y-ry-8, "L", in, y-ry+2), "", petK, 8)
			} else { // asking: they rise there. Only a grumpy one looks cross: it never blames
				p.path(pts("M", in, y-ry-8, "L", out, y-ry+2), "", petK, 8)
			}
		default:
			p.ell(x, y, rx, ry, petK, "", 0)
			p.circ(x-rx*0.3, y-ry*0.4, rx*0.38, petP, "", 0)
		}
	}
	if p.specs != "" { // the glasses it was given
		p.specsOn(xs, y+2, math.Max(rx, ry)+9, petK, "")
	} else if p.wise { // round glasses
		r := math.Max(rx, ry) + 9
		p.circ(xs[0], y+2, r, "", petK, 5)
		p.circ(xs[1], y+2, r, "", petK, 5)
		p.path(pts("M", xs[0]+r, y, "Q", (xs[0]+xs[1])/2, y-9, xs[1]-r, y), "", petK, 5)
		p.path(pts("M", xs[0]-r, y, "L", xs[0]-r-13, y-7, "M", xs[1]+r, y, "L", xs[1]+r+13, y-7), "", petK, 5)
	}
}

// eyesTo notes how far down a face's eyes reach (in its own numbers).
func (p *petInk) eyesTo(y float64) {
	if v := p.y + p.k()*y; v > p.eyeLow {
		p.eyeLow = v
	}
}

func (p *petInk) mouth(mood string, x, y, w float64) {
	switch mood {
	case "glad":
		p.path(pts("M", x-w, y, "Q", x, y+w*1.7, x+w, y, "Z"), petK, petK, 5)
	case "asleep":
		p.path(pts("M", x-w*0.6, y+3, "L", x+w*0.6, y+3), "", petK, 5)
	case "wants":
		p.path(pts("M", x-w, y+9, "Q", x, y-5, x+w, y+9), "", petK, 5)
	default:
		p.path(pts("M", x-w, y, "Q", x, y+w, x+w, y), "", petK, 5)
	}
}

// ---------------------------------------------------------------- the kinds

func (p *petInk) owl(mood string) {
	g25, g50 := p.tone("g25"), p.tone("g50")
	for _, x := range []float64{160, 240} {
		p.path(pts("M", x, 400, "L", x-15, 427, "M", x, 400, "L", x, 430, "M", x, 400, "L", x+15, 427), "", petK, 9)
	}
	p.path("M 82 50 Q 132 86 200 82 Q 268 86 318 50 Q 340 130 332 236 C 332 344 280 406 200 406 C 120 406 68 344 68 236 Q 60 130 82 50 Z", g25, petK, 8)
	p.ell(200, 322, 82, 72, petP, "", 0)
	for _, m := range [][2]float64{{160, 292}, {190, 292}, {220, 292}, {145, 322}, {175, 322}, {205, 322}, {235, 322}, {160, 352}, {190, 352}, {220, 352}} {
		p.path(pts("M", m[0], m[1], "q 10 13 20 0"), "", petK, 5)
	}
	p.both("M 70 236 C 40 292 58 352 102 374 C 112 322 106 272 94 238 Z", g50, petK, 8)
	p.circ(146, 172, 64, petP, petK, 8)
	p.circ(254, 172, 64, petP, petK, 8)
	p.eyesTo(216)
	switch mood {
	case "glad":
		p.path("M 120 184 Q 146 148 172 184", "", petK, 10)
		p.path("M 228 184 Q 254 148 280 184", "", petK, 10)
	case "asleep":
		p.path("M 120 170 Q 146 198 172 170", "", petK, 10)
		p.path("M 228 170 Q 254 198 280 170", "", petK, 10)
	case "wants":
		p.circ(152, 190, 26, petK, "", 0)
		p.circ(248, 190, 26, petK, "", 0)
		p.circ(144, 182, 8, petP, "", 0)
		p.circ(240, 182, 8, petP, "", 0)
		// its lids: low towards its beak when it is cross, high there when it asks
		if p.cross {
			p.path("M 88 145 A 64 64 0 0 1 207.8 188.6 Z", g50, petK, 7)
			p.path("M 192.2 188.6 A 64 64 0 0 1 312 145 Z", g50, petK, 7)
		} else {
			p.path("M 84.2 188.6 A 64 64 0 0 1 204 145 Z", g50, petK, 7)
			p.path("M 196 145 A 64 64 0 0 1 315.8 188.6 Z", g50, petK, 7)
		}
	default:
		p.circ(152, 176, 30, petK, "", 0)
		p.circ(248, 176, 30, petK, "", 0)
		p.circ(141, 164, 10, petP, "", 0)
		p.circ(237, 164, 10, petP, "", 0)
	}
	if p.specs != "" { // (its glasses sit in the rounds of its face)
		p.specsOn([2]float64{152, 248}, 178, 41, petK, "")
	}
	p.path("M 184 206 L 216 206 L 200 238 Z", petK, petK, 5)
	if p.wise { // its eyes are glasses already: heavy brows, arched as a kind old one's
		p.both("M 92 124 Q 134 84 190 112", "", petK, 12)
	}
}

func (p *petInk) fox(mood string) {
	g25, g50 := p.tone("g25"), p.tone("g50")
	p.path("M 258 396 C 352 414 398 340 368 268 C 356 240 324 244 320 274 C 322 318 300 342 258 346 Z", g50, petK, 8)
	p.path("M 375 290 C 382 282 376 272 368 268 C 356 240 324 244 320 274 C 320 280 319 286 319 292 Q 334 306 347 293 Q 361 306 375 290 Z", petP, petK, 8)
	p.path("M 148 248 C 102 300 102 404 150 410 L 250 410 C 298 404 298 300 252 248 Z", g25, petK, 8)
	p.path("M 170 262 C 158 322 176 378 200 386 C 224 378 242 322 230 262 Z", petP, "", 0)
	p.ell(170, 406, 27, 16, petP, petK, 8)
	p.ell(230, 406, 27, 16, petP, petK, 8)
	p.both("M 100 162 L 90 32 L 188 98 Z", g25, petK, 8)
	p.both("M 114 128 L 109 68 L 156 100 Z", petK, petK, 4)
	head := "M 90 172 C 90 112 148 86 200 86 C 252 86 310 112 310 172 C 310 222 252 266 200 274 C 148 266 90 222 90 172 Z"
	p.path(head, g25, "", 0)
	p.path("M 92 190 C 140 184 176 206 200 234 C 224 206 260 184 308 190 C 302 228 250 264 200 272 C 150 264 98 228 92 190 Z", petP, "", 0)
	p.path(head, "", petK, 8)
	p.ell(200, 238, 13, 10, petK, "", 0)
	p.eyes(mood, [2]float64{158, 242}, 178, 13, 18)
	switch mood {
	case "glad":
		p.path("M 184 250 Q 200 272 216 250 Z", petK, petK, 5)
	case "wants":
		p.path("M 188 258 Q 200 248 212 258", "", petK, 5)
	default:
		p.path("M 188 252 Q 194 260 200 252 Q 206 260 212 252", "", petK, 5)
	}
}

func (p *petInk) blot(mood string) {
	g75 := p.tone("g75")
	p.ell(160, 414, 32, 14, petK, "", 0)
	p.ell(240, 414, 32, 14, petK, "", 0)
	p.both("M 80 292 C 50 298 42 322 56 338", "", petK, 18)
	drop := "M 246 28 C 236 84 306 150 326 244 C 348 340 286 410 200 410 C 114 410 52 340 74 244 C 92 166 168 112 198 74 C 208 60 226 40 246 28 Z"
	if p.tuck { // its tip is under its hat
		drop = "M 214 84 C 262 92 310 166 326 244 C 348 340 286 410 200 410 C 114 410 52 340 74 244 C 90 170 152 118 188 92 C 196 86 205 83 214 84 Z"
	}
	p.path(drop, petK, petK, 6)
	p.path("M 110 252 C 112 208 134 174 164 150", "", petP, 9)
	p.ell(112, 318, 17, 10, g75, "", 0)
	p.ell(288, 318, 17, 10, g75, "", 0)
	p.eyesTo(306)
	switch mood {
	case "glad":
		p.path("M 126 272 Q 156 230 186 272", "", petP, 11)
		p.path("M 214 272 Q 244 230 274 272", "", petP, 11)
		p.path("M 176 322 Q 200 360 224 322 Z", petP, petP, 5)
	case "asleep":
		p.path("M 126 258 Q 156 290 186 258", "", petP, 11)
		p.path("M 214 258 Q 244 290 274 258", "", petP, 11)
		p.circ(200, 332, 8, petP, "", 0)
	case "wants":
		p.ell(156, 264, 36, 42, petP, "", 0)
		p.ell(244, 264, 36, 42, petP, "", 0)
		p.circ(164, 282, 14, petK, "", 0)
		p.circ(236, 282, 14, petK, "", 0)
		// its lids, of its own ink: low towards the middle when it is cross, high there when it asks
		if p.cross {
			p.path("M 114 246 L 198 278 L 198 214 L 114 214 Z", petK, "", 0)
			p.path("M 286 246 L 202 278 L 202 214 L 286 214 Z", petK, "", 0)
		} else {
			p.path("M 114 274 L 198 244 L 198 214 L 114 214 Z", petK, "", 0)
			p.path("M 286 274 L 202 244 L 202 214 L 286 214 Z", petK, "", 0)
		}
		p.path("M 184 340 Q 200 326 216 340", "", petP, 7)
	default:
		p.ell(156, 262, 36, 42, petP, "", 0)
		p.ell(244, 262, 36, 42, petP, "", 0)
		p.circ(165, 268, 17, petK, "", 0)
		p.circ(235, 268, 17, petK, "", 0)
		p.circ(158, 259, 6, petP, "", 0)
		p.circ(228, 259, 6, petP, "", 0)
		p.path("M 182 326 Q 200 344 218 326", "", petP, 7)
	}
	if p.specs != "" { // glasses of light, as all that is drawn on it
		p.specsOn([2]float64{156, 244}, 264, 43, petP, "")
	} else if p.wise { // glasses of light
		p.path("M 104 262 L 86 252 M 296 262 L 314 252", "", petP, 5)
		p.ell(156, 264, 50, 54, "", petP, 5)
		p.ell(244, 264, 50, 54, "", petP, 5)
	}
}

func (p *petInk) cat(mood string) {
	g25, g50 := p.tone("g25"), p.tone("g50")
	p.path("M 142 396 C 56 412 22 338 52 286 C 64 264 94 272 90 300 C 84 330 104 350 142 350 Z", g25, petK, 8)
	p.path("M 50 318 L 80 322 M 60 352 L 86 344 M 84 384 L 100 362", "", petK, 6)
	p.path("M 150 250 C 106 300 106 404 152 410 L 248 410 C 294 404 294 300 250 250 Z", petP, petK, 8)
	p.ell(172, 406, 27, 16, petP, petK, 8)
	p.ell(228, 406, 27, 16, petP, petK, 8)
	p.both("M 98 164 Q 86 60 110 50 Q 152 68 188 106 Z", g25, petK, 8)
	p.both("M 116 132 Q 110 88 120 78 Q 140 88 160 108 Z", g50, "", 0)
	p.ell(200, 180, 114, 96, g25, petK, 8)
	p.path("M 182 90 L 186 122 M 200 86 L 200 124 M 218 90 L 214 122", "", petK, 7)
	p.both("M 90 168 L 118 174 M 90 196 L 118 194", "", petK, 6)
	p.ell(200, 228, 46, 32, petP, "", 0)
	p.both("M 152 222 L 98 212 M 152 234 L 100 244", "", petK, 4)
	p.path("M 189 212 L 211 212 L 200 225 Z", petK, petK, 4)
	p.eyes(mood, [2]float64{152, 248}, 172, 16, 21)
	if mood == "wants" {
		p.path("M 186 246 Q 200 234 214 246", "", petK, 5)
	} else {
		p.path("M 200 225 Q 191 242 178 234 M 200 225 Q 209 242 222 234", "", petK, 5)
	}
	if mood == "glad" {
		p.path("M 188 240 Q 200 258 212 240 Z", petK, petK, 4)
	}
}

func (p *petInk) hedgehog(mood string) {
	g25, g75 := p.tone("g25"), p.tone("g75")
	p.ell(158, 412, 28, 14, petP, petK, 8)
	p.ell(242, 412, 28, 14, petP, petK, 8)
	const n = 17
	var d strings.Builder
	first := ""
	for i := 0; i <= n*2; i++ {
		a := (212 - float64(i)*(244/float64(n*2))) * math.Pi / 180
		r := 0.8
		if i%2 == 1 {
			r = 1
		}
		pt := pn(200+168*r*math.Cos(a)) + " " + pn(262-172*r*math.Sin(a))
		if i == 0 {
			first = pt
			d.WriteString("M " + pt)
		} else {
			d.WriteString(" L " + pt)
		}
	}
	p.path(d.String()+" C 300 432 100 432 "+first+" Z", g75, petK, 8)
	p.circ(118, 228, 24, g25, petK, 7)
	p.circ(282, 228, 24, g25, petK, 7)
	p.ell(200, 302, 108, 100, petP, petK, 8)
	p.ell(134, 322, 16, 10, g25, "", 0)
	p.ell(266, 322, 16, 10, g25, "", 0)
	p.eyes(mood, [2]float64{160, 240}, 282, 13, 16)
	p.ell(200, 316, 15, 12, petK, "", 0)
	p.mouth(mood, 200, 338, 14)
}

func (p *petInk) tortoise(mood string) {
	g25, g50 := p.tone("g25"), p.tone("g50")
	p.both("M 82 352 C 72 398 88 426 116 426 C 142 426 152 398 144 352 Z", petP, petK, 8)
	p.path("M 56 336 C 56 176 128 100 200 100 C 272 100 344 176 344 336 Z", g25, petK, 8)
	p.path("M 200 164 L 254 188 L 274 262 L 200 292 L 126 262 L 146 188 Z", g50, petK, 6)
	p.path("M 200 102 L 200 164 M 126 262 L 62 286 M 274 262 L 338 286 M 146 188 L 90 170 M 254 188 L 310 170", "", petK, 6)
	p.path("M 48 334 L 352 334 Q 362 366 334 368 L 66 368 Q 38 366 48 334 Z", petP, petK, 8)
	p.ell(200, 332, 80, 72, petP, petK, 8)
	p.ell(146, 348, 14, 9, g25, "", 0)
	p.ell(254, 348, 14, 9, g25, "", 0)
	p.eyes(mood, [2]float64{170, 230}, 320, 12, 15)
	p.mouth(mood, 200, 354, 18)
}

func (p *petInk) worm(mood string) {
	g25, g12 := p.tone("g25"), p.tone("g12")
	body := "M 176 262 C 150 340 196 384 256 384 C 306 384 338 352 346 318"
	p.x -= 22 * p.k() // it leans to its left
	defer func() { p.x += 22 * p.k() }()
	p.path(body, "", petK, 98)
	p.path(body, "", g12, 82)
	p.path("M 130 332 Q 172 346 212 322 M 173 398 Q 206 380 231 340 M 256 343 Q 268 384 256 425 M 291 332 Q 322 356 343 396", "", petK, 5)
	p.path("M 146 100 Q 132 60 112 50", "", petK, 7)
	p.circ(110, 48, 9, petK, "", 0)
	p.path("M 206 100 Q 220 60 240 50", "", petK, 7)
	p.circ(242, 48, 9, petK, "", 0)
	p.circ(176, 196, 98, g25, petK, 8)
	wise, specs := p.wise, p.specs
	if specs != "" { // other glasses than its own: their lenses are as light as its own were
		p.specsOn([2]float64{138, 214}, 192, 33, petK, petP)
	} else {
		p.path("M 104 188 L 81 178 M 248 188 L 271 178 M 172 190 Q 176 184 180 190", "", petK, 7)
		p.circ(138, 192, 34, petP, petK, 7)
		p.circ(214, 192, 34, petP, petK, 7)
	}
	p.wise, p.specs = false, "" // it has always worn glasses
	p.eyes(mood, [2]float64{140, 212}, 194, 11, 14)
	p.wise, p.specs = wise, specs
	p.mouth(mood, 176, 254, 16)
	if wise { // heavy brows instead
		p.path("M 108 150 L 164 140 M 244 150 L 188 140", "", petK, 10)
	}
}

func (p *petInk) bird(mood string) {
	g25, g50 := p.tone("g25"), p.tone("g50")
	p.path("M 286 328 L 374 314 L 366 346 L 380 370 L 300 378 Z", g50, petK, 8)
	for _, x := range []float64{168, 232} {
		p.path(pts("M", x, 392, "L", x, 418, "M", x, 418, "L", x-16, 430, "M", x, 418, "L", x, 434, "M", x, 418, "L", x+16, 430), "", petK, 8)
	}
	p.path("M 186 96 Q 170 52 150 44 M 200 92 Q 200 44 204 28 M 214 96 Q 232 56 254 50", "", petK, 8)
	body := "M 200 88 C 108 88 60 160 60 246 C 60 340 122 400 200 400 C 278 400 340 340 340 246 C 340 160 292 88 200 88 Z"
	p.path(body, petP, "", 0)
	p.path("M 72 186 C 96 118 148 88 200 88 C 252 88 304 118 328 186 C 280 142 120 142 72 186 Z", g50, "", 0)
	p.path("M 120 280 C 128 352 168 390 200 390 C 232 390 272 352 280 280 C 250 256 150 256 120 280 Z", g25, "", 0)
	p.path(body, "", petK, 8)
	p.both("M 62 236 C 34 288 52 342 96 358 C 110 314 104 264 90 234 Z", g50, petK, 8)
	p.ell(116, 226, 16, 10, g25, "", 0)
	p.ell(284, 226, 16, 10, g25, "", 0)
	p.eyes(mood, [2]float64{150, 250}, 190, 15, 19)
	p.path("M 178 212 L 222 212 L 200 244 Z", petP, petK, 7)
	p.path("M 185 222 L 215 222", "", petK, 5)
}

func (p *petInk) hamster(mood string) {
	g25, g50 := p.tone("g25"), p.tone("g50")
	p.ell(150, 412, 30, 13, petP, petK, 8)
	p.ell(250, 412, 30, 13, petP, petK, 8)
	p.circ(112, 112, 34, g25, petK, 8)
	p.circ(288, 112, 34, g25, petK, 8)
	p.circ(112, 112, 15, g50, "", 0)
	p.circ(288, 112, 15, g50, "", 0)
	body := "M 200 84 C 130 84 84 130 80 196 C 44 236 40 330 80 376 C 110 410 160 414 200 414 C 240 414 290 410 320 376 C 360 330 356 236 320 196 C 316 130 270 84 200 84 Z"
	p.path(body, g25, "", 0)
	p.path("M 108 218 C 140 192 176 206 200 224 C 224 206 260 192 292 218 C 342 262 340 360 300 390 C 270 404 130 404 100 390 C 60 360 58 262 108 218 Z", petP, "", 0)
	p.path(body, "", petK, 8)
	p.ell(112, 268, 20, 12, g25, "", 0)
	p.ell(288, 268, 20, 12, g25, "", 0)
	p.eyes(mood, [2]float64{152, 248}, 178, 14, 17)
	p.ell(200, 230, 10, 8, petK, "", 0)
	if mood == "wants" {
		p.path("M 188 254 Q 200 244 212 254", "", petK, 5)
	} else {
		p.path("M 200 238 Q 191 254 178 246 M 200 238 Q 209 254 222 246", "", petK, 5)
	}
	if mood == "glad" {
		p.rect(192, 248, 16, 13, 0, petP, petK, 4)
	}
	if mood != "wants" && mood != "asleep" {
		p.ell(200, 318, 11, 19, petK, "", 0) // a seed
	}
	p.ell(172, 326, 20, 14, petP, petK, 7)
	p.ell(228, 326, 20, 14, petP, petK, 7)
}

func (p *petInk) rabbit(mood string) {
	g25, g50 := p.tone("g25"), p.tone("g50")
	p.circ(298, 364, 28, petP, petK, 8)
	p.both("M 132 154 C 92 92 102 22 138 16 C 172 14 182 92 178 144 Z", petP, petK, 8)
	p.both("M 140 128 C 118 88 122 46 138 42 C 154 44 160 92 158 126 Z", g50, "", 0)
	p.path("M 150 262 C 108 306 106 404 152 410 L 248 410 C 294 404 292 306 250 262 Z", petP, petK, 8)
	p.ell(160, 408, 40, 16, petP, petK, 8)
	p.ell(240, 408, 40, 16, petP, petK, 8)
	p.ell(176, 332, 16, 22, petP, petK, 7)
	p.ell(224, 332, 16, 22, petP, petK, 7)
	p.ell(200, 196, 106, 92, petP, petK, 8)
	p.ell(248, 180, 36, 42, g25, "", 0)
	p.ell(124, 232, 16, 10, g25, "", 0)
	p.ell(276, 232, 16, 10, g25, "", 0)
	p.eyes(mood, [2]float64{154, 246}, 186, 14, 19)
	p.path("M 190 224 L 210 224 L 200 236 Z", petK, petK, 4)
	if mood == "wants" {
		p.path("M 188 256 Q 200 246 212 256", "", petK, 5)
	} else {
		p.path("M 200 236 Q 191 252 178 244 M 200 236 Q 209 252 222 244", "", petK, 5)
	}
	if mood == "calm" || mood == "glad" {
		p.rect(192, 246, 16, 14, 0, petP, petK, 4)
		p.rect(198, 246, 4, 14, 0, petK, "", 0)
	}
}

func (p *petInk) kind(kind, mood string) {
	switch kind {
	case "owl":
		p.owl(mood)
	case "fox":
		p.fox(mood)
	case "blot":
		p.blot(mood)
	case "cat":
		p.cat(mood)
	case "hedgehog":
		p.hedgehog(mood)
	case "tortoise":
		p.tortoise(mood)
	case "worm":
		p.worm(mood)
	case "bird":
		p.bird(mood)
	case "hamster":
		p.hamster(mood)
	default:
		p.rabbit(mood)
	}
}

// ---------------------------------------------------------------- the egg

// egg is what a pet comes in. The ink drop's is black; a crack more for each
// time it was warmed.
func (p *petInk) egg(kind string, crack int) {
	g25, g50 := p.tone("g25"), p.tone("g50")
	shell, line := petP, petK
	if kind == "blot" {
		shell, line = petK, petP
		g25, g50 = p.tone("g75"), p.tone("g50")
	}
	p.ell(200, 424, 96, 10, p.tone("g25"), "", 0) // where it lies
	p.path("M 200 92 C 270 92 322 206 322 294 C 322 374 270 424 200 424 C 130 424 78 374 78 294 C 78 206 130 92 200 92 Z", shell, petK, 8)
	p.ell(152, 206, 20, 26, g25, "", 0)
	p.ell(258, 262, 28, 22, g25, "", 0)
	p.ell(176, 352, 24, 18, g25, "", 0)
	p.circ(244, 168, 11, g50, "", 0)
	p.circ(122, 304, 9, g50, "", 0)
	p.circ(262, 356, 11, g50, "", 0)
	if crack >= 1 {
		p.path("M 148 150 L 178 176 L 160 204 L 192 222", "", line, 6)
	}
	if crack >= 2 {
		p.path("M 262 196 L 238 222 L 262 246 L 236 274 L 258 298", "", line, 6)
	}
	if crack >= 3 {
		p.path("M 82 300 L 112 280 L 140 308 L 170 280 L 200 310 L 230 280 L 260 308 L 290 282 L 319 300", "", line, 7)
		p.path("M 60 150 L 84 168 M 344 150 L 320 168 M 200 30 L 200 62", "", petK, 7) // it moves
	}
}

// ---------------------------------------------------------------- one pet

// petScaleOf is how large a pet of an age stands in its box.
func petScaleOf(age string) float64 {
	switch age {
	case "child":
		return 0.78
	case "young":
		return 0.9
	}
	return 1
}

// petKindSize makes a kind that fills its box smaller, so that the corner of
// the box stays free for the marks of its mood: an owl's tufts reach wide.
var petKindSize = map[string]float64{"owl": 0.92}

// petScale is how large a kind of an age is drawn in its box, on its floor.
func petScale(kind, age string) float64 {
	k := petScaleOf(age)
	if f, ok := petKindSize[kind]; ok {
		k *= f
	}
	return k
}

// one draws a pet into its box of 400 x 440, put at (x, y) with scale s.
func (p *petInk) one(l petLook, x, y int, s float64) {
	p.at(float64(x), float64(y), s, func() { p.inBox(l) })
}

func (p *petInk) inBox(l petLook) {
	p.body(l)
	p.marks(l)
}

// body draws the pet itself, of its age and with the face of its mood.
func (p *petInk) body(l petLook) {
	face := petFaceOf(l.Mood)
	p.cross = l.Mood == "grumpy"
	if l.Mood == "bath" && l.Foam > 0 {
		face = "glad"
	}
	switch l.Age {
	case "egg":
		p.egg(l.Kind, l.Crack)
		return
	case "baby": // in the lower half of its shell
		p.specs, p.tuck = l.Specs, petTucked(l.Kind, l.Hat)
		p.at(64, 36, 0.68, func() {
			p.kind(l.Kind, face)
			p.worn(l, false) // (its neck is in its shell)
		})
		p.specs, p.tuck = "", false
		g50 := p.tone("g50")
		p.path("M 56 316 L 92 286 L 128 318 L 164 286 L 200 318 L 236 286 L 272 318 L 308 286 L 344 316 C 350 388 296 428 200 428 C 104 428 50 388 56 316 Z", petP, petK, 8)
		p.circ(120, 366, 7, g50, "", 0)
		p.circ(168, 394, 5, g50, "", 0)
		p.circ(250, 378, 8, g50, "", 0)
		p.circ(292, 350, 5, g50, "", 0)
	default:
		p.wise, p.specs, p.tuck = l.Age == "wise", l.Specs, petTucked(l.Kind, l.Hat)
		k := petScale(l.Kind, l.Age) // smaller, on the same floor
		p.at(200*(1-k), 432*(1-k), k, func() {
			p.kind(l.Kind, face)
			p.worn(l, true)
		})
		p.wise, p.specs, p.tuck = false, "", false
	}
}

// marks draws what belongs to a mood beside the pet, in the corners of its
// box: the z of its sleep, the sparks of a glad one, a wish, a thermometer.
// Beside it, never on it: where each kind of each age has room for them is
// measured (petMarkAt in petboxes.go).
func (p *petInk) marks(l petLook) {
	if l.Age == "egg" {
		return
	}
	p.marksAt(l, petMarkAt[l.Kind+"/"+l.Age])
}

// A mood's mark stands round the middle of the top right corner of the box
// (moved, for a kind whose ear is there, by what petMarkAt says). A wish is a
// round thought of petWishR, and two small ones lead from it to its head, in
// the one of petTails that has room.
const (
	petCornerX, petCornerY = 350.0, 58.0
	petWishR               = 38.0
)

var petTails = [][2]float64{{-0.707, 0.707}, {-0.5, 0.866}, {-0.866, 0.5}, {-0.259, 0.966}, {-0.966, 0.259}, {0, 1}, {-1, 0}}

// petMarkPlace is where a kind's marks stand: how far its corner is moved, which
// tail a wish has (0: none, else one of petTails), and how far the dust of an
// unwashed one and the two sides of a playing one's marks are moved.
type petMarkPlace struct {
	X, Y, Tail                   int
	DustX, DustY                 int
	LeftX, LeftY, RightX, RightY int
}

func (p *petInk) marksAt(l petLook, m petMarkPlace) {
	ink := petK
	if p.dark {
		ink = petP
	}
	corner := func(fn func()) { p.at(petCornerX+float64(m.X), petCornerY+float64(m.Y), 1, fn) }
	switch l.Mood {
	case "asleep":
		corner(func() {
			p.path("M -26 4 L 0 4 L -26 32 L 0 32", "", ink, 7)
			p.path("M 12 -32 L 30 -32 L 12 -12 L 30 -12", "", ink, 6)
		})
	case "sleepy":
		corner(func() { p.path("M -13 -14 L 13 -14 L -13 14 L 13 14", "", ink, 7) })
	case "glad":
		for _, st := range [][3]float64{{36, 120, 18}, {372, 150, 14}, {352, 60, 10}} {
			p.path(pts("M", st[0], st[1]-st[2], "L", st[0], st[1]+st[2], "M", st[0]-st[2], st[1], "L", st[0]+st[2], st[1]), "", petK, 7)
		}
	case "playing":
		p.at(float64(m.LeftX), float64(m.LeftY), 1, func() { p.path("M 40 196 q -16 22 0 44 M 22 206 q -10 12 0 24", "", petK, 6) })
		p.at(float64(m.RightX), float64(m.RightY), 1, func() { p.path("M 360 196 q 16 22 0 44 M 378 206 q 10 12 0 24", "", petK, 6) })
	case "grumpy": // a cross knot of anger
		corner(func() {
			p.path("M -18 -26 q 12 8 5 20 M 18 -26 q -12 8 -5 20 M -18 26 q 12 -8 5 -20 M 18 26 q -12 -8 -5 -20", "", petK, 7)
		})
	case "sick": // a thermometer, and it is warm
		corner(func() {
			p.at(0, 0, 0.85, func() {
				p.path("M -14 34 L 24 -4", "", petK, 15)
				p.path("M -12 32 L 22 -2", "", petP, 6)
				p.circ(-16, 36, 12, petK, "", 0)
				p.path("M -6 -22 q 7 -9 0 -18 M 12 -30 q 7 -9 0 -18", "", petK, 5)
			})
		})
	case "needs":
		corner(func() {
			p.path("M 0 -36 L 0 12", "", petK, 12)
			p.circ(0, 34, 7, petK, "", 0)
		})
	case "wants": // what it would like, without a word
		corner(func() {
			p.circ(0, 0, petWishR, petP, petK, 7)
			if m.Tail > 0 && m.Tail <= len(petTails) {
				d := petTails[m.Tail-1]
				p.circ(d[0]*(petWishR+14), d[1]*(petWishR+14), 7, petP, petK, 5)
				p.circ(d[0]*(petWishR+30), d[1]*(petWishR+30), 4, petP, petK, 4)
			}
			p.at(0, 0, petWishR/44, func() {
				switch l.Wish {
				case "wash":
					p.path("M 0 -28 C 18 -6 22 4 22 10 A 22 22 0 0 1 -22 10 C -22 4 -18 -6 0 -28 Z", petK, "", 0)
					p.path("M -10 8 q 2 10 10 12", "", petP, 4)
				case "play":
					p.circ(0, 0, 24, petP, petK, 5)
					p.path("M -22 -8 Q 0 -20 22 -8 M -22 10 Q 0 22 22 10", "", petK, 4)
				case "cuddle":
					p.path("M 0 24 C -28 4 -30 -20 -14 -22 C -6 -23 0 -16 0 -10 C 0 -16 6 -23 14 -22 C 30 -20 28 4 0 24 Z", petK, "", 0)
				default:
					p.path("M -25 0 A 25 25 0 0 0 25 0 Z", petK, petK, 5)
					p.path("M -12 -14 q 6 -8 0 -16 M 0 -14 q 6 -8 0 -16 M 12 -14 q 6 -8 0 -16", "", petK, 4)
				}
			})
		})
	}
	if l.Dusty { // it wants a wash: dust rises from it
		p.at(float64(m.DustX), float64(m.DustY), 1, func() {
			p.path("M 44 78 q 9 -10 0 -20 q -9 -10 0 -20 M 70 92 q 9 -10 0 -20 q -9 -10 0 -20 M 22 104 q 8 -9 0 -18 q -8 -9 0 -18", "", ink, 5)
		})
	}
}

// Where each kind wears what it grew up to be: the place under its chin in its
// own box, and how large it is worn there.
var petNecks = map[string][3]float64{"owl": {200, 264, 1}, "fox": {200, 294, 1}, "blot": {200, 374, 1}, "cat": {200, 296, 1}, "hedgehog": {200, 376, 0.8},
	"tortoise": {200, 387, 0.7}, "worm": {176, 302, 1}, "bird": {200, 268, 1}, "hamster": {200, 283, 0.75}, "rabbit": {200, 297, 0.8}}

// emblem is what it wears at its neck, drawn round (0, 0): a bib (round), a
// medal (sporty), a bow tie (neat), a heart (cuddly), a star (bright), a moon
// (dreamy), an open book (bookish). On the ink drop in white.
func (p *petInk) emblem(shape string, onInk bool) {
	ink, paper := petK, petP
	if onInk {
		ink, paper = petP, petK
	}
	switch shape {
	case "round":
		p.path("M -26 -13 Q 0 34 26 -13 Z", paper, ink, 5)
		p.circ(0, 2, 4, ink, "", 0)
	case "sporty":
		p.path("M -17 -17 L 0 2 L 17 -17", "", ink, 6)
		p.circ(0, 13, 13, paper, ink, 5)
		p.path("M 0 7 L 0 19", "", ink, 4)
	case "neat":
		p.path("M 0 0 L -28 -15 L -28 15 Z M 0 0 L 28 -15 L 28 15 Z", ink, ink, 4)
		p.circ(0, 0, 7, paper, ink, 4)
	case "cuddly":
		p.path("M 0 19 C -26 0 -26 -19 -11 -19 C -3 -19 0 -12 0 -8 C 0 -12 3 -19 11 -19 C 26 -19 26 0 0 19 Z", ink, paper, 3)
	case "bright":
		var d []any
		for i := 0; i < 10; i++ {
			r := 21.0
			if i%2 == 1 {
				r = 9
			}
			a := (float64(i)*36 - 90) * math.Pi / 180
			cmd := "L"
			if i == 0 {
				cmd = "M"
			}
			d = append(d, cmd, r*math.Cos(a), r*math.Sin(a))
		}
		p.path(pts(append(d, "Z")...), ink, paper, 3)
	case "dreamy":
		p.path("M 5 -19 A 19 19 0 1 0 17 11 A 15 15 0 1 1 5 -19 Z", ink, paper, 3)
	case "bookish":
		p.path("M 0 -9 Q -13 -17 -27 -12 L -27 13 Q -13 8 0 16 Q 13 8 27 13 L 27 -12 Q 13 -17 0 -9 Z", paper, ink, 5)
		p.path("M 0 -9 L 0 16 M -18 -4 Q -12 -6 -7 -3 M -18 4 Q -12 2 -7 5 M 7 -3 Q 12 -6 18 -4 M 7 5 Q 12 2 18 4", "", ink, 3)
	}
}

func petSVG(w, h int, label, defs, body string) string {
	return `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="` + htmlEscape(label) + `" width="` + strconv.Itoa(w) + `" height="` + strconv.Itoa(h) +
		`" viewBox="0 0 ` + strconv.Itoa(w) + ` ` + strconv.Itoa(h) + `"><defs>` + defs + `</defs>` + body + `</svg>`
}

var petEsc = strings.NewReplacer("&", "&amp;", "<", "&lt;", ">", "&gt;", `"`, "&quot;")

func htmlEscape(s string) string { return petEsc.Replace(s) }

// petPortrait is a pet alone, w pixels wide (and 1.1 times as high).
func petPortrait(w int, l petLook, label string) string {
	w = petSize(w, 40, 1600)
	h := (w*11 + 5) / 10
	// its ink in the middle of the frame, on whole pixels: the pet's own
	// (petboxes.go knows where each one's lies in its box of 400 x 440) and
	// what its mood draws beside it (petInkBox).
	s := float64(w) / 400
	dx, dy := 0.0, 0.0
	if x0, y0, x1, y1, ok := petInkBox(l); ok {
		dx = math.Round((float64(w) - (x0+x1)*s) / 2)
		dy = math.Round((float64(h) - (y0+y1)*s) / 2)
	}
	var p petInk
	p.at(dx, dy, s, func() { p.inBox(l) })
	return petSVG(w, h, label, p.defs(), p.b.String())
}

// petInkBox is where all that is drawn of a look lies in its box of 400 x 440:
// the pet's own ink and the marks of its mood, each as marksAt draws it (a
// line's ink ends half its width past its ends). TestPetPortraitIsInTheMiddle
// holds it against the picture for every kind, age and mood.
func petInkBox(l petLook) (x0, y0, x1, y1 float64, ok bool) {
	b, ok := petBoxOf(l)
	if !ok {
		return 0, 0, 0, 0, false
	}
	x0, y0, x1, y1 = float64(b[0]), float64(b[1]), float64(b[2]), float64(b[3])
	if l.Age == "egg" {
		return x0, y0, x1, y1, true
	}
	add := func(l, t, r, b float64) {
		x0, y0, x1, y1 = math.Min(x0, l), math.Min(y0, t), math.Max(x1, r), math.Max(y1, b)
	}
	m := petMarkAt[l.Kind+"/"+l.Age]
	cx, cy := petCornerX+float64(m.X), petCornerY+float64(m.Y)
	corner := func(l, t, r, b float64) { add(cx+l, cy+t, cx+r, cy+b) }
	switch l.Mood {
	case "asleep":
		corner(-29.5, -35, 33, 35.5)
	case "sleepy":
		corner(-16.5, -17.5, 16.5, 17.5)
	case "glad":
		add(14.5, 46.5, 389.5, 167.5)
	case "playing":
		add(14+float64(m.LeftX), 193+float64(m.LeftY), 43+float64(m.LeftX), 243+float64(m.LeftY))
		add(357+float64(m.RightX), 193+float64(m.RightY), 386+float64(m.RightX), 243+float64(m.RightY))
	case "grumpy":
		corner(-21.5, -29.5, 21.5, 29.5)
	case "sick":
		corner(-23.8, -42.9, 26.8, 40.8)
	case "needs":
		corner(-7, -42, 7, 41)
	case "wants":
		corner(-petWishR-3.5, -petWishR-3.5, petWishR+3.5, petWishR+3.5)
		if m.Tail > 0 && m.Tail <= len(petTails) {
			d := petTails[m.Tail-1]
			corner(d[0]*(petWishR+14)-9.5, d[1]*(petWishR+14)-9.5, d[0]*(petWishR+14)+9.5, d[1]*(petWishR+14)+9.5)
			corner(d[0]*(petWishR+30)-6, d[1]*(petWishR+30)-6, d[0]*(petWishR+30)+6, d[1]*(petWishR+30)+6)
		}
	}
	if l.Dusty {
		add(15.5+float64(m.DustX), 35.5+float64(m.DustY), 77+float64(m.DustX), 106.5+float64(m.DustY))
	}
	return x0, y0, x1, y1, true
}

// petPlain is a pet in its box of 400 x 440 as it is drawn, unmoved: what
// petboxes.go is measured on.
func petPlain(l petLook) string {
	var p petInk
	p.one(l, 0, 0, 1)
	return petSVG(400, 440, "", p.defs(), p.b.String())
}

func petSize(v, least, most int) int {
	if v < least {
		return least
	}
	if v > most {
		return most
	}
	return v
}

// petPlan is where the things of a room of w x h stand.
type petPlan struct {
	u          float64 // the room's scale: 1 at 988 x 800
	floor, rug int     // where the floor begins, and the middle of the rug
	winX, winY int     // the window's corner (120u x 190u)
	shelfX     int     // the shelf's corner (136u wide), as high as shelfY
	shelfY     int
	petX, petY int     // the corner of the pet's box (400s x 440s)
	s          float64 // the pet's scale
}

func petRoomPlan(w, h int, age string) petPlan {
	u := math.Min(float64(w)/988, float64(h)/800)
	r := func(v float64) int { return int(math.Round(v)) }
	pl := petPlan{u: u, floor: r(float64(h) * 0.78), winX: r(30 * u), winY: r(74 * u), shelfX: w - r(164*u), shelfY: r(94 * u), s: 1.6 * u}
	pl.rug = pl.floor + r(76*u)
	if age == "egg" {
		pl.s = u
	}
	pl.petX, pl.petY = r(float64(w)/2-200*pl.s), r(float64(pl.rug)+12*u-430*pl.s)
	return pl
}
