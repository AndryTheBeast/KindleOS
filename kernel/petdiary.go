package main

// Its diary: the days together, as it would write them down.
//
// Nothing is noted while it happens. Whatever is done with the pet ends in
// one save of its state, and the diary reads what that save changed (load
// keeps what the state looked like, save compares: diaryNote): meals, baths,
// games and how they ended, pages read, a word kept, a new thing, a new age,
// a cold, a feast day. That is the day's note, kept in the state itself
// (s.Today), so it costs no write of its own. The first save of another day
// writes the day before down, once and for good (kv pet/diary): a page never
// changes after its day, whatever is later done to the words it is made of.
// A Sunday's page ends with a letter: the week in a few lines.
//
// Every sentence is its own (rules and a few wordings each, never the same
// one two days running): the diary is there without a computer, and nothing
// in it leaves the Kindle.
//
//	GET  /api/pet/diary[?before=<day>]  → {name, pages: [{day, text, letter, today}], more, count, onThisDay: [{ago, day, text}]}
//	POST /api/pet/diary {tear: <day>}   its owner tears a page out: it is gone, and nothing more is noted for that day

import (
	"encoding/json"
	"errors"
	"hash/fnv"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"time"
)

const (
	petDiaryMost  = 400 // pages kept: a year, and what "a year ago" needs
	petDiaryPage  = 30  // pages given at a time
	petDiaryGot   = 24  // things of one day that are told apart
	petDiarySays  = 4   // sentences of a day, and one to end it
	petDiaryTorn  = 60  // torn days remembered (so that such a day is not written again)
	petDiaryTitle = 60  // letters of a book's name in a sentence
)

// petDayNote is what happened on one day: counts, and what happened once.
type petDayNote struct {
	Day string         `json:"day"`
	N   map[string]int `json:"n,omitempty"`
	Got []string       `json:"got,omitempty"` // "age:child", "thing:cap", "loves:soup", "done:<title>", "word:<word>", "sky:snow", "feast:its", …
}

// petPage is a day as it was written down.
type petPage struct {
	Day    string         `json:"day"`
	Text   string         `json:"text"`
	Letter string         `json:"letter,omitempty"` // a Sunday's: its lines, one below the other
	N      map[string]int `json:"n,omitempty"`      // the day's counts, for the week's letter
}

type petDiary struct {
	Pages []petPage      `json:"pages,omitempty"` // the oldest first
	Torn  []string       `json:"torn,omitempty"`
	Last  map[string]int `json:"last,omitempty"` // the wording each kind of sentence had last (from 1)
}

// petWas is what the diary compares a saved state with.
type petWas struct {
	hatched, bed, seen                                int64
	visit, guest                                      bool
	aged, shape, sick, did, riddle                    string
	missed, trained, photos, own, skies               int
	pages, minutes, books, words, known, asked, right int
	care, tastes                                      map[string]int
	games                                             map[string]petScore
}

func petWasOf(s *petState) *petWas {
	w := &petWas{hatched: s.Hatched, bed: s.Bed, seen: s.Seen, visit: s.Visit != nil, guest: s.Guest != nil, aged: s.Aged, shape: s.Shape, sick: s.Sick, did: s.Did, riddle: s.Riddle,
		missed: s.Missed, trained: s.Trained, photos: petTaken(s), own: len(s.Own), skies: len(s.Skies),
		care: map[string]int{}, tastes: map[string]int{}, games: map[string]petScore{}}
	for k, v := range s.Care {
		w.care[k] = v
	}
	for k, v := range s.Tastes {
		w.tastes[k] = v
	}
	for k, v := range s.Games {
		if v != nil {
			w.games[k] = *v
		}
	}
	if r := s.Read; r != nil {
		w.pages, w.minutes, w.books, w.words, w.asked, w.right = r.Pages, r.Minutes, len(r.Books), len(r.Words), r.Asked, r.Right
		for _, kw := range r.Words {
			if kw.Right >= petWordKnown {
				w.known++
			}
		}
	}
	return w
}

func petTaken(s *petState) int {
	n := 0
	for _, ph := range s.Album {
		if ph.Own {
			n++
		}
	}
	return n
}

func (p *petKeeper) diary() *petDiary {
	d := &petDiary{}
	_ = p.k.KV.GetInto("pet", "diary", d)
	sort.SliceStable(d.Pages, func(i, j int) bool { return d.Pages[i].Day < d.Pages[j].Day })
	pages := d.Pages[:0]
	for _, pg := range d.Pages { // (a restored backup or another hand: a page has a day and words)
		if _, err := time.Parse(petDay, pg.Day); err != nil || strings.TrimSpace(pg.Text) == "" {
			continue
		}
		pages = append(pages, pg)
	}
	d.Pages = pages
	return d
}

func (p *petKeeper) diarySave(d *petDiary) error {
	for len(d.Pages) > petDiaryMost {
		d.Pages = d.Pages[1:]
	}
	for len(d.Torn) > petDiaryTorn {
		d.Torn = d.Torn[1:]
	}
	b, _ := json.Marshal(d)
	return p.k.KV.Put("pet", "diary", b)
}

// diaryNote reads what a save changes into the day's note, and writes the
// day before down when this is the first save of another day. Called by save
// alone, with what load saw (nil: nothing to compare with).
func (p *petKeeper) diaryNote(s *petState, was *petWas, t time.Time) {
	if s == nil || s.Hatched == 0 {
		return
	}
	day := t.Format(petDay)
	if s.Today != nil && s.Today.Day != day {
		p.diaryClose(s)
	}
	if s.TornDay != "" && s.TornDay != day {
		s.TornDay = ""
	}
	if was == nil {
		return
	}
	note := func() *petDayNote {
		if s.TornDay == day { // (today's page was torn out: the day is not written again)
			return nil
		}
		if s.Today == nil {
			s.Today = &petDayNote{Day: day}
		}
		return s.Today
	}
	count := func(key string, n int) {
		if n <= 0 {
			return
		}
		if d := note(); d != nil {
			if d.N == nil {
				d.N = map[string]int{}
			}
			d.N[key] += n
		}
	}
	got := func(what string) {
		if d := note(); d != nil && !petHas(d.Got, what) && len(d.Got) < petDiaryGot {
			d.Got = append(d.Got, what)
		}
	}
	if was.hatched == 0 {
		got("hatched")
	}
	if s.hatching(t) {
		return
	}
	for _, k := range []string{"fed", "washed", "played", "cuddled"} {
		count(k, s.Care[k]-was.care[k])
	}
	if s.Seen != was.seen && s.Seen != 0 { // (a look into its room, once an hour at the most: visit)
		count("looks", 1)
	}
	if s.Aged != was.aged && s.Aged != "" && was.aged != "" && s.Aged != "baby" {
		got("age:" + s.Aged)
	}
	if s.Shape != was.shape && s.Shape != "" {
		got("shape:" + s.Shape)
	}
	switch {
	case s.Sick != "" && was.sick == "":
		got("sick:" + s.Sick)
	case s.Sick == "" && was.sick != "":
		got("well")
	}
	if what, arg, _ := strings.Cut(s.Did, ":"); s.Did != was.did && arg != "" {
		switch what {
		case "eat":
			got("ate:" + arg)
		case "tea", "medicine":
			got("cure")
		}
	}
	for id, v := range s.Tastes {
		if _, known := was.tastes[id]; !known && v == 2 {
			got("loves:" + id)
		}
	}
	if s.Missed > was.missed && s.Missed > 0 {
		got("away:" + strconv.Itoa(s.Missed))
	}
	// friends (petfriends.go): whom it went to see, and who came
	if v := s.Visit; v != nil && !was.visit {
		got("visit:" + v.Host + "|" + v.At)
	}
	if g := s.Guest; g != nil && !was.guest {
		got("guest:" + g.Name + "|" + g.From)
	}
	if s.home > 0 { // called back from a friend's garden (petaway.go)
		got("home:" + strconv.Itoa(s.home-1))
		s.home = 0
	}
	if s.Trained > was.trained && s.Trained == petTrained {
		got("trained")
	}
	count("photo", petTaken(s)-was.photos) // (the pictures its owner took: the one of each age takes itself)
	for i := was.own; i >= 0 && i < len(s.Own); i++ {
		got("thing:" + s.Own[i])
	}
	for i := was.skies; i >= 0 && i < len(s.Skies); i++ {
		got("sky:" + s.Skies[i])
	}
	if s.Bed != 0 && was.bed == 0 && s.Tucked && !s.Nap {
		got("bed:" + t.Format("15:04"))
	}
	for _, id := range p.feastsOf(s, t) {
		got("feast:" + id)
	}
	if r := s.Read; r != nil {
		count("pages", r.Pages-was.pages)
		count("minutes", r.Minutes-was.minutes)
		count("asked", r.Asked-was.asked)
		count("right", r.Right-was.right)
		if r.Pages > was.pages && r.Book != nil && r.Book.Title != "" {
			got("book:" + petShort(r.Book.Title, petDiaryTitle))
		}
		for i := was.books; i >= 0 && i < len(r.Books); i++ {
			got("done:" + petShort(r.Books[i].Title, petDiaryTitle))
		}
		for i := was.words; i >= 0 && i < len(r.Words); i++ {
			got("word:" + r.Words[i].W)
		}
		known := 0
		for _, kw := range r.Words {
			if kw.Right >= petWordKnown {
				known++
			}
		}
		count("known", known-was.known)
	}
	for id, g := range s.Games {
		if g == nil {
			continue
		}
		o := was.games[id]
		if g.Played <= o.Played {
			continue
		}
		count("games", g.Played-o.Played)
		count("won", g.Won-o.Won)
		count("lost", g.Lost-o.Lost)
		count("play:"+id, g.Played-o.Played)
		count("won:"+id, g.Won-o.Won)
		count("lost:"+id, g.Lost-o.Lost)
		count("drawn:"+id, g.Drawn-o.Drawn)
		if g.Best != o.Best && g.Best != 0 {
			got("best:" + id + ":" + strconv.Itoa(g.Best))
		}
	}
	if s.Riddle != was.riddle && s.Riddle == day {
		got("riddle")
	}
}

// diaryClose writes the day of s.Today down and begins no new one.
func (p *petKeeper) diaryClose(s *petState) {
	note := s.Today
	s.Today = nil
	if note == nil {
		return
	}
	when, err := time.Parse(petDay, note.Day)
	if err != nil {
		return
	}
	d := p.diary()
	if petHas(d.Torn, note.Day) {
		return
	}
	if d.Last == nil {
		d.Last = map[string]int{}
	}
	text := p.diaryText(s, note, when, d.Last)
	if text == "" {
		return
	}
	page, at := petPage{Day: note.Day, Text: text, N: note.N}, -1
	for i := range d.Pages {
		if d.Pages[i].Day == note.Day {
			at = i
		}
	}
	if at >= 0 { // (a clock that went back: the day's two halves are one page)
		old := d.Pages[at]
		if !strings.Contains(old.Text, text) {
			page.Text = old.Text + " " + text
		} else {
			page.Text = old.Text
		}
		for k, v := range old.N {
			if page.N == nil {
				page.N = map[string]int{}
			}
			page.N[k] += v
		}
		d.Pages[at] = page
	} else {
		d.Pages = append(d.Pages, page)
		sort.SliceStable(d.Pages, func(i, j int) bool { return d.Pages[i].Day < d.Pages[j].Day })
	}
	if when.Weekday() == time.Sunday {
		for i := range d.Pages {
			if d.Pages[i].Day == note.Day {
				d.Pages[i].Letter = p.diaryLetter(s, d, when)
			}
		}
	}
	if p.diarySave(d) == nil {
		s.DiaryN = len(d.Pages)
	}
}

// petDiaryPick chooses one of n wordings for a kind of sentence on a day:
// always the same for that day, and not the one that kind had last.
func petDiaryPick(day, kind string, n int, last map[string]int) int {
	if n <= 1 {
		return 0
	}
	h := fnv.New32a()
	h.Write([]byte(day + "|" + kind))
	i := int(h.Sum32() % uint32(n))
	if last != nil {
		if last[kind] == i+1 {
			i = (i + 1) % n
		}
		last[kind] = i + 1
	}
	return i
}

var petDiaryAges = map[string][]string{
	"child": {"I woke up a child this morning. My feet reach further than they did yesterday.", "I am a child now. I looked twice, to be sure."},
	"young": {"Something happened in the night: I grew. I am young now, which is older than a child.", "I am young now. The table is lower than it used to be."},
	"grown": {"I am grown, as of today. I looked at my first picture in the album for a while.", "Grown, since this morning. It feels much like yesterday, only taller."},
	"wise":  {"They call me wise now. I shall try not to let it show.", "I am wise now, they say, and I still like soup."},
}

var petDiaryShapes = map[string]string{
	"round":   "I have turned out round and content. No wonder: I was fed well.",
	"sporty":  "I have turned out quick and strong. No wonder: we played a great deal.",
	"neat":    "I have turned out neat as a pin. No wonder: I was always washed and brushed.",
	"cuddly":  "I have turned out soft-hearted. No wonder: I was cuddled so much.",
	"bright":  "I have turned out bright and even: a bit of everything, every day.",
	"dreamy":  "I have turned out a dreamer. I had much time to myself, and I used it.",
	"bookish": "I have turned out a reader. No wonder: we read so much together.",
}

var petDiarySkies = map[string]string{
	"snow":  "It snowed over the garden. I left the first footprints.",
	"rain":  "Rain on the garden today. The window is a good place to watch it from.",
	"storm": "A storm went over the garden. I stayed in, and felt brave.",
	"fog":   "Fog in the garden. I could not see the hedge.",
	"clear": "Not a cloud over the garden today.",
}

// petDiaryGame is a game's name inside a sentence.
func petDiaryGame(id string) string {
	m, ok := petMatchOf(id)
	if !ok {
		return ""
	}
	if id == "2048" {
		return m.Name
	}
	return strings.ToLower(m.Name)
}

func petQuoted(s string) string { return "\u201C" + s + "\u201D" }

// diaryText is a day in the pet's own words: what stands out first, four
// things at the most, and a last line. "" for a day on which nothing was.
func (p *petKeeper) diaryText(s *petState, d *petDayNote, when time.Time, last map[string]int) string {
	if d == nil {
		return ""
	}
	var out []string
	one := func(kind string, lines ...string) {
		if len(lines) > 0 {
			out = append(out, lines[petDiaryPick(d.Day, kind, len(lines), last)])
		}
	}
	args := func(prefix string) []string {
		var l []string
		for _, g := range d.Got {
			if a, ok := strings.CutPrefix(g, prefix+":"); ok {
				l = append(l, a)
			}
		}
		return l
	}
	has := func(what string) bool { return petHas(d.Got, what) }
	n := d.N
	// --- what makes a day one to remember
	if has("hatched") {
		one("hatched", "Today I came out of my egg. The first thing I saw was you.")
	}
	// (called back from a friend's garden: petaway.go)
	for _, n := range args("home") {
		switch n {
		case "0":
			one("home", "I moved to a friend’s garden today, and you called me back before the evening. I ran all the way.", "I was away for a few hours, in a friend’s garden. Then you called.")
		case "1":
			one("home", "I am home again, after a day in a friend’s garden. Everything is where I left it.", "You called me back today. One day in a friend’s garden was long enough.")
		default:
			one("home", "I am home again, after "+n+" days in a friend’s garden. Everything is where I left it.", "You called me back today. "+n+" days in a friend’s garden were long enough.")
		}
	}
	for _, id := range args("feast") {
		switch id {
		case "its":
			one("feast:its", "My birthday! There was a cake, and every crumb of it was mine.", "It was my birthday. I wore my best face all day.")
		case "yours":
			one("feast:yours", "Your birthday today. I sang for you, quietly, so that nobody could say I was out of tune.", "It was your birthday. I had been keeping it in mind for days.")
		case "days":
			days := 0
			if s != nil && s.Hatched != 0 {
				days = int(when.Add(12*time.Hour).Sub(time.UnixMilli(s.Hatched)).Hours()/24/petRound+0.5) * petRound
			}
			if days > 0 {
				one("feast:days", strconv.Itoa(days)+" days together today. I went through the album from its first page.")
			} else {
				one("feast:days", "A round number of days together today. I went through the album from its first page.")
			}
		case "newyear":
			one("feast:newyear", "The first day of a new year. I mean to eat more soup in it.", "A new year began today. It looks much like the old one, which I liked.")
		}
	}
	for _, age := range args("age") {
		one("age", petDiaryAges[age]...)
	}
	for _, shape := range args("shape") {
		if line := petDiaryShapes[shape]; line != "" {
			one("shape", line)
		}
	}
	for _, days := range args("away") {
		// (one day "missed" is a look at noon after a look at noon: nobody was away)
		if v, _ := strconv.Atoi(days); v > 1 {
			one("away", "You were away for "+days+" days. I kept the window warm.", days+" days without you. I counted them, and then I counted them again.")
		}
	}
	for _, v := range args("visit") {
		host, at, _ := strings.Cut(v, "|")
		one("visit", "I went to see "+host+", who lives on "+petQuoted(at)+". We talked until it was time to go.",
			"I walked over to "+host+"’s today, on "+petQuoted(at)+". It has a rug of its own, and let me sit on it.")
	}
	for _, g := range args("guest") {
		name, from, _ := strings.Cut(g, "|")
		one("guest", name+" came over from "+petQuoted(from)+" and brought leaves. We had a visitor for an hour.",
			"We had a visitor: "+name+", from "+petQuoted(from)+". I showed it everything I have.")
	}
	for _, title := range args("done") {
		one("done", "We finished "+petQuoted(title)+". I sat quite still for a while afterwards.", "The last page of "+petQuoted(title)+" today. I was not ready for it to end.")
	}
	for _, what := range args("sick") {
		line := "I had a cold today. My nose would not stop."
		if what == "tummy" {
			line = "My tummy ached today. Too many sweet things, they say."
		}
		if has("cure") {
			line += " You looked after me, and it helped."
		}
		one("sick", line)
	}
	if has("well") {
		one("well", "I am well again. Thank you for looking after me.", "Nothing aches any more. I ran round the rug twice to be sure.")
	}
	if things := args("thing"); len(things) > 0 {
		g, ok := petGoodOf(things[0])
		g2, ok2 := petGood{}, false
		if len(things) > 1 {
			g2, ok2 = petGoodOf(things[1])
		}
		a := func(g petGood) string { return strings.TrimSpace(g.Art + " " + g.Name) }
		switch {
		case ok && ok2:
			one("thing", "I got "+a(g)+" today, and "+a(g2)+" as well. A good day for having things.")
		case ok && (g.Slot == "hat" || g.Slot == "glasses" || g.Slot == "neck"):
			one("thing", "I got "+a(g)+" today, and I have not taken it off since.", "New today: "+a(g)+". I keep looking for a mirror.")
		case ok && g.Slot == "toy":
			one("thing", "I got "+a(g)+" today. We have to try it.")
		case ok:
			one("thing", "There is "+a(g)+" in my room now. I keep walking past it.")
		}
	}
	for _, id := range args("loves") {
		if f, ok := petFoodOf(id); ok {
			one("loves", "Now I know it: nothing is better than "+f.Many+".", "I found out what I love today: "+f.Many+".")
		}
	}
	if has("trained") {
		one("trained", "I go in time all by myself now. Nobody has to remind me.")
	}
	// --- what the day was made of
	if pages := n["pages"]; pages > 0 {
		book, count := "", petCount(pages, "page", "pages")
		if b := args("book"); len(b) > 0 {
			book = petQuoted(b[len(b)-1])
		}
		switch {
		case book != "" && n["minutes"] >= 10:
			one("read", "We read "+count+" of "+book+" together.", count+" of "+book+" today. I did not want you to stop.", "We were in "+book+" for "+strconv.Itoa(n["minutes"])+" minutes: "+count+".")
		case book != "":
			one("read", "We read "+count+" of "+book+" together.", count+" of "+book+" today. I did not want you to stop.")
		default:
			one("read", "We read "+count+" together.", count+" today, side by side.")
		}
	} else if n["minutes"] > 0 {
		one("read", "We read for "+petCount(n["minutes"], "minute", "minutes")+" today.")
	}
	if words := args("word"); len(words) > 0 {
		one("word", "I kept a word from the book: "+petQuoted(words[len(words)-1])+".", "A new word for my collection: "+petQuoted(words[len(words)-1])+". I shall use it tomorrow.")
	} else if n["known"] > 0 {
		one("known", "There is a word we both know for good now. I asked, and you knew it again.")
	}
	if n["asked"] > 0 && n["right"] <= n["asked"] {
		one("quiz", "I asked you about the chapter, and you knew "+strconv.Itoa(n["right"])+" of "+strconv.Itoa(n["asked"])+".")
	}
	if n["games"] > 0 {
		top, most := "", 0
		for _, m := range petMatches { // (in their own order: the same day reads the same)
			if v := n["play:"+m.ID]; v > most {
				top, most = m.ID, v
			}
		}
		name := petDiaryGame(top)
		best := ""
		for _, b := range args("best") {
			id, v, _ := strings.Cut(b, ":")
			if m, ok := petMatchOf(id); ok && id == top && m.unit != nil {
				if score, _ := strconv.Atoi(v); score > 0 {
					best = " A new best: " + m.unit(score) + "."
				}
			}
		}
		switch won, lost := n["won:"+top], n["lost:"+top]; {
		case name == "":
		case lost > won && lost >= 2:
			one("game", "I won at "+name+" today, "+petTimes(lost)+". I tried not to look too pleased."+best)
		case lost > won:
			one("game", "I won at "+name+" today. I tried not to look too pleased."+best, "We played "+name+", and I won. I shall remember that."+best)
		case won > lost:
			one("game", "We played "+name+", and you won. I am not saying I let you."+best, "You beat me at "+name+". I shall think about that in bed."+best)
		case n["drawn:"+top] > 0:
			one("game", "A draw at "+name+". We are too well matched."+best)
		default:
			one("game", "We played "+name+"."+best, "A round of "+name+" today."+best)
		}
	}
	if has("riddle") {
		one("riddle", "We had today\u2019s riddle. I had been keeping it since breakfast.")
	}
	if n["photo"] > 0 {
		one("photo", "You took a picture of me. I tried to look wise.", "A new picture in the album. My good side, I think.")
	}
	if s != nil {
		ways := s.Paid[d.Day]
		if ways["focus"] > 0 {
			one("focus", "You worked for a long while, and I sat beside you and said nothing.", "You kept at your work today. I kept watch.")
		}
		if ways["habit"] > 0 {
			one("habit", "You kept your habits today. I kept mine, which is a nap after lunch.")
		}
		if ways["journal"] > 0 {
			one("journal", "You wrote in your journal. I wrote in mine: this is it.")
		}
		if ways["cards"] > 0 {
			one("cards", "You went through your cards. I knew some of them too.")
		}
	}
	if n["washed"] > 0 {
		one("bath", "A bath today, with foam up to my ears.", "I was washed and rubbed dry. I smell of soap now.")
	}
	switch ate := args("ate"); {
	case n["fed"] >= 3:
		one("fed", "Three meals, and none of them late.", "I was fed well today. Nothing is left on any plate.")
	case n["fed"] > 0 && len(ate) > 0 && !petHasPrefix(d.Got, "loves:"):
		if f, ok := petFoodOf(ate[len(ate)-1]); ok {
			one("fed", "There was "+f.Name+" today.", "You brought me "+f.Name+". I did not leave any.")
		}
	}
	if n["cuddled"] >= 3 {
		one("cuddled", "You stroked me a good deal today. I did not mind at all.")
	}
	if len(out) > petDiarySays {
		out = out[:petDiarySays]
	}
	// --- and a line to end it
	end := len(out)
	for _, sky := range args("sky") {
		if line := petDiarySkies[sky]; line != "" && len(out) == end {
			one("sky", line)
		}
	}
	if bed := args("bed"); len(bed) > 0 && len(out) == end {
		at := bed[len(bed)-1]
		if p.k != nil && p.k.Settings != nil && !p.k.Settings.Bool("clock24h", true) {
			if c, err := time.Parse("15:04", at); err == nil {
				at = strings.ToLower(c.Format("3:04 PM"))
			}
		}
		one("bed", "You tucked me in at "+at+".", "Lamp out at "+at+". Good night, diary.")
	}
	if len(out) == 0 {
		if len(d.N) == 0 && len(d.Got) == 0 {
			return ""
		}
		one("quiet", "A quiet day. You looked in, and that was enough.", "Not much happened today, and I liked all of it.")
	}
	return strings.Join(out, " ")
}

func petTimes(n int) string {
	switch n {
	case 1:
		return "once"
	case 2:
		return "twice"
	}
	return strconv.Itoa(n) + " times"
}

func petHasPrefix(l []string, prefix string) bool {
	for _, v := range l {
		if strings.HasPrefix(v, prefix) {
			return true
		}
	}
	return false
}

var petWishes = []string{"a walk in the garden", "a long book", "soup, twice", "a game of pairs", "a bath with a great deal of foam", "to stay up late, once", "to see the first page of something new"}

// diaryLetter is a Sunday's letter: the week that ends on that day, in five
// lines at the most, between a greeting and its name.
func (p *petKeeper) diaryLetter(s *petState, d *petDiary, sunday time.Time) string {
	from := sunday.AddDate(0, 0, -6).Format(petDay)
	to := sunday.Format(petDay)
	days, sum := 0, map[string]int{}
	for _, pg := range d.Pages {
		if pg.Day < from || pg.Day > to {
			continue
		}
		days++
		for k, v := range pg.N {
			sum[k] += v
		}
	}
	if days == 0 {
		return ""
	}
	dear := "Dear you,"
	if o := p.ownerFor(); o != "" {
		dear = "Dear " + o + ","
	}
	lines := []string{dear}
	if days == 7 {
		lines = append(lines, "we saw each other on every day of this week.")
	} else {
		lines = append(lines, "we saw each other on "+petCount(days, "day", "days")+" of this week.")
	}
	if sum["pages"] > 0 {
		lines = append(lines, "We read "+petCount(sum["pages"], "page", "pages")+" together.")
	} else {
		lines = append(lines, "We did not read this week. The books are where we left them.")
	}
	switch {
	case sum["games"] > 0 && sum["won"]+sum["lost"] > 0:
		lines = append(lines, "Of our games I won "+strconv.Itoa(sum["lost"])+", and you won "+strconv.Itoa(sum["won"])+".")
	case sum["games"] > 0:
		lines = append(lines, "We played "+petCount(sum["games"], "game", "games")+".")
	}
	if sum["fed"] > 0 || sum["washed"] > 0 {
		lines = append(lines, "You fed me "+petTimes(sum["fed"])+" and washed me "+petTimes(sum["washed"])+".")
	}
	lines = append(lines, "Next week I should like "+petWishes[petDiaryPick(to, "wish", len(petWishes), nil)]+".")
	name := ""
	if s != nil {
		name = s.Name
	}
	lines = append(lines, "Yours, "+name)
	return strings.Join(lines, "\n")
}

// ownerFor is the owner's name as the pet may use it: none when they struck
// it out of what it knows (petknows.go).
func (p *petKeeper) ownerFor() string {
	o := p.owner()
	if o == "" || p.struck("name") {
		return ""
	}
	return o
}

// diaryView is the diary as its page shows it: today's first (as far as the
// day has come), then the days before it, the newest first.
func (p *petKeeper) diaryView(before string) (map[string]any, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	s, t := p.load(), p.now()
	if s == nil {
		return nil, petErr(409, "There is no companion yet.")
	}
	day := t.Format(petDay)
	if s.Today != nil && s.Today.Day != day { // (nothing was done with it since: the day before is written down now)
		p.was = nil
		if err := p.save(s); err != nil {
			return nil, err
		}
	}
	d := p.diary()
	if s.DiaryN != len(d.Pages) { // (a diary put back from a backup of another day)
		s.DiaryN = len(d.Pages)
		p.was = nil
		_ = p.save(s)
	}
	type page struct {
		Day    string `json:"day"`
		Text   string `json:"text"`
		Letter string `json:"letter,omitempty"`
		Today  bool   `json:"today,omitempty"`
	}
	pages := []page{}
	if before == "" && s.Today != nil && s.Today.Day == day {
		last := map[string]int{} // (as the day will be written down: the same words tomorrow as today)
		for k, v := range d.Last {
			last[k] = v
		}
		if text := p.diaryText(s, s.Today, t, last); text != "" {
			pages = append(pages, page{Day: day, Text: text, Today: true})
		}
	}
	more := false
	for i := len(d.Pages) - 1; i >= 0; i-- {
		pg := d.Pages[i]
		if before != "" && pg.Day >= before || pg.Day == day && len(pages) > 0 && pages[0].Today {
			continue
		}
		if len(pages) >= petDiaryPage {
			more = true
			break
		}
		pages = append(pages, page{Day: pg.Day, Text: pg.Text, Letter: pg.Letter})
	}
	out := map[string]any{"name": s.Name, "pages": pages, "more": more, "count": len(d.Pages)}
	if before == "" {
		type then struct {
			Ago  string `json:"ago"`
			Day  string `json:"day"`
			Text string `json:"text"`
		}
		on := []then{}
		for _, a := range []struct {
			ago string
			at  time.Time
		}{{"A week ago", t.AddDate(0, 0, -7)}, {"A month ago", t.AddDate(0, -1, 0)}, {"A year ago", t.AddDate(-1, 0, 0)}} {
			want := a.at.Format(petDay)
			if a.at.Day() != t.Day() && a.ago != "A week ago" { // (the 31st has no day a month ago)
				continue
			}
			for _, pg := range d.Pages {
				if pg.Day == want {
					on = append(on, then{a.ago, pg.Day, pg.Text})
				}
			}
		}
		out["onThisDay"] = on
	}
	return out, nil
}

// diaryTear takes a day out of the diary for good.
func (p *petKeeper) diaryTear(day string) (map[string]any, error) {
	if _, err := time.Parse(petDay, day); err != nil {
		return nil, petErr(400, "The diary has no such page.")
	}
	p.mu.Lock()
	s, t := p.load(), p.now()
	if s == nil {
		p.mu.Unlock()
		return nil, petErr(409, "There is no companion yet.")
	}
	d, found := p.diary(), false
	for i := range d.Pages {
		if d.Pages[i].Day == day {
			d.Pages = append(d.Pages[:i], d.Pages[i+1:]...)
			found = true
			break
		}
	}
	if day == t.Format(petDay) && s.Today != nil && s.Today.Day == day {
		s.Today, s.TornDay, found = nil, day, true
		p.was = nil
		if err := p.save(s); err != nil {
			p.mu.Unlock()
			return nil, err
		}
	}
	if !found {
		p.mu.Unlock()
		return nil, petErr(404, "The diary has no such page.")
	}
	if !petHas(d.Torn, day) {
		d.Torn = append(d.Torn, day)
	}
	err := p.diarySave(d)
	if err == nil && s.DiaryN != len(d.Pages) {
		s.DiaryN = len(d.Pages)
		p.was = nil
		err = p.save(s)
	}
	p.mu.Unlock()
	if err != nil {
		return nil, err
	}
	return p.diaryView("")
}

func (p *petKeeper) diaryRoutes(mux *routeMux) {
	mux.HandleFunc("/api/pet/diary", func(w http.ResponseWriter, r *http.Request) {
		var out map[string]any
		var err error
		switch r.Method {
		case http.MethodGet:
			out, err = p.diaryView(r.URL.Query().Get("before"))
		case http.MethodPost:
			var in struct {
				Tear string `json:"tear"`
			}
			if e := readJSON(r, &in); e != nil {
				writeErr(w, 400, e)
				return
			}
			if p.k.Settings != nil && p.k.kidsOn() {
				err = petErr(403, petOwnersOnly)
			} else {
				out, err = p.diaryTear(in.Tear)
			}
		default:
			writeErr(w, 405, errors.New("GET or POST"))
			return
		}
		if err != nil {
			petFail(w, err)
			return
		}
		writeJSON(w, out)
	})
}
