package main

// The "Now reading" lock-screen card (lockscreen.widget = "reading"): the book
// read last, its cover when the Kindle has one, and how far you are.
//
// Covers: the stock reader keeps a thumbnail of each book in
// /mnt/us/system/thumbnails/thumbnail_<cdeKey>_<cdeType>_portrait.jpg; the key
// and type come from cc.db (p_cdeKey, p_cdeType) by the book's path. A cover
// is decoded once and kept while the file is unchanged; without one the card
// draws a plain book outline. The simulator has no covers.

import (
	"fmt"
	"image"
	"image/color"
	_ "image/jpeg" // covers are JPEGs (some PNGs)
	_ "image/png"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"golang.org/x/image/font"
)

const thumbDir = "/mnt/us/system/thumbnails"

// nowReading is the book in progress read last, or nil (none, or Library is
// locked with App lock).
func (l *Lockscreen) nowReading() *ReadingBook {
	k := l.k
	if k.Reading == nil || k.lockedApp("library") {
		return nil
	}
	rep := k.Reading.Report()
	if len(rep.Books) == 0 {
		return nil
	}
	b := rep.Books[0]
	return &b
}

var coverCache struct {
	sync.Mutex
	path string
	mod  time.Time
	img  *image.Gray
}

// readingCover finds and decodes the book's cover (nil when there is none).
func (l *Lockscreen) readingCover(b *ReadingBook) *image.Gray {
	if l.k.Sim || b == nil || b.Source != "kindle" {
		return nil
	}
	file := coverFile(filepath.Join(l.k.userRoot(), filepath.FromSlash(b.Path)))
	if file == "" {
		return nil
	}
	st, err := os.Stat(file)
	if err != nil {
		return nil
	}
	coverCache.Lock()
	defer coverCache.Unlock()
	if coverCache.path == file && coverCache.mod.Equal(st.ModTime()) {
		return coverCache.img
	}
	f, err := os.Open(file)
	if err != nil {
		return nil
	}
	defer f.Close()
	src, _, err := image.Decode(f)
	if err != nil {
		return nil
	}
	g := image.NewGray(src.Bounds())
	for y := src.Bounds().Min.Y; y < src.Bounds().Max.Y; y++ {
		for x := src.Bounds().Min.X; x < src.Bounds().Max.X; x++ {
			g.Set(x, y, src.At(x, y))
		}
	}
	coverCache.path, coverCache.mod, coverCache.img = file, st.ModTime(), g
	return g
}

// coverFile looks the book up in cc.db and returns its thumbnail's path.
func coverFile(abs string) string {
	sq, err := exec.LookPath("sqlite3")
	if err != nil {
		return ""
	}
	q := "SELECT p_cdeKey, p_cdeType FROM Entries WHERE p_location = '" + strings.ReplaceAll(abs, "'", "''") + "' LIMIT 1;"
	out, err := run(sq, "-readonly", "-batch", "-noheader", "-separator", "\x1f", ccDB(), q)
	if err != nil {
		return ""
	}
	f := strings.Split(strings.TrimSpace(out), "\x1f")
	if len(f) != 2 || f[0] == "" {
		return ""
	}
	for _, name := range []string{"thumbnail_" + f[0] + "_" + f[1] + "_portrait.jpg", "thumbnail_" + f[0] + "_" + f[1] + "_portrait.png"} {
		p := filepath.Join(sysRoot+thumbDir, name)
		if _, err := os.Stat(p); err == nil {
			return p
		}
	}
	return ""
}

// drawScaled draws src into the rectangle (x, y, w, h), filling it (box
// average, so a big cover stays smooth when made small).
func (c *canvas) drawScaled(src *image.Gray, x, y, w, h int) {
	sb := src.Bounds()
	if w <= 0 || h <= 0 || sb.Dx() == 0 || sb.Dy() == 0 {
		return
	}
	// crop the source to the box's shape, centred
	sw, sh := sb.Dx(), sb.Dy()
	if sw*h > sh*w {
		nw := sh * w / h
		sb.Min.X += (sw - nw) / 2
		sb.Max.X = sb.Min.X + nw
	} else {
		nh := sw * h / w
		sb.Min.Y += (sh - nh) / 2
		sb.Max.Y = sb.Min.Y + nh
	}
	for dy := 0; dy < h; dy++ {
		y0 := sb.Min.Y + dy*sb.Dy()/h
		y1 := max(y0+1, sb.Min.Y+(dy+1)*sb.Dy()/h)
		for dx := 0; dx < w; dx++ {
			x0 := sb.Min.X + dx*sb.Dx()/w
			x1 := max(x0+1, sb.Min.X+(dx+1)*sb.Dx()/w)
			sum, n := 0, 0
			for sy := y0; sy < y1; sy++ {
				for sx := x0; sx < x1; sx++ {
					sum += int(src.GrayAt(sx, sy).Y)
					n++
				}
			}
			c.img.SetGray(x+dx, y+dy, color.Gray{uint8(sum / n)})
		}
	}
}

// capHeight is the height of a capital in this face, for centring text by
// its ink rather than its box.
func (c *canvas) capHeight(weight string, size float64) int {
	b, _ := font.BoundString(c.face(weight, size), "H")
	return (-b.Min.Y).Ceil()
}

// readingWords is the card's line: the title, and the percentage.
func readingWords(b *ReadingBook) (string, string) {
	pct := fmt.Sprintf("%d%%", int(b.Percent+0.5))
	if b.Percent > 0 && b.Percent < 1 {
		pct = "<1%"
	}
	return b.Title, pct
}

// drawReadingCard draws the Tab style's card: a frame (x, y, w, h), the
// cover (or a book outline) on the left, the title and the percentage on a
// line and a progress bar under them, the whole block centred by its ink.
func (l *Lockscreen) drawReadingCard(c *canvas, x, y, w, h int, b *ReadingBook, u float64, fg, mid uint8) {
	px := func(v float64) int { return int(v*u + 0.5) }
	pf := func(v float64) float64 { return v * u }
	sz := func(v float64) float64 { return v * u }
	c.frame(float64(x), float64(y), float64(w), float64(h), pf(20), pf(3), fg)
	pad := px(30)
	// the cover: as tall as the card less its padding, 2:3
	ch := h - 2*px(14)
	cw := ch * 2 / 3
	cx, cy := x+pad, y+(h-ch)/2
	if cover := l.readingCover(b); cover != nil {
		c.drawScaled(cover, cx, cy, cw, ch)
		c.box(cx, cy, cw, ch, max(1, px(2)), fg)
	} else {
		// a plain book: an outline with a spine line
		c.frame(float64(cx), float64(cy), float64(cw), float64(ch), pf(4), pf(3), fg)
		c.line(float64(cx)+pf(9), float64(cy)+pf(3), float64(cx)+pf(9), float64(cy+ch)-pf(3), pf(3), fg)
	}
	tx := cx + cw + px(24)
	right := x + w - pad
	title, pct := readingWords(b)
	capH := c.capHeight("regular", sz(30))
	barH, gap := px(10), px(14)
	top := y + (h-(capH+gap+barH))/2
	base := top + capH
	pw := c.width(pct, "bold", sz(30))
	c.text(pct, right, base, "bold", sz(30), fg, "r")
	c.text(c.fit(title, "regular", sz(30), right-tx-pw-px(20)), tx, base, "regular", sz(30), fg, "l")
	// the bar: an outline, filled as far as you are
	by := base + gap
	bw := right - tx
	c.frame(float64(tx), float64(by), float64(bw), float64(barH), float64(barH)/2, pf(2), fg)
	if fill := int(float64(bw) * b.Percent / 100); fill > 0 {
		c.roundRect(float64(tx), float64(by), float64(max(fill, barH)), float64(barH), float64(barH)/2, fg)
	}
	_ = mid
}

// drawReadingClassic is the Classic style's line: "Reading · Title · 42%".
func drawReadingClassic(c *canvas, W, y, inner int, b *ReadingBook, sz func(float64) float64, mid uint8) {
	title, pct := readingWords(b)
	rest := c.width("Reading ·  · "+pct, "regular", sz(36))
	c.text("Reading · "+c.fit(title, "regular", sz(36), inner-rest)+" · "+pct, W/2, y, "regular", sz(36), mid, "c")
}
