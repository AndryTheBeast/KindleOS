package main

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"math"
	"math/rand"
	"net/http"
	"strconv"
	"strings"
	"time"
)

// Backgrounds KindleOS draws by itself: a scene and a number make a picture,
// the same one every time, without Wi-Fi, a key or anybody else (the page
// "Draw one here" of ui/js/apps/backgrounds.js). Each is written as an SVG and
// drawn by svgdraw.go, like what Claude draws: flat shapes in grays on a
// 1000 × 1350 sheet, no gradients (that drawer has none), so a sky is bands.
//
//	GET  /api/backgrounds/scenes                          [{id, name}]
//	GET  /api/backgrounds/scene.png?scene=&seed=&w=       a look at it
//	POST /api/backgrounds/scene {scene, seed}             a draft, as from Gemini
//	POST /api/backgrounds/draw {way, prompt, seed}        a draft from the owner's words, drawn
//	                       by KindleOS itself (way "here": drawing.go, drawask.go), by Gemini's
//	                       free text models or by Claude

const sceneW, sceneH = 1000.0, 1350.0

type scene struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	draw func(s *sheet)
}

var scenes = []scene{
	{"mountains", "Mountains in mist", sceneMountains},
	{"sea", "The Moon over the sea", sceneSea},
	{"night", "A night sky", sceneNight},
	{"forest", "A forest in fog", sceneForest},
	{"dunes", "Dunes", sceneDunes},
	{"city", "A city in the rain", sceneCity},
	{"waves", "Waves", sceneWaves},
	{"heights", "A map of heights", sceneHeights},
}

// sceneSVG is the picture; "" for a scene there isn't.
func sceneSVG(id string, seed int64, now time.Time) string {
	for _, sc := range scenes {
		if sc.ID == id {
			s := &sheet{r: rand.New(rand.NewSource(seed*7919 + int64(len(id)))), now: now}
			sc.draw(s)
			return fmt.Sprintf(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 %d %d">%s</svg>`, int(sceneW), int(sceneH), s.b.String())
		}
	}
	return ""
}

type sheet struct {
	b   strings.Builder
	r   *rand.Rand
	now time.Time
}

func (s *sheet) in(a, b float64) float64 { return a + s.r.Float64()*(b-a) }
func gray(v float64) string {
	g := int(math.Round(math.Max(0, math.Min(255, v))))
	return fmt.Sprintf("#%02x%02x%02x", g, g, g)
}
func (s *sheet) rect(x, y, w, h, g float64) {
	fmt.Fprintf(&s.b, `<rect x="%.1f" y="%.1f" width="%.1f" height="%.1f" fill="%s"/>`, x, y, w, h, gray(g))
}
func (s *sheet) circle(x, y, r, g, op float64) {
	fmt.Fprintf(&s.b, `<circle cx="%.1f" cy="%.1f" r="%.2f" fill="%s" opacity="%.2f"/>`, x, y, r, gray(g), op)
}
func (s *sheet) shape(pts [][2]float64, g, op float64) {
	s.b.WriteString(`<polygon points="`)
	for _, p := range pts {
		fmt.Fprintf(&s.b, "%.1f,%.1f ", p[0], p[1])
	}
	fmt.Fprintf(&s.b, `" fill="%s" opacity="%.2f"/>`, gray(g), op)
}
func (s *sheet) line(x1, y1, x2, y2, w, g, op float64) {
	fmt.Fprintf(&s.b, `<line x1="%.1f" y1="%.1f" x2="%.1f" y2="%.1f" stroke="%s" stroke-width="%.1f" opacity="%.2f"/>`, x1, y1, x2, y2, gray(g), w, op)
}

// sky fills from y0 to y1 with bands from one gray to another.
func (s *sheet) sky(y0, y1, from, to float64) {
	const n = 60
	h := (y1 - y0) / n
	for i := range n {
		s.rect(0, y0+float64(i)*h, sceneW, h+1.5, from+(to-from)*float64(i)/(n-1))
	}
}

// ridge is a rough line from the left edge to the right: high at most amp
// above and below y, rougher with rough (0..1).
func (s *sheet) ridge(y, amp, rough float64) []float64 {
	const n = 129
	h := make([]float64, n)
	h[0], h[n-1] = s.in(-amp, amp)/2, s.in(-amp, amp)/2
	for step, a := n-1, amp; step > 1; step, a = step/2, a*rough {
		for i := step / 2; i < n; i += step {
			h[i] = (h[i-step/2]+h[i+step/2])/2 + s.in(-a, a)
		}
	}
	for i := range h {
		h[i] = y + math.Max(-amp*1.5, math.Min(amp*1.5, h[i]))
	}
	return h
}

func (s *sheet) land(h []float64, g float64) {
	pts := [][2]float64{{-5, sceneH + 5}}
	for i, y := range h {
		pts = append(pts, [2]float64{sceneW * float64(i) / float64(len(h)-1), y})
	}
	s.shape(append(pts, [2]float64{sceneW + 5, pts[len(pts)-1][1]}, [2]float64{sceneW + 5, sceneH + 5}), g, 1)
}

// mist lies over the foot of the land behind it, thickest in its middle.
func (s *sheet) mist(y, h, g float64) {
	const n = 26
	for i := range n {
		f := float64(i) / n / 2
		s.rectOp(y+h*f, h*(1-2*f), g, 0.055)
	}
}
func (s *sheet) rectOp(y, h, g, op float64) {
	fmt.Fprintf(&s.b, `<rect x="0" y="%.1f" width="%.0f" height="%.1f" fill="%s" opacity="%.2f"/>`, y, sceneW, h, gray(g), op)
}

func (s *sheet) birds(x, y float64, n int) {
	for range n {
		px, py, w := x+s.in(-90, 90), y+s.in(-50, 50), s.in(9, 17)
		fmt.Fprintf(&s.b, `<path d="M%.1f %.1fq%.1f %.1f %.1f 0q%.1f %.1f %.1f 0" fill="none" stroke="#333333" stroke-width="2.5"/>`, px, py, w/2, -w*0.6, w, w/2, -w*0.6, w)
	}
}

func sceneMountains(s *sheet) {
	s.sky(0, 900, 205, 250)
	x := s.in(200, 800)
	s.circle(x, s.in(260, 420), s.in(55, 90), 255, 1)
	const n = 6
	for i := range n {
		f := float64(i) / (n - 1)
		y := 560 + f*560
		s.land(s.ridge(y, 170-f*70, 0.52-f*0.04), 205-f*190)
		if i < n-1 {
			s.mist(y+110, 260, 250-f*70)
		}
	}
	s.birds(sceneW-x, s.in(380, 520), 3+s.r.Intn(5))
}

func sceneSea(s *sheet) {
	hor := s.in(760, 860)
	s.sky(0, hor, 18, 105)
	x, y, r := s.in(300, 700), s.in(270, 470), s.in(85, 130)
	for i := range 90 {
		s.star(s.in(0, sceneW), s.in(0, hor-60), 0.8+1.4*math.Pow(s.r.Float64(), 4), float64(i%3)*0.2+0.4)
	}
	for i := 24; i > 0; i-- {
		s.circle(x, y, r+float64(i*i)*0.45, 255, 0.013)
	}
	s.moon(x, y, r, 0.5) // a full one: it lights the sea
	for range 5 {        // thin clouds
		cy, cx := s.in(y-120, hor-90), s.in(-100, 800)
		for j := range 7 {
			s.ellipse(cx+float64(j)*s.in(38, 62), cy+s.in(-7, 7), s.in(60, 120), s.in(5, 11), 95, 0.5)
		}
	}
	s.sky(hor, sceneH, 70, 12)
	for range 900 { // the light on the water, wider toward the shore
		f := math.Pow(s.r.Float64(), 1.3)
		wy := hor + 4 + f*(sceneH-hor)
		spread := 40 + f*230
		wx := x + s.r.NormFloat64()*spread*0.55
		w := (6 + f*52) * s.in(0.5, 1.2)
		op := math.Max(0.12, 0.95-math.Abs(wx-x)/(spread*1.7))
		s.line(wx-w, wy, wx+w, wy, 1.4+f*4.2, 250, op)
	}
	for range 260 {
		f := s.r.Float64()
		wy, wx, w := hor+6+f*(sceneH-hor), s.in(0, sceneW), 10+f*60
		s.line(wx-w, wy, wx+w, wy, 1+f*2.5, 105-f*45, 0.6)
	}
}

func (s *sheet) ellipse(x, y, rx, ry, g, op float64) {
	fmt.Fprintf(&s.b, `<ellipse cx="%.1f" cy="%.1f" rx="%.1f" ry="%.1f" fill="%s" opacity="%.2f"/>`, x, y, rx, ry, gray(g), op)
}
func (s *sheet) star(x, y, r, op float64) { s.circle(x, y, r, 255, op) }

// moon draws the Moon with its seas at a phase: 0 and 1 new, 0.5 full.
func (s *sheet) moon(x, y, r, phase float64) {
	s.circle(x, y, r, 46, 1) // what the earth lights
	k := math.Cos(2 * math.Pi * phase)
	right := phase < 0.5
	// the lit half's rim, and back along the terminator
	pts := [][2]float64{}
	for i := 0; i <= 40; i++ {
		a := math.Pi*float64(i)/40 - math.Pi/2
		px := math.Cos(a) * r
		if !right {
			px = -px
		}
		pts = append(pts, [2]float64{x + px, y + math.Sin(a)*r})
	}
	for i := 40; i >= 0; i-- {
		a := math.Pi*float64(i)/40 - math.Pi/2
		px := math.Cos(a) * r * k
		if !right {
			px = -px
		}
		pts = append(pts, [2]float64{x + px, y + math.Sin(a)*r})
	}
	s.shape(pts, 248, 1)
	for _, m := range [][4]float64{{-0.35, -0.42, 0.27, 0.22}, {0.18, -0.38, 0.17, 0.16}, {0.38, -0.12, 0.17, 0.2}, {-0.5, 0.05, 0.22, 0.34}, {0.56, 0.16, 0.12, 0.16}, {-0.16, 0.36, 0.2, 0.14}, {0.66, -0.36, 0.08, 0.1}} {
		px := x + m[0]*r
		edge := math.Sqrt(math.Max(0, r*r-m[1]*m[1]*r*r)) * k
		if lit := right && px-x-m[2]*r > edge || !right && x-px-m[2]*r > edge; lit || math.Abs(phase-0.5) < 0.02 {
			s.ellipse(px, y+m[1]*r, m[2]*r, m[3]*r, 190, 0.55)
		}
	}
}

// moonPhase is how far the Moon is from one new moon to the next, 0..1.
func moonPhase(t time.Time) float64 {
	const month = 29.530588853
	d := t.Sub(time.Date(2000, 1, 6, 18, 14, 0, 0, time.UTC)).Hours() / 24
	f := math.Mod(d/month, 1)
	if f < 0 {
		f++
	}
	return f
}

func sceneNight(s *sheet) {
	s.sky(0, sceneH, 4, 62)
	// the Milky Way, across
	x0, slope := s.in(150, 850), s.in(-0.65, 0.65)
	for range 1500 {
		y := s.in(-20, 1150)
		x := x0 + (y-560)*slope + s.r.NormFloat64()*95
		s.star(x, y, s.in(0.5, 1.5), s.in(0.15, 0.6))
	}
	for range 420 {
		s.star(s.in(0, sceneW), s.in(0, 1150), 0.7+2.6*math.Pow(s.r.Float64(), 7), s.in(0.5, 1))
	}
	p := moonPhase(s.now)
	if x := s.in(200, 800); p > 0.04 && p < 0.96 { // the Moon as it is tonight
		s.moon(x, s.in(220, 330), 62, p)
	}
	for i := range 3 {
		f := float64(i) / 2
		s.firs(1130+f*95, 95+f*75, 34-f*34)
	}
}

// firs is a row of them, over its own ground.
func (s *sheet) firs(y, tall, g float64) {
	h := s.ridge(y, tall*0.3, 0.45)
	s.land(h, g)
	for x := s.in(-20, 10); x < sceneW+20; x += tall * s.in(0.16, 0.42) {
		i := int(math.Max(0, math.Min(float64(len(h)-1), x/sceneW*float64(len(h)-1))))
		s.fir(x, h[i]+4, tall*s.in(0.55, 1.15), g)
	}
}

func (s *sheet) fir(x, y, h, g float64) {
	w := h * s.in(0.17, 0.23)
	left, right := [][2]float64{}, [][2]float64{}
	const tiers = 6
	for i := range tiers {
		f := float64(i+1) / tiers
		out := w * f * s.in(0.85, 1.1)
		ty := y - h + h*0.95*f
		left = append(left, [2]float64{x - out, ty}, [2]float64{x - out*0.45, ty - h*0.025})
		right = append(right, [2]float64{x + out*s.in(0.85, 1.1), ty}, [2]float64{x + out*0.45, ty - h*0.025})
	}
	pts := [][2]float64{{x, y - h}}
	pts = append(pts, left...)
	pts = append(pts, [2]float64{x - w*0.09, y}, [2]float64{x + w*0.09, y})
	for i := len(right) - 2; i >= 0; i -= 2 {
		pts = append(pts, right[i+1], right[i])
	}
	s.shape(pts, g, 1)
}

func sceneForest(s *sheet) {
	s.sky(0, sceneH, 250, 196)
	if s.r.Intn(2) == 0 {
		s.circle(s.in(250, 750), s.in(230, 330), 60, 255, 1)
	}
	const n = 5
	for i := range n {
		f := float64(i) / (n - 1)
		s.firs(620+f*620, 190+f*330, 212-f*196)
		if i < n-1 {
			s.mist(560+f*620, 330, 246-f*40)
		}
	}
	s.birds(s.in(250, 750), s.in(330, 430), 2+s.r.Intn(4))
}

// curve is a smooth line of the land: a few long waves on each other.
func (s *sheet) curve(y, amp float64) []float64 {
	a, b, c := s.in(0, 6.28), s.in(0, 6.28), s.in(0.7, 1.4)
	h := make([]float64, 81)
	for i := range h {
		t := float64(i) / 80
		h[i] = y + amp*math.Sin(a+t*3.4*c) + amp*0.35*math.Sin(b+t*7.9*c)
	}
	return h
}

func sceneDunes(s *sheet) {
	s.sky(0, 800, 176, 250)
	s.circle(s.in(220, 780), s.in(300, 440), s.in(60, 95), 255, 1)
	for i := range 5 {
		f := float64(i) / 4
		h := s.curve(640+f*500, 50+f*45)
		s.land(h, 214-f*170)
		for j := 1; j < 5+i*4; j++ { // what the wind left
			d := float64(j*j)*1.6 + float64(j)*(8+f*13)
			g := 214 - f*170 + 17 - float64(j%2)*30
			s.b.WriteString(`<polyline fill="none" stroke="` + gray(g) + `" stroke-width="2" opacity="0.6" points="`)
			for k, y := range h {
				fmt.Fprintf(&s.b, "%.1f,%.1f ", sceneW*float64(k)/80, y+d+3*math.Sin(float64(k)*0.7+float64(j)))
			}
			s.b.WriteString(`"/>`)
		}
	}
}

func sceneCity(s *sheet) {
	s.sky(0, 1100, 92, 216)
	for l := range 3 {
		f := float64(l) / 2
		g := 168 - f*150
		for x := s.in(-60, 0); x < sceneW; {
			w, h := s.in(70, 150), s.in(230, 620)*(1-f*0.25)
			top := 1130 + f*110 - h
			s.rect(x, top, w, sceneH, g)
			if s.r.Intn(3) == 0 {
				s.rect(x+w*0.3, top-26, w*0.4, 30, g)
				s.line(x+w/2, top-26, x+w/2, top-s.in(50, 100), 3, g, 1)
			}
			for wy := top + 22; l > 0 && wy < 1240; wy += 32 {
				for wx := x + 13; wx < x+w-18; wx += 24 {
					if s.r.Float64() < 0.2+f*0.12 {
						s.rect(wx, wy, 10, 15, 236)
					}
				}
			}
			x += w + s.in(0, 16)
		}
		if l < 2 {
			s.mist(880+f*150, 340, 205-f*60)
		}
	}
	for x := s.in(60, 160); x < sceneW; x += s.in(210, 320) { // lamps in the wet street
		s.line(x, 1175, x, 1290, 5, 0, 1)
		for i := 4; i > 0; i-- {
			s.circle(x, 1168, float64(i*i)*3.2+6, 255, 0.22)
		}
		s.circle(x, 1168, 9, 255, 1)
		for j := range 9 {
			s.line(x-s.in(4, 20), 1296+float64(j)*6, x+s.in(4, 20), 1296+float64(j)*6, 3, 235, 0.75-float64(j)*0.07)
		}
	}
	for range 520 {
		x, y, l := s.in(-40, sceneW+40), s.in(-40, sceneH), s.in(22, 62)
		s.line(x, y, x-l*0.17, y+l, 1.5, 245, s.in(0.2, 0.55))
	}
}

func sceneWaves(s *sheet) {
	s.rect(0, 0, sceneW, sceneH, 255)
	r := []float64{83.4, 100, 125, 142.9}[s.r.Intn(4)]
	dark := s.r.Intn(4)
	row := 0
	for y := -r * 0.2; y < sceneH+r*2; y += r / 2 {
		off := 0.0
		if row%2 == 1 {
			off = r
		}
		for x := -r + off; x < sceneW+r*2; x += 2 * r {
			g := 255.0
			if n := s.r.Intn(9); n < dark {
				g = 214 - float64(n)*28
			}
			for i, f := range []float64{1, 0.8, 0.6, 0.4, 0.2} {
				fill := 255.0
				if i%2 == 0 {
					fill = g
				}
				// (a dark disc with a light one on it: an outline costs far more points)
				s.circle(x, y+r, r*(f+0.022), 17, 1)
				s.circle(x, y+r, r*(f-0.022), fill, 1)
			}
		}
		row++
	}
}

// sceneHeights draws the lines of the same height of a land there isn't.
func sceneHeights(s *sheet) {
	s.rect(0, 0, sceneW, sceneH, 250)
	type hill struct{ x, y, r, h float64 }
	var hills []hill
	for range 11 {
		hills = append(hills, hill{s.in(-100, 1100), s.in(-100, 1450), s.in(130, 380), s.in(0.35, 1)})
	}
	at := func(x, y float64) float64 {
		v := 0.05 * (math.Sin(x/71+y/133) + math.Sin(y/57-x/171))
		for _, h := range hills {
			d := ((x-h.x)*(x-h.x) + (y-h.y)*(y-h.y)*0.8) / (h.r * h.r)
			v += h.h * math.Exp(-d)
		}
		return v
	}
	const step = 12.5
	nx, ny := int(sceneW/step)+1, int(sceneH/step)+1
	v := make([][]float64, ny)
	for j := range v {
		v[j] = make([]float64, nx)
		for i := range v[j] {
			v[j][i] = at(float64(i)*step, float64(j)*step)
		}
	}
	for l := 1; l <= 22; l++ {
		lv := float64(l) * 0.075
		w, g := 1.8, 120.0
		if l%5 == 0 {
			w, g = 4, 30
		}
		s.b.WriteString(`<path fill="none" stroke="` + gray(g) + fmt.Sprintf(`" stroke-width="%.1f" d="`, w))
		for j := range ny - 1 {
			for i := range nx - 1 {
				x, y := float64(i)*step, float64(j)*step
				a, b, c, d := v[j][i], v[j][i+1], v[j+1][i+1], v[j+1][i]
				var p [][2]float64
				cut := func(p0, p1, x0, y0, x1, y1 float64) {
					if (p0 < lv) != (p1 < lv) {
						f := (lv - p0) / (p1 - p0)
						p = append(p, [2]float64{x0 + (x1-x0)*f, y0 + (y1-y0)*f})
					}
				}
				cut(a, b, x, y, x+step, y)
				cut(b, c, x+step, y, x+step, y+step)
				cut(c, d, x+step, y+step, x, y+step)
				cut(d, a, x, y+step, x, y)
				for q := 0; q+1 < len(p); q += 2 {
					fmt.Fprintf(&s.b, "M%.1f %.1fL%.1f %.1f", p[q][0], p[q][1], p[q+1][0], p[q+1][1])
				}
			}
		}
		s.b.WriteString(`"/>`)
	}
	for _, h := range hills { // a small mark on the tops
		if h.h > 0.75 {
			s.shape([][2]float64{{h.x, h.y - 11}, {h.x + 10, h.y + 7}, {h.x - 10, h.y + 7}}, 20, 1)
		}
	}
}

// ---------------------------------------------------------------- the routes

// sceneRoute answers what is about scenes and drawings; false: not one of them.
func (b *Backgrounds) sceneRoute(w http.ResponseWriter, r *http.Request, rest string) bool {
	q := r.URL.Query()
	switch rest {
	case "scenes":
		W, H := b.size()
		writeJSON(w, map[string]any{"scenes": scenes, "ways": b.k.drawWays(r.Context()), "local": b.k.Door != nil && b.k.Door.computer(r.Context(), false).Ready, "width": W, "height": H})
	case "scene.png":
		seed, _ := strconv.ParseInt(q.Get("seed"), 10, 64)
		width, _ := strconv.Atoi(q.Get("w"))
		W, H := b.size()
		width = clamp(width, 80, W)
		g, err := svgRaster([]byte(sceneSVG(q.Get("scene"), seed, b.k.now())), width, width*H/W)
		if err != nil {
			writeErr(w, 404, errors.New("no such scene"))
			return true
		}
		w.Header().Set("Content-Type", "image/png")
		w.Header().Set("Cache-Control", "no-store")
		_ = lockPNG.Encode(w, g)
	case "photos":
		from, _ := strconv.Atoi(q.Get("from"))
		l, more, err := b.Photos(q.Get("q"), from)
		if err != nil {
			writeErr(w, 502, err)
			return true
		}
		if l == nil {
			l = []photo{}
		}
		writeJSON(w, map[string]any{"photos": l, "more": more})
	case "photo.png":
		g, err := b.PhotoLook(r.Context(), q.Get("id"), 268)
		if err != nil {
			writeErr(w, 404, err)
			return true
		}
		w.Header().Set("Content-Type", "image/png")
		w.Header().Set("Cache-Control", "no-store")
		_ = lockPNG.Encode(w, g)
	case "scene", "draw", "photo":
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("POST"))
			return true
		}
		if b.k.kidsOn() {
			writeErr(w, 403, errors.New("Backgrounds are not part of the Kids profile."))
			return true
		}
		var in struct {
			ID, Scene, Way, Prompt string
			Seed                   int64
		}
		if err := readJSON(r, &in); err != nil {
			writeErr(w, 400, err)
			return true
		}
		var x Background
		var err error
		ctx, cancel := context.WithTimeout(r.Context(), 170*time.Second)
		defer cancel()
		switch rest {
		case "draw":
			if in.Way == "here" {
				d, err := b.FromWords(ctx, in.Prompt, in.Seed)
				if err != nil {
					writeErr(w, 400, err)
					return true
				}
				writeJSON(w, d)
				return true
			}
			x, err = b.Draw(ctx, in.Way, in.Prompt)
		case "photo":
			x, err = b.Photo(ctx, in.ID)
		default:
			x, err = b.Scene(in.Scene, in.Seed)
		}
		if err != nil {
			writeErr(w, 400, err)
			return true
		}
		writeJSON(w, x)
	default:
		return false
	}
	return true
}

// Scene makes a draft of one of KindleOS's own.
func (b *Backgrounds) Scene(id string, seed int64) (Background, error) {
	svg := sceneSVG(id, seed, b.k.now())
	if svg == "" {
		return Background{}, errors.New("There is no such scene.")
	}
	name := ""
	for _, sc := range scenes {
		if sc.ID == id {
			name = sc.Name
		}
	}
	return b.Add([]byte(svg), Background{Maker: "kindleos", Name: name}, true)
}

const drawSystem = "You draw black and white pictures for the lock screen of an E-Ink reader. Answer with one SVG and nothing else: no words before or after it, no code fence." +
	" It starts with <svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 1000 1350\"> and fills that whole sheet: draw a background rect first, no margins, no frame." +
	" Use only rect, circle, ellipse, line, polyline, polygon, path and g, with fill, stroke, stroke-width, opacity and transform. No gradients, patterns, filters, masks, clip paths, images, styles, scripts, use, symbol or text: they aren't drawn." +
	" Colors are grays from #000000 to #ffffff, with strong contrast. For a sky or water that changes slowly use twenty or more bands of flat gray." +
	" Build depth with layers: pale shapes far away, dark ones near. Give it real shapes with many points, not a few plain circles and triangles; 60 to 400 elements. Keep the middle third calm, a clock stands there."

// Draw asks for a drawing from the owner's words: Gemini's text models, which
// Google gives for free, or Claude on the owner's computer.
func (b *Backgrounds) Draw(ctx context.Context, way, prompt string) (Background, error) {
	prompt = strings.TrimSpace(prompt)
	if prompt == "" {
		return Background{}, errors.New("Say what the picture should show.")
	}
	if len(prompt) > 1000 {
		return Background{}, errors.New("That is too long: 1000 letters at most.")
	}
	who := map[string]string{"gemini": "Gemini", "claude": "Claude"}[way]
	if who == "" {
		return Background{}, errors.New("Gemini or Claude?")
	}
	j, err := b.k.AI.start(ChatRequest{Provider: way, System: drawSystem, Messages: []ChatMessage{{Role: "user", Text: "Draw this: " + prompt}}})
	if err != nil {
		return Background{}, err
	}
	for ctx.Err() == nil {
		j.wait(ctx, 0, false)
		j.mu.Lock()
		done := j.Done
		j.mu.Unlock()
		if done {
			break
		}
	}
	if ctx.Err() != nil {
		j.cancel() // the page was left, or it takes too long
		return Background{}, errors.New(who + " took too long. Try fewer words.")
	}
	j.mu.Lock()
	text, failed, model := j.Text, j.Error, j.Model
	j.mu.Unlock()
	if failed != "" {
		return Background{}, errors.New(failed)
	}
	svg := svgIn(text)
	if svg == "" {
		if said := strings.TrimSpace(text); said != "" && !strings.Contains(said, "<svg") {
			return Background{}, errors.New(who + " sent no drawing. It said: " + cut(said, 200))
		}
		return Background{}, errors.New(who + " sent no drawing. Try other words.")
	}
	if g, err := svgRaster([]byte(svg), 90, 120); err == nil {
		lo, hi := uint8(255), uint8(0)
		for _, v := range g.Pix {
			lo, hi = min(lo, v), max(hi, v)
		}
		if hi-lo < 24 {
			return Background{}, errors.New(who + "’s drawing came out empty. Try again, or other words.")
		}
	}
	x, err := b.Add([]byte(svg), Background{Maker: way, Prompt: prompt, Model: model, Name: bgNameFrom(prompt)}, true)
	if err != nil {
		return x, errors.New(who + "’s drawing can’t be drawn here. Try again, or other words.")
	}
	return x, nil
}

// svgIn finds the drawing in an answer: there may be words or a fence around
// it, and one cut short at the end still has its first shapes.
func svgIn(text string) string {
	b := []byte(text)
	i := bytes.Index(b, []byte("<svg"))
	if i < 0 {
		return ""
	}
	b = b[i:]
	if e := bytes.LastIndex(b, []byte("</svg>")); e >= 0 {
		return string(b[:e+6])
	}
	if e := bytes.LastIndex(b, []byte("/>")); e >= 0 { // cut short: closed after its last whole shape
		s := string(b[:e+2])
		return s + strings.Repeat("</g>", max(0, strings.Count(s, "<g")-strings.Count(s, "</g>"))) + "</svg>"
	}
	return ""
}
