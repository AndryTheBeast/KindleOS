package main

// The Companion lives beside its owner (30 Dec 2026, point 10): what it says
// of the day by itself, the notes it leaves in the Journal, its own day
// beside the clock ("Keep me company"), its figure beside the lock screen's
// clock, its head over a widget's edge on Home, what it makes of the names in
// a book, and "Our story".
//
// None of it wakes the Kindle, and none of it asks for anything. What is news
// is found when somebody looks (Home, Today, its room), a few times an hour at
// the most, and each thing is said once. A figure on the lock screen is drawn
// with the clock that is drawn anyway.
//
// It never says that it missed somebody, that they were away for long, or
// that something was not done. What it tells is what is there.
//
//	GET  /api/pet/company?w=&h=   its room as its own day has it at this hour: {name, line, picture, next, asleep, news}
//	                              (no look into its room: nobody is greeted, nothing is earned)
//	GET  /api/pet/peek?w=         its head alone, w pixels wide, as it looks over an edge: {picture} (none when it can't)
//	GET  /api/pet/note?day=       the note it left on that day of the Journal, or null
//	POST /api/pet/note {day}      its owner throws that note away
//	GET  /api/pet/story           {name, days, entries: [{day, text}], then, now, numbers: [{label, value}]}
//	POST /api/pet/minds {path, name, n, end}   what it makes of a name in a book: {text, short}
//	                              and GET ?path= all of them for a book: {minds: [{name, text}]}

import (
	"encoding/json"
	"hash/fnv"
	"image"
	"math"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"time"
)

const (
	petLifeEvery  = 10 * time.Minute // it looks for news so often at the most, and only when somebody asks how it is
	petLifeFresh  = 5 * time.Hour    // so long a piece of news is what it says first
	petLifeMost   = 8                // pieces of news of a day
	petNotesMost  = 200              // notes it keeps in all
	petNoteRest   = 4                // days between two notes about a line that was marked
	petMindsBooks = 24               // books whose names it has an opinion about
	petMindsNames = 8                // names in one of them
)

type petNews struct {
	ID   string `json:"id"`
	Text string `json:"text"`
	At   int64  `json:"at"`
}

// petNote is a note it left in the Journal: one a day at the most, its own
// words, kept with the pet and never put among the owner's.
type petNote struct {
	Day  string `json:"day"`
	Kind string `json:"kind"` // hard | done | mark
	Text string `json:"text"`
	Gone bool   `json:"gone,omitempty"` // thrown away: none comes again for that day
}

type petLife struct {
	Begun  bool           `json:"begun,omitempty"` // it has looked once: what was there before is no news
	Day    string         `json:"day,omitempty"`
	News   []petNews      `json:"news,omitempty"` // today's, the oldest first
	Apps   []string       `json:"apps,omitempty"`
	Habits map[string]int `json:"habits,omitempty"` // the last round number of each it has spoken of
	Notes  []petNote      `json:"notes,omitempty"`  // the oldest first
}

func (p *petKeeper) lifeLoad() *petLife {
	l := &petLife{}
	_ = p.k.KV.GetInto("pet", "life", l)
	if l.Habits == nil {
		l.Habits = map[string]int{}
	}
	return l
}

func (p *petKeeper) lifeSave(l *petLife) {
	if b, err := json.Marshal(l); err == nil {
		_ = p.k.KV.Put("pet", "life", b)
	}
}

// ------------------------------------------------------------ the day's news

var (
	petNewsDone = []string{"We finished “%b” today.", "“%b” is read. I liked having you beside me."}
	petNewsTen  = []string{"“%b” for the %nth time. I counted along.", "%n times “%b” by now. I counted every one."}
	petNewsApp  = []string{"There is a new app here: %b. Shall we look at it?", "%b has moved in. I said hello to it."}
	petNewsSky  = map[string][]string{
		"rain":  {"It rains. A good day for a page or two.", "Rain on the window. I like the sound."},
		"snow":  {"It snows! I want to see my garden.", "Snow. The whole garden is one white page."},
		"storm": {"Thunder. I stay close to you, if I may.", "A storm. Good that we are inside."},
		"fog":   {"Fog. I can’t see the end of my garden."},
	}
	petNewsLow  = []string{"The battery is low. Me too.", "The battery is low, and I yawn along."}
	petNewsHard = []string{"Yesterday was a hard day. I am here today, too.", "A new day. I hope it is a lighter one."}
)

// the round numbers it counts to
var petRounds = []int{10, 30, 50, 100, 150, 200, 300, 365, 500, 750, 1000}

func petRoundOf(n int) int {
	out := 0
	for _, r := range petRounds {
		if n >= r {
			out = r
		}
	}
	return out
}

func petFill(list []string, n int, book string, count int) string {
	s := petSay(list, n, "")
	s = strings.Replace(s, "%b", book, 1)
	return strings.Replace(s, "%n", strconv.Itoa(count), 1)
}

// lifeLook finds what is new since it last looked. Called with the lock held,
// when somebody asks how it is.
func (p *petKeeper) lifeLook(s *petState, t time.Time) *petLife {
	l := p.lifeLoad()
	if s == nil || s.Hatched == 0 || s.hatching(t) || p.k.KV == nil || p.k.kidsOn() {
		return l
	}
	today, ms := t.Format(petDay), t.UnixMilli()
	if since := t.Sub(p.looked); p.lookedDay == today && l.Day == today && since >= 0 && since < petLifeEvery {
		return l
	}
	p.looked, p.lookedDay = t, today
	was, _ := json.Marshal(l)
	if l.Day != today {
		l.Day, l.News = today, nil
	}
	first := !l.Begun
	l.Begun = true
	n := t.YearDay()
	add := func(id, text string) {
		if text == "" || len(l.News) >= petLifeMost {
			return
		}
		for _, x := range l.News {
			if x.ID == id {
				return
			}
		}
		l.News = append(l.News, petNews{id, text, ms})
	}
	// a hard day it was told of: the morning after, and once
	if s.HardDay == t.AddDate(0, 0, -1).Format(petDay) && !petNight(t) {
		add("hard", petSay(petNewsHard, n, ""))
	}
	if sky := p.sky(t); sky.Kind != "" {
		if lines := petNewsSky[sky.Kind]; len(lines) > 0 {
			add("sky:"+sky.Kind, petSay(lines, n, ""))
		}
	}
	// (a pinned day of the tests has no owner's apps to look at but the ones it was given)
	if p.k.Store != nil {
		var ids []string
		for _, m := range p.k.Store.Installed() {
			if m.Kind != "" && m.Kind != "app" {
				continue
			}
			ids = append(ids, m.ID)
			if !first && !petHas(l.Apps, m.ID) && !p.k.lockedApp(m.ID) {
				add("app:"+m.ID, petFill(petNewsApp, len(ids)+n, strings.TrimSpace(m.Name), 0))
			}
		}
		l.Apps = ids
	}
	if p.sees("habits") && !p.k.lockedApp("habits") {
		var items []struct {
			ID   string         `json:"id"`
			Name string         `json:"name"`
			Log  map[string]any `json:"log"`
		}
		_ = p.k.KV.GetInto("habits", "items", &items)
		for _, it := range items {
			name, done := strings.TrimSpace(it.Name), 0
			key := it.ID
			if key == "" {
				key = name
			}
			for _, v := range it.Log {
				if petDone(v) {
					done++
				}
			}
			r := petRoundOf(done)
			if r > l.Habits[key] {
				if !first && r == done && petDone(it.Log[today]) && name != "" {
					add("habit:"+key, petFill(petNewsTen, n, petShort(name, 40), r))
				}
				l.Habits[key] = r
			}
		}
	}
	if r := s.Read; r != nil && len(r.Books) > 0 {
		for _, b := range r.Books[max(0, len(r.Books)-3):] {
			if time.UnixMilli(b.At).In(t.Location()).Format(petDay) == today {
				add("done:"+b.Title, petFill(petNewsDone, n, petShort(b.Title, petDiaryTitle), 0))
			}
		}
	}
	if w := p.dayWords(t); w != "" { // (last, so that it is what is said first: whose birthday it is, what is on today)
		add("day", w)
	}
	p.lifeNote(s, l, t)
	if is, _ := json.Marshal(l); string(is) != string(was) { // (nothing new: nothing is written)
		p.lifeSave(l)
	}
	return l
}

func petDone(v any) bool {
	switch x := v.(type) {
	case bool:
		return x
	case float64:
		return x > 0
	}
	return false
}

// lifeLine is the newest of the day's news while it is fresh, or nothing.
func (p *petKeeper) lifeLine(s *petState, t time.Time) string {
	l := p.lifeLook(s, t)
	if w := p.powerNow(); w.low() {
		return petSay(petNewsLow, t.YearDay(), "")
	}
	if len(l.News) == 0 {
		return ""
	}
	// what is on today stays the whole day; the rest for a few hours
	for _, x := range l.News {
		if x.ID == "day" {
			return x.Text
		}
	}
	if x := l.News[len(l.News)-1]; t.UnixMilli()-x.At < int64(petLifeFresh/time.Millisecond) {
		return x.Text
	}
	return ""
}

// newsFor is the same for its own room: there it is one of the lines it has,
// and a test that holds the day still hears none of it.
func (p *petKeeper) newsFor(s *petState, t time.Time) string {
	if p.plain {
		return ""
	}
	return p.lifeLine(s, t)
}

// ------------------------------------------------------------ its notes in the Journal

var (
	petNoteHard = []string{
		"You said it was a hard day. I didn’t have the right words, so I sat beside you. That was today, and it is over soon.",
		"Today was heavy. You carried it all the way to the evening. I saw that.",
		"A hard day. I kept the lamp on a little longer, in case you came by.",
		"You told me it was hard today. I am glad that you told me.",
	}
	petNoteDone = []string{
		"We closed “%b” today. I kept the last page in my head for a while.",
		"“%b” is finished. I put it on my shelf, with the spine to the front.",
		"The end of “%b”. I would like to forget it, and read it with you again.",
	}
	petNoteMark = []string{
		"You marked this today: “%b”. I went back to it, too.",
		"“%b”. You marked that. I can see why.",
		"I looked at the line you marked: “%b”. It is a good one to keep.",
	}
)

// lifeNote leaves a note on a day of the Journal: after a hard day it was told
// of, on the day a book ended, or about a line that was marked. One a day at
// the most, and about a marked line not more than one in petNoteRest days.
func (p *petKeeper) lifeNote(s *petState, l *petLife, t time.Time) {
	if p.k.Settings == nil || !p.k.Settings.Bool("pet.notes", true) {
		return
	}
	on, last := map[string]bool{}, ""
	for _, x := range l.Notes {
		on[x.Day] = true
		if x.Kind == "mark" && x.Day > last {
			last = x.Day
		}
	}
	add := func(day, kind, text string) {
		if day == "" || on[day] || text == "" {
			return
		}
		on[day] = true
		l.Notes = append(l.Notes, petNote{Day: day, Kind: kind, Text: text})
		if n := len(l.Notes) - petNotesMost; n > 0 {
			l.Notes = append([]petNote(nil), l.Notes[n:]...)
		}
	}
	today, n := t.Format(petDay), len(l.Notes)
	if s.HardDay != "" && s.HardDay >= t.AddDate(0, 0, -2).Format(petDay) && s.HardDay <= today {
		add(s.HardDay, "hard", petSay(petNoteHard, n, ""))
	}
	if !p.sees("reading") || p.k.lockedApp("library") {
		return
	}
	if r := s.Read; r != nil && len(r.Books) > 0 {
		if b := r.Books[len(r.Books)-1]; time.UnixMilli(b.At).In(t.Location()).Format(petDay) == today {
			add(today, "done", petFill(petNoteDone, n, petShort(b.Title, petDiaryTitle), 0))
		}
	}
	if on[today] || last != "" && last > t.AddDate(0, 0, -petNoteRest).Format(petDay) || p.k.Highlights == nil {
		return
	}
	best := ""
	var at int64
	for _, c := range p.k.Highlights.own() {
		if len([]rune(c.Text)) >= 20 && len([]rune(c.Text)) <= 220 && c.Added > at && time.UnixMilli(c.Added).In(t.Location()).Format(petDay) == today {
			best, at = c.Text, c.Added
		}
	}
	if best != "" {
		add(today, "mark", petFill(petNoteMark, n, strings.TrimRight(strings.Trim(strings.Join(strings.Fields(best), " "), "“”\"‘’'"), " ,;:"), 0))
	}
}

func (p *petKeeper) noteOf(day string) (map[string]any, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	s, t := p.load(), p.now()
	if s == nil || s.Hatched == 0 || p.quiet() || p.k.kidsOn() || p.k.Settings == nil || !p.k.Settings.Bool("pet.notes", true) {
		return map[string]any{"note": nil}, nil
	}
	for _, x := range p.lifeLook(s, t).Notes {
		if x.Day == day && !x.Gone {
			return map[string]any{"name": s.Name, "note": x.Text}, nil
		}
	}
	return map[string]any{"note": nil}, nil
}

func (p *petKeeper) noteDrop(day string) error {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.k.kidsOn() {
		return petErr(403, petOwnersOnly)
	}
	l := p.lifeLoad()
	for i := range l.Notes {
		if l.Notes[i].Day == day && !l.Notes[i].Gone {
			l.Notes[i].Gone, l.Notes[i].Text = true, ""
			p.lifeSave(l)
			return nil
		}
	}
	return petErr(404, "There is no note on that day.")
}

// ------------------------------------------------------------ its own day, beside the clock

// petHour is where it is at an hour when nobody sent it anywhere, and what it
// does there: how a small animal would spend a day in this house.
func petHour(t time.Time, sky string) (place, doing string) {
	m := minuteOf(t)
	early := t.Minute() < 30
	switch {
	case m < 9*60: // breakfast
		if early {
			return "kitchen", "eat:porridge"
		}
		return "kitchen", ""
	case m < 12*60:
		return "library", ""
	case m < 13*60:
		if early {
			return "kitchen", "eat:soup"
		}
		return "kitchen", ""
	case m < 17*60:
		if sky == "rain" || sky == "storm" || sky == "fog" {
			if t.Hour()%2 == 0 {
				return "room", "play:ball"
			}
			return "library", ""
		}
		if t.Hour()%2 == 0 {
			return "garden", "play:ball"
		}
		return "garden", ""
	case m < 19*60:
		return "room", ""
	case m < 20*60:
		if early {
			return "kitchen", "eat:sandwich"
		}
		return "kitchen", ""
	}
	return "library", ""
}

var petBeside = map[string][]string{
	"kitchen": {"%s has a look at the cupboard.", "It smells good in %s’s kitchen."},
	"eat":     {"%s is having a bite. No hurry.", "%s eats, and hums a little."},
	"library": {"%s looks along your shelves.", "%s reads the backs of your books.", "%s has found a page it likes."},
	"garden":  {"%s is out in the garden.", "%s watches a leaf.", "%s sits in the grass."},
	"play":    {"%s has found its ball.", "%s plays by itself for a while."},
	"room":    {"%s sits with you.", "%s is at home, beside you.", "It is quiet. %s likes that."},
	"asleep":  {"%s is asleep.", "%s sleeps. The clock ticks for both of you."},
}

// furnish gives a place what is to be seen there.
func (p *petKeeper) furnish(sc *petScene, t time.Time) {
	switch sc.Place {
	case "garden":
		sky := p.sky(t)
		sc.Sky, sc.Snowy, sc.Season = sky.Kind, sky.Snowy, p.season(t)
	case "library":
		sc.Books = p.shelf(false)
	}
}

// company is its room as its own day has it: what is really so comes first (it
// sleeps, it is ill, it is in its tub, it is out), and else its hours. The
// picture changes twice an hour at the most.
func (p *petKeeper) company(w, h int) (map[string]any, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	s, t := p.load(), p.now()
	if s == nil || s.Hatched == 0 || s.hatching(t) {
		return nil, petErr(409, "There is no companion yet.")
	}
	if p.live(s, t) {
		p.save(s)
	}
	f, sc, next := p.face(s, t)
	news := p.lifeLine(s, t)
	half := t.Hour()*2 + t.Minute()/30
	line := f.Line
	switch {
	case f.Asleep:
		line = petSay(petBeside["asleep"], t.YearDay(), f.Name)
		sc.LampOff = sc.LampOff || petNight(t)
	case f.Hiding, f.Visiting != nil, f.Mood == "sick", f.Mood == "needs", s.Bath != 0, f.Doing != "":
	default:
		place, doing := petHour(t, p.sky(t).Kind)
		sc.Place, sc.Prop, sc.Held = place, "", false
		if place == "room" {
			sc.Place = ""
		}
		p.furnish(&sc, t)
		if f.Mood != "sleepy" && f.Mood != "grumpy" {
			f.Mood = "calm"
		}
		f.Wish = ""
		what, thing, _ := strings.Cut(doing, ":")
		key := place
		switch what {
		case "eat":
			sc.Prop, f.Mood, key = thing, "eating", "eat"
		case "play":
			sc.Prop, f.Mood, key = thing, "playing", "play"
		}
		line = petSay(petBeside[key], t.YearDay()+half, f.Name)
		if news != "" && half%2 == 0 {
			line = news
		}
	}
	if left := time.Duration(30-t.Minute()%30)*time.Minute - time.Duration(t.Second())*time.Second; next <= 0 || left < next {
		next = left
	}
	out := map[string]any{"name": f.Name, "line": line, "asleep": f.Asleep, "dark": sc.LampOff, "next": int64(next/time.Millisecond) + 1}
	if w > 0 && h > 0 {
		l := petLook{Kind: f.Kind, Mood: f.Mood, Age: f.Age, Shape: f.Shape, Dusty: sc.Dusty}
		l.Hat, l.Specs, l.Neck = petWearing(f.On, f.Asleep, sc.Tub != 0)
		out["picture"] = petRoom(w, h, l, sc, f.Name+", the "+f.KindName)
	}
	return out, nil
}

// ------------------------------------------------------------ over an edge, and beside the clock

// petHeadPart is how much of it is to be seen when it looks over an edge: from
// its crown to under its eyes, as a share of its height.
var petHeadPart = map[string]float64{"owl": 0.5, "fox": 0.5, "blot": 0.7, "cat": 0.5, "hedgehog": 0.66, "tortoise": 0.8, "worm": 0.55, "bird": 0.6, "hamster": 0.55, "rabbit": 0.62}

// petHead is its head alone, w pixels wide, cut off straight below its eyes.
func petHead(w int, l petLook, label string) string {
	w = petSize(w, 24, 600)
	l.Mood, l.Wish, l.Dusty = "calm", "", false
	x0, y0, x1, y1, ok := petInkBox(l)
	if !ok || x1 <= x0 {
		return ""
	}
	part := petHeadPart[l.Kind]
	if part == 0 {
		part = 0.55
	}
	// The head's own ink within that, and no tail or foot beside it: seen once at
	// a quarter of its size. (By the whole animal's box the worm's head stood at
	// the left of an empty strip.)
	y1 = y0 + (y1-y0)*part
	const small = 0.25
	var q petInk
	q.at(-x0*small, -y0*small, small, func() { q.inBox(l) })
	sw, sh := int(math.Ceil((x1-x0)*small)), int(math.Ceil((y1-y0)*small))
	if g, err := svgRasterTones([]byte(petSVG(sw, sh, "", q.defs(), q.b.String())), sw, sh); err == nil {
		if b := petInkOn(g); !b.Empty() {
			x0, x1 = x0+float64(b.Min.X)/small, x0+float64(b.Max.X)/small
		}
	}
	s := float64(w) / (x1 - x0)
	h := int(math.Round((y1 - y0) * s))
	var p petInk
	p.at(-x0*s, -y0*s, s, func() { p.inBox(l) })
	return petSVG(w, h, label, p.defs(), p.b.String())
}

func (p *petKeeper) peeks(w int) map[string]any {
	p.mu.Lock()
	defer p.mu.Unlock()
	s, t := p.load(), p.now()
	if s == nil || p.quiet() {
		return map[string]any{}
	}
	f, _, _ := p.face(s, t)
	// (asleep, ill, in its tub, hiding or out it is where it is)
	if f.Age == "egg" || f.Asleep || f.Hiding || f.Visiting != nil || f.Bath != 0 || f.Mood == "sick" || f.Mood == "needs" {
		return map[string]any{}
	}
	l := petLook{Kind: f.Kind, Age: f.Age, Shape: f.Shape}
	l.Hat, l.Specs, l.Neck = petWearing(f.On, false, false)
	return map[string]any{"name": f.Name, "picture": petHead(w, l, f.Name+" looks over the edge")}
}

// petByClock is its figure beside the lock screen's clock: another pose with
// the hours, now on this side and now on that. Nothing with Quiet on, with its
// switch off, with the Companion behind the App lock, or where its card shows it.
func (l *Lockscreen) petByClock(now time.Time) (look petLook, left, ok bool) {
	k := l.k
	if k.Pet == nil || k.Pet.quiet() || !k.Settings.Bool("pet.clock", true) || k.lockedApp("pet") || k.kidsOn() || k.Settings.String("lockscreen.widget") == "pet" {
		return
	}
	g := k.Pet.glance(0)
	if g == nil || g.Egg || g.Hiding {
		return
	}
	look = k.Pet.lookNow()
	if look.Kind == "" || g.Word == "Out visiting" {
		return
	}
	look.Wish, look.Dusty = "", false
	h := now.Add(k.Pet.ahead()).Hour()
	switch {
	case g.Asleep:
		look.Mood = "asleep"
	case h < 9:
		look.Mood = "glad"
	case h == 12, h == 19:
		look.Mood = "eating"
	case h >= 14 && h < 17 && h%2 == 0:
		look.Mood = "playing"
	case h >= 21, h < 5:
		look.Mood = "sleepy"
	default:
		look.Mood = "calm"
	}
	return look, h/3%2 == 0, true
}

// drawPetByClock puts it beside the digits: standing on their line, in the
// middle of the free room between them (at their widest) and the margin. With
// too little room there it stays away. A 12-hour clock has its AM on the right.
func (l *Lockscreen) drawPetByClock(c *canvas, now time.Time, W, y, m int, weight string, size, u float64, dark bool) {
	if c.measure {
		return
	}
	look, left, ok := l.petByClock(now)
	if !ok {
		return
	}
	h24 := l.k.Settings.Bool("clock24h", true)
	px := func(v float64) int { return int(v*u + 0.5) }
	ap := ""
	if !h24 {
		ap, left = "AM", true
	}
	_, wide := c.clockSpan("00:00", ap, weight, size, px(40))
	free := (W-wide)/2 - m
	pw := min(px(170), free-px(24))
	if pw < px(96) {
		return
	}
	pic := petInkOf(look, pw)
	if pic == nil {
		return
	}
	box := petInkOn(pic)
	if box.Empty() {
		return
	}
	x := m + (free-px(24)-box.Dx())/2 - box.Min.X
	if !left {
		x = W - m - (free-px(24)-box.Dx())/2 - box.Dx() - box.Min.X
	}
	c.stamp(pic, x, y-box.Max.Y, dark)
}

// petInkOn is where a picture's ink lies.
func petInkOn(g *image.Gray) image.Rectangle {
	b := g.Bounds()
	out := image.Rectangle{Min: b.Max, Max: b.Min}
	for y := b.Min.Y; y < b.Max.Y; y++ {
		for x := b.Min.X; x < b.Max.X; x++ {
			if g.GrayAt(x, y).Y < 200 {
				out.Min.X, out.Min.Y = min(out.Min.X, x), min(out.Min.Y, y)
				out.Max.X, out.Max.Y = max(out.Max.X, x+1), max(out.Max.Y, y+1)
			}
		}
	}
	return out
}

// ------------------------------------------------------------ what it makes of the names in a book

// petMinds: an opinion is one of these for a whole book: when the name comes
// up first, when it comes up again, and at the book's end. Said of a name and
// nothing else, so that it is right of a person, a dog and a town.
var petMinds = [][3]string{
	{"I don’t trust %s yet.", "I still don’t trust %s.", "I didn’t trust %s from the start."},
	{"I like %s.", "%s again. Good.", "I will miss %s."},
	{"What is %s up to?", "I still wonder about %s.", "I would like to know what became of %s."},
	{"I would follow %s anywhere.", "Still with %s, all the way.", "I would read another book with %s in it."},
	{"I keep an eye on %s.", "My eye is still on %s.", "I kept an eye on %s to the end."},
}

type petMind struct {
	Name string `json:"name"`
	Op   int    `json:"op"`
	Text string `json:"text"` // as it said it last
	At   int64  `json:"at"`
}

type petMindBook struct {
	Path  string    `json:"path"`
	Minds []petMind `json:"minds"`
}

func (p *petKeeper) mindsLoad() (l []petMindBook) {
	_ = p.k.KV.GetInto("pet", "minds", &l)
	return l
}

func (p *petKeeper) mindSay(path, name string, end bool) (map[string]any, error) {
	name = strings.TrimSpace(name)
	if path == "" || len(path) > 1000 || len([]rune(name)) < 2 || len([]rune(name)) > 24 || strings.ContainsAny(name, "<>%\n") {
		return nil, petErr(400, "Say which book, and which name.")
	}
	p.mu.Lock()
	defer p.mu.Unlock()
	s, t := p.load(), p.now()
	if s == nil || s.Hatched == 0 {
		return nil, petErr(409, "There is no companion yet.")
	}
	l := p.mindsLoad()
	at := -1
	for i := range l {
		if l[i].Path == path {
			at = i
		}
	}
	if at < 0 {
		l = append(l, petMindBook{Path: path})
		if n := len(l) - petMindsBooks; n > 0 {
			l = append([]petMindBook(nil), l[n:]...)
		}
		at = len(l) - 1
	}
	b := &l[at]
	var x *petMind
	for i := range b.Minds {
		if strings.EqualFold(b.Minds[i].Name, name) {
			x = &b.Minds[i]
		}
	}
	turn := 1
	if x == nil {
		if len(b.Minds) >= petMindsNames {
			return map[string]any{"text": ""}, nil
		}
		h := fnv.New32a()
		h.Write([]byte(path + "|" + name))
		op := int(h.Sum32() % uint32(len(petMinds)))
		for n := 0; n < len(petMinds); n++ { // (not the same about two of them, while it has another)
			taken := false
			for _, y := range b.Minds {
				taken = taken || y.Op == op
			}
			if !taken {
				break
			}
			op = (op + 1) % len(petMinds)
		}
		b.Minds = append(b.Minds, petMind{Name: name, Op: op})
		x = &b.Minds[len(b.Minds)-1]
		turn = 0
	}
	if end && turn > 0 {
		turn = 2
	}
	x.Text, x.At = strings.Replace(petMinds[x.Op%len(petMinds)][turn], "%s", x.Name, 1), t.UnixMilli()
	raw, err := json.Marshal(l)
	if err == nil {
		err = p.k.KV.Put("pet", "minds", raw)
	}
	if err != nil {
		return nil, err
	}
	return map[string]any{"text": x.Text, "name": x.Name}, nil
}

// mindOn is what it thinks of a name in the book that is being read, for the
// talk: "What do you think of Marla?" Nothing when it has no opinion.
func (p *petKeeper) mindOn(s *petState, name string) string {
	if s == nil || s.Read == nil || s.Read.Book == nil {
		return ""
	}
	for _, b := range p.mindsLoad() {
		if b.Path != s.Read.Book.Path {
			continue
		}
		for _, x := range b.Minds {
			if strings.EqualFold(x.Name, strings.TrimSpace(name)) {
				return x.Text
			}
		}
	}
	return ""
}

// ------------------------------------------------------------ our story

type petStoryLine struct {
	Day  string `json:"day"`
	Text string `json:"text"`
	at   int64
}

func (p *petKeeper) story() (map[string]any, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	s, t := p.load(), p.now()
	if s == nil || s.Hatched == 0 || s.hatching(t) {
		return nil, petErr(409, "There is no companion yet.")
	}
	var l []petStoryLine
	add := func(at int64, text string) {
		if at > 0 && at <= t.UnixMilli() {
			l = append(l, petStoryLine{time.UnixMilli(at).In(t.Location()).Format(petDay), text, at})
		}
	}
	born := time.UnixMilli(s.Hatched).In(t.Location())
	days := max(0, int(t.Sub(born)/(24*time.Hour)))
	add(s.Egg, "An egg came to live on this Kindle.")
	add(s.Hatched, s.Name+" hatched. The first thing it saw was you.")
	for d := 1; d <= days && d <= 120; d++ {
		if a := petAge(d); a != petAge(d-1) {
			say := map[string]string{"child": "%s became a child: into everything.", "young": "%s became young, and had opinions.", "grown": "%s was grown up.", "wise": "%s became wise. It says so itself."}[a]
			add(born.AddDate(0, 0, d).UnixMilli(), strings.Replace(say, "%s", s.Name, 1))
		}
	}
	for _, n := range []int{100, 200, 300, 500, 1000} {
		if days >= n {
			add(born.AddDate(0, 0, n).UnixMilli(), strconv.Itoa(n)+" days together.")
		}
	}
	for y := 1; y <= days/365; y++ {
		add(born.AddDate(y, 0, 0).UnixMilli(), petCount(y, "year", "years")+" together.")
	}
	then, now, week := 0, 0, born.AddDate(0, 0, 7).UnixMilli()
	kn := p.known()
	for i, x := range kn.Told {
		now++
		if x.At <= week {
			then++
		}
		if i == 0 && !p.k.kidsOn() {
			add(x.At, "You told me something about yourself: “"+strings.TrimRight(x.Text, ".")+"”.")
		}
	}
	if d := p.talkDays(); len(d) > 0 && s.Talks > 0 {
		first := d[0]
		for _, x := range d {
			if x < first {
				first = x
			}
		}
		if at, err := time.ParseInLocation(petDay, first, t.Location()); err == nil && len(d) < petTalkDays {
			add(at.Add(12*time.Hour).UnixMilli(), "We had our first talk.")
		}
	}
	if r := s.Read; r != nil {
		for i, b := range r.Books {
			switch {
			case i == 0:
				add(b.At, "We finished our first book: “"+petShort(b.Title, petDiaryTitle)+"”.")
			case (i+1)%5 == 0:
				add(b.At, "Our "+strconv.Itoa(i+1)+"th book: “"+petShort(b.Title, petDiaryTitle)+"”.")
			}
		}
	}
	for _, a := range s.Album {
		if a.ID <= 1 {
			add(a.At, "Our first picture in the album.")
			break
		}
	}
	sort.SliceStable(l, func(i, j int) bool { return l[i].at < l[j].at })
	type number struct {
		Label string `json:"label"`
		Value string `json:"value"`
	}
	num := []number{{"Days together", strconv.Itoa(days + 1)}}
	count := func(label string, n int) {
		if n > 0 {
			num = append(num, number{label, strconv.Itoa(n)})
		}
	}
	count("Talks", s.Talks)
	if s.Read != nil {
		count("Books finished", len(s.Read.Books))
		count("Pages read", s.Read.Pages)
		count("Words kept", len(s.Read.Words))
	}
	games := 0
	for _, g := range s.Games {
		games += g.Played
	}
	count("Games played", games)
	count("Cuddles", s.Strokes)
	count("Pictures", len(s.Album))
	out := map[string]any{"name": s.Name, "days": days, "entries": l, "numbers": num, "week": days >= 7}
	if !p.k.kidsOn() {
		out["then"], out["now"] = then, now+len(p.factsOf(s, t))
	}
	return out, nil
}

// ------------------------------------------------------------ routes

func (p *petKeeper) lifeRoutes(mux *routeMux) {
	num := func(r *http.Request, name string) int { n, _ := strconv.Atoi(r.URL.Query().Get(name)); return n }
	answer := func(w http.ResponseWriter, v map[string]any, err error) {
		if err != nil {
			petFail(w, err)
			return
		}
		writeJSON(w, v)
	}
	mux.HandleFunc("/api/pet/company", func(w http.ResponseWriter, r *http.Request) {
		v, err := p.company(num(r, "w"), num(r, "h"))
		answer(w, v, err)
	})
	mux.HandleFunc("/api/pet/peek", func(w http.ResponseWriter, r *http.Request) { writeJSON(w, p.peeks(num(r, "w"))) })
	mux.HandleFunc("/api/pet/story", func(w http.ResponseWriter, r *http.Request) {
		v, err := p.story()
		answer(w, v, err)
	})
	mux.HandleFunc("/api/pet/note", func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost {
			var in struct {
				Day string `json:"day"`
			}
			if err := readJSON(r, &in); err != nil {
				petFail(w, petErr(400, "That is not a question I know."))
				return
			}
			answer(w, map[string]any{"ok": true}, p.noteDrop(in.Day))
			return
		}
		v, err := p.noteOf(r.URL.Query().Get("day"))
		answer(w, v, err)
	})
	mux.HandleFunc("/api/pet/minds", func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost {
			var in struct {
				Path string `json:"path"`
				Name string `json:"name"`
				End  bool   `json:"end"`
			}
			if err := readJSON(r, &in); err != nil {
				petFail(w, petErr(400, "That is not a question I know."))
				return
			}
			v, err := p.mindSay(in.Path, in.Name, in.End)
			answer(w, v, err)
			return
		}
		out := []petMind{}
		for _, b := range p.mindsLoad() {
			if b.Path == r.URL.Query().Get("path") {
				out = b.Minds
			}
		}
		writeJSON(w, map[string]any{"minds": out})
	})
}
