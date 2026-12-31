package main

// The pet around the OS (item 75, part 4): how it is at a glance, for Home's
// widget, Today and the words it has in other apps, and its card on the lock
// screen.
//
// A glance is no look into its room. It reckons what the clock did meanwhile
// (as every look does), and that is all: nobody is greeted, no leaves come,
// nothing goes into its book, and it never counts as having been with it. So
// a widget on Home can't keep a pet company by being there.
//
// It is polite. Outside its room it never asks for anything on the lock
// screen (no "hungry" there: a lock screen is looked at fifty times a day),
// and "Quiet" (the setting pet.quiet) keeps it to its room altogether.

import (
	"image"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"
)

type petGlance struct {
	Name     string `json:"name"`
	Kind     string `json:"kind"`
	KindName string `json:"kindName"`
	Age      string `json:"age"`
	Mood     string `json:"mood"`
	Wish     string `json:"wish,omitempty"`
	Word     string `json:"word"` // how it is, in a word or two: "Asleep", "Hungry"
	Line     string `json:"line"` // and in a sentence, as under its room
	Days     int    `json:"days"` // whole days since it hatched
	Together string `json:"together"`
	Asleep   bool   `json:"asleep,omitempty"`
	Egg      bool   `json:"egg,omitempty"`     // not hatched yet (or on its way out)
	Plugged  bool   `json:"plugged,omitempty"` // the Kindle is on its charger
	Low      bool   `json:"low,omitempty"`     // the Kindle's battery is low
	Picture  string `json:"picture,omitempty"`
	Label    string `json:"label,omitempty"`
	Next     int64  `json:"next"` // ms until this changes by itself
	Now      int64  `json:"now"`
	News     string `json:"news,omitempty"`   // what it has to say of today, while that is fresh (petlife.go)
	Asks     string `json:"asks,omitempty"`   // its question of the day, not answered yet (petcurious.go)
	Hiding   bool   `json:"hiding,omitempty"` // it hides in one of the apps: an app that is opened asks whether it is there (ui/js/petgames.js)
}

// petHow says how it is in a word or two.
func petHow(f *petFace) string {
	if f.Age == "egg" {
		return "An egg"
	}
	if f.Visiting != nil {
		return "Out visiting"
	}
	switch f.Mood {
	case "asleep":
		return "Asleep"
	case "sick":
		return "Not well"
	case "needs":
		return "In a hurry"
	case "grumpy":
		return "Grumpy"
	case "sleepy":
		return "Sleepy"
	case "wants":
		switch f.Wish {
		case "food":
			return "Hungry"
		case "wash":
			return "Dusty"
		case "play":
			return "Bored"
		case "cuddle":
			return "Wants a cuddle"
		}
		return "Sleepy"
	case "glad":
		return "Glad"
	case "bath":
		return "In the tub"
	case "eating":
		return "Eating"
	case "playing":
		return "Playing"
	case "held":
		return "In your hands"
	}
	return "Content"
}

// petTogether is "Day 12 together": the day it hatched is the first.
func petTogether(f *petFace) string {
	if f.Age == "egg" {
		return "Not hatched yet"
	}
	return "Day " + strconv.Itoa(f.Days+1) + " together"
}

// quiet: it keeps to its room, and nothing of it is shown elsewhere.
func (p *petKeeper) quiet() bool {
	return p.k.Settings != nil && p.k.Settings.Bool("pet.quiet", false)
}

// glance is the pet as it is now, with its portrait w pixels wide when one is
// asked for. Nil when there is none.
func (p *petKeeper) glance(w int) *petGlance {
	p.mu.Lock()
	defer p.mu.Unlock()
	s, t := p.load(), p.now()
	if s == nil {
		return nil
	}
	if p.live(s, t) {
		p.save(s)
	}
	f, sc, next := p.face(s, t)
	g := &petGlance{Name: f.Name, Kind: f.Kind, KindName: f.KindName, Age: f.Age, Mood: f.Mood, Wish: f.Wish,
		Word: petHow(f), Line: f.Line, Days: f.Days, Together: petTogether(f), Asleep: f.Asleep, Egg: f.Age == "egg",
		Label: petLabel(f), Next: int64(next/time.Millisecond) + 1, Now: t.UnixMilli()}
	if pw := p.powerNow(); pw.known {
		g.Plugged, g.Low = pw.plugged, pw.low()
	}
	g.Hiding = f.Hiding
	if !g.Egg && !g.Asleep {
		g.News = p.lifeLine(s, t)
		if a := p.curious(s, f, t, false); a != nil {
			g.Asks = a.Text
		}
	}
	if w > 0 {
		l := petLook{Kind: f.Kind, Mood: f.Mood, Age: f.Age, Crack: f.Crack, Wish: f.Wish, Shape: f.Shape, Dusty: sc.Dusty}
		l.Hat, l.Specs, l.Neck = petWearing(f.On, f.Asleep, sc.Tub != 0)
		g.Picture = petPortrait(w, l, g.Label)
	}
	return g
}

// ---------------------------------------------------------------- power

// The charger and the battery, as the pet feels them: on the charger it has a
// taste of electricity, and with the battery low it is a little tired too.
// Words only, in a quiet moment: its needs are its own, the Kindle's are not.
type petPower struct {
	plugged bool
	battery int // 0 to 100
	known   bool
}

const petLowBattery = 15

func (w petPower) low() bool {
	return w.known && !w.plugged && w.battery > 0 && w.battery <= petLowBattery
}

var (
	petPlugged = []string{"The charger is in: %s has a taste of electricity. It tingles.", "%s nibbles a little electricity."}
	petLow     = []string{"The battery is low, and %s is a little tired too.", "%s yawns with the battery: it is low."}
)

// powerNow reads the charger and the battery without asking powerd (a look
// into its room would cost three programs started): Linux's own files on the
// Kindle, the simulated ones in the simulator, and what a test pinned. Kept
// for half a minute.
func (p *petKeeper) powerNow() petPower {
	if p.powerPin != nil {
		return *p.powerPin
	}
	if p.k == nil || p.k.Dev == nil {
		return petPower{}
	}
	p.powerMu.Lock()
	defer p.powerMu.Unlock()
	if !p.powerAt.IsZero() && time.Since(p.powerAt) < 30*time.Second {
		return p.power
	}
	var w petPower
	if p.k.Sim {
		st := p.k.Dev.Status()
		w = petPower{plugged: st.Plugged || st.Charging, battery: st.Battery, known: true}
	} else {
		for _, m := range powerSupplyFacts() {
			if m["type"] == "Battery" {
				if n, err := strconv.Atoi(m["capacity"]); err == nil {
					w.battery, w.known = n, true
				}
				if m["status"] == "Charging" {
					w.plugged = true
				}
			} else if m["online"] == "1" {
				w.plugged, w.known = true, true
			}
		}
	}
	p.power, p.powerAt = w, time.Now()
	return w
}

// powerLine is what it says about the charger or the battery, or nothing.
func (p *petKeeper) powerLine(n int, name string) string {
	w := p.powerNow()
	switch {
	case !w.known:
		return ""
	case w.plugged:
		return petSay(petPlugged, n, name)
	case w.low():
		return petSay(petLow, n, name)
	}
	return ""
}

// pinPower holds the charger and the battery for a test ("plugged", "low",
// "none": a Kindle that tells nothing, "fine"), or lets go of them.
func (p *petKeeper) pinPower(what string, reset bool) error {
	p.mu.Lock()
	defer p.mu.Unlock()
	if reset {
		p.powerPin = nil
	}
	switch what {
	case "":
	case "plugged":
		p.powerPin = &petPower{plugged: true, battery: 60, known: true}
	case "low":
		p.powerPin = &petPower{battery: 9, known: true}
	case "fine":
		p.powerPin = &petPower{battery: 80, known: true}
	case "none":
		p.powerPin = &petPower{}
	default:
		return petErr(400, "No such power: "+what)
	}
	return nil
}

// ---------------------------------------------------------------- lock screen

// The pet's card on the lock screen (Settings › Lock screen › the bottom
// card, "Pet"): its portrait as it is now, asleep when it sleeps, and one
// line. Drawn when the lock screen is drawn anyway: the clock's own wake-up,
// never one more.

// petCardH is the Tab card's height in Kindle pixels: its portrait is 132
// high, with 14 above and below.
const petCardH = 160

type lockPet struct {
	line, sub string
	title     string // the book whose place it keeps: the line's own, cut by itself when the line is too long
	// the day that was, in the evening: "Sunday: " and what was done; too long
	// for the card, the last of them is left out, never half a word
	head  string
	facts []string
	// what follows its morning word where the card is one line (the Classic styles): the day ahead
	more string
	look petLook
}

const petKeeps = " keeps your place in “"

// fits is its line in a width: a long title gives way, not the sentence's end.
func (lp *lockPet) fits(c *canvas, weight string, size float64, maxW int) string {
	if len(lp.facts) > 0 && c.width(lp.line, weight, size) > maxW {
		for n := len(lp.facts) - 1; n >= 1; n-- {
			if out := lp.head + listed(lp.facts[:n]) + "."; c.width(out, weight, size) <= maxW {
				return out
			}
		}
	}
	if lp.title == "" || c.width(lp.line, weight, size) <= maxW {
		return c.fit(lp.line, weight, size, maxW)
	}
	head := strings.TrimSuffix(lp.line, lp.title+"”.")
	room := maxW - c.width(head+"”.", weight, size)
	if room > 0 {
		cut := strings.TrimRight(strings.TrimSuffix(c.fit(lp.title, weight, size, room), "…"), " ,;:")
		if out := head + cut + "…”."; len([]rune(cut)) >= 3 && c.width(out, weight, size) <= maxW {
			return out
		}
	}
	return c.fit(strings.TrimSuffix(head, petKeeps)+" keeps your place.", weight, size, maxW)
}

// single is the card where it is one line: its morning word with the day
// ahead after it when both fit, else its line as ever.
func (lp *lockPet) single(c *canvas, weight string, size float64, maxW int) string {
	if lp.more != "" {
		if out := lp.line + " " + lp.more; c.width(out, weight, size) <= maxW {
			return out
		}
	}
	return lp.fits(c, weight, size, maxW)
}

var petWatch = []string{"%s keeps watch.", "%s looks after your Kindle.", "%s hums a little.", "%s is here."}

// lockPet is what the card shows, or nil: no pet, the card not chosen, Quiet,
// the Companion behind the App lock, or something that takes the card's place.
func (l *Lockscreen) lockPet(now time.Time) *lockPet {
	k := l.k
	if k.Pet == nil || k.Settings.String("lockscreen.widget") != "pet" || l.alert != nil || l.brief != nil || l.foundOn() || k.Pet.quiet() || k.lockedApp("pet") {
		return nil
	}
	g := k.Pet.glance(0)
	if g == nil {
		return nil
	}
	out := &lockPet{sub: g.Together, look: k.Pet.lookNow()}
	switch {
	case g.Egg:
		out.line = g.Name + " is still in its egg."
	case g.Asleep:
		out.line = g.Name + " is asleep."
	default:
		// by day it does what its owner does: it keeps the place in the book that is being read
		if b := l.nowReading(); b != nil && strings.TrimSpace(b.Title) != "" {
			out.title = strings.TrimSpace(b.Title)
			out.line = g.Name + petKeeps + out.title + "”."
		} else {
			out.line = petSay(petWatch, now.YearDay(), g.Name)
		}
		// (what it wants is said in its room, not here)
		if out.look.Mood != "asleep" {
			out.look.Mood, out.look.Wish = "calm", ""
		}
	}
	if !g.Egg {
		// (by its own clock, as its sleep is: the same as the Kindle's, but for the Self-test's)
		l.petDayEnds(out, g.Asleep, now.Add(k.Pet.ahead()))
	}
	return out
}

// ahead is how far its clock is ahead of the Kindle's: nothing, but in the
// Self-test, where its years pass in a moment.
func (p *petKeeper) ahead() time.Duration {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.skew
}

// The two ends of the day on its card (Settings › Companion: "Morning word"
// and "Evening look back", both on unless switched off):
//
//   - in the owner's morning (the brief's hours: from the first alarm before
//     noon, or 07:00, until noon) it says good morning with the weather, and
//     under it stands the first event still to come and what is due;
//   - from eight in the evening until four at night it looks back on the day
//     by its name ("Sunday: 3 tasks done, 25 min of focus."), and under it
//     stands the day to come ("Monday: 10:00 Dentist · 2 due").
//
// Asleep it says nothing itself, and the second line stands all the same.
// Nothing of an app behind the App lock, no blame for a day with nothing
// done, and a day is called by its name, so that a card drawn in the evening
// is still right after midnight.
const (
	petEveningAt = 20 * 60 // the evening's look back begins
	petNightEnd  = 4 * 60  // … and until then a late evening is still that day
)

func (l *Lockscreen) petDayEnds(out *lockPet, asleep bool, now time.Time) {
	k, g0 := l.k, out.sub
	// (with the morning brief on, the morning is the brief's: it takes the card's place)
	if from, to, ok := l.morning(now); ok && k.Settings.Bool("pet.morning", true) && !k.Settings.Bool("lockscreen.brief", false) && !now.Before(from) && now.Before(to) {
		b := l.dayAhead(now, true)
		if !asleep {
			out.line, out.title = "Good morning!", ""
			if b.Temp != "" {
				out.line += " " + b.Temp
				if b.Sky != "" {
					out.line += ", " + lowerFirst(b.Sky)
				}
				out.line += "."
			}
		}
		if s := b.ahead(); s != "" {
			out.sub = s
		} else if b.Tasks || !k.lockedApp("calendar") {
			out.sub = "Nothing planned, nothing due."
		}
		if !asleep && out.sub != g0 {
			out.more = out.sub
		}
		return
	}
	m := minuteOf(now)
	if !k.Settings.Bool("pet.evening", true) || (m < petEveningAt && m >= petNightEnd) {
		return
	}
	day := now
	if m < petNightEnd {
		day = now.AddDate(0, 0, -1)
	}
	// (with every app it could tell of behind the App lock it claims nothing, not even a quiet day)
	if facts, known := k.dayDone(day); !asleep && known {
		out.title, out.head, out.facts = "", day.Weekday().String()+": ", facts
		if len(out.facts) == 0 {
			out.facts = []string{"a quiet day"}
		}
		out.line = out.head + listed(out.facts) + "."
	}
	next := day.AddDate(0, 0, 1)
	next = time.Date(next.Year(), next.Month(), next.Day(), 0, 0, 0, 0, next.Location())
	b := l.dayAhead(next, false)
	if s := b.ahead(); s != "" {
		out.sub = next.Weekday().String() + ": " + s
	} else if b.Tasks || !k.lockedApp("calendar") {
		out.sub = next.Weekday().String() + ": nothing planned."
	}
}

// ahead is the first event and what is due, in a line: "09:30 Dentist · 3 due".
func (b *lockBrief) ahead() string {
	var parts []string
	if b.EvTitle != "" {
		parts = append(parts, b.EvTime+" "+b.EvTitle)
	}
	if b.Tasks && b.Due > 0 {
		parts = append(parts, strconv.Itoa(b.Due)+" due")
	}
	return strings.Join(parts, " · ")
}

// dayDone is what the owner did on that day, as it can be said after "Sunday: ":
// tasks ticked, minutes of Focus, reading, habits kept, a page of the journal.
// Nothing of an app behind the App lock; known is false when all of them are.
func (k *Kernel) dayDone(day time.Time) (out []string, known bool) {
	d := day.Format(petDay)
	for _, app := range []string{"todo", "focus", "library", "habits", "journal"} {
		known = known || !k.lockedApp(app)
	}
	if !k.lockedApp("todo") {
		var tasks []struct {
			Done   bool `json:"done"`
			DoneAt any  `json:"doneAt"`
		}
		_ = k.KV.GetInto("todo", "items", &tasks)
		n := 0
		for _, t := range tasks {
			if !t.Done {
				continue
			}
			// (the day it was ticked; a list from elsewhere may keep the moment instead)
			switch x := t.DoneAt.(type) {
			case string:
				if x == d {
					n++
				}
			case float64:
				if x > 0 && time.UnixMilli(int64(x)).In(day.Location()).Format(petDay) == d {
					n++
				}
			}
		}
		if n == 1 {
			out = append(out, "1 task done")
		} else if n > 1 {
			out = append(out, strconv.Itoa(n)+" tasks done")
		}
	}
	if !k.lockedApp("focus") {
		var lg []struct {
			Date    string  `json:"date"`
			Minutes float64 `json:"minutes"`
		}
		_ = k.KV.GetInto("focus", "log", &lg)
		min := 0.0
		for _, x := range lg {
			if x.Date == d {
				min += x.Minutes
			}
		}
		if min >= 1 {
			out = append(out, strconv.Itoa(int(min+0.5))+" min of focus")
		}
	}
	did := k.petDid(day)
	if !k.lockedApp("library") && did["reading"][d] > 0 {
		out = append(out, "time with a book")
	}
	if n := did["habits"][d]; n > 0 && !k.lockedApp("habits") {
		if n == 1 {
			out = append(out, "1 habit kept")
		} else {
			out = append(out, strconv.Itoa(n)+" habits kept")
		}
	}
	if !k.lockedApp("journal") && did["journal"][d] > 0 {
		out = append(out, "a page in your journal")
	}
	return out, known
}

// listed is "a", "a and b", "a, b and c".
func listed(l []string) string {
	if len(l) < 2 {
		return strings.Join(l, "")
	}
	return strings.Join(l[:len(l)-1], ", ") + " and " + l[len(l)-1]
}

func lowerFirst(s string) string {
	r := []rune(s)
	if len(r) == 0 {
		return s
	}
	return strings.ToLower(string(r[:1])) + string(r[1:])
}

// petWake is when its card next changes by the hour (zero: it doesn't, or the
// card isn't shown): the morning's start, noon, and eight in the evening. With
// the live clock on these are ticks it draws anyway.
func (l *Lockscreen) petWake(now time.Time) (next time.Time) {
	k := l.k
	if k.Pet == nil || k.Settings.String("lockscreen.widget") != "pet" || k.Pet.quiet() || k.lockedApp("pet") {
		return time.Time{}
	}
	// (an egg has no day to tell of)
	if g := k.Pet.glance(0); g == nil || g.Egg {
		return time.Time{}
	}
	skew := k.Pet.ahead()
	now = now.Add(skew)
	sooner := func(t time.Time) {
		if t.After(now) && (next.IsZero() || t.Before(next)) {
			next = t
		}
	}
	defer func() {
		if !next.IsZero() {
			next = next.Add(-skew)
		}
	}()
	for d := 0; d <= 1; d++ {
		day := now.AddDate(0, 0, d)
		// (with the brief on the morning is the brief's, and so are its wake-ups)
		if from, to, ok := l.morning(day); ok && k.Settings.Bool("pet.morning", true) && !k.Settings.Bool("lockscreen.brief", false) {
			sooner(from)
			sooner(to)
		}
		if k.Settings.Bool("pet.evening", true) {
			sooner(time.Date(day.Year(), day.Month(), day.Day(), petEveningAt/60, petEveningAt%60, 0, 0, day.Location()))
		}
	}
	return next
}

// lookNow is how it looks now, for a portrait.
func (p *petKeeper) lookNow() petLook {
	p.mu.Lock()
	defer p.mu.Unlock()
	s, t := p.load(), p.now()
	if s == nil {
		return petLook{}
	}
	f, sc, _ := p.face(s, t)
	l := petLook{Kind: f.Kind, Mood: f.Mood, Age: f.Age, Crack: f.Crack, Wish: f.Wish, Shape: f.Shape, Dusty: sc.Dusty}
	l.Hat, l.Specs, l.Neck = petWearing(f.On, f.Asleep, sc.Tub != 0)
	return l
}

var petInkCache struct {
	sync.Mutex
	key string
	img *image.Gray
}

// petInk draws a look's portrait w pixels wide for the lock screen, its tones
// as dots; the last one is kept (the clock draws the same one every minute).
func petInkOf(l petLook, w int) *image.Gray {
	key := strconv.Itoa(w) + "|" + l.Kind + "|" + l.Mood + "|" + l.Age + "|" + strconv.Itoa(l.Crack) + "|" + l.Wish + "|" + l.Shape + "|" + l.Hat + "|" + l.Specs + "|" + l.Neck + "|" + strconv.FormatBool(l.Dusty)
	petInkCache.Lock()
	defer petInkCache.Unlock()
	if petInkCache.key == key && petInkCache.img != nil {
		return petInkCache.img
	}
	w = petSize(w, 40, 1600)
	g, err := svgRasterTones([]byte(petPortrait(w, l, "")), w, (w*11+5)/10)
	if err != nil {
		return nil
	}
	petInkCache.key, petInkCache.img = key, g
	return g
}

// stamp puts a picture on the canvas as it is, pixel for pixel; on a dark
// lock screen its paper is the screen's black and its ink is light.
func (c *canvas) stamp(src *image.Gray, x, y int, dark bool) {
	b := src.Bounds()
	for dy := 0; dy < b.Dy(); dy++ {
		for dx := 0; dx < b.Dx(); dx++ {
			v := src.GrayAt(b.Min.X+dx, b.Min.Y+dy)
			if dark {
				v.Y = 255 - v.Y
			}
			if image.Pt(x+dx, y+dy).In(c.img.Bounds()) {
				c.img.SetGray(x+dx, y+dy, v)
			}
		}
	}
}

// drawPetCard draws the Tab style's card (x, y, w wide): its portrait at the
// left, and beside it the line and "Day 12 together", the two lines' ink in
// the middle of the card's height.
func (l *Lockscreen) drawPetCard(c *canvas, x, y, w int, lp *lockPet, u float64, fg, mid uint8) {
	px := func(v float64) int { return int(v*u + 0.5) }
	pf := func(v float64) float64 { return v * u }
	h := px(petCardH)
	c.frame(float64(x), float64(y), float64(w), float64(h), pf(20), pf(3), fg)
	pad := px(30)
	ph := h - 2*px(14)
	pw := ph * 10 / 11
	tx := x + pad
	if pic := petInkOf(lp.look, pw); pic != nil {
		c.stamp(pic, x+pad, y+(h-pic.Bounds().Dy())/2, false)
		tx = x + pad + pic.Bounds().Dx() + px(24)
	}
	right := x + w - pad
	capH, subH := c.capHeight("regular", pf(32)), c.capHeight("regular", pf(26))
	gap := px(20)
	top := y + (h-(capH+gap+subH))/2
	c.text(lp.fits(c, "regular", pf(32), right-tx), tx, top+capH, "regular", pf(32), fg, "l")
	c.text(c.fit(lp.sub, "regular", pf(26), right-tx), tx, top+capH+gap+subH, "regular", pf(26), mid, "l")
}

// ---------------------------------------------------------------- routes

func (p *petKeeper) aroundRoutes(mux *routeMux) {
	// how it is, for Home's widget, Today and its words in other apps: no look into its room
	mux.HandleFunc("/api/pet/glance", func(w http.ResponseWriter, r *http.Request) {
		pw, _ := strconv.Atoi(r.URL.Query().Get("w"))
		writeJSON(w, map[string]any{"pet": p.glance(pw), "quiet": p.quiet()})
	})
	// what its card on the lock screen says now, or nothing: the two lines as
	// the card would draw them (the Self-test reads them; no picture is made)
	mux.HandleFunc("/api/pet/card", func(w http.ResponseWriter, r *http.Request) {
		out := map[string]any{}
		if p.k.Lock != nil {
			if lp := p.k.Lock.lockPet(p.k.now()); lp != nil {
				out["line"], out["sub"] = lp.line, lp.sub
			}
		}
		writeJSON(w, out)
	})
}
