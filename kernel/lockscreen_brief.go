package main

// The morning brief (Settings › Lock screen › Morning brief): from the first
// alarm of the day (or lockscreen.briefFrom, 07:00 unless set, when no alarm
// rings before noon) until noon, the lock screen's bottom card shows the day
// ahead on one line: the weather, the first event still to come and the
// tasks due ("☀ 12° Sunny · 09:30 Dentist · 3 due"). An alert and the QR card
// still come first; it takes the place of whichever bottom card is chosen,
// in every style. The Kindle wakes where the brief starts and at noon, so the
// card is there even with the live clock off.

import (
	"fmt"
	"math"
	"strings"
	"time"
)

const briefEnd = 12 * 60 // noon, as a minute of the day

// lockBrief is what the brief says; empty parts are left out.
type lockBrief struct {
	Icon    string // the weather icon's name ("" when there's no forecast)
	Night   bool
	Temp    string // "12°"
	Sky     string // "Partly cloudy"
	EvTime  string // "09:30", or "All day"
	EvTitle string
	Due     int  // open tasks due today or before
	Tasks   bool // the To-Do part is shown (not locked)
	// the day in a sentence or two, written by the computer's own model the
	// evening before (aibrief.go); "" or too long for its place: the line above
	Line string
}

// briefWindow is today's morning brief: from the first alarm that rings
// before noon (or the set time) until noon. ok is false when it's off.
func (l *Lockscreen) briefWindow(now time.Time) (from, to time.Time, ok bool) {
	if !l.k.Settings.Bool("lockscreen.brief", false) {
		return
	}
	return l.morning(now)
}

// morning is the owner's morning of that day: from the first alarm that rings
// before noon (or lockscreen.briefFrom, 07:00 unless set) until noon. The
// brief's window, and the Companion's morning word (petaround.go).
func (l *Lockscreen) morning(now time.Time) (from, to time.Time, ok bool) {
	k := l.k
	day := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, now.Location())
	start := hmMinutes(k.Settings.String("lockscreen.briefFrom"), 7*60)
	if k.Alarms != nil {
		first := -1
		for _, al := range k.Alarms.list() {
			at := nextRing(al, day.Add(-time.Second))
			if at.IsZero() || at.YearDay() != day.YearDay() || at.Year() != day.Year() {
				continue
			}
			if m := at.Hour()*60 + at.Minute(); m < briefEnd && (first < 0 || m < first) {
				first = m
			}
		}
		if first >= 0 {
			start = first
		}
	}
	if start >= briefEnd {
		return
	}
	return day.Add(time.Duration(start) * time.Minute), day.Add(briefEnd * time.Minute), true
}

// briefNow is the brief to draw now (nil: none). always draws it, when it's
// on, whatever the time (the preview's brief=1, for the Self-test).
func (l *Lockscreen) briefNow(now time.Time, always bool) *lockBrief {
	k := l.k
	if !k.Settings.Bool("lockscreen.brief", false) {
		return nil
	}
	from, to, ok := l.briefWindow(now)
	if !ok && !always {
		return nil
	}
	if !always && (now.Before(from) || !now.Before(to)) {
		return nil
	}
	b := l.dayAhead(now, true)
	b.Line = l.briefLine(now, always)
	return b
}

// dayAhead is the day of `at` from that moment on: the weather now (sky: only
// of today is it known), the first event still to come or under way, and the
// tasks due by that day. Nothing of an app behind the App lock.
func (l *Lockscreen) dayAhead(now time.Time, sky bool) *lockBrief {
	k := l.k
	b := &lockBrief{}
	if sky && k.Weather != nil {
		if f := k.Weather.Cached(); f != nil {
			b.Icon, b.Night = f.Icon, !f.IsDay
			b.Temp = degText(f.Temp)
			b.Sky = f.Text
		}
	}
	h24 := k.Settings.Bool("clock24h", true)
	hhmm := now.Format("15:04")
	var allDay *lockEvent
	for _, e := range k.shownEvents() {
		if !e.occursOn(now) {
			continue
		}
		if e.AllDay || e.Time == "" {
			if allDay == nil {
				c := e
				allDay = &c
			}
			continue
		}
		// still to come, or under way (its end, or 1 hour, not passed)
		end := e.End
		if end == "" {
			if t, err := time.Parse("15:04", e.Time); err == nil {
				end = t.Add(time.Hour).Format("15:04")
			}
		}
		if end <= hhmm && end >= e.Time {
			continue
		}
		b.EvTime, b.EvTitle = e.Time, e.Title
		if !h24 {
			if t, err := time.Parse("15:04", e.Time); err == nil {
				b.EvTime = t.Format("3:04 PM")
			}
		}
		break
	}
	if b.EvTitle == "" && allDay != nil {
		b.EvTime, b.EvTitle = "All day", allDay.Title
	}
	if !k.lockedApp("todo") {
		b.Tasks = true
		var tasks []lockTask
		_ = k.KV.GetInto("todo", "items", &tasks)
		today := now.Format("2006-01-02")
		for _, t := range tasks {
			if !t.Done && t.Due != "" && t.Due <= today && strings.TrimSpace(t.Text) != "" {
				b.Due++
			}
		}
	}
	return b
}

// briefWake is when the brief next starts or ends (zero: not today or
// tomorrow, or it's off), for the RTC.
func (l *Lockscreen) briefWake(now time.Time) time.Time {
	for d := 0; d <= 1; d++ {
		from, to, ok := l.briefWindow(now.AddDate(0, 0, d))
		if !ok {
			continue
		}
		if from.After(now) {
			return from
		}
		if to.After(now) {
			return to
		}
	}
	return time.Time{}
}

// briefParts is the line as runs: bold numbers, regular words, separators.
func (b *lockBrief) parts() [][]string {
	var segs [][][]string
	if b.Temp != "" {
		s := [][]string{{b.Temp, "bold"}}
		if b.Sky != "" {
			s = append(s, []string{" " + b.Sky, "regular"})
		}
		segs = append(segs, s)
	}
	if b.EvTitle != "" {
		segs = append(segs, [][]string{{b.EvTime, "bold"}, {" " + b.EvTitle, "regular"}})
	}
	if b.Tasks {
		if b.Due > 0 {
			segs = append(segs, [][]string{{fmt.Sprint(b.Due), "bold"}, {" due", "regular"}})
		} else {
			segs = append(segs, [][]string{{"Nothing due", "regular"}})
		}
	}
	var out [][]string
	for i, s := range segs {
		if i > 0 {
			out = append(out, []string{" · ", "regular"})
		}
		out = append(out, s...)
	}
	return out
}

// drawBriefLine draws the brief centred on baseline y within width w: the
// weather icon, then the runs. Too long, the sky goes first, then the
// event's title is shortened.
func (l *Lockscreen) drawBriefLine(c *canvas, cx, y, w int, size float64, u float64, b *lockBrief, fg, bg, mid uint8) {
	if b.Line != "" && drawBriefSentence(c, cx, y, w, size, b.Line, fg) {
		return
	}
	pf := func(v float64) float64 { return v * u }
	icon, box := 0, float64(int(size*1.35+0.5))
	if b.Icon != "" {
		// as wide as it is drawn: a moon is half as wide as a sun, and stood
		// far from its words, the whole line off the middle (24 Dec 2026)
		icon = (*canvas)(nil).weatherIcon(b.Icon, b.Night, 0, 0, box, fg, bg)
	}
	gap := int(pf(14) + 0.5)
	measure := func(p [][]string) int {
		n := 0
		for _, r := range p {
			n += c.width(r[0], r[1], size)
		}
		return n
	}
	room := w
	if icon > 0 {
		room -= icon + gap
	}
	p := b.parts()
	if measure(p) > room && b.Sky != "" {
		short := *b
		short.Sky = ""
		p = short.parts()
	}
	if over := measure(p) - room; over > 0 {
		for i := range p {
			if b.EvTitle != "" && p[i][0] == " "+b.EvTitle {
				p[i][0] = c.fit(p[i][0], "regular", size, c.width(p[i][0], "regular", size)-over)
				break
			}
		}
	}
	total := measure(p)
	if icon > 0 {
		total += icon + gap
	}
	x := cx - total/2
	if icon > 0 {
		// in the middle of the digits (0.36·size over their foot), by its ink
		c.weatherIcon(b.Icon, b.Night, float64(x)+(float64(icon)-box)/2, float64(y)-size*0.36-box/2, box, fg, bg)
		x += icon + gap
	}
	for _, r := range p {
		g := fg
		if r[0] == " · " {
			g = mid
		}
		c.text(r[0], x, y, r[1], size, g, "l")
		x += c.width(r[0], r[1], size)
	}
}

// drawBriefSentence draws the day's line in words where the plain line
// stands: on one line when it fits (a little smaller if need be), else on
// two lines of about the same length, around the same middle. false: it
// needs more room than that (the plain line is drawn).
func drawBriefSentence(c *canvas, cx, y, w int, size float64, line string, fg uint8) bool {
	small := float64(int(size*0.82 + 0.5))
	mid := float64(y) - size*0.36 // the middle of the one line's digits
	for _, s := range []float64{size, small} {
		if c.width(line, "regular", s) <= w {
			c.text(line, cx, int(mid+s*0.36+0.5), "regular", s, fg, "c")
			return true
		}
	}
	// the most even of the breaks that fit: never one word alone on a line
	words, best, a, b := strings.Fields(line), -1, "", ""
	for i := 1; i < len(words); i++ {
		l1, l2 := strings.Join(words[:i], " "), strings.Join(words[i:], " ")
		w1, w2 := c.width(l1, "regular", small), c.width(l2, "regular", small)
		if w1 > w || w2 > w {
			continue
		}
		if d := max(w1-w2, w2-w1); best < 0 || d < best {
			best, a, b = d, l1, l2
		}
	}
	if best < 0 {
		return false
	}
	// the two lines' ink (the capitals' top of the first to the foot of the
	// second) around that middle
	lead := float64(int(small*1.34 + 0.5))
	y1 := mid - lead/2 + small*0.36
	c.text(a, cx, int(y1+0.5), "regular", small, fg, "c")
	c.text(b, cx, int(y1+lead+0.5), "regular", small, fg, "c")
	return true
}

// degText is a temperature as it is written: 14°, −1° (a minus sign, not a
// hyphen, and never "-0°").
func degText(v float64) string {
	n := int(math.Round(v))
	if n < 0 {
		return fmt.Sprintf("−%d°", -n)
	}
	return fmt.Sprintf("%d°", n)
}
