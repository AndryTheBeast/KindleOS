package main

import (
	"fmt"
	"image"
	"image/color"
	"math"
	"strings"
	"sync"
	"time"
)

// The "Tab" lockscreen: a dashboard in the KindleOS design language.
//
//	[ property tab ]────────────────────────── battery
//	                 big clock
//	                 weekday, date
//	   M   T   W  [T]  F   S   S      week strip, dots = events
//	╭ weather ─────────────────┬ next hours ─────╮
//	╰──────────────────────────┴─────────────────╯
//	[TODAY]──────────────   [TASKS]──────────────
//	 09:30  Standup           □ Finish report
//	╭ widget (quote / countdown / habits / text) ╮
//	             🔒 Press the power button to unlock
//
// Every shape is anti-aliased (4×4 supersampling) so curves stay smooth on
// the 300 ppi panel. All sizes are in Kindle 11th gen pixels (1072 wide) and
// scaled with px().

// ------------------------------------------------------------ shapes

func (c *canvas) blend(x, y int, cov float64, gray uint8) {
	if cov <= 0 {
		return
	}
	b := c.img.Bounds()
	if x < b.Min.X || y < b.Min.Y || x >= b.Max.X || y >= b.Max.Y {
		return
	}
	if cov >= 1 {
		c.img.SetGray(x, y, color.Gray{gray})
		return
	}
	old := float64(c.img.GrayAt(x, y).Y)
	c.img.SetGray(x, y, color.Gray{uint8(old*(1-cov) + float64(gray)*cov + 0.5)})
}

// paint covers the pixels of [x0,x1]×[y0,y1] in proportion to how many of
// their 16 sample points satisfy inside.
func (c *canvas) paint(x0, y0, x1, y1 float64, gray uint8, inside func(x, y float64) bool) {
	for y := int(math.Floor(y0)); y <= int(math.Ceil(y1)); y++ {
		c.paintRow(y, int(math.Floor(x0)), int(math.Ceil(x1)), gray, inside)
	}
}

// paintRow paints the points from x0 to x1 (that one too) of row y.
func (c *canvas) paintRow(y, x0, x1 int, gray uint8, inside func(x, y float64) bool) {
	if c.measure {
		return
	}
	for x := x0; x <= x1; x++ {
		n := 0
		for sy := 0; sy < 4; sy++ {
			for sx := 0; sx < 4; sx++ {
				if inside(float64(x)+(float64(sx)+0.5)/4, float64(y)+(float64(sy)+0.5)/4) {
					n++
				}
			}
		}
		c.blend(x, y, float64(n)/16, gray)
	}
}

func (c *canvas) disc(cx, cy, r float64, gray uint8) {
	c.paint(cx-r-1, cy-r-1, cx+r+1, cy+r+1, gray, func(x, y float64) bool {
		dx, dy := x-cx, y-cy
		return dx*dx+dy*dy <= r*r
	})
}

func (c *canvas) ring(cx, cy, r, t float64, gray uint8) {
	ri := r - t
	c.paint(cx-r-1, cy-r-1, cx+r+1, cy+r+1, gray, func(x, y float64) bool {
		dx, dy := x-cx, y-cy
		d := dx*dx + dy*dy
		return d <= r*r && d >= ri*ri
	})
}

// line draws a stroke of width t with round caps.
func (c *canvas) line(x0, y0, x1, y1, t float64, gray uint8) {
	h := t / 2
	dx, dy := x1-x0, y1-y0
	l2 := dx*dx + dy*dy
	c.paint(math.Min(x0, x1)-h-1, math.Min(y0, y1)-h-1, math.Max(x0, x1)+h+1, math.Max(y0, y1)+h+1, gray, func(x, y float64) bool {
		u := 0.0
		if l2 > 0 {
			u = math.Max(0, math.Min(1, ((x-x0)*dx+(y-y0)*dy)/l2))
		}
		px, py := x0+u*dx-x, y0+u*dy-y
		return px*px+py*py <= h*h
	})
}

func inRoundRect(x, y, rx, ry, w, h, r float64) bool {
	if x < rx || y < ry || x > rx+w || y > ry+h {
		return false
	}
	// asked sixteen times for each point of a corner: plain comparisons, since
	// math.Max and math.Min were half of the time it took
	cx, cy := x, y
	if hi := rx + w - r; cx > hi {
		cx = hi
	}
	if lo := rx + r; cx < lo {
		cx = lo
	}
	if hi := ry + h - r; cy > hi {
		cy = hi
	}
	if lo := ry + r; cy < lo {
		cy = lo
	}
	dx, dy := x-cx, y-cy
	return dx*dx+dy*dy <= r*r
}

// sdRoundRect is the signed distance from (px,py) to a rounded rectangle.
func sdRoundRect(px, py, x, y, w, h, r float64) float64 {
	cx, cy := x+w/2, y+h/2
	qx := math.Abs(px-cx) - (w/2 - r)
	qy := math.Abs(py-cy) - (h/2 - r)
	return math.Hypot(math.Max(qx, 0), math.Max(qy, 0)) + math.Min(math.Max(qx, qy), 0) - r
}

// smin is a smooth minimum: it unions two distance fields with a fillet of size k.
func smin(a, b, k float64) float64 {
	h := math.Max(k-math.Abs(a-b), 0) / k
	return math.Min(a, b) - h*h*k/4
}

// roundRect fills a rounded rectangle: row by row, what is inside for certain
// as plain points, and only the edge and the corners by their sample points.
func (c *canvas) roundRect(x, y, w, h, r float64, gray uint8) {
	inside := func(px, py float64) bool { return inRoundRect(px, py, x, y, w, h, r) }
	x0, x1 := int(math.Floor(x-1)), int(math.Ceil(x+w+1))
	for j := int(math.Floor(y - 1)); j <= int(math.Ceil(y+h+1)); j++ {
		top, bottom := float64(j), float64(j+1)
		a, b := x+r, x+w-r // beside the corners
		if top >= y+r && bottom <= y+h-r {
			a, b = x, x+w // between them
		}
		from, to := int(math.Ceil(a)), int(math.Floor(b))
		if top < y || bottom > y+h || to <= from {
			c.paintRow(j, x0, x1, gray, inside)
			continue
		}
		c.paintRow(j, x0, from-1, gray, inside)
		c.rect(from, j, to-from, 1, gray)
		c.paintRow(j, to, x1, gray, inside)
	}
}

// frame draws a rounded rectangle outline of thickness t: straight edges as
// plain rectangles, only the four corners are supersampled.
func (c *canvas) frame(x, y, w, h, r, t float64, gray uint8) {
	ix, iy, iw, ih := int(x+0.5), int(y+0.5), int(w+0.5), int(h+0.5)
	ir, it := int(r+0.5), int(t+0.5)
	c.rect(ix+ir, iy, iw-2*ir, it, gray)
	c.rect(ix+ir, iy+ih-it, iw-2*ir, it, gray)
	c.rect(ix, iy+ir, it, ih-2*ir, gray)
	c.rect(ix+iw-it, iy+ir, it, ih-2*ir, gray)
	X, Y, W, H, R, T := float64(ix), float64(iy), float64(iw), float64(ih), float64(ir), float64(it)
	ring := func(px, py float64) bool {
		return inRoundRect(px, py, X, Y, W, H, R) && !inRoundRect(px, py, X+T, Y+T, W-2*T, H-2*T, math.Max(0, R-T))
	}
	c.paint(X, Y, X+R, Y+R, gray, ring)
	c.paint(X+W-R, Y, X+W, Y+R, gray, ring)
	c.paint(X, Y+H-R, X+R, Y+H, gray, ring)
	c.paint(X+W-R, Y+H-R, X+W, Y+H, gray, ring)
}

// outline strokes the inside edge of any shape with thickness t: a point
// is on the stroke when it is inside and some point within t is outside.
// Exact for unions of shapes (no seams where parts overlap).
func (c *canvas) outline(x0, y0, x1, y1, t float64, gray uint8, inside func(x, y float64) bool) {
	var ring [32][2]float64
	for i := range ring {
		a := float64(i) * math.Pi / 16
		ring[i] = [2]float64{math.Cos(a) * t, math.Sin(a) * t}
	}
	c.paint(x0, y0, x1, y1, gray, func(px, py float64) bool {
		if !inside(px, py) {
			return false
		}
		for _, o := range ring {
			if !inside(px+o[0], py+o[1]) {
				return true
			}
		}
		return false
	})
}

// band strokes the inside edge of a shape given by its signed distance sd
// (negative inside): the points within t inside its edge, as outline does,
// with 4 distances for most samples instead of 33 inside tests (the weather's
// clouds took 15 s on the Kindle with outline, 2026-12-18). A sample that
// sd puts in the band is in it only if a step of t up sd's slope leaves the
// shape: a union's sd is too small inside where one lobe's hidden edge runs
// through another, and there the step stays inside. A pixel whose middle is
// outside, or deeper than t (sd is never too deep), takes one distance.
func (c *canvas) band(x0, y0, x1, y1, t float64, gray uint8, sd func(x, y float64) float64) {
	const half = 0.75 // a little over half a pixel's diagonal
	var ring [32][2]float64
	for i := range ring {
		a := float64(i) * math.Pi / 16
		ring[i] = [2]float64{math.Cos(a) * t, math.Sin(a) * t}
	}
	in := func(px, py float64) bool {
		e := sd(px, py)
		if e > 0 || e <= -t {
			return false
		}
		const h = 0.05
		gx, gy := sd(px+h, py)-e, sd(px, py+h)-e
		g := math.Hypot(gx, gy)
		if g == 0 {
			return true
		}
		step := t + 0.01
		if sd(px+gx/g*step, py+gy/g*step) > 0 {
			return true
		}
		// a corner where two lobes meet: the way out may be sideways, so
		// look every way, as outline does (few samples come here)
		for _, o := range ring {
			if sd(px+o[0], py+o[1]) > 0 {
				return true
			}
		}
		return false
	}
	for y := int(math.Floor(y0)); y <= int(math.Ceil(y1)); y++ {
		for x := int(math.Floor(x0)); x <= int(math.Ceil(x1)); x++ {
			d := sd(float64(x)+0.5, float64(y)+0.5)
			if d > half || d < -t-half {
				continue
			}
			n := 0
			for sy := 0; sy < 4; sy++ {
				for sx := 0; sx < 4; sx++ {
					if in(float64(x)+(float64(sx)+0.5)/4, float64(y)+(float64(sy)+0.5)/4) {
						n++
					}
				}
			}
			c.blend(x, y, float64(n)/16, gray)
		}
	}
}

// dotted draws a horizontal dotted rule (the shell's row separator).
func (c *canvas) dotted(x0, x1, y, step, size int, gray uint8) {
	for x := x0; x < x1; x += step {
		c.rect(x, y, size, size, gray)
	}
}

// ------------------------------------------------------------ weather icons

// weatherIcon draws icon name (as returned by wmo) in an s×s box at x,y.
//
// A drawn icon is kept and pasted the next time (the lock screen redraws
// every minute with the same forecast; one cloud took seconds on the
// Kindle). It is drawn on bg, so it is pasted where the screen is bg.
//
// It gives back the width of what it drew; on no canvas (nil) it only
// measures.
func (c *canvas) weatherIcon(name string, night bool, x, y, s float64, fg, bg uint8) int {
	fx, fy := math.Floor(x), math.Floor(y)
	qx, qy := math.Round((x-fx)*4)/4, math.Round((y-fy)*4)/4 // a quarter pixel is close enough
	key := fmt.Sprintf("%s %v %.2f %.2f %.2f %d %d", name, night, s, qx, qy, fg, bg)
	pad := int(s) + 8 // the rays and the strokes reach past the box
	iconMu.Lock()
	tile, ok := iconCache[key]
	iconMu.Unlock()
	if !ok {
		n := int(s) + 2*pad
		tc := &canvas{img: image.NewGray(image.Rect(0, 0, n, n))}
		for i := range tc.img.Pix {
			tc.img.Pix[i] = bg
		}
		tc.drawWeatherIcon(name, night, float64(pad)+qx, float64(pad)+qy, s, fg, bg)
		tile = iconTile{img: tc.img}
		// a cloud alone, a cloud with rain and a moon fill their box
		// differently: each stands in its middle, by what is drawn
		l, t, r, b := n, n, -1, -1
		for ty := 0; ty < n; ty++ {
			for tx := 0; tx < n; tx++ {
				if tc.img.Pix[ty*tc.img.Stride+tx] != bg {
					l, t, r, b = min(l, tx), min(t, ty), max(r, tx), max(b, ty)
				}
			}
		}
		if r >= 0 {
			tile.dx = int(math.Round(float64(pad) + qx + s/2 - float64(l+r+1)/2))
			tile.dy = int(math.Round(float64(pad) + qy + s/2 - float64(t+b+1)/2))
			tile.wide = r + 1 - l
		}
		iconMu.Lock()
		if len(iconCache) >= 48 {
			iconCache = map[string]iconTile{}
		}
		iconCache[key] = tile
		iconMu.Unlock()
	}
	if c == nil {
		return tile.wide
	}
	b := c.img.Bounds()
	ox, oy := int(fx)-pad+tile.dx, int(fy)-pad+tile.dy
	tb := tile.img.Bounds()
	for ty := 0; ty < tb.Dy(); ty++ {
		for tx := 0; tx < tb.Dx(); tx++ {
			v := tile.img.Pix[ty*tile.img.Stride+tx]
			if v == bg {
				continue
			}
			if px, py := ox+tx, oy+ty; px >= b.Min.X && py >= b.Min.Y && px < b.Max.X && py < b.Max.Y {
				c.img.SetGray(px, py, color.Gray{v})
			}
		}
	}
	return tile.wide
}

// iconTile is a drawn icon, how far to move it to stand in its middle, and
// how wide what is drawn is.
type iconTile struct {
	img    *image.Gray
	dx, dy int
	wide   int
}

var (
	iconMu    sync.Mutex
	iconCache = map[string]iconTile{}
)

func (c *canvas) drawWeatherIcon(name string, night bool, x, y, s float64, fg, bg uint8) {
	t := math.Max(2, s/13)
	sun := func(cx, cy, r float64, rays uint8) {
		if night {
			// outline crescent: a disc with an offset disc bitten out of it.
			// rays != 0xff means the moon sits behind a cloud (lower left),
			// so its lit side turns up-right to stay visible.
			R := r * 1.35
			dx, dy := R*0.6, -R*0.6
			if rays != 0xff {
				dx, dy = -dx, -dy
			}
			bx, by := cx+dx, cy+dy
			c.outline(cx-R-t, cy-R-t, cx+R+t, cy+R+t, t, fg, func(px, py float64) bool {
				return math.Hypot(px-cx, py-cy) <= R && math.Hypot(px-bx, py-by) > R*0.72
			})
			return
		}
		c.ring(cx, cy, r, t, fg)
		for i := 0; i < 8; i++ {
			if rays&(1<<uint(i)) == 0 {
				continue
			}
			a := float64(i) * math.Pi / 4
			c.line(cx+math.Cos(a)*(r+t*1.6), cy+math.Sin(a)*(r+t*1.6), cx+math.Cos(a)*(r+t*3.2), cy+math.Sin(a)*(r+t*3.2), t, fg)
		}
	}
	// cloud: the union of a pill and two circles. The outline is exact: a
	// point is on the stroke when it is inside the union and some point within
	// t of it is outside, so hidden lobe edges never show. halo cuts a
	// background gap around it (used where it overlaps the sun).
	cloud := func(ox, oy, k float64, halo bool) {
		sd := func(px, py float64) float64 {
			pill := sdRoundRect(px, py, ox+0.06*k, oy+0.52*k, 0.88*k, 0.28*k, 0.14*k)
			c1 := math.Hypot(px-(ox+0.31*k), py-(oy+0.53*k)) - 0.19*k
			c2 := math.Hypot(px-(ox+0.6*k), py-(oy+0.43*k)) - 0.25*k
			return smin(pill, smin(c1, c2, 0.045*k), 0.045*k) // filleted notches
		}
		x0, y0, x1, y1 := ox-2*t, oy-2*t, ox+k+2*t, oy+k+2*t
		if halo {
			c.paint(x0, y0, x1, y1, bg, func(px, py float64) bool { return sd(px, py) <= t*1.4 })
		}
		c.band(x0, y0, x1, y1, t, fg, sd)
	}
	switch name {
	case "sun":
		sun(x+s/2, y+s/2, s*0.2, 0xff)
	case "cloud-sun":
		sun(x+s*0.64, y+s*0.3, s*0.15, 1<<0|1<<1|1<<5|1<<6|1<<7)
		cloud(x, y+s*0.16, s*0.8, true)
	case "rain", "drizzle", "storm", "snow":
		cloud(x, y-s*0.1, s, false)
		by := y + s*0.74
		switch name {
		case "rain":
			for i := 0; i < 3; i++ {
				bx := x + s*(0.3+0.2*float64(i))
				c.line(bx, by, bx-s*0.07, by+s*0.18, t, fg)
			}
		case "drizzle":
			for i := 0; i < 3; i++ {
				bx := x + s*(0.3+0.2*float64(i))
				c.disc(bx, by+s*0.08, t*0.75, fg)
			}
		case "snow":
			for i := 0; i < 3; i++ {
				bx := x + s*(0.3+0.2*float64(i))
				c.disc(bx, by+s*0.06+float64(i%2)*s*0.08, t*0.9, fg)
			}
		case "storm":
			c.line(x+s*0.54, by-s*0.02, x+s*0.44, by+s*0.11, t, fg)
			c.line(x+s*0.44, by+s*0.11, x+s*0.56, by+s*0.11, t, fg)
			c.line(x+s*0.56, by+s*0.11, x+s*0.46, by+s*0.24, t, fg)
		}
	case "fog":
		cloud(x, y-s*0.12, s, false)
		c.line(x+s*0.16, y+s*0.78, x+s*0.84, y+s*0.78, t, fg)
		c.line(x+s*0.28, y+s*0.92, x+s*0.72, y+s*0.92, t, fg)
	default:
		cloud(x, y, s, false)
	}
}

// padlock draws a small lock glyph whose body is h tall, bottom-left at x,y.
func (c *canvas) padlock(x, y, h float64, gray, bg uint8) {
	w := h * 1.15
	t := math.Max(2, h/7)
	c.ring(x+w/2, y-h*0.95, w*0.32, t, gray)
	c.rect(int(x+w/2-w*0.32+0.5), int(y-h*0.95+0.5), int(w*0.64+0.5), int(h*0.3+0.5), bg)
	c.rect(int(x+w/2-w*0.32+0.5), int(y-h*0.95+0.5), int(t+0.5), int(h*0.35+0.5), gray)
	c.rect(int(x+w/2+w*0.32-t+0.5), int(y-h*0.95+0.5), int(t+0.5), int(h*0.35+0.5), gray)
	c.roundRect(x, y-h*0.62, w, h*0.62, h*0.1, gray)
	c.disc(x+w/2, y-h*0.33, t*0.8, bg)
}

// ------------------------------------------------------------ layout

func maxInt(a, b int) int {
	if a > b {
		return a
	}
	return b
}

type lockHabit struct {
	Name string          `json:"name"`
	Log  map[string]bool `json:"log"`
}

// renderTab lays the dashboard out twice: a measuring pass that draws nothing
// finds the space left over, then the real pass spreads it evenly over
// the gaps between blocks so the page never ends in an awkward hole.
func (l *Lockscreen) renderTab(c *canvas, W, H int, now time.Time, u float64) image.Image {
	px := func(v float64) int { return int(v*u + 0.5) }
	scratch := &canvas{img: image.NewGray(image.Rectangle{}), fonts: c.fonts, faces: c.faces, status: c.status, measure: true}
	bottom := l.drawTab(scratch, W, H, now, u, 0)
	leftover := (H - px(200) - l.cardLift(c, W-px(128), u) - px(40)) - bottom
	extra := leftover / 3
	if extra > px(36) {
		extra = px(36)
	}
	if extra < 0 {
		extra = 0
	}
	l.drawTab(c, W, H, now, u, extra)
	return c.img
}

// drawTab draws the dashboard with extra pixels added to each block gap and
// returns the bottom of the content above the widget card.
func (l *Lockscreen) drawTab(c *canvas, W, H int, now time.Time, u float64, extra int) int {
	k := l.k
	px := func(v float64) int { return int(v*u + 0.5) }
	pf := func(v float64) float64 { return v * u }
	sz := func(v float64) float64 { return v * u }
	bg, fg, mid, soft := uint8(255), uint8(0), uint8(68), uint8(150)
	m := px(64)
	inner := W - 2*m
	today := now.Format("2006-01-02")

	l.tabHead(c, W, m, u, fg, bg)

	// ---- clock and date
	y := px(388)
	c.clock(now, k.Settings.Bool("clock24h", true), W, y, "light", sz(250), px(40), inner, fg, mid)
	l.drawPetByClock(c, now, W, y, m, "light", sz(250), u, false) // the Companion, where there is one (petlife.go)
	y += px(78)
	c.text(now.Format("Monday, 2 January"), W/2, y, "regular", sz(46), fg, "c")

	// ---- week strip (Monday first), today filled, a dot under days with events
	evs := k.shownEvents()
	y += px(42) + extra
	wd := (int(now.Weekday()) + 6) % 7
	monday := time.Date(now.Year(), now.Month(), now.Day()-wd, 12, 0, 0, 0, now.Location())
	colW := float64(inner) / 7
	letters := []string{"M", "T", "W", "T", "F", "S", "S"}
	for i := 0; i < 7; i++ {
		d := monday.AddDate(0, 0, i)
		cx := float64(m) + colW*(float64(i)+0.5)
		top := float64(y)
		boxW, boxH := pf(104), pf(118)
		txt, sub := fg, mid
		if i == wd {
			c.roundRect(cx-boxW/2, top, boxW, boxH, pf(18), fg)
			txt, sub = bg, bg
		}
		c.text(letters[i], int(cx), int(top)+px(38), "bold", sz(26), sub, "c")
		c.text(fmt.Sprint(d.Day()), int(cx), int(top)+px(84), "bold", sz(38), txt, "c")
		has := false
		for _, e := range evs {
			// daily routines would dot every day and say nothing
			if e.Repeat != "daily" && e.occursOn(d) {
				has = true
				break
			}
		}
		if has {
			dotC := fg
			if i == wd {
				dotC = bg
			}
			c.disc(cx, top+pf(104), pf(4.5), dotC)
		}
	}
	gap := px(40) // the one vertical gap between blocks
	y += px(118) + gap + extra

	// ---- weather card
	if k.Settings.Bool("lockscreen.showWeather", true) {
		if f := k.Weather.Cached(); f != nil {
			cardH := px(216)
			c.frame(float64(m), float64(y), float64(inner), float64(cardH), pf(22), pf(4), fg)
			split := m + inner*56/100
			c.weatherIcon(f.Icon, !f.IsDay, float64(m)+pf(30), float64(y)+pf(44), pf(128), fg, bg)
			tx := m + px(186)
			// the lines beside the sun or cloud, and the hours, each stand in
			// the middle of the card by what is drawn of them
			lift := px(10)
			if len(f.Daily) == 0 {
				lift = -px(9)
			}
			y -= lift
			maxW := split - tx - px(24)
			place := f.Text
			if f.Place != "" {
				place += " · " + f.Place
			}
			// its first figure's ink begins where the words' does: at this size
			// a 1 has white of its own before it (25 Dec 2026, on the Kindle)
			white, _ := inkSpan(c.face("bold", sz(86)), degText(f.Temp))
			words, _ := inkSpan(c.face("bold", sz(30)), place)
			c.text(degText(f.Temp), tx-white+words, y+px(108), "bold", sz(86), fg, "l")
			c.text(c.fit(place, "bold", sz(30), maxW), tx, y+px(152), "bold", sz(30), fg, "l")
			if len(f.Daily) > 0 {
				d := f.Daily[0]
				det := degText(d.Max) + " / " + degText(d.Min)
				if d.Rain > 0 {
					det += fmt.Sprintf(" · %d%% rain", d.Rain)
				}
				c.text(c.fit(det, "regular", sz(27), maxW), tx, y+px(190), "regular", sz(27), mid, "l")
			}
			y += lift
			// dotted divider, then the next four hours
			// as many dots as fit, the column of them centred in the card
			// (it ended one dot short at the bottom: 24 px above, 29 below)
			dot, step := px(3), px(8)
			dots := (cardH-2*px(26)-dot)/step + 1
			top := y + (cardH-((dots-1)*step+dot))/2
			for i := 0; i < dots; i++ {
				c.rect(split, top+i*step, dot, dot, fg)
			}
			hours := f.next(now, 4)
			if len(hours) > 0 {
				cw := float64(W-m-split-px(16)) / float64(len(hours))
				for i, h := range hours {
					cx := float64(split+px(8)) + cw*(float64(i)+0.5)
					lbl := h.Time
					if len(lbl) >= 16 {
						lbl = lbl[11:13]
						// ("14h" as in Weather, or "2 PM")
						if t, err := time.Parse("15", lbl); err == nil && !k.Settings.Bool("clock24h", true) {
							lbl = t.Format("3 PM")
						} else {
							lbl += "h"
						}
					}
					c.text(lbl, int(cx), y+px(54), "bold", sz(25), mid, "c")
					_, icon := wmo(h.Code)
					c.weatherIcon(icon, f.dark(h.Time), cx-pf(30), float64(y)+pf(76), pf(60), fg, bg)
					c.text(degText(h.Temp), int(cx), y+px(180), "bold", sz(30), fg, "c")
				}
			}
			y += cardH + gap + extra
		}
	}

	// ---- two columns: today's events and open tasks
	colGap := px(40)
	cw := (inner - colGap) / 2
	bottomLimit := H - px(250) - l.cardLift(c, inner, u)
	header := func(x int, title string) int {
		w := c.width(title, "bold", sz(24)) + px(40)
		c.rect(x, y, w, px(44), fg)
		c.roundTR(x+w, y, px(12), bg)
		c.text(title, x+px(20), y+px(32), "bold", sz(24), bg, "l")
		c.rect(x, y+px(44), cw, px(3), fg)
		return y + px(44) + px(52)
	}
	rowH := px(54)
	colEnd := y // baseline below the lowest row of either column
	// the columns only appear when at least one row fits under their headers
	colsFit := y+px(96) <= bottomLimit
	if !colsFit {
		colEnd = y - gap + rowH - px(12) // "bottom" is then the block above
	}
	if colsFit && k.Settings.Bool("lockscreen.showEvents", true) {
		ey := header(m, "TODAY")
		todays := []lockEvent{}
		for _, e := range evs {
			if e.occursOn(now) {
				todays = append(todays, e)
			}
		}
		if len(todays) == 0 {
			c.text("Nothing scheduled", m, ey, "regular", sz(30), mid, "l")
		}
		for i, e := range todays {
			if ey > bottomLimit {
				break
			}
			if i > 0 {
				c.dotted(m, m+cw, ey-px(38), px(7), px(2), soft)
			}
			when := k.lockClock(e.Time)
			if e.AllDay || e.Time == "" {
				when = "All day"
			}
			c.text(when, m, ey, "bold", sz(28), fg, "l")
			tx := m + px(112)
			if !k.Settings.Bool("clock24h", true) {
				tx = m + px(150)
			}
			c.text(c.fit(e.Title, "regular", sz(30), m+cw-tx), tx, ey, "regular", sz(30), fg, "l")
			ey += rowH
		}
		if len(todays) == 0 {
			ey += rowH
		}
		colEnd = maxInt(colEnd, ey)
	}
	if colsFit && k.Settings.Bool("lockscreen.showTasks", true) {
		var tasks []lockTask
		if !k.lockedApp("todo") {
			_ = k.KV.GetInto("todo", "items", &tasks)
		}
		open := []lockTask{}
		for _, t := range tasks {
			if !t.Done && (t.Due == "" || t.Due <= today) {
				open = append(open, t)
			}
		}
		x := m + cw + colGap
		title := "TASKS"
		if len(open) > 0 {
			title = fmt.Sprintf("TASKS · %d", len(open))
		}
		ty := header(x, title)
		if len(open) == 0 {
			c.text("All clear", x, ty, "regular", sz(30), mid, "l")
		}
		for i, t := range open {
			if ty > bottomLimit {
				break
			}
			// when the next row would not fit, this row says how many are left
			// (with a single slot the task itself shows; the header has the count)
			if i > 0 && i < len(open)-1 && ty+rowH > bottomLimit {
				c.dotted(x, x+cw, ty-px(38), px(7), px(2), soft)
				c.text(fmt.Sprintf("+ %d more", len(open)-i), x+px(46), ty, "bold", sz(26), mid, "l")
				ty += rowH
				break
			}
			if i > 0 {
				c.dotted(x, x+cw, ty-px(38), px(7), px(2), soft)
			}
			c.frame(float64(x), float64(ty)-pf(26), pf(28), pf(28), pf(5), pf(3), fg)
			label := t.Text
			weight := "regular"
			if t.Due != "" && t.Due < today {
				label = "! " + label
				weight = "bold"
			}
			c.text(c.fit(label, weight, sz(30), cw-px(46)), x+px(46), ty, weight, sz(30), fg, "l")
			ty += rowH
		}
		if len(open) == 0 {
			ty += rowH
		}
		colEnd = maxInt(colEnd, ty)
	}

	// ---- coming up: the next events after today, while there is room
	wy := H - px(200) - l.cardLift(c, inner, u) // widget card top (higher for the QR and highlight cards)
	bottom := colEnd - rowH + px(12)
	if k.Settings.Bool("lockscreen.showEvents", true) {
		// the last row's baseline is colEnd-rowH; its text ends ~12px below
		top := colEnd - rowH + px(12) + gap
		first := top + px(96) // first row baseline under the header
		rows := 0
		if first+px(12)+gap <= wy {
			rows = 1 + (wy-gap-first-px(12))/rowH
		}
		if rows > 0 {
			type upcoming struct {
				day time.Time
				e   lockEvent
			}
			var next []upcoming
			for i := 1; i <= 30 && len(next) < rows; i++ {
				d := time.Date(now.Year(), now.Month(), now.Day()+i, 12, 0, 0, 0, now.Location())
				for _, e := range evs {
					if e.occursOn(d) && e.Repeat != "daily" {
						next = append(next, upcoming{d, e})
						if len(next) == rows {
							break
						}
					}
				}
			}
			if len(next) > 0 {
				y = top
				uy := header(m, "COMING UP")
				// header() draws a column-wide rule; extend it to the full width
				c.rect(m, y+px(44), inner, px(3), fg)
				for i, n := range next {
					if i > 0 {
						c.dotted(m, m+inner, uy-px(38), px(7), px(2), soft)
					}
					day := n.day.Format("Mon 2")
					if i == 0 || n.day.YearDay() != next[i-1].day.YearDay() {
						c.text(day, m, uy, "bold", sz(28), fg, "l")
					}
					when := k.lockClock(n.e.Time)
					if n.e.AllDay || n.e.Time == "" {
						when = "All day"
					}
					c.text(when, m+px(150), uy, "regular", sz(28), mid, "l")
					c.text(c.fit(n.e.Title, "regular", sz(30), inner-px(290)), m+px(290), uy, "regular", sz(30), fg, "l")
					uy += rowH
				}
				bottom = uy - rowH + px(12)
			}
		}
	}

	// ---- widget card
	wh := px(96)
	drawCard := func() { c.frame(float64(m), float64(wy), float64(inner), float64(wh), pf(20), pf(3), fg) }
	base := wy + px(60)
	widget := k.Settings.String("lockscreen.widget")
	if l.foundOn() {
		l.drawFoundCard(c, m, wy, inner, u, fg, bg, mid)
		widget = "found" // the QR card takes the bottom card's place
	}
	if l.alert != nil { // and a notification takes the place of both
		l.drawAlertCard(c, W, m, wy, inner, wh, u, fg, bg, now)
		widget = "alert"
	}
	if l.brief != nil { // in the morning, the brief (never with those two)
		widget = "brief"
	}
	switch widget {
	case "brief":
		drawCard()
		l.drawBriefLine(c, W/2, base, inner-px(60), sz(32), u, l.brief, fg, bg, mid)
	case "word":
		drawCard()
		drawWordCard(c, W, base, inner, now, pf, fg, mid)
	case "reading":
		if b := l.nowReading(); b != nil {
			l.drawReadingCard(c, m, wy, inner, wh, b, u, fg, mid)
		}
	case "pet":
		if l.petCard != nil {
			l.drawPetCard(c, m, wy, inner, l.petCard, u, fg, mid)
		}
	case "quote", "":
		if hl := l.quoteHighlight(); hl != nil {
			drawHighlightCard(c, W, m, wy, inner, hl, u, fg, mid)
			break
		}
		q := lockQuotes[now.YearDay()%len(lockQuotes)]
		drawCard()
		c.text(c.fit("“"+q+"”", "regular", sz(32), inner-px(60)), W/2, base, "regular", sz(32), fg, "c")
	case "text":
		if t := k.Settings.String("lockscreen.widgetText"); t != "" {
			drawCard()
			c.text(c.fit(t, "regular", sz(32), inner-px(60)), W/2, base, "regular", sz(32), fg, "c")
		}
	case "countdown":
		parts := strings.SplitN(k.Settings.String("lockscreen.widgetText"), " ", 2)
		if d, err := time.ParseInLocation("2006-01-02", parts[0], now.Location()); err == nil {
			day := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, now.Location())
			days := int(math.Round(d.Sub(day).Hours() / 24))
			label := "the big day"
			if len(parts) > 1 && parts[1] != "" {
				label = parts[1]
			}
			drawCard()
			num := fmt.Sprintf("%d", days)
			unit := " days until " + label
			switch {
			case days == 1:
				unit = " day until " + label
			case days == 0:
				num, unit = "Today", " · "+label
			case days < 0:
				num, unit = fmt.Sprintf("%d", -days), " days since "+label
			}
			nw := c.width(num, "bold", sz(44))
			uw := c.width(c.fit(unit, "regular", sz(32), inner-px(80)-nw), "regular", sz(32))
			sx := W/2 - (nw+uw)/2
			c.text(num, sx, base+px(4), "bold", sz(44), fg, "l")
			c.text(c.fit(unit, "regular", sz(32), inner-px(80)-nw), sx+nw, base, "regular", sz(32), fg, "l")
		}
	case "habits":
		var habits []lockHabit
		if !k.lockedApp("habits") {
			_ = k.KV.GetInto("habits", "items", &habits)
		}
		if len(habits) > 0 {
			drawCard()
			done := 0
			for _, h := range habits {
				if h.Log[today] {
					done++
				}
			}
			lbl := fmt.Sprintf("Habits  %d / %d", done, len(habits))
			n := len(habits)
			if n > 10 {
				n = 10
			}
			r, gap := pf(13), pf(14)
			dotsW := float64(n)*2*r + float64(n-1)*gap
			lw := float64(c.width(lbl, "bold", sz(32)))
			sx := float64(W)/2 - (lw+pf(30)+dotsW)/2
			c.text(lbl, int(sx), base, "bold", sz(32), fg, "l")
			dx := sx + lw + pf(30) + r
			for i := 0; i < n; i++ {
				cy := float64(base) - pf(11)
				if habits[i].Log[today] {
					c.disc(dx, cy, r, fg)
				} else {
					c.ring(dx, cy, r, pf(3), fg)
				}
				dx += 2*r + gap
			}
		}
	}

	c.lockFoot(W, H, u, mid, bg)
	return bottom
}

// lockFoot is the line at the foot of the Tab and Word styles: the padlock,
// its middle on the middle of the words' capitals, and the words.
func (c *canvas) lockFoot(W, H int, u float64, mid, bg uint8) {
	msg, h := "Press the power button to unlock", 26*u
	lockW := h * 1.15
	sx := float64(W)/2 - (float64(c.width(msg, "regular", h))+lockW+16*u)/2
	fy := H - int(42*u+0.5)
	c.padlock(sx, float64(fy)+7.5*u, h, mid, bg)
	c.text(msg, int(sx+lockW+16*u), fy, "regular", h, mid, "l")
}

// lockClock shows an event's "HH:MM" by the clock setting: 24 hours or 12.
func (k *Kernel) lockClock(hhmm string) string {
	if !k.Settings.Bool("clock24h", true) {
		if t, err := time.Parse("15:04", hhmm); err == nil {
			return t.Format("3:04 PM")
		}
	}
	return hhmm
}

// tabHead is the head of the Tab and Word styles: the Kindle's name in a
// black tab on a rule across the page, the battery on the right. It gives
// the rule's place.
func (l *Lockscreen) tabHead(c *canvas, W, m int, u float64, fg, bg uint8) int {
	px := func(v float64) int { return int(v*u + 0.5) }
	pf := func(v float64) float64 { return v * u }
	ruleY, tabH := px(124), px(76)
	if prop := l.k.Settings.String("lockscreen.propertyText"); prop != "" {
		label := c.fit(prop, "bold", pf(36), W-px(340))
		tabW := c.width(label, "bold", pf(36)) + px(80)
		c.rect(0, ruleY-tabH, tabW, tabH, fg)
		c.roundTR(tabW, ruleY-tabH, px(24), bg)
		c.text(label, px(40), ruleY-px(24), "bold", pf(36), bg, "l")
	}
	c.rect(0, ruleY, W, px(4), fg)
	if l.k.Settings.Bool("lockscreen.showBattery", true) {
		st := c.status()
		base := ruleY - px(27)
		from, to := c.figures(base, "bold", pf(28))
		left := c.battery(W-m, from, to, pf(30), st.Battery, fg)
		lbl := fmt.Sprintf("%d%%", st.Battery)
		if st.Charging {
			lbl = "Charging · " + lbl
		}
		c.text(lbl, left-px(14), base, "bold", pf(28), fg, "r")
	}
	return ruleY
}
