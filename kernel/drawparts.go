package main

// The things that KindleOS can draw from words (drawing.go): each a shape of
// its own on a small sheet, 100 high, its foot at 0 0 and up the negative
// way. Drawn as shadows against the light, with a few light spots: that is
// what E-Ink shows best.

import (
	"fmt"
	"math"
	"strconv"
	"strings"
)

// pen draws one thing at its place.
type pen struct {
	s        *sheet
	ink, mid float64 // its shadow, and a tone between that and the sky
	lit      float64 // what is light on it
	night    bool
	n        int // of birds, which are drawn together
}

func (p *pen) path(d string, g float64) {
	fmt.Fprintf(&p.s.b, `<path d="%s" fill="%s"/>`, d, gray(g))
	if g > 215 && !p.night { // white against a light sky: a thin line around it
		p.stroke(d, 1.1, p.ink)
	}
}
func (p *pen) stroke(d string, w, g float64) {
	fmt.Fprintf(&p.s.b, `<path d="%s" fill="none" stroke="%s" stroke-width="%.1f"/>`, d, gray(g), w)
}
func (p *pen) at(f func(), x, y, k float64) { // a part of it moved and made smaller
	fmt.Fprintf(&p.s.b, `<g transform="translate(%.1f %.1f) scale(%.3f %.3f)">`, x, y, k, k)
	f()
	p.s.b.WriteString("</g>")
}

// glow is the light around a lamp or a flame, by night.
func (p *pen) glow(x, y, r float64) {
	if !p.night {
		return
	}
	for i := 26; i > 0; i-- {
		f := float64(i) / 26
		p.s.circle(x, y, r*f*f, 255, 0.021)
	}
}

// Where a thing stands.
const (
	atSky   = "sky"
	atWater = "water"
	atLand  = "land"  // a building, a tree: behind the animals
	atFront = "front" // near, on the ground
	atTable = "table" // small, of a room
)

type part struct {
	id, name string  // name: "a sailing boat"
	many     string  // "sailing boats"
	words    string  // English and Portuguese, one word each; with + for a pair ("hot+air+balloon")
	where    string  //
	h, w     float64 // how high it is drawn, and how wide against its height
	draw     func(p *pen)
}

func leaf(p *pen, a, l, w, g float64) { // a leaf from 0 0 at an angle
	c, s := math.Cos(a), math.Sin(a)
	at := func(x, y float64) string { return fmt.Sprintf("%.1f %.1f", x*c-y*s, x*s+y*c) }
	p.path("M0 0Q"+at(l*0.4, -w)+" "+at(l, 0)+"Q"+at(l*0.4, w)+" 0 0Z", g)
}

func flowerHead(p *pen, x, y, r float64, n int, petal, heart float64) {
	p.at(func() {
		for i := range n {
			leaf(p, 2*math.Pi*float64(i)/float64(n)+0.2, 100, 24, petal)
		}
		p.s.circle(0, 0, 27, heart, 1)
	}, x, y, r/100)
}

// boughs is a tree in winter, from its trunk to its twigs.
func boughs(p *pen, x, y, a, l, w float64) {
	if w < 0.55 || l < 2 {
		return
	}
	x2, y2 := x+math.Cos(a)*l, y+math.Sin(a)*l
	bx, by := (x+x2)/2+p.s.in(-0.06, 0.06)*l, (y+y2)/2+p.s.in(-0.06, 0.06)*l
	c, s := math.Cos(a+math.Pi/2), math.Sin(a+math.Pi/2)
	w2 := w * 0.7
	p.path(fmt.Sprintf("M%.1f %.1fQ%.1f %.1f %.1f %.1fL%.1f %.1fQ%.1f %.1f %.1f %.1fZ", x+c*w/2, y+s*w/2, bx+c*w*0.42, by+s*w*0.42, x2+c*w2/2, y2+s*w2/2,
		x2-c*w2/2, y2-s*w2/2, bx-c*w*0.42, by-s*w*0.42, x-c*w/2, y-s*w/2), p.ink)
	n := 2
	if w > 3 && p.s.r.Intn(3) == 0 {
		n = 3
	}
	for i := range n {
		side := float64(i*2-1) * p.s.in(0.28, 0.6)
		if n == 3 {
			side = float64(i-1) * p.s.in(0.4, 0.7)
		}
		up := -math.Pi/2 - a
		boughs(p, x2, y2, a+side+up*0.12, l*p.s.in(0.68, 0.86), w2*p.s.in(0.72, 0.95))
	}
}

func treeRound(p *pen) {
	p.path("M-6 1C-4 -14 -4 -26 -7 -40L-20 -54L-16 -57L-4 -46L-2 -62L4 -62L4 -44L16 -56L19 -53L7 -36C5 -24 6 -12 8 1Z", p.ink)
	for i := range 19 { // the edge of the crown, leaf by leaf
		a := 2 * math.Pi * float64(i) / 19
		p.s.circle(math.Cos(a)*32, -68+math.Sin(a)*21, p.s.in(8, 11), p.ink, 1)
	}
	p.s.ellipse(0, -68, 34, 24, p.ink, 1)
	for range 13 { // where the light falls on it
		a, d := p.s.in(0, 2*math.Pi), math.Sqrt(p.s.r.Float64())
		x, y := -7+math.Cos(a)*d*24, -75+math.Sin(a)*d*14
		p.s.circle(x, y, p.s.in(4, 7), p.ink+(p.mid-p.ink)*0.3, 1)
	}
}

func palmShape(p *pen) {
	p.path("M-5 0C-4 -30 2 -56 12 -78L16 -76C8 -54 4 -28 5 0Z", p.ink)
	for i := range 6 {
		y := -10 - float64(i)*11
		p.stroke(fmt.Sprintf("M%.1f %.1fl9 -1", -3.5+float64(i)*1.9, y), 0.9, p.mid)
	}
	for _, a := range []float64{-3.25, -2.75, -2.25, -1.7, -1.1, -0.55, -0.05, 0.45} {
		x2, y2 := 14+math.Cos(a)*38, -78+math.Sin(a)*26+12
		cx, cy := 14+math.Cos(a)*22, -78+math.Sin(a)*30-7
		p.path(fmt.Sprintf("M14 -78Q%.1f %.1f %.1f %.1fQ%.1f %.1f 14 -75Z", cx, cy, x2, y2, cx, cy+11), p.ink)
	}
	p.s.circle(11, -74, 3.4, p.ink, 1)
	p.s.circle(17, -73, 3.4, p.ink, 1)
}

func houseShape(p *pen) {
	p.path("M18 -66L18 -88L28 -88L28 -58Z", p.ink)
	p.path("M-50 -44L0 -82L50 -44L44 -44L44 0L-44 0L-44 -44Z", p.ink)
	p.stroke("M-54 -41L0 -83L54 -41", 5, p.ink)
	for _, x := range []float64{-32, 14} {
		p.s.rect(x, -34, 18, 17, p.lit)
		p.stroke(fmt.Sprintf("M%.1f -34V-17M%.1f -25.5H%.1f", x+9, x, x+18), 1.6, p.ink)
	}
	p.path("M-8 0V-26A8 8 0 0 1 8 -26V0Z", p.mid)
	p.s.circle(5, -13, 1.2, p.ink, 1)
	for i := range 5 { // its smoke
		f := float64(i)
		p.s.circle(24+f*3.4+math.Sin(f*1.7)*3, -94-f*9, 3.2+f*1.5, p.mid, 0.55-f*0.08)
	}
}

func castleShape(p *pen) {
	top := func(x, w, y float64) string { // a tower's battlements
		d := fmt.Sprintf("M%.1f 0V%.1f", x, y)
		n := int(math.Round(w / 5))
		if n%2 == 0 {
			n++
		}
		t := w / float64(n)
		for i := range n {
			if i%2 == 0 {
				d += fmt.Sprintf("V%.1fH%.1f", y-5, x+float64(i+1)*t)
			} else {
				d += fmt.Sprintf("V%.1fH%.1f", y, x+float64(i+1)*t)
			}
		}
		return d + "V0Z"
	}
	p.path(top(-52, 104, -34), p.ink)
	p.path(top(-60, 20, -56), p.ink)
	p.path(top(40, 20, -56), p.ink)
	p.path(top(-22, 22, -70), p.ink)
	p.path("M8 0V-62L18 -88L28 -62V0Z", p.ink)
	p.path("M-13 -75L-11 -75L-11 -96L2 -91L-11 -86Z", p.ink)
	p.path("M-9 0V-14A9 9 0 0 1 9 -14V0Z", p.mid)
	for _, w := range [][2]float64{{-50, -40}, {50, -40}, {-11, -54}, {-11, -36}, {18, -50}, {18, -32}} {
		p.path(fmt.Sprintf("M%.1f %.1fV%.1fA2 2 0 0 1 %.1f %.1fV%.1fZ", w[0]-2, w[1], w[1]-6, w[0]+2, w[1]-6, w[1]), p.lit)
	}
}

func lighthouseShape(p *pen) {
	if p.night {
		for i := range 5 {
			f := float64(i)
			p.s.shape([][2]float64{{0, -86}, {-900, -132 - f*20}, {-900, 2 + f*20}}, 255, 0.045)
			p.s.shape([][2]float64{{0, -86}, {900, -132 - f*20}, {900, 2 + f*20}}, 255, 0.045)
		}
	}
	p.path("M-44 3C-36 -9 -18 -12 0 -12C20 -12 36 -8 48 3Z", p.ink)
	p.path("M-12 -8L-8 -78L8 -78L12 -8Z", p.lit)
	for i := range 3 {
		y := -20 - float64(i)*22
		w0, w1 := 12+(y+8)*4/70, 12+(y-11+8)*4/70
		p.path(fmt.Sprintf("M%.2f %.1fL%.2f %.1fL%.2f %.1fL%.2f %.1fZ", -w0, y, -w1, y-11, w1, y-11, w0, y), p.ink)
	}
	p.s.rect(-11.5, -80.5, 23, 3, p.ink)
	p.s.rect(-6, -92, 12, 12, p.ink)
	p.s.rect(-4.6, -91, 9.2, 10, 255)
	p.stroke("M0 -92V-81", 1.1, p.ink)
	p.path("M-8 -92C-6 -99 6 -99 8 -92Z", p.ink)
	p.stroke("M0 -97V-103", 1.4, p.ink)
	p.stroke("M-11 -80V-85H11V-80M-5.5 -85V-80M5.5 -85V-80", 0.9, p.ink)
	p.glow(0, -86, 34)
}

func windmillShape(p *pen) {
	p.path("M-17 0L-11 -56C-10 -66 10 -66 11 -56L17 0Z", p.ink)
	p.path("M-5 0V-13A5 5 0 0 1 5 -13V0Z", p.mid)
	p.s.rect(-3, -34, 6, 8, p.lit)
	a0 := p.s.in(0.1, 0.7)
	for i := range 4 {
		a := a0 + float64(i)*math.Pi/2
		c, s := math.Cos(a), math.Sin(a)
		at := func(x, y float64) string { return fmt.Sprintf("%.1f %.1f", x*c-y*s, -57+x*s+y*c) }
		p.stroke("M"+at(0, 0)+"L"+at(44, 0), 2.2, p.ink)
		d := ""
		for j := range 8 {
			x := 9 + float64(j)*4.9
			d += "M" + at(x, 0) + "L" + at(x, 10)
		}
		p.stroke(d+"M"+at(9, 5)+"L"+at(43.3, 5)+"M"+at(9, 10)+"L"+at(43.3, 10), 1.1, p.ink)
	}
	p.s.circle(0, -57, 3.6, p.ink, 1)
}

func churchShape(p *pen) {
	p.path("M-12 -30L12 -48L52 -48L56 -28L56 0L-12 0Z", p.ink)
	p.path("M-34 0V-56L-23 -88L-12 -56V0Z", p.ink)
	p.stroke("M-23 -86V-100M-27.5 -95H-18.5", 2, p.ink)
	p.s.circle(-23, -48, 4.6, p.lit, 1)
	for _, x := range []float64{4, 20, 36} {
		p.path(fmt.Sprintf("M%.1f -10V-20A3.5 4.5 0 0 1 %.1f -20V-10Z", x, x+7), p.lit)
	}
	p.path("M-28 0V-12A5 5 0 0 1 -18 -12V0Z", p.mid)
}

func sailShape(p *pen) {
	p.path("M3 -100C14 -76 34 -46 38 -20L3 -20Z", p.lit)
	p.path("M-3 -90L-3 -20L-32 -20C-24 -44 -14 -68 -3 -90Z", p.lit+(p.mid-p.lit)*0.4)
	p.stroke("M0 -102V-10", 2.4, p.ink)
	p.path("M0 -103L13 -99L0 -95Z", p.ink)
	p.path("M-42 -14L42 -14C39 -4 32 3 22 4L-24 4C-34 3 -40 -5 -42 -14Z", p.ink)
}

func catShape(p *pen) {
	p.path("M-17 0C-31 -6 -31 -36 -17 -53C-13 -58 -13 -61 -15 -64C-21 -69 -22 -76 -20 -82L-21 -99L-9 -91C-3 -93 3 -93 9 -91L21 -99L20 -82C22 -76 21 -69 15 -64C13 -61 13 -58 17 -53C31 -36 31 -6 17 0Z", p.ink)
	p.stroke("M12 -4C30 3 47 -2 46 -16C45 -25 36 -26 35 -18", 7, p.ink)
	p.s.circle(35, -18, 3.5, p.ink, 1)
}

func dogShape(p *pen) {
	p.path("M-15 0L-14 -9C-17 -25 -19 -38 -14 -51C-20 -53 -31 -54 -37 -58C-40 -62 -38 -67 -34 -68L-21 -73C-18 -83 -8 -88 1 -86C11 -84 14 -72 11 -61C19 -48 28 -31 30 -14C31 -5 29 0 24 0Z", p.ink)
	p.path("M1 -83C12 -83 17 -69 12 -55C6 -56 1 -68 1 -83Z", p.ink+(p.mid-p.ink)*0.35)
	p.stroke("M24 -4C38 -4 46 -14 41 -27", 6, p.ink)
	p.s.circle(41, -27, 3, p.ink, 1)
	p.s.circle(-17, -70, 1.7, p.lit, 1)
	p.s.rect(-14, -53, 22, 4, p.mid)
}

func foxShape(p *pen) {
	p.path("M16 0C36 4 62 -2 66 -22C68 -35 61 -43 54 -46C56 -32 46 -20 28 -17C19 -15 13 -7 16 0Z", p.ink)
	p.path("M66 -22C68 -35 61 -43 54 -46C55.5 -39 54 -33 50 -28C54 -23 60 -21 66 -22Z", p.lit)
	p.path("M-13 0L-13 -10C-17 -26 -18 -39 -13 -51C-19 -55 -29 -57 -41 -57C-43 -59 -42 -62 -38 -63L-21 -74L-21 -94L-9 -80C-6 -81 -3 -81 -1 -80L8 -93L9 -73C12 -65 10 -58 8 -53C19 -42 26 -28 27 -12C27 -4 25 0 20 0Z", p.ink)
	p.path("M-14 -49C-17 -38 -16 -25 -12 -14C-6 -24 -3 -38 -6 -49Z", p.lit)
	p.path("M-38 -58C-30 -57 -20 -55 -14 -51C-10 -54 -10 -58 -13 -60C-21 -60 -31 -61 -38 -61Z", p.lit)
	p.s.circle(-17, -68, 1.6, p.lit, 1)
	p.s.circle(-41, -59.5, 1.9, p.ink, 1)
}

func deerShape(p *pen) {
	back := p.ink + (p.mid-p.ink)*0.18
	p.path("M-10 -36L-12 -17L-10 0L-6 0L-7 -17L-3 -34Z", back)
	p.path("M15 -36L19 -18L17 0L21 0L24 -18L23 -36Z", back)
	p.path("M-27 -58C-20 -63 -6 -59 8 -60C20 -61 31 -59 33 -51C35 -45 33 -39 32 -34L34 -18L32 0L28 0L28 -17L22 -33C14 -31 -4 -30 -13 -32L-16 -17L-15 0L-19 0L-21 -18L-22 -35C-27 -41 -30 -48 -31 -54Z", p.ink)
	p.path("M-32 -48C-33 -58 -35 -66 -39 -71L-50 -67C-54 -67 -54 -71 -52 -73L-42 -81L-36 -84L-26 -88L-29 -80C-24 -73 -19 -64 -13 -58Z", p.ink)
	p.path("M31 -57L39 -52L33 -46Z", p.lit)
	p.stroke("M-37 -83C-43 -91 -39 -99 -45 -108M-41 -92L-50 -96M-41 -99L-34 -106", 1.9, p.ink)
	p.stroke("M-33 -84C-32 -93 -24 -96 -24 -107M-29 -94L-19 -97", 1.9, p.ink)
	p.s.circle(-41, -76, 1.1, p.lit, 1)
}

func rabbitShape(p *pen) {
	p.path("M-16 0C-25 -1 -23 -8 -15 -10C-19 -20 -19 -30 -14 -36C-25 -37 -30 -46 -25 -54C-21 -61 -12 -62 -6 -59C-10 -74 -9 -90 -3 -95C3 -89 3 -74 1 -59C5 -72 11 -88 19 -90C22 -79 14 -63 6 -52C7 -48 6 -44 4 -41C20 -38 31 -24 29 -8C28 -2 24 0 17 0Z", p.ink)
	p.s.circle(31, -9, 6, p.lit, 1)
	p.s.circle(-16, -50, 1.8, p.lit, 1)
}

func owlShape(p *pen) {
	p.path("M-17 -8C-26 -22 -25 -52 -18 -67L-22 -84L-9 -76C-3 -78 3 -78 9 -76L22 -84L18 -67C25 -52 26 -22 17 -8C9 1 -9 1 -17 -8Z", p.ink)
	for _, x := range []float64{-8.5, 8.5} {
		p.s.circle(x, -63, 7.4, p.lit, 1)
		p.s.circle(x, -63, 3.6, p.ink, 1)
		p.s.circle(x+1.2, -64.2, 1.1, 255, 1)
	}
	p.path("M-2.6 -58L2.6 -58L0 -51Z", p.lit)
	for i := range 3 {
		for j := range 3 - i%2 {
			x := (float64(j) - 1 + float64(i%2)*0.5) * 9
			p.stroke(fmt.Sprintf("M%.1f %.1fq3 4 6 0", x-3, -41+float64(i)*8), 1.5, p.mid)
		}
	}
	p.stroke("M-7 -5V2M-3.5 -4V3M3.5 -4V3M7 -5V2", 1.9, p.mid)
}

// owlOnBranch: a branch comes in from the side, and the owl sits on it.
func branchShape(p *pen) {
	p.path("M-160 -8C-100 -6 -50 2 0 1C30 1 60 -2 92 -14L93 -12C62 3 32 8 0 9C-50 9 -100 4 -160 4Z", p.ink)
	for _, l := range [][3]float64{{60, -4, -0.9}, {74, -8, 0.7}, {88, -13, -0.4}, {-60, 2, 1.1}, {-96, -4, -1.2}, {-120, -5, 0.9}, {38, 3, 1.0}} {
		p.at(func() { leaf(p, l[2], 22, 7, p.ink) }, l[0], l[1], 1)
	}
}

func swanShape(p *pen) {
	g := p.lit
	p.path("M-32 -2C-39 -15 -29 -23 -13 -22C5 -21 14 -34 38 -38C42 -22 38 -6 24 -1C6 4 -20 4 -32 -2Z", g)
	p.path("M-31 -13C-43 -27 -22 -42 -30 -55C-33 -60 -38 -60 -41 -55L-46 -58C-42 -67 -30 -68 -24 -60C-14 -45 -33 -31 -20 -17Z", g)
	p.path("M-41 -61C-48 -60 -53 -54 -57 -50C-50 -48 -43 -49 -39 -53Z", p.ink)
	p.s.circle(-38, -58.5, 1.3, p.ink, 1)
	p.stroke("M-8 -14C6 -12 20 -18 34 -28", 1.4, p.mid)
	p.stroke("M-4 -8C10 -6 22 -10 33 -18", 1.4, p.mid)
}

func duckShape(p *pen) {
	p.path("M-26 0C-35 -8 -32 -17 -22 -19C-28 -26 -25 -37 -15 -37C-5 -37 -2 -28 -6 -20C6 -17 16 -18 34 -28C37 -12 28 1 12 2Z", p.ink)
	p.path("M-24 -31L-36 -26C-34 -23 -28 -23 -23 -25Z", p.mid)
	p.s.circle(-17, -30, 1.8, p.lit, 1)
	p.stroke("M-6 -8C6 -4 18 -8 27 -17", 1.8, p.mid)
}

func whaleShape(p *pen) {
	p.path("M-64 -4C-64 -32 -34 -46 0 -40C24 -36 42 -20 57 -24C60 -33 56 -42 48 -48C60 -50 68 -44 71 -36C76 -44 86 -46 96 -40C88 -36 83 -28 76 -19C62 0 32 6 0 6C-34 6 -64 6 -64 -4Z", p.ink)
	p.path("M-62 -1C-50 -10 -20 -12 14 -4C2 6 -30 6 -46 5C-56 4 -62 3 -62 -1Z", p.lit)
	for i := range 4 {
		p.stroke(fmt.Sprintf("M%.1f %.1fC%.1f %.1f %.1f %.1f %.1f %.1f", -54+float64(i)*3, 1.6-float64(i)*2.4, -36.0, -5-float64(i)*1.2, -14.0, -5-float64(i)*0.9, 6-float64(i)*3, 0.6-float64(i)*1.4), 0.9, p.ink)
	}
	p.s.circle(-42, -17, 2, p.lit, 1)
	p.stroke("M-26 -46C-26 -58 -30 -66 -40 -68M-26 -46C-26 -60 -22 -68 -12 -70M-26 -46V-72", 2.6, map[bool]float64{true: p.lit, false: p.mid}[p.night])
}

func fishShape(p *pen) {
	p.path("M-44 -24C-26 -48 12 -48 32 -28L50 -44C45 -30 45 -18 50 -4L32 -20C12 0 -26 0 -44 -24Z", p.ink)
	p.path("M-6 -44C0 -56 14 -58 22 -52C18 -48 16 -42 16 -38Z", p.ink)
	p.s.circle(-28, -28, 3, p.lit, 1)
	for i := range 3 {
		p.stroke(fmt.Sprintf("M%.1f -35Q%.1f -24 %.1f -13", -12+float64(i)*12, -4+float64(i)*12, -12+float64(i)*12), 1.6, p.mid)
	}
}

func personShape(p *pen) {
	p.s.circle(0, -92.5, 6.6, p.ink, 1)
	p.s.rect(-2.6, -87, 5.2, 7, p.ink)
	p.path("M-4 -82C-11 -80 -14 -75 -15 -66L-18 -44C-18 -41 -14 -40 -13 -43L-10.5 -60L-10 -52L-15 -27L-7 -25L-7.5 0L-1.8 0L-0.6 -24L0.6 -24L1.8 0L7.5 0L7 -25L15 -27L10 -52L10.5 -60L13 -43C14 -40 18 -41 18 -44L15 -66C14 -75 11 -80 4 -82Z", p.ink)
}

func umbrellaOver(p *pen) {
	p.path("M-36 -98C-34 -128 34 -128 36 -98C28 -103 19 -103 12 -98C5 -103 -5 -103 -12 -98C-19 -103 -28 -103 -36 -98Z", p.ink)
	p.stroke("M0 -126V-130", 2, p.ink)
	p.stroke("M12 -100L16 -48", 1.8, p.ink)
}

func umbrellaShape(p *pen) {
	p.path("M-48 -52C-46 -108 46 -108 48 -52C38 -60 26 -60 16 -52C6 -60 -6 -60 -16 -52C-26 -60 -38 -60 -48 -52Z", p.ink)
	p.stroke("M0 -92V-8C0 2 -13 2 -13 -7", 3.4, p.ink)
	p.stroke("M0 -93V-100", 3, p.ink)
	p.stroke("M-16 -54C-14 -76 -6 -88 0 -93C6 -88 14 -76 16 -54", 1.4, p.mid)
}

func bicycleShape(p *pen) {
	for _, x := range []float64{-44, 44} {
		p.s.circle(x, -30, 30, p.ink, 1)
		p.s.circle(x, -30, 27, p.mid+(p.lit-p.mid)*0.45, 1)
		d := ""
		for i := range 6 {
			a := math.Pi * float64(i) / 6
			d += fmt.Sprintf("M%.1f %.1fL%.1f %.1f", x+math.Cos(a)*27, -30+math.Sin(a)*27, x-math.Cos(a)*27, -30-math.Sin(a)*27)
		}
		p.stroke(d, 0.7, p.ink)
		p.s.circle(x, -30, 3, p.ink, 1)
	}
	p.stroke("M-44 -30L-22 -68L22 -68L-4 -30ZM-22 -68L-4 -30M44 -30L18 -80", 3.4, p.ink)
	p.stroke("M-22 -68L-25 -78", 3, p.ink)
	p.path("M-38 -80C-32 -84 -20 -82 -14 -78C-20 -76 -32 -75 -38 -80Z", p.ink)
	p.stroke("M18 -80C22 -86 32 -84 32 -77", 3.2, p.ink)
	p.s.circle(-4, -30, 5.5, p.ink, 1)
}

func rowboatShape(p *pen) {
	p.path("M-60 -34C-38 -22 34 -22 62 -36C56 -6 38 6 0 6C-36 6 -54 -4 -60 -34Z", p.ink)
	p.stroke("M-54 -23C-34 -12 34 -12 57 -25", 1.8, p.mid)
	p.stroke("M-40 -20H-22M8 -19H30", 3, p.ink)
	p.stroke("M10 -34L-38 9", 2.6, p.mid)
}

func shipShape(p *pen) {
	p.path("M-84 -30L86 -30C82 -10 74 2 64 4L-66 4C-76 0 -82 -14 -84 -30Z", p.ink)
	p.s.rect(-52, -46, 96, 16, p.lit)
	p.s.rect(-40, -58, 72, 13, p.lit+(p.mid-p.lit)*0.3)
	for i := range 9 {
		p.s.circle(-46+float64(i)*10.6, -38, 2.2, p.ink, 1)
	}
	for _, x := range []float64{-24, 2} {
		p.path(fmt.Sprintf("M%.1f -57L%.1f -84L%.1f -84L%.1f -57Z", x, x-3, x+11, x+14), p.ink)
		p.s.rect(x-2, -79, 13.5, 6, p.lit)
		for i := range 6 {
			f := float64(i)
			p.s.circle(x+6+f*9, -90-f*6-math.Sin(f)*2, 5+f*2.1, p.mid, 0.42-f*0.05)
		}
	}
	p.stroke("M-70 -30V-66M66 -30V-62", 1.8, p.ink)
}

func tentShape(p *pen) {
	p.path("M-62 0L0 -84L62 0Z", p.ink)
	p.path("M0 -80L-20 0L20 0Z", p.lit)
	p.path("M0 -80L-20 0L-9 0Z", p.mid)
	p.path("M0 -80L20 0L9 0Z", p.mid)
	p.stroke("M0 -84L-5 -92M0 -84L5 -92M-62 0L-76 4M62 0L76 4", 2, p.ink)
}

func fireShape(p *pen) {
	p.glow(0, -34, 120)
	p.path("M0 -96C6 -74 28 -62 28 -34C28 -14 14 -4 0 -4C-14 -4 -28 -14 -28 -34C-28 -48 -20 -54 -16 -66C-10 -60 -8 -56 -8 -50C0 -60 4 -76 0 -96Z", p.lit)
	p.path("M2 -56C6 -44 16 -38 16 -25C16 -13 8 -6 0 -6C-8 -6 -16 -13 -16 -25C-16 -33 -10 -37 -8 -43C-4 -40 -4 -37 -4 -34C2 -40 4 -48 2 -56Z", p.mid)
	p.stroke("M-40 2L34 -12M40 2L-34 -12", 9, p.ink)
	for _, x := range []float64{-40, 40} {
		p.s.circle(x, 2, 4.5, p.ink, 1)
	}
}

func balloonShape(p *pen) {
	p.path("M0 -100C-36 -100 -40 -58 -26 -40C-18 -30 -10 -24 -8 -18L8 -18C10 -24 18 -30 26 -40C40 -58 36 -100 0 -100Z", p.ink)
	p.path("M0 -100C-14 -96 -18 -62 -12 -40C-9 -30 -5 -24 -4 -18L4 -18C5 -24 9 -30 12 -40C18 -62 14 -96 0 -100Z", p.lit)
	p.path("M0 -100C-5 -92 -6 -60 -4 -40C-3 -30 -1.5 -24 -1.2 -18L1.2 -18C1.5 -24 3 -30 4 -40C6 -60 5 -92 0 -100Z", p.ink)
	p.stroke("M-7 -18L-5 -8M7 -18L5 -8", 1, p.ink)
	p.path("M-6 -9H6L5 0H-5Z", p.ink)
}

func kiteShape(p *pen) {
	p.path("M0 -100L26 -66L0 -20L-26 -66Z", p.ink)
	p.path("M0 -100L26 -66L0 -66Z", p.lit)
	p.path("M0 -20L-26 -66L0 -66Z", p.mid)
	p.stroke("M0 -100V-20M-26 -66H26", 1.4, p.ink)
	p.stroke("M0 -20C14 -8 -10 6 4 20C16 32 -6 44 4 58", 1.4, p.ink)
	for _, q := range [][2]float64{{4, -8}, {1, 15}, {6, 36}} {
		p.path(fmt.Sprintf("M%.1f %.1fl-9 -5v10zm0 0l9 -5v10z", q[0], q[1]), p.ink)
	}
}

func rocketShape(p *pen) {
	p.path("M-8 -8C-14 8 -4 18 0 34C4 18 14 8 8 -8Z", 255)
	p.path("M-14 -20L-30 2L-28 -26L-14 -46ZM14 -20L30 2L28 -26L14 -46Z", p.ink)
	p.path("M0 -104C16 -88 20 -58 15 -10L-15 -10C-20 -58 -16 -88 0 -104Z", p.lit)
	p.path("M0 -104C8 -96 13 -86 15.5 -74L-15.5 -74C-13 -86 -8 -96 0 -104Z", p.ink)
	p.s.circle(0, -54, 8.4, p.ink, 1)
	p.s.circle(0, -54, 5.6, p.mid, 1)
	p.s.rect(-15.5, -20, 31, 6, p.ink)
	p.path("M-10 -10H10L7 -4H-7Z", p.ink)
}

func planetShape(p *pen) {
	tilt := func(f func()) {
		p.s.b.WriteString(`<g transform="translate(0 -50) rotate(-18)">`)
		f()
		p.s.b.WriteString("</g>")
	}
	ring := func(from, to float64) {
		for _, q := range [][3]float64{{76, 17, 5}, {64, 13.5, 3.4}} {
			d := ""
			for i := range 41 {
				a := from + (to-from)*float64(i)/40
				c := "L"
				if i == 0 {
					c = "M"
				}
				d += fmt.Sprintf("%s%.1f %.1f", c, math.Cos(a)*q[0], math.Sin(a)*q[1])
			}
			p.stroke(d, q[2], 214)
		}
	}
	tilt(func() { ring(math.Pi, 2*math.Pi) })
	tilt(func() {
		p.s.circle(0, 0, 45, 232, 1)
		for _, b := range [][3]float64{{-26, 7, 200}, {-8, 6, 178}, {10, 9, 206}, {28, 6, 176}} {
			w := math.Sqrt(45*45 - b[0]*b[0])
			w2 := math.Sqrt(45*45 - (b[0]+b[1])*(b[0]+b[1]))
			p.path(fmt.Sprintf("M%.1f %.1fL%.1f %.1fL%.1f %.1fL%.1f %.1fZ", -w, b[0], w, b[0], w2, b[0]+b[1], -w2, b[0]+b[1]), b[2])
		}
		p.path("M8 -44.3A45 45 0 0 1 8 44.3A62 62 0 0 0 8 -44.3Z", 118)
	})
	tilt(func() { ring(0, math.Pi) })
}

func cactusShape(p *pen) {
	p.path("M-9 2V-88C-9 -101 9 -101 9 -88V2Z", p.ink)
	p.path("M-9 -34H-22C-34 -34 -36 -42 -36 -50V-66C-36 -76 -23 -76 -23 -66V-51C-23 -48 -21 -47 -18 -47H-9Z", p.ink)
	p.path("M9 -22H22C34 -22 36 -30 36 -38V-60C36 -70 23 -70 23 -60V-39C23 -36 21 -35 18 -35H9Z", p.ink)
	p.stroke("M-3.4 -4V-88M3.4 -4V-88M-29.5 -62V-50M29.5 -56V-40", 1.2, p.mid)
}

func mushroomShape(p *pen) {
	p.path("M-13 2C-9 -14 -11 -34 -9 -48L9 -48C11 -34 9 -14 13 2C6 6 -6 6 -13 2Z", p.lit)
	p.path("M-50 -44C-48 -82 -24 -98 0 -98C24 -98 48 -82 50 -44C32 -36 -32 -36 -50 -44Z", p.ink)
	for _, c := range [][3]float64{{-24, -66, 7}, {4, -82, 6.4}, {26, -64, 5.6}, {0, -58, 5}, {-38, -50, 3.6}, {40, -50, 3.2}} {
		p.s.circle(c[0], c[1], c[2], p.lit, 1)
	}
}

func tulipShape(p *pen) {
	p.stroke("M0 2C2 -20 -1 -44 0 -64", 3.4, p.ink)
	p.path("M0 0C-22 -10 -26 -32 -22 -48C-12 -38 -2 -22 0 0Z", p.ink)
	p.path("M0 -4C16 -12 22 -26 20 -40C10 -32 2 -20 0 -4Z", p.ink)
	p.path("M0 -62C-20 -62 -20 -84 -17 -100L-7 -88L0 -102L7 -88L17 -100C20 -84 20 -62 0 -62Z", p.ink)
	p.path("M0 -64C-8 -70 -8 -86 0 -99C8 -86 8 -70 0 -64Z", p.mid)
}

func daisyShape(p *pen) {
	p.stroke("M0 2C-3 -22 3 -46 0 -76", 3, p.ink)
	p.at(func() { leaf(p, -2.6, 24, 7, p.ink) }, -1, -26, 1)
	p.at(func() { leaf(p, -0.6, 22, 7, p.ink) }, 0, -38, 1)
	flowerHead(p, 0, -78, 23, 13, p.lit, p.ink)
}

func sunflowerShape(p *pen) {
	p.stroke("M0 2C-3 -22 3 -46 0 -70", 4.4, p.ink)
	p.at(func() { leaf(p, -2.7, 34, 13, p.ink) }, -1, -22, 1)
	p.at(func() { leaf(p, -0.5, 32, 12, p.ink) }, 0, -34, 1)
	flowerHead(p, 0, -74, 28, 17, p.mid+(p.lit-p.mid)*0.5, p.ink)
	p.s.circle(0, -74, 13, p.ink, 1)
}

func reedShape(p *pen) {
	for i := range 7 {
		x := float64(i-3)*7 + p.s.in(-3, 3)
		b, h := p.s.in(-16, 16), p.s.in(66, 100)
		p.stroke(fmt.Sprintf("M%.1f 4Q%.1f %.1f %.1f %.1f", x, x, -h*0.6, x+b, -h), 1.7, p.ink)
		if i%3 == 0 {
			p.s.ellipse(x+b*0.86, -h*0.9, 2.7, 9.5, p.ink, 1)
		}
	}
}

func fernShape(p *pen) {
	for _, f := range [][3]float64{{-1.15, 78, -1}, {-0.62, 96, -1}, {-0.12, 104, 1}, {0.42, 98, 1}, {1.0, 80, 1}} {
		a, l := f[0], f[1]
		at := func(t float64) (float64, float64, float64) { // the rib bends over at its end
			b := a * (0.55 + t*0.95)
			return math.Sin(b) * l * t, -math.Cos(b) * l * t, b
		}
		d := "M0 2"
		for i := 1; i <= 16; i++ {
			x, y, _ := at(float64(i) / 16)
			d += fmt.Sprintf("L%.1f %.1f", x, y)
		}
		p.stroke(d, 1.3, p.ink)
		for i := range 21 {
			t := 0.14 + float64(i)*0.042
			x, y, b := at(t)
			n := 19 * math.Sin(math.Pi*math.Pow(1-t, 0.8)) * 0.95
			for _, m := range []float64{-1, 1} {
				p.at(func() { leaf(p, b-math.Pi/2+m*1.05, 3+n, 1.9+n*0.09, p.ink) }, x, y, 1)
			}
		}
	}
}

func candleShape(p *pen) {
	p.glow(0, -92, 150)
	p.path("M-34 0C-34 7 34 7 34 0L30 -7H-30Z", p.ink)
	p.stroke("M31 -4C48 -8 48 6 33 2", 3, p.ink)
	p.path("M-13 -6V-66C-10 -70 -4 -66 0 -68C5 -70 9 -65 13 -67V-6Z", p.lit)
	p.path("M-13 -66C-10 -70 -9 -58 -8 -50C-10 -47 -13 -49 -13 -53Z", 255)
	p.stroke("M0 -67V-75", 1.8, p.ink)
	p.path("M0 -108C5 -97 9 -92 9 -84C9 -77 5 -73 0 -73C-5 -73 -9 -77 -9 -84C-9 -92 -5 -97 0 -108Z", 255)
	p.path("M0 -91C2 -87 4 -84 4 -81C4 -77 2 -75 0 -75C-2 -75 -4 -77 -4 -81C-4 -84 -2 -87 0 -91Z", p.mid)
}

func lampShape(p *pen) {
	p.glow(0, -84, 74)
	p.path("M-7 2L-4 -8L-2 -10L-1.7 -72H1.7L2 -10L4 -8L7 2Z", p.ink)
	p.stroke("M-9 -66H9", 2, p.ink)
	p.path("M-6 -74L-9 -92H9L6 -74Z", p.lit)
	p.stroke("M-6 -74L-9 -92M6 -74L9 -92M0 -74V-92M-6 -74H6", 1.5, p.ink)
	p.path("M-11 -92L0 -101L11 -92Z", p.ink)
	p.stroke("M0 -100V-105", 1.6, p.ink)
}

func cupShape(p *pen) {
	p.s.ellipse(0, -2, 62, 7, p.ink, 1)
	p.path("M-40 -58H40C40 -28 28 -6 14 -4H-14C-28 -6 -40 -28 -40 -58Z", p.lit)
	p.stroke("M-40 -58H40C40 -28 28 -6 14 -4H-14C-28 -6 -40 -28 -40 -58Z", 2.6, p.ink)
	p.stroke("M39 -50C58 -52 60 -26 31 -24", 5, p.ink)
	p.s.ellipse(0, -58, 40, 6.5, p.ink, 1)
	p.stroke("M-14 -70C-22 -80 -6 -88 -14 -100M4 -70C-4 -82 12 -90 4 -104M20 -70C13 -79 27 -86 20 -97", 2.6, p.mid+(p.lit-p.mid)*0.35)
}

func booksShape(p *pen) {
	y := 0.0
	for i, b := range [][4]float64{{-50, 104, 20, 0}, {-44, 92, 16, 1}, {-52, 98, 22, 2}, {-38, 82, 15, 0}} {
		g := []float64{p.ink, p.mid, p.lit}[int(b[3])]
		y -= b[2]
		p.path(fmt.Sprintf("M%.1f %.1fH%.1fV%.1fH%.1fC%.1f %.1f %.1f %.1f %.1f %.1fZ", b[0], y, b[0]+b[1], y+b[2], b[0], b[0]-5, y+b[2]-3, b[0]-5, y+3, b[0], y), g)
		p.path(fmt.Sprintf("M%.1f %.1fH%.1fV%.1fH%.1fZ", b[0]+4, y+3, b[0]+b[1]+0.5, y+b[2]-3, b[0]+4), 250)
		p.stroke(fmt.Sprintf("M%.1f %.1fH%.1fV%.1fH%.1fC%.1f %.1f %.1f %.1f %.1f %.1fZ", b[0], y, b[0]+b[1], y+b[2], b[0], b[0]-5, y+b[2]-3, b[0]-5, y+3, b[0], y), 1.8, p.ink)
		for j := range 2 {
			p.stroke(fmt.Sprintf("M%.1f %.1fH%.1f", b[0]+8, y+b[2]*(0.38+float64(j)*0.24), b[0]+b[1]-2), 0.7, p.mid)
		}
		_ = i
	}
}

func openBookShape(p *pen) {
	p.path("M0 -6C-22 -16 -54 -14 -70 -6L-70 -52C-52 -60 -22 -60 0 -48C22 -60 52 -60 70 -52L70 -6C54 -14 22 -16 0 -6Z", 252)
	p.stroke("M0 -6C-22 -16 -54 -14 -70 -6L-70 -52C-52 -60 -22 -60 0 -48C22 -60 52 -60 70 -52L70 -6C54 -14 22 -16 0 -6ZM0 -48V-6", 2.6, p.ink)
	for i := range 5 {
		y := -46 + float64(i)*7
		p.stroke(fmt.Sprintf("M-62 %.1fC-46 %.1f -22 %.1f -8 %.1fM62 %.1fC46 %.1f 22 %.1f 8 %.1f", y, y-6, y-6, y+3, y, y-6, y-6, y+3), 1.3, p.mid)
	}
	p.path("M-74 -2C-54 -11 -22 -13 0 -2C22 -13 54 -11 74 -2L74 2H-74Z", p.ink)
}

func trainShape(p *pen) {
	for i := range 8 {
		f := float64(i)
		p.s.circle(-58+f*13, -86-f*7-math.Sin(f*1.3)*4, 8+f*2.6, p.mid+(p.lit-p.mid)*0.5, 0.6-f*0.06)
	}
	p.path("M-78 -14V-46C-78 -54 -72 -58 -64 -58H-10V-74H38V-68H34V-14Z", p.ink)
	p.path("M-64 -57L-67 -80H-49L-52 -57Z", p.ink)
	p.path("M-36 -57C-36 -68 -22 -68 -22 -57Z", p.ink)
	p.s.rect(0, -64, 13, 16, p.lit)
	p.s.rect(18, -64, 11, 16, p.lit)
	p.path("M-78 -14L-92 0H-70V-14Z", p.ink)
	p.s.circle(-80, -47, 4, p.lit, 1)
	for _, w := range [][2]float64{{-58, 9}, {-32, 14}, {0, 14}, {26, 9}} {
		p.s.circle(w[0], -w[1], w[1], p.ink, 1)
		p.s.circle(w[0], -w[1], w[1]*0.62, p.mid, 1)
		p.s.circle(w[0], -w[1], w[1]*0.24, p.ink, 1)
	}
	p.stroke("M-32 -12H0", 3, p.lit)
	p.path("M44 -10V-60H128V-10Z", p.ink)
	for i := range 4 {
		p.s.rect(51+float64(i)*19, -50, 13, 18, p.lit)
	}
	for _, x := range []float64{60, 112} {
		p.s.circle(x, -8, 8, p.ink, 1)
		p.s.circle(x, -8, 3.6, p.mid, 1)
	}
	p.stroke("M34 -14H44", 3, p.ink)
	p.stroke("M-110 1.6H146", 3, p.ink)
}

func planeShape(p *pen) {
	p.path("M-70 -52C-74 -58 -66 -64 -52 -64H34L54 -88H64L56 -62C64 -60 66 -54 60 -52C40 -48 -46 -46 -70 -52Z", p.ink)
	p.path("M-14 -56L22 -20H34L18 -56Z", p.ink)
	p.path("M-10 -62L16 -82H25L12 -62Z", p.ink)
	for i := range 7 {
		p.s.circle(-40+float64(i)*10, -58.5, 1.7, p.lit, 1)
	}
}

func snowmanShape(p *pen) {
	for _, c := range [][3]float64{{0, -22, 25}, {0, -55, 18}, {0, -80, 13}} {
		p.s.circle(c[0], c[1], c[2]+1.5, p.ink, 1)
		p.s.circle(c[0], c[1], c[2], 252, 1)
	}
	p.stroke("M-16 -60L-40 -74M-34 -70L-42 -66M16 -60L40 -72M34 -69L43 -64", 2.2, p.ink)
	p.s.circle(-4.4, -83, 1.7, p.ink, 1)
	p.s.circle(4.4, -83, 1.7, p.ink, 1)
	p.path("M0 -80L15 -77L0 -76Z", p.mid)
	for i := range 3 {
		p.s.circle(0, -62+float64(i)*8, 1.8, p.ink, 1)
	}
	p.path("M-13 -72C-6 -67 6 -67 13 -72L13 -66C6 -62 -6 -62 -13 -66Z", p.ink)
	p.path("M6 -66L14 -48L7 -46L1 -64Z", p.ink)
	p.s.rect(-17, -93, 34, 3.4, p.ink)
	p.s.rect(-10, -110, 20, 18, p.ink)
}

func pumpkinShape(p *pen) {
	for _, x := range []float64{-34, 34, -18, 18, 0} {
		p.s.ellipse(x, -36, 24, 37, p.ink, 1)
		p.stroke(fmt.Sprintf("M%.1f -72C%.1f -54 %.1f -18 %.1f 0", x*0.55, x*1.25, x*1.25, x*0.55), 1.4, p.mid)
	}
	p.path("M-5 -70C-4 -80 0 -86 8 -92L14 -86C8 -82 6 -78 6 -70Z", p.ink)
	p.path("M-30 -46L-10 -46L-20 -60ZM30 -46L10 -46L20 -60ZM-32 -30C-16 -22 16 -22 32 -30C26 -10 -26 -10 -32 -30Z", p.lit)
	p.path("M-14 -26H-6V-20H-14ZM8 -15H15V-22H8Z", p.ink)
}

func heartShape(p *pen) {
	p.path("M0 -4C-48 -36 -54 -62 -46 -80C-38 -98 -12 -100 0 -76C12 -100 38 -98 46 -80C54 -62 48 -36 0 -4Z", p.ink)
}

func vaseShape(p *pen) {
	p.path("M-15 -44C-10 -36 -30 -30 -26 -12C-24 0 -14 2 0 2C14 2 24 0 26 -12C30 -30 10 -36 15 -44Z", p.lit)
	p.stroke("M-15 -44C-10 -36 -30 -30 -26 -12C-24 0 -14 2 0 2C14 2 24 0 26 -12C30 -30 10 -36 15 -44Z", 2.2, p.ink)
	p.stroke("M-26 -16C-10 -10 10 -10 26 -16M-26.5 -21C-10 -15 10 -15 26.5 -21", 1.4, p.ink)
	for _, f := range [][3]float64{{-24, -78, 13}, {20, -84, 14}, {-3, -96, 14}, {34, -62, 10}, {-38, -58, 10}, {2, -66, 11}} {
		p.stroke(fmt.Sprintf("M%.1f -44Q%.1f %.1f %.1f %.1f", f[0]*0.22, f[0]*0.3, f[1]*0.8, f[0], f[1]), 1.6, p.ink)
	}
	for i, f := range [][3]float64{{-24, -78, 13}, {20, -84, 14}, {-3, -96, 14}, {34, -62, 10}, {-38, -58, 10}, {2, -66, 11}} {
		petal := p.lit
		if i%2 == 1 {
			petal = p.mid
		}
		p.s.circle(f[0], f[1], f[2]*0.7, p.ink, 1)
		flowerHead(p, f[0], f[1], f[2], 9, petal, p.ink)
	}
	for _, l := range [][3]float64{{-10, -48, -2.6}, {11, -48, -0.5}, {-4, -50, -2.0}, {6, -50, -1.1}} {
		p.at(func() { leaf(p, l[2], 24, 6, p.ink) }, l[0], l[1], 1)
	}
}

func teapotShape(p *pen) {
	p.stroke("M40 -52C66 -58 66 -14 36 -14", 6, p.ink)
	p.path("M-38 -22C-52 -28 -52 -48 -66 -56L-58 -62C-42 -56 -42 -44 -32 -44Z", p.ink)
	p.path("M-30 -58C-46 -40 -44 -10 -26 0H26C44 -10 46 -40 30 -58Z", p.ink)
	p.path("M-24 -60C-18 -72 18 -72 24 -60Z", p.ink)
	p.stroke("M-28 -59H28", 1.8, p.lit)
	p.s.circle(0, -74, 5, p.ink, 1)
	p.path("M-32 -36C-32 -44 -28 -50 -24 -53C-26 -42 -26 -30 -24 -20C-30 -24 -32 -30 -32 -36Z", p.mid)
	p.stroke("M-64 -68C-70 -78 -58 -84 -64 -94", 2.4, p.mid)
}

func lanternShape(p *pen) {
	p.glow(0, -38, 110)
	p.stroke("M-15 -80C-15 -104 15 -104 15 -80", 2.6, p.ink)
	p.path("M-14 -80H14L20 -68H-20Z", p.ink)
	p.s.rect(-17, -68, 34, 58, p.lit)
	p.stroke("M-17 -68V-10M17 -68V-10M0 -68V-58M0 -22V-10", 3, p.ink)
	p.path("M-22 -10H22V0H-22Z", p.ink)
	p.path("M0 -58C4 -48 9 -44 9 -35C9 -27 5 -22 0 -22C-5 -22 -9 -27 -9 -35C-9 -44 -4 -48 0 -58Z", 255)
	p.stroke("M0 -58C4 -48 9 -44 9 -35C9 -27 5 -22 0 -22C-5 -22 -9 -27 -9 -35C-9 -44 -4 -48 0 -58Z", 1.6, p.ink)
}

func bearShape(p *pen) {
	p.path("M-28 0C-42 -10 -40 -44 -24 -58C-28 -62 -30 -70 -28 -76C-35 -80 -34 -91 -26 -92C-21 -93 -17 -90 -16 -87C-6 -91 6 -91 16 -87C17 -90 21 -93 26 -92C34 -91 35 -80 28 -76C30 -70 28 -62 24 -58C40 -44 42 -10 28 0Z", p.ink)
	p.s.ellipse(0, -28, 19, 22, p.ink+(p.mid-p.ink)*0.3, 1)
	p.s.ellipse(0, -66, 10, 7.6, p.mid, 1)
	p.s.ellipse(0, -69.5, 4, 2.8, p.ink, 1)
	p.s.circle(-11, -75, 1.9, p.lit, 1)
	p.s.circle(11, -75, 1.9, p.lit, 1)
	p.s.ellipse(-24, -5, 13, 7.6, p.ink, 1)
	p.s.ellipse(24, -5, 13, 7.6, p.ink, 1)
}

func penguinShape(p *pen) {
	p.path("M0 -98C-14 -98 -18 -86 -17 -74C-28 -62 -32 -40 -30 -20C-29 -8 -20 0 0 0C20 0 29 -8 30 -20C32 -40 28 -62 17 -74C18 -86 14 -98 0 -98Z", p.ink)
	p.path("M0 -70C-14 -66 -20 -46 -19 -26C-18 -10 -10 -4 0 -4C10 -4 18 -10 19 -26C20 -46 14 -66 0 -70Z", 250)
	p.path("M-26 -58C-38 -44 -42 -30 -38 -20C-32 -26 -28 -36 -26 -46ZM26 -58C38 -44 42 -30 38 -20C32 -26 28 -36 26 -46Z", p.ink)
	p.s.circle(-6, -85, 2.4, 250, 1)
	p.s.circle(6, -85, 2.4, 250, 1)
	p.path("M-5 -80L5 -80L0 -72Z", p.mid)
	p.path("M-20 0C-18 -6 -4 -6 -3 0ZM20 0C18 -6 4 -6 3 0Z", p.mid)
}

func turtleShape(p *pen) {
	p.path("M-58 -22C-68 -22 -76 -28 -74 -38C-72 -46 -60 -46 -54 -38L-44 -26Z", p.ink)
	p.path("M-40 -14L-46 0H-30L-26 -14ZM24 -14L30 0H46L38 -14ZM46 -14L62 -8L46 -8Z", p.ink)
	p.path("M-50 -12C-48 -50 -20 -64 0 -64C22 -64 48 -50 52 -12Z", p.ink)
	p.stroke("M-22 -58L-14 -36L14 -36L22 -58M-14 -36L-26 -13M14 -36L26 -13M-14 -36L-46 -28M14 -36L47 -28", 2, p.mid)
	p.s.circle(-66, -38, 1.7, p.lit, 1)
}

func hedgehogShape(p *pen) {
	d := "M-34 -4"
	for i := range 15 {
		a := math.Pi*1.06 + math.Pi*0.98*float64(i)/14
		b := a + math.Pi*0.035
		d += fmt.Sprintf("L%.1f %.1fL%.1f %.1f", 6+math.Cos(a)*48, -12+math.Sin(a)*50, 6+math.Cos(b)*38, -12+math.Sin(b)*40)
	}
	p.path(d+"L46 0H-20Z", p.ink)
	p.path("M-30 -36C-46 -32 -56 -20 -68 -12C-68 -6 -60 -2 -50 0H-14C-12 -16 -18 -30 -30 -36Z", p.mid)
	p.s.circle(-68, -11, 3.4, p.ink, 1)
	p.s.circle(-46, -19, 2.4, p.ink, 1)
	p.stroke("M-24 0V3M-10 0V3M22 0V3M34 0V3", 5, p.ink)
}

func snailShape(p *pen) {
	p.path("M-62 0C-70 -2 -70 -14 -64 -24C-60 -32 -48 -32 -44 -24C-40 -14 -30 -10 -10 -10H56C62 -8 66 -4 68 0Z", p.ink)
	p.stroke("M-60 -28L-70 -46M-52 -30L-54 -48", 2.4, p.ink)
	p.s.circle(-70, -47, 2.8, p.ink, 1)
	p.s.circle(-54, -49, 2.8, p.ink, 1)
	p.s.circle(10, -38, 33, p.ink, 1)
	d := ""
	for i := range 60 {
		a := float64(i) * 0.26
		r := 27 - float64(i)*0.43
		c := "L"
		if i == 0 {
			c = "M"
		}
		d += fmt.Sprintf("%s%.1f %.1f", c, 10+math.Cos(a+1.2)*r, -38+math.Sin(a+1.2)*r)
	}
	p.stroke(d, 3, p.lit)
}

func mouseShape(p *pen) {
	p.path("M-48 -14C-40 -30 -28 -40 -8 -46C16 -52 40 -34 40 -14C40 -4 34 0 26 0H-30C-40 0 -48 -6 -48 -14Z", p.ink)
	p.s.circle(-12, -46, 13, p.ink, 1)
	p.s.circle(-12, -46, 8, p.mid, 1)
	p.s.circle(-30, -23, 2.4, p.lit, 1)
	p.s.circle(-48, -13, 3, p.ink, 1)
	p.stroke("M36 -6C60 2 66 -20 88 -10", 3, p.ink)
}

func sheepShape(p *pen) {
	p.stroke("M-22 -24V0M-10 -22V0M16 -22V0M28 -24V0", 6, p.ink)
	for _, c := range [][3]float64{{-26, -44, 17}, {-10, -56, 18}, {10, -58, 18}, {28, -48, 17}, {30, -34, 15}, {10, -30, 18}, {-14, -30, 17}, {-30, -34, 13}, {0, -44, 24}} {
		p.s.circle(c[0], c[1], c[2]+1.6, p.ink, 1)
	}
	for _, c := range [][3]float64{{-26, -44, 17}, {-10, -56, 18}, {10, -58, 18}, {28, -48, 17}, {30, -34, 15}, {10, -30, 18}, {-14, -30, 17}, {-30, -34, 13}, {0, -44, 24}} {
		p.s.circle(c[0], c[1], c[2], 250, 1)
	}
	p.path("M-36 -66C-48 -68 -60 -58 -62 -44C-62 -36 -54 -34 -48 -38C-40 -42 -34 -52 -34 -60Z", p.ink)
	p.path("M-38 -64C-32 -70 -24 -68 -22 -62C-28 -60 -34 -60 -38 -64Z", p.ink)
	p.s.circle(-49, -55, 1.7, p.lit, 1)
}

func horseShape(p *pen) {
	back := p.ink + (p.mid-p.ink)*0.18
	p.path("M-16 -38L-20 -18L-17 0L-11 0L-13 -18L-7 -36ZM22 -40L30 -20L26 0L32 0L36 -20L32 -42Z", back)
	p.path("M-34 -62C-22 -68 -4 -62 10 -63C26 -65 38 -62 41 -52C42 -44 39 -38 38 -34L43 -18L40 0L34 0L36 -17L28 -34C16 -30 -6 -29 -16 -33L-23 -18L-21 0L-27 0L-30 -18L-29 -38C-34 -44 -36 -52 -36 -58Z", p.ink)
	p.path("M-37 -52C-38 -62 -42 -70 -46 -74L-59 -64C-64 -62 -68 -66 -66 -71L-54 -88C-50 -94 -46 -96 -42 -97L-40 -104L-35 -97C-26 -90 -18 -76 -12 -61Z", p.ink)
	p.path("M-37 -100C-26 -98 -14 -84 -8 -64C-12 -60 -16 -60 -18 -62C-22 -76 -30 -88 -38 -95Z", p.ink+(p.mid-p.ink)*0.4)
	p.path("M39 -58C52 -58 56 -44 52 -22C48 -26 46 -30 44 -36C44 -44 42 -50 37 -54Z", p.ink)
	p.s.circle(-50, -84, 1.5, p.lit, 1)
}

func elephantShape(p *pen) {
	back := p.ink + (p.mid-p.ink)*0.2
	p.path("M-14 -30V0H2V-30ZM26 -30V0H42V-30Z", back)
	p.path("M-52 -58C-50 -80 -34 -86 -20 -82C0 -92 40 -90 54 -66C62 -52 58 -30 56 0H40C40 -14 38 -22 32 -26C18 -22 -4 -22 -12 -26C-14 -18 -14 -10 -14 0H-30C-30 -14 -30 -24 -32 -34C-40 -34 -46 -32 -48 -28C-52 -20 -50 -8 -56 0C-62 6 -72 4 -72 -4C-70 -8 -66 -6 -64 -8C-60 -14 -62 -26 -60 -36C-60 -44 -54 -50 -52 -58Z", p.ink)
	p.path("M-24 -78C-8 -80 4 -66 0 -48C-4 -36 -18 -36 -26 -44C-32 -52 -34 -72 -24 -78Z", p.ink+(p.mid-p.ink)*0.45)
	p.path("M-50 -38C-58 -34 -66 -36 -72 -42C-64 -30 -54 -28 -46 -32Z", p.lit)
	p.s.circle(-42, -62, 2, p.lit, 1)
	p.stroke("M56 -58C64 -50 64 -38 62 -30", 2.4, p.ink)
}

func butterflyShape(p *pen) {
	for _, m := range []float64{1, -1} {
		fmt.Fprintf(&p.s.b, `<g transform="scale(%.0f 1)">`, m)
		p.path("M2 -52C12 -84 40 -100 56 -88C68 -76 50 -50 2 -46Z", p.ink)
		p.path("M2 -46C36 -44 48 -28 40 -14C30 0 8 -14 2 -40Z", p.ink)
		p.path("M12 -56C22 -76 40 -86 48 -80C54 -72 40 -58 12 -52Z", p.lit)
		p.path("M10 -40C28 -40 36 -30 32 -20C24 -12 14 -22 10 -40Z", p.mid)
		p.stroke("M0 -66C4 -78 10 -84 16 -86", 1.5, p.ink)
		p.s.b.WriteString("</g>")
	}
	p.s.ellipse(0, -46, 3.2, 21, p.ink, 1)
}

func benchShape(p *pen) {
	for i := range 3 {
		p.s.rect(-70, -78+float64(i)*13, 140, 8, p.ink)
	}
	p.s.rect(-76, -36, 152, 8, p.ink)
	p.stroke("M-58 -78V0M58 -78V0M-70 -30L-74 0M70 -30L74 0M-76 -50H-60M76 -50H60", 5, p.ink)
}

func fenceShape(p *pen) {
	for i := range 9 {
		x := -128 + float64(i)*32
		p.path(fmt.Sprintf("M%.1f 6V-84L%.1f -98L%.1f -84V6Z", x-9, x, x+9), p.ink)
	}
	p.s.rect(-150, -72, 300, 9, p.ink)
	p.s.rect(-150, -34, 300, 9, p.ink)
}

func carShape(p *pen) {
	p.path("M-88 -16C-90 -32 -82 -40 -64 -42L-52 -44C-40 -64 -30 -70 -10 -70H18C36 -70 46 -58 54 -46C74 -44 86 -40 88 -28V-14H-86Z", p.ink)
	p.path("M-42 -46C-34 -58 -28 -62 -14 -62H-4V-46ZM4 -46V-62H16C28 -62 36 -56 42 -46Z", p.lit)
	for _, x := range []float64{-52, 50} {
		p.s.circle(x, -14, 17, p.ink, 1)
		p.s.circle(x, -14, 8, p.mid, 1)
	}
	p.s.circle(-84, -30, 4, p.lit, 1)
}

func ghostShape(p *pen) {
	p.path("M-32 0C-36 -40 -36 -98 0 -98C36 -98 36 -40 32 0C24 -10 18 -10 12 0C6 -10 -6 -10 -12 0C-18 -10 -24 -10 -32 0Z", 250)
	p.stroke("M-32 0C-36 -40 -36 -98 0 -98C36 -98 36 -40 32 0C24 -10 18 -10 12 0C6 -10 -6 -10 -12 0C-18 -10 -24 -10 -32 0Z", 2.4, p.ink)
	p.s.ellipse(-10, -66, 4.4, 7, p.ink, 1)
	p.s.ellipse(10, -66, 4.4, 7, p.ink, 1)
	p.s.ellipse(0, -48, 5, 7, p.ink, 1)
}

func flockShape(p *pen) {
	at := [][3]float64{{0, -50, 26}, {-52, -26, 21}, {44, -76, 23}, {-28, -84, 17}, {70, -38, 18}, {-84, -62, 15}, {24, -14, 16}, {98, -72, 13}, {-6, -112, 14}, {-108, -16, 13}, {62, -108, 12}, {116, -30, 12}}
	n := p.n
	if n < 1 {
		n = 5
	}
	for _, b := range at[:min(n, len(at))] {
		w := b[2]
		if n == 1 {
			w = 48
		}
		p.path(fmt.Sprintf("M%.1f %.1fC%.1f %.1f %.1f %.1f %.1f %.1fC%.1f %.1f %.1f %.1f %.1f %.1fC%.1f %.1f %.1f %.1f %.1f %.1fC%.1f %.1f %.1f %.1f %.1f %.1fZ",
			b[0]-w, b[1]-w*0.25, b[0]-w*0.7, b[1]-w*0.75, b[0]-w*0.25, b[1]-w*0.5, b[0], b[1],
			b[0]+w*0.25, b[1]-w*0.5, b[0]+w*0.7, b[1]-w*0.75, b[0]+w, b[1]-w*0.25,
			b[0]+w*0.65, b[1]-w*0.5, b[0]+w*0.3, b[1]-w*0.25, b[0], b[1]+w*0.22,
			b[0]-w*0.3, b[1]-w*0.25, b[0]-w*0.65, b[1]-w*0.5, b[0]-w, b[1]-w*0.25), p.ink)
	}
}

func appleShape(p *pen) {
	p.path("M0 -72C-14 -84 -44 -80 -44 -46C-44 -20 -24 4 0 -4C24 4 44 -20 44 -46C44 -80 14 -84 0 -72Z", p.ink)
	p.stroke("M0 -72C0 -84 4 -92 12 -98", 3.6, p.ink)
	p.at(func() { leaf(p, -0.3, 32, 9, p.ink) }, 3, -84, 1)
	p.path("M-32 -56C-30 -66 -22 -70 -16 -70C-22 -62 -26 -52 -28 -42C-31 -46 -33 -50 -32 -56Z", p.lit)
}

var drawParts = []part{
	{"cat", "a cat", "cats", "cat cats kitten kittens gato gatos gata gatinho gatinha", atFront, 190, 0.7, catShape},
	{"dog", "a dog", "dogs", "dog dogs puppy puppies cão cães cachorro cachorros cachorrinho", atFront, 200, 0.85, dogShape},
	{"fox", "a fox", "foxes", "fox foxes raposa raposas", atFront, 190, 1.1, foxShape},
	{"deer", "a deer", "deer", "deer stag doe elk reindeer veado veados cervo corça rena", atFront, 300, 0.95, deerShape},
	{"rabbit", "a rabbit", "rabbits", "rabbit rabbits bunny bunnies hare coelho coelhos coelhinho lebre", atFront, 150, 0.7, rabbitShape},
	{"owl", "an owl", "owls", "owl owls coruja corujas mocho", atFront, 190, 0.46, owlShape},
	{"bear", "a bear", "bears", "bear bears urso ursos ursinho", atFront, 230, 0.85, bearShape},
	{"penguin", "a penguin", "penguins", "penguin penguins pinguim pinguins", atFront, 190, 0.8, penguinShape},
	{"turtle", "a turtle", "turtles", "turtle turtles tortoise tartaruga tartarugas", atFront, 160, 1.35, turtleShape},
	{"hedgehog", "a hedgehog", "hedgehogs", "hedgehog hedgehogs ouriço ouriços", atFront, 150, 1.25, hedgehogShape},
	{"snail", "a snail", "snails", "snail snails caracol caracóis", atFront, 140, 1.4, snailShape},
	{"mouse", "a mouse", "mice", "mouse mice rato ratinho ratos", atFront, 110, 1.4, mouseShape},
	{"sheep", "a sheep", "sheep", "sheep lamb lambs ovelha ovelhas cordeiro", atFront, 170, 1.3, sheepShape},
	{"horse", "a horse", "horses", "horse horses pony cavalo cavalos", atFront, 290, 1.15, horseShape},
	{"elephant", "an elephant", "elephants", "elephant elephants elefante elefantes", atFront, 320, 1.4, elephantShape},
	{"butterfly", "a butterfly", "butterflies", "butterfly butterflies borboleta borboletas", atSky, 130, 1.2, butterflyShape},
	{"birds", "birds", "birds", "bird birds gull gulls seagull seagulls swallow swallows pássaro pássaros ave aves gaivota gaivotas andorinha andorinhas", atSky, 150, 1.9, flockShape},
	{"swan", "a swan", "swans", "swan swans cisne cisnes", atWater, 210, 0.95, swanShape},
	{"duck", "a duck", "ducks", "duck ducks duckling ducklings goose geese pato patos patinho", atWater, 170, 0.7, duckShape},
	{"whale", "a whale", "whales", "whale whales baleia baleias", atWater, 270, 1.6, whaleShape},
	{"fish", "a fish", "fish", "fish fishes peixe peixes", atWater, 170, 0.92, fishShape},
	{"person", "a person", "people", "person people man woman boy girl child children somebody someone figure traveller wanderer walker reader pessoa pessoas homem mulher rapaz rapariga menino menina criança crianças alguém", atFront, 260, 0.4, personShape},
	{"umbrella", "an umbrella", "umbrellas", "umbrella umbrellas guarda-chuva guarda-chuvas chapéu-de-chuva sombrinha", atFront, 220, 1.0, umbrellaShape},
	{"bicycle", "a bicycle", "bicycles", "bicycle bicycles bike bikes bicicleta bicicletas", atFront, 210, 1.8, bicycleShape},
	{"bench", "a bench", "benches", "bench benches banco+de+jardim", atFront, 140, 1.9, benchShape},
	{"fence", "a fence", "fences", "fence fences cerca vedação", atFront, 110, 3.0, fenceShape},
	{"tent", "a tent", "tents", "tent tents camping camp tenda tendas acampamento", atFront, 210, 1.5, tentShape},
	{"fire", "a campfire", "campfires", "campfire bonfire fire fires fogueira fogueiras lume fogo", atFront, 130, 0.9, fireShape},
	{"snowman", "a snowman", "snowmen", "snowman snowmen boneco+de+neve", atFront, 260, 0.8, snowmanShape},
	{"pumpkin", "a pumpkin", "pumpkins", "pumpkin pumpkins halloween abóbora abóboras", atFront, 150, 1.2, pumpkinShape},
	{"ghost", "a ghost", "ghosts", "ghost ghosts fantasma fantasmas", atFront, 230, 0.7, ghostShape},
	{"car", "a car", "cars", "car cars carro carros automóvel", atFront, 190, 1.76, carShape},
	{"train", "a steam train", "trains", "train trains locomotive railway comboio comboios trem", atFront, 190, 2.7, trainShape},
	{"tree", "a tree", "trees", "tree trees oak oaks árvore árvores carvalho", atLand, 480, 0.9, treeRound},
	{"baretree", "a bare tree", "bare trees", "bare+tree bare+trees winter+tree dead+tree árvore+despida árvore+nua", atLand, 520, 0.9, func(p *pen) { boughs(p, 0, 2, -math.Pi/2, 26, 9) }},
	{"fir", "a fir", "firs", "fir firs pine pines spruce christmas+tree pinheiro pinheiros abeto", atLand, 420, 0.4, func(p *pen) { p.s.fir(0, 2, 100, p.ink) }},
	{"palm", "a palm tree", "palm trees", "palm palms palm+tree palm+trees palmeira palmeiras coqueiro", atLand, 460, 0.9, palmShape},
	{"cactus", "a cactus", "cacti", "cactus cactuses cacti cacto catos cato cactos", atLand, 260, 0.75, cactusShape},
	{"house", "a house", "houses", "house houses cottage cottages cabin cabins hut home farmhouse casa casas cabana cabanas casinha chalé", atLand, 300, 1.1, houseShape},
	{"castle", "a castle", "castles", "castle castles fortress palace castelo castelos palácio", atLand, 380, 1.2, castleShape},
	{"church", "a church", "churches", "church churches chapel igreja igrejas capela", atLand, 330, 0.95, churchShape},
	{"windmill", "a windmill", "windmills", "windmill windmills mill moinho moinhos", atLand, 400, 0.8, windmillShape},
	{"lighthouse", "a lighthouse", "lighthouses", "lighthouse lighthouses farol faróis", atLand, 520, 0.9, lighthouseShape},
	{"lamp", "a street lamp", "street lamps", "lamppost lampposts streetlamp streetlight street+lamp street+lamps street+light candeeiro candeeiros poste", atLand, 420, 0.25, lampShape},
	{"mushroom", "a mushroom", "mushrooms", "mushroom mushrooms toadstool cogumelo cogumelos", atFront, 130, 1.0, mushroomShape},
	{"tulip", "a tulip", "tulips", "tulip tulips rose roses tulipa tulipas rosa rosas", atFront, 210, 0.5, tulipShape},
	{"daisy", "a daisy", "daisies", "daisy daisies flower flowers wildflowers margarida margaridas flor flores", atFront, 200, 0.5, daisyShape},
	{"sunflower", "a sunflower", "sunflowers", "sunflower sunflowers girassol girassóis", atFront, 330, 0.6, sunflowerShape},
	{"reeds", "reeds", "reeds", "reed reeds grass grasses cattail juncos canas erva relva", atFront, 170, 0.55, reedShape},
	{"fern", "a fern", "ferns", "fern ferns bracken feto fetos", atFront, 330, 1.6, fernShape},
	{"sailboat", "a sailing boat", "sailing boats", "sailboat sailboats sailing+boat sailing+boats boat boats yacht barco barcos barco+à+vela barcos+à+vela veleiro veleiros barquinho", atWater, 230, 0.85, sailShape},
	{"rowboat", "a rowing boat", "rowing boats", "rowboat rowboats rowing+boat rowing+boats canoe dinghy barco+a+remos bote canoa", atWater, 230, 1.22, rowboatShape},
	{"ship", "a steamship", "ships", "ship ships steamer steamship liner ferry navio navios paquete", atWater, 200, 1.9, shipShape},
	{"balloon", "a hot-air balloon", "hot-air balloons", "balloon balloons hot+air+balloon hot-air+balloon balão balões", atSky, 280, 0.8, balloonShape},
	{"kite", "a kite", "kites", "kite kites papagaio+de+papel pipa", atSky, 190, 0.6, kiteShape},
	{"plane", "a plane", "planes", "plane planes airplane aeroplane aircraft avião aviões", atSky, 130, 1.4, planeShape},
	{"rocket", "a rocket", "rockets", "rocket rockets spaceship foguetão foguete foguetes nave", atSky, 300, 0.6, rocketShape},
	{"planet", "a planet with rings", "planets", "planet planets saturn planeta planetas saturno", atSky, 260, 1.6, planetShape},
	{"heart", "a heart", "hearts", "heart hearts love coração corações amor", atSky, 240, 1.0, heartShape},
	{"candle", "a candle", "candles", "candle candles candlelight vela velas", atTable, 330, 0.7, candleShape},
	{"lantern", "a lantern", "lanterns", "lantern lanterns lanterna lanternas lampião", atTable, 330, 0.5, lanternShape},
	{"cup", "a cup of tea", "cups", "cup cups mug mugs tea coffee cocoa chocolate chávena chávenas caneca chá café", atTable, 230, 1.2, cupShape},
	{"teapot", "a teapot", "teapots", "teapot teapots kettle bule chaleira", atTable, 270, 1.4, teapotShape},
	{"books", "a stack of books", "books", "books stack livros pilha", atTable, 230, 1.12, booksShape},
	{"openbook", "an open book", "open books", "book open+book livro livro+aberto", atTable, 210, 1.48, openBookShape},
	{"vase", "a vase of flowers", "vases", "vase vases bouquet jarra jarrão ramo+de+flores vase+of+flowers vase+with+flowers", atTable, 420, 0.85, vaseShape},
	{"apple", "an apple", "apples", "apple apples fruit maçã maçãs fruta", atTable, 190, 0.9, appleShape},
}

var drawPart = func() map[string]*part {
	m := map[string]*part{}
	for i := range drawParts {
		m[drawParts[i].id] = &drawParts[i]
	}
	return m
}()

// drawBook has every word that names something, and what it names: a part
// ("cat"), or of the picture as a whole ("ground:sea", "sky:night").
var drawBook, drawPairs = func() (map[string]string, map[string]string) {
	one, pairs := map[string]string{}, map[string]string{}
	put := func(words, id string) {
		for _, w := range strings.Fields(words) {
			if strings.Contains(w, "+") {
				pairs[strings.ReplaceAll(w, "+", " ")] = id
			} else {
				one[w] = id
			}
		}
	}
	for _, p := range drawParts {
		put(p.words, p.id)
	}
	for id, words := range map[string]string{
		"ground:sea":        "sea ocean waves wave seaside coast surf mar oceano ondas onda costa",
		"ground:beach":      "beach shore sand praia areia",
		"ground:lake":       "lake lakes pond lagoon water lago lagoa charco água",
		"ground:river":      "river rivers stream brook creek rio riacho ribeiro",
		"ground:mountains":  "mountain mountains alps peak peaks summit montanha montanhas serra pico picos",
		"ground:hills":      "hill hills valley colina colinas monte montes vale",
		"ground:desert":     "desert dune dunes deserto duna dunas",
		"ground:forest":     "forest forests wood woods woodland jungle floresta florestas bosque mata selva",
		"ground:field":      "field fields meadow meadows countryside grassland garden park prado campo campos jardim parque",
		"ground:city":       "city cities town skyline street streets skyscrapers buildings village cidade cidades rua ruas prédios vila aldeia",
		"ground:island":     "island islands ilha ilhas",
		"ground:volcano":    "volcano volcanoes vulcão vulcões",
		"ground:waterfall":  "waterfall waterfalls cascade cascata cascatas",
		"ground:road":       "road path trail way track estrada caminho trilho",
		"ground:bridge":     "bridge bridges ponte pontes",
		"ground:underwater": "underwater undersea seabed reef fundo+do+mar",
		"ground:room":       "room table desk window windowsill sill indoors kitchen quarto sala mesa secretária janela cozinha",
		"ground:space":      "space cosmos universe espaço universo",
		"sky:night":         "night midnight nighttime evening+sky noite meia-noite noturno noturna",
		"sky:dusk":          "sunset dusk twilight evening pôr-do-sol pôr+do+sol por+do+sol crepúsculo entardecer anoitecer",
		"sky:dawn":          "dawn sunrise daybreak morning amanhecer aurora+do+dia madrugada alvorada manhã nascer+do+sol",
		"sky:day":           "day daytime noon sunny dia meio-dia",
		"sky:moon":          "moon moonlight moonlit lua luar",
		"sky:crescent":      "crescent new+moon half+moon crescent+moon quarto+crescente meia-lua",
		"sky:sun":           "sun sunshine sol",
		"sky:stars":         "star stars starry constellation constellations estrela estrelas estrelado estrelada estrelados",
		"sky:galaxy":        "galaxy nebula milky+way via+láctea galáxia nebulosa",
		"sky:comet":         "comet meteor meteors shooting+star shooting+stars falling+star cometa meteoro estrela+cadente estrelas+cadentes",
		"sky:aurora":        "aurora northern+lights borealis aurora+boreal luzes+do+norte",
		"sky:rainbow":       "rainbow arco-íris",
		"sky:clouds":        "cloud clouds cloudy nuvem nuvens nublado",
		"sky:rain":          "rain rainy raining drizzle chuva chuvoso chuvosa chover",
		"sky:snow":          "snow snowy snowing winter snowfall wintry blizzard neve nevar nevado inverno",
		"sky:fog":           "fog foggy mist misty haze hazy nevoeiro névoa neblina bruma",
		"sky:autumn":        "autumn fall leaves outono folhas",
		"sky:storm":         "storm stormy tempest thunderstorm tempestade temporal trovoada",
		"sky:lightning":     "lightning thunder thunderbolt relâmpago relâmpagos trovão raio raios",
	} {
		put(words, id)
	}
	return one, pairs
}()

var drawNumbers = func() map[string]int {
	m := map[string]int{"few": 3, "several": 4, "some": 3, "many": 6, "lots": 6, "couple": 2, "pair": 2, "dozen": 12, "alguns": 3, "algumas": 3, "muitos": 6, "muitas": 6, "vários": 4, "várias": 4, "par": 2, "casal": 2, "duas": 2, "uma": 1, "dúzia": 12}
	for i, w := range strings.Fields("a two three four five six seven eight nine ten eleven twelve") {
		m[w] = i + 1
	}
	for i, w := range strings.Fields("um dois três quatro cinco seis sete oito nove dez onze doze") {
		m[w] = i + 1
	}
	m["one"], m["an"] = 1, 1
	for i := 1; i <= 12; i++ {
		m[strconv.Itoa(i)] = i
	}
	return m
}()
