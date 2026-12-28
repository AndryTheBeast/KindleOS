package main

import (
	"fmt"
	"image"
	"math"
	"strings"
	"time"
	"unicode/utf8"
)

// Lockscreen extras: the "If found, please return to…" QR card, the
// "Word of the day" style and bottom card, and a word-wrapping helper.

// foundCardH is the height of the QR card in Kindle pixels; it takes the
// place of the 96 px bottom card, so the content above moves up by the rest.
const foundCardH = 264

// foundMaxText caps the contact text, in UTF-8 bytes (Greek and accented
// letters take two), so the code stays at version 7 or below: modules of
// 4 px or more, which a phone camera reads easily.
const foundMaxText = 80

// foundOn reports whether the "If found" card is on and has something to say.
func (l *Lockscreen) foundOn() bool {
	return l.alert == nil && l.k.Settings.Bool("lockscreen.qr", false) && strings.TrimSpace(l.k.Settings.String("lockscreen.qrText")) != ""
}

// foundLift is how much higher than usual the bottom card starts.
func (l *Lockscreen) foundLift(px func(float64) int) int {
	if l.foundOn() {
		return px(foundCardH - 96)
	}
	return 0
}

// When the Quote card shows the highlight of the day it takes one or two
// lines and the book. The Tab card grows to fit (hlCardH), and the Classic
// styles' content stops hlClassicLift higher for a second line.
const hlClassicLift = 56

// hlCardH is the Tab card's height in Kindle pixels for n lines: the same
// 36 px above the first line's capitals and below the book's baseline as
// the one-line cards.
func hlCardH(n int) int { return 140 + 46*(n-1) }

// hlTabLines wraps the highlight as the Tab card draws it, w the card width.
func hlTabLines(c *canvas, h *Clip, w int, u float64) []string {
	return c.wrap(quoted(h.Text), "regular", 32*u, w-int(60*u+0.5), 2)
}

// quoteHighlight is the highlight of the day when the Quote card should show
// it (and the QR card isn't taking the card's place), else nil.
func (l *Lockscreen) quoteHighlight() *Clip {
	k := l.k
	if l.alert != nil || l.foundOn() || !k.Settings.Bool("lockscreen.quoteHighlights", false) || k.Highlights == nil || k.lockedApp("highlights") {
		return nil
	}
	if w := k.Settings.String("lockscreen.widget"); w != "quote" && w != "" {
		return nil
	}
	return k.Highlights.Daily()
}

// cardLift is how much higher than usual the Tab bottom card (w wide)
// starts: the QR card's, the highlight card's or the pet's extra height.
// (None under the morning brief, which takes the card's place at its usual
// height: with the highlight of the day on, it stood 44 px too high.)
func (l *Lockscreen) cardLift(c *canvas, w int, u float64) int {
	px := func(v float64) int { return int(v*u + 0.5) }
	if l.foundOn() {
		return px(foundCardH - 96)
	}
	if l.brief != nil {
		return 0
	}
	if l.petCard != nil {
		return px(petCardH - 96)
	}
	if h := l.quoteHighlight(); h != nil {
		return px(float64(hlCardH(len(hlTabLines(c, h, w, u))) - 96))
	}
	return 0
}

// hlAttribution is "Meditations · Marcus Aurelius".
func hlAttribution(h *Clip) string {
	if h.Author != "" {
		return h.Book + " · " + h.Author
	}
	return h.Book
}

// drawHighlightCard draws the highlight of the day in the Tab card at y:
// up to two lines and the book, centred like the one-line cards (cap top
// to last baseline).
func drawHighlightCard(c *canvas, W, x, y, w int, h *Clip, u float64, fg, mid uint8) {
	px := func(v float64) int { return int(v*u + 0.5) }
	pf := func(v float64) float64 { return v * u }
	lines := hlTabLines(c, h, w, u)
	ch := px(float64(hlCardH(len(lines))))
	c.frame(float64(x), float64(y), float64(w), float64(ch), pf(20), pf(3), fg)
	block := px(23) + px(46)*(len(lines)-1) + px(44)
	b := y + (ch-block)/2 + px(23)
	for i, line := range lines {
		c.text(line, W/2, b+px(46)*i, "regular", pf(32), fg, "c")
	}
	at := c.fit(hlAttribution(h), "regular", pf(26), w-px(60))
	c.text(at, W/2, b+px(46)*(len(lines)-1)+px(44), "regular", pf(26), mid, "c")
}

// drawHighlightClassic is the same for the Classic styles, which have no
// card: two lines and the book, ending where the one-line quote would.
func drawHighlightClassic(c *canvas, W, H, inner int, h *Clip, sz func(float64) float64, px func(float64) int, mid uint8) {
	lines := c.wrap(quoted(h.Text), "regular", sz(36), inner, 2)
	last := H - px(210) // the book's baseline
	b := last - px(46) - px(50)*(len(lines)-1)
	for i, line := range lines {
		c.text(line, W/2, b+px(50)*i, "regular", sz(36), mid, "c")
	}
	c.text(c.fit(hlAttribution(h), "regular", sz(28), inner), W/2, last, "regular", sz(28), mid, "c")
}

// wrap breaks s into lines no wider than maxW; at most maxLines, the last
// one ellipsized when text is left over.
func (c *canvas) wrap(s, weight string, size float64, maxW, maxLines int) []string {
	words := strings.Fields(s)
	var lines []string
	cur := ""
	for i, w := range words {
		try := w
		if cur != "" {
			try = cur + " " + w
		}
		if c.width(try, weight, size) <= maxW || cur == "" {
			cur = try
			continue
		}
		lines = append(lines, cur)
		cur = w
		if len(lines) == maxLines {
			rest := strings.Join(words[i:], " ")
			lines[maxLines-1] = c.fit(lines[maxLines-1]+" "+rest, weight, size, maxW)
			return lines
		}
	}
	if cur != "" {
		lines = append(lines, c.fit(cur, weight, size, maxW))
	}
	return lines
}

// drawFoundCard draws the QR card at (x, y), w wide. The code is always black
// on white with a quiet margin, so it scans on the dark style too.
func (l *Lockscreen) drawFoundCard(c *canvas, x, y, w int, u float64, fg, bg, mid uint8) {
	px := func(v float64) int { return int(v*u + 0.5) }
	pf := func(v float64) float64 { return v * u }
	text := foundText(l.k.Settings.String("lockscreen.qrText"))
	h := px(foundCardH)
	c.frame(float64(x), float64(y), float64(w), float64(h), pf(20), pf(3), fg)

	side := h - 2*px(24) // the white square that holds the code
	qx, qy := x+px(24), y+px(24)
	if q, err := EncodeQR(foundPayload(text)); err == nil {
		c.roundRect(float64(qx), float64(qy), float64(side), float64(side), pf(10), 255)
		mod := side / (q.Size + 4) // two modules of quiet zone on each side
		if mod < 1 {
			mod = 1
		}
		off := (side - mod*q.Size) / 2
		for yy := 0; yy < q.Size; yy++ {
			for xx := 0; xx < q.Size; xx++ {
				if q.Dark(xx, yy) {
					c.rect(qx+off+xx*mod, qy+off+yy*mod, mod, mod, 0)
				}
			}
		}
	}

	tx := qx + side + px(36)
	tw := x + w - px(32) - tx
	// label, up to two lines, caption: a block centred on the code's square
	ty := y + px(66)
	c.text("IF FOUND, PLEASE RETURN TO", tx, ty, "bold", pf(24), mid, "l")
	ty += px(54)
	for _, line := range c.wrap(text, "bold", pf(36), tw, 2) {
		c.text(line, tx, ty, "bold", pf(36), fg, "l")
		ty += px(48)
	}
	c.text("Scan the code to read this", tx, y+h-px(46), "regular", pf(24), mid, "l")
}

// classicCardTop is where the QR card starts in the Classic, Minimal, Big
// and Dark styles, whose footer line sits higher (110 px from the bottom).
func classicCardTop(H int, px func(float64) int) int {
	return H - px(160) - px(foundCardH)
}

// foundText is the contact text as drawn and encoded: trimmed and capped.
func foundText(s string) string {
	s = strings.Join(strings.Fields(s), " ")
	for len(s) > foundMaxText {
		_, size := utf8.DecodeLastRuneInString(s)
		s = s[:len(s)-size]
	}
	return strings.TrimSpace(s)
}

// foundPayload is what the code says when scanned.
func foundPayload(text string) string {
	return "If found, please return to: " + text
}

// drawWordCard draws the one-line "Word of the day" bottom card content.
func drawWordCard(c *canvas, W, base, inner int, now time.Time, pf func(float64) float64, fg, mid uint8) {
	wd := wordOfDay(now)
	head := wd.Word
	ww := c.width(head, "bold", pf(36))
	rest := c.fit(" · "+wd.Def, "regular", pf(30), inner-int(pf(60))-ww)
	rw := c.width(rest, "regular", pf(30))
	sx := W/2 - (ww+rw)/2
	c.text(head, sx, base+int(pf(2)), "bold", pf(36), fg, "l")
	c.text(rest, sx+ww, base, "regular", pf(30), mid, "l")
}

// renderWord is the "Word of the day" style: the Tab header, a smaller
// clock, and the day's word with its definition and an example.
func (l *Lockscreen) renderWord(c *canvas, W, H int, now time.Time, u float64) image.Image {
	k := l.k
	px := func(v float64) int { return int(v*u + 0.5) }
	pf := func(v float64) float64 { return v * u }
	bg, fg, mid := uint8(255), uint8(0), uint8(68)
	m := px(64)
	inner := W - 2*m

	ruleY := l.tabHead(c, W, m, u, fg, bg)

	// clock and date
	y := ruleY + px(230)
	c.clock(now, k.Settings.Bool("clock24h", true), W, y, "light", pf(200), px(40), inner, fg, mid)
	y += px(76)
	date := now.Format("Monday, 2 January")
	if k.Settings.Bool("lockscreen.showWeather", true) {
		if f := k.Weather.Cached(); f != nil {
			date += " · " + degText(f.Temp) + " " + f.Text
		}
	}
	c.text(c.fit(date, "regular", pf(40), inner), W/2, y, "regular", pf(40), mid, "c")

	// the word: a section tab on a rule, then word, kind, definition and
	// example, as one block centred in the space between the date and the
	// bottom (the QR card's top, or the footer line)
	wd := wordOfDay(now)
	def := c.wrap(wd.Def, "regular", pf(42), inner, 3)
	ex := c.wrap("“"+wd.Example+"”", "regular", pf(34), inner, 3)
	// offsets from the block's top edge (the section tab's top)
	tabBase := px(36)
	wordBase := tabBase + px(140)
	kindBase := wordBase + px(66)
	defBase := kindBase + px(78)
	exBase := defBase + px(58)*(len(def)-1) + px(72)
	blockH := exBase + px(48)*(len(ex)-1) + px(12) // descenders of the last line
	free0 := y + px(20)                            // below the date's descenders
	free1 := H - px(100)                           // above the footer line
	if l.foundOn() {
		free1 = H - px(200) - l.foundLift(px)
	}
	if l.alert != nil || l.brief != nil {
		free1 = H - px(200) // the alert's (or the brief's) card top
	}
	if blockH > free1-free0 { // drop the example, then definition lines, until it fits
		for blockH > free1-free0 && len(ex) > 0 {
			ex = ex[:len(ex)-1]
			blockH = exBase + px(48)*(len(ex)-1) + px(12)
			if len(ex) == 0 {
				blockH = defBase + px(58)*(len(def)-1) + px(12)
			}
		}
		for blockH > free1-free0 && len(def) > 1 {
			def = def[:len(def)-1]
			blockH = defBase + px(58)*(len(def)-1) + px(12)
		}
	}
	top := free0 + (free1-free0-blockH)/2

	title := "WORD OF THE DAY"
	tw := c.width(title, "bold", pf(26)) + px(44)
	c.rect(m, top, tw, px(46), fg)
	c.roundTR(m+tw, top, px(14), bg)
	c.text(title, m+px(22), top+tabBase, "bold", pf(26), bg, "l")
	c.rect(m, top+px(46), inner, px(3), fg)
	c.text(c.fit(wd.Word, "bold", pf(104), inner), m, top+wordBase, "bold", pf(104), fg, "l")
	c.text(wd.Kind, m, top+kindBase, "regular", pf(34), mid, "l")
	for i, line := range def {
		c.text(line, m, top+defBase+px(58)*i, "regular", pf(42), fg, "l")
	}
	for i, line := range ex {
		c.text(line, m, top+exBase+px(48)*i, "regular", pf(34), mid, "l")
	}

	if l.foundOn() {
		l.drawFoundCard(c, m, H-px(200)-l.foundLift(px), inner, u, fg, bg, mid)
	}
	if l.alert != nil {
		l.drawAlertCard(c, W, m, H-px(200), inner, px(96), u, fg, bg, now)
	}
	if l.brief != nil { // the morning brief, in an outlined card where the alert goes
		wy, wh := H-px(200), px(96)
		c.frame(float64(m), float64(wy), float64(inner), float64(wh), pf(20), pf(3), fg)
		l.drawBriefLine(c, W/2, wy+wh/2+px(12), inner-px(60), pf(32), u, l.brief, fg, bg, mid)
	}
	c.lockFoot(W, H, u, mid, bg)
	return c.img
}

// alertWords is the lock-screen alert as two parts: the title (bold) and the
// rest ("14:30 – 15:00 · in 12 min").
func alertWords(a *notice, now time.Time) (string, string) {
	rest := a.Body
	if a.Kind == "event" && a.When > 0 {
		mins := int(math.Ceil(float64(a.When-now.UnixMilli()) / 60000))
		when := "now"
		switch {
		case mins > 1:
			when = fmt.Sprintf("in %d min", mins)
		case mins == 1:
			when = "in 1 min"
		case mins < -1:
			when = fmt.Sprintf("started %d min ago", -mins)
		}
		rest += " · " + when
	}
	return a.Title, rest
}

// drawAlertCard draws a notification in the bottom card's place: a filled
// card (inverted, so it stands out from the outlined ones) with the title in
// bold and the time after it, one line, centred like the other cards.
func (l *Lockscreen) drawAlertCard(c *canvas, W, x, y, w, h int, u float64, fg, bg uint8, now time.Time) {
	px := func(v float64) int { return int(v*u + 0.5) }
	pf := func(v float64) float64 { return v * u }
	c.roundRect(float64(x), float64(y), float64(w), float64(h), pf(20), fg)
	title, rest := alertWords(l.alert, now)
	room := w - px(60)
	sep := " · "
	rw := c.width(sep+rest, "regular", pf(32))
	if rw > room*3/5 { // the time keeps at most three fifths of the line
		rest = c.fit(rest, "regular", pf(32), room*3/5-c.width(sep, "regular", pf(32)))
		rw = c.width(sep+rest, "regular", pf(32))
	}
	title = c.fit(title, "bold", pf(32), room-rw)
	tw := c.width(title, "bold", pf(32))
	sx := W/2 - (tw+rw)/2
	base := y + h/2 + px(12)
	c.text(title, sx, base, "bold", pf(32), bg, "l")
	c.text(sep+rest, sx+tw, base, "regular", pf(32), bg, "l")
}
