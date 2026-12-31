package main

// How the Companion is looked after (item 75, its second part): its needs,
// which fall by the clock and never below "it wants something"; food, a bath,
// play, sleep and health; and what it grows up to be. Nothing here runs by
// itself: live() reckons at each look what the clock did since the last one.
// It never dies, and it never blames: a week away is met with joy.

import (
	"hash/fnv"
	"math"
	"sort"
	"strconv"
	"time"
)

const (
	petFloor     = 10.0                // no need falls below this: it wants something then, and nothing worse
	petWantsAt   = 25.0                // below this it says so
	petSpan      = 14 * 24 * time.Hour // after so long away every need has come to rest: no further back is reckoned
	petDoze      = 30 * time.Minute    // so long after its bedtime it falls asleep by itself…
	petQuiet     = 20 * time.Minute    // …once nothing has been done with it for so long
	petDigest    = 2 * time.Hour       // so long after a meal it has to go
	petHold      = 30 * time.Minute    // and so long it can wait
	petTrained   = 5                   // times in time, and it goes by itself from then on
	petBathMost  = 10 * time.Minute    // left in the tub for so long, it climbs out by itself
	petGrump     = 30 * time.Minute    // grumpy for so long when woken too early
	petSettle    = 2 * time.Minute     // put to bed, it takes so long to fall asleep: up again before that is no waking
	petDoing     = 6 * time.Second     // what it does is seen for so long
	petSaying    = petDoing            // and what is said about it, to the same moment: no line about its tea under a face that has to go
	petMessMost  = 3                   // things that lie about at most
	petOwnPhotos = 24                  // the owner's own pictures in the album
	petSweetSpan = 4 * time.Hour       // more than three treats in this time make a tummy ache
	petMarksMost = 400                 // marks of the growth chart that are kept
	petAwayFrom  = 24 * time.Hour      // away for so long: it is glad to see its owner again
)

// petRates is how fast the needs change, per hour.
type petRates struct{ food, rest, clean, fun, close float64 }

var (
	petAwake  = petRates{-3.5, -5, -1.5, -4, -2.5}
	petAsleep = petRates{-1, 12, -0.5, 0, -0.5} // under its blanket; on the rug it rests more slowly
)

const petRugRest = 9.0

// petFood is one thing of the larder.
type petFood struct {
	ID     string  `json:"id"`
	Name   string  `json:"name"`  // "porridge": as in "eats the porridge"
	Many   string  `json:"-"`     // "apples": as in "loves apples"
	Group  string  `json:"group"` // meal | fruit | snack | treat
	Fill   float64 `json:"-"`
	Fat    float64 `json:"-"`
	Crumbs bool    `json:"-"`
	New    bool    `json:"-"` // came later (29 Dec 2026): its taste is worked out beside the first twelve, see petTaste
}

var petFoods = []petFood{
	{"porridge", "porridge", "porridge", "meal", 30, 0.010, false, false},
	{"soup", "soup", "soup", "meal", 26, 0.008, false, false},
	{"fish", "fish", "fish", "meal", 30, 0.010, false, false},
	{"pancakes", "pancakes", "pancakes", "meal", 26, 0.016, false, true},
	{"pizza", "pizza", "pizza", "meal", 30, 0.016, true, true},
	{"sandwich", "sandwich", "sandwiches", "meal", 28, 0.010, true, true},
	{"apple", "apple", "apples", "fruit", 14, 0.003, false, false},
	{"berries", "berries", "berries", "fruit", 10, 0.002, false, false},
	{"carrot", "carrot", "carrots", "fruit", 12, 0.002, false, false},
	{"banana", "banana", "bananas", "fruit", 14, 0.004, false, true},
	{"melon", "melon", "melon", "fruit", 12, 0.002, false, true},
	{"mushroom", "mushroom", "mushrooms", "fruit", 10, 0.002, false, true},
	{"nuts", "nuts", "nuts", "snack", 12, 0.008, false, false},
	{"cheese", "cheese", "cheese", "snack", 14, 0.008, false, false},
	{"seeds", "seeds", "seeds", "snack", 10, 0.006, false, false},
	{"cake", "cake", "cake", "treat", 16, 0.030, true, false},
	{"honey", "honey", "honey", "treat", 10, 0.020, false, false},
	{"biscuit", "biscuit", "biscuits", "treat", 8, 0.015, true, false},
}

var petGroups = []struct{ ID, Name string }{{"meal", "Meals"}, {"fruit", "Garden"}, {"snack", "Snacks"}, {"treat", "Treats"}}

func petFoodOf(id string) (petFood, bool) {
	for _, f := range petFoods {
		if f.ID == id {
			return f, true
		}
	}
	return petFood{}, false
}

// What every animal of a kind loves. The rest of its taste is its own.
var petKindLoves = map[string]string{"owl": "fish", "fox": "berries", "blot": "honey", "cat": "fish", "hedgehog": "apple",
	"tortoise": "carrot", "worm": "apple", "bird": "seeds", "hamster": "nuts", "rabbit": "carrot"}

// petTaste is what this pet thinks of a food: 2 it loves it, 1 it likes it,
// -1 it doesn't. Its own from the egg on: one more that it loves, two that it
// doesn't like; and of the foods that came later one that it loves and one that
// it doesn't. Those are ranked by themselves: put among the others they would
// have changed what a pet that lives here already likes.
func petTaste(s *petState, food string) int {
	if petKindLoves[s.Kind] == food {
		return 2
	}
	type one struct {
		id string
		n  uint32
	}
	var rest []one
	asked, ok := petFoodOf(food)
	if !ok {
		return 1
	}
	for _, f := range petFoods {
		if f.ID == petKindLoves[s.Kind] || f.New != asked.New {
			continue
		}
		h := fnv.New32a()
		h.Write([]byte(s.Kind + "|" + strconv.FormatInt(s.Egg, 10) + "|" + f.ID))
		rest = append(rest, one{f.ID, h.Sum32()})
	}
	sort.Slice(rest, func(i, j int) bool { return rest[i].n < rest[j].n || rest[i].n == rest[j].n && rest[i].id < rest[j].id })
	not := 2
	if asked.New {
		not = 1
	}
	for i, r := range rest {
		if r.id != food {
			continue
		}
		switch {
		case i == 0:
			return 2
		case i >= len(rest)-not:
			return -1
		}
		return 1
	}
	return 1
}

// petPhoto is one picture of the album: what it looked like, not the picture
// itself, which kosd draws anew from this.
type petPhoto struct {
	ID    int    `json:"id"`
	At    int64  `json:"at"`
	Age   string `json:"age"`
	Mood  string `json:"mood,omitempty"`
	Shape string `json:"shape,omitempty"`
	Days  int    `json:"days"`
	Grams int    `json:"g"`
	MM    int    `json:"mm"`
	Own   bool   `json:"own,omitempty"` // taken by the owner: the others are one of each age
	Hat   string `json:"hat,omitempty"` // what it wore that day
	Specs string `json:"specs,omitempty"`
	Neck  string `json:"neck,omitempty"`
}

// petMark is one day of the growth chart.
type petMark struct {
	Day   int `json:"d"` // days since it hatched
	Grams int `json:"g"`
	MM    int `json:"mm"`
}

// How large a grown one of each kind is: millimetres and grams.
var petSizes = map[string][2]float64{"owl": {340, 600}, "fox": {400, 5000}, "blot": {200, 300}, "cat": {300, 4000}, "hedgehog": {150, 800},
	"tortoise": {180, 1200}, "worm": {120, 30}, "bird": {140, 25}, "hamster": {100, 120}, "rabbit": {300, 1800}}

// petGrown is how much of its grown size a pet of so many days has.
func petGrown(days float64) float64 {
	if days < 0 {
		days = 0
	}
	return 0.3 + 0.7*(1-math.Exp(-days/12))
}

func (s *petState) size(t time.Time) (mm, grams int) {
	sz := petSizes[s.Kind]
	f := petGrown(t.Sub(time.UnixMilli(s.Hatched)).Hours() / 24)
	mm = int(math.Round(sz[0] * f))
	g := sz[1] * math.Pow(f, 2.2) * (1 + s.Fat)
	if g < 1 {
		g = 1
	}
	return mm, int(math.Round(g))
}

// The shapes a pet can grow up into, by how it was looked after.
var petShapes = map[string][2]string{
	"round":   {"Round and content", "it was fed well"},
	"sporty":  {"Quick and strong", "you played a lot together"},
	"neat":    {"Neat as a pin", "always washed and brushed"},
	"cuddly":  {"Soft-hearted", "it was cuddled a lot"},
	"bright":  {"Bright and even", "a bit of everything, every day"},
	"dreamy":  {"A dreamer", "it had much time to itself"},
	"bookish": {"A reader", "you read a great deal together"}, // (petread.go counts the reading)
}

// petShapeOf decides what a pet grows up to be from what was done with it.
// A wash is rarer than a meal and a stroke is quicker than a game: each counts
// by what it takes.
func petShapeOf(c map[string]int) string {
	w := map[string]float64{"round": float64(c["fed"]), "neat": 3 * float64(c["washed"]), "sporty": 1.5 * float64(c["played"]), "cuddly": 0.5 * float64(c["cuddled"]),
		"bookish": 2 * float64(c["read"])} // (a stretch of five minutes and more of reading together)
	total, top, most := 0.0, "", 0.0
	for _, id := range []string{"round", "neat", "sporty", "cuddly", "bookish"} {
		total += w[id]
		if w[id] > most {
			top, most = id, w[id]
		}
	}
	switch {
	case total < 8:
		return "dreamy"
	case most/total >= 0.4:
		return top
	}
	return "bright"
}

func fall(v, by float64) float64 {
	v += by
	if v < petFloor {
		return petFloor
	}
	if v > 100 {
		return 100
	}
	return v
}

// bedtime is when its night begins and ends, as minutes of the day: the
// owner's quiet hours, else their night light's hours, else nine to seven.
func (p *petKeeper) bedtime(t time.Time) (int, int) {
	if p.struck("bedtime") { // (its owner struck their quiet hours out of what it knows: it keeps its own)
		return petNightAt * 60, petDayAt * 60
	}
	if from, to, ok := p.k.Notify.quietSpan(); ok {
		return from, to
	}
	if p.k.Night != nil {
		if from, to, ok := p.k.Night.nightSpan(t); ok && from != to {
			return from, to
		}
	}
	// (nobody has told it when their night begins: who reads late has a companion that is up late)
	return p.nightOwl(), petDayAt * 60
}

// nightOwl is when it goes to bed by its own clock: at nine, at ten where the
// evening is when its owner reads, and at eleven where they read into the
// night. It picks that up from the hours it counts (petknows.go), and drops it
// where those are struck out.
func (p *petKeeper) nightOwl() int {
	s := p.load()
	if s == nil || len(s.ReadsAt) < 4 || petHas(s.Struck, "reads") || !p.sees("reading") {
		return petNightAt * 60
	}
	sum := 0
	for _, n := range s.ReadsAt {
		sum += n
	}
	switch night, evening := s.ReadsAt[3], s.ReadsAt[2]; {
	case sum < petNoticeRead:
	case night*5 >= sum:
		return 23 * 60
	case evening*2 > sum:
		return 22 * 60
	}
	return petNightAt * 60
}

// nextAt is the next moment after t (or t itself) at that minute of the day.
func nextAt(t time.Time, minute int) time.Time {
	n := time.Date(t.Year(), t.Month(), t.Day(), minute/60, minute%60, 0, 0, t.Location())
	if n.Before(t) {
		n = n.AddDate(0, 0, 1)
	}
	return n
}

// lastAt is the last moment at or before t at that minute of the day.
func lastAt(t time.Time, minute int) time.Time {
	n := time.Date(t.Year(), t.Month(), t.Day(), minute/60, minute%60, 0, 0, t.Location())
	if n.After(t) {
		n = n.AddDate(0, 0, -1)
	}
	return n
}

func minuteOf(t time.Time) int { return t.Hour()*60 + t.Minute() }

// wakesAt is when a sleeping pet wakes by itself, seen from cur.
func (s *petState) wakesAt(cur time.Time, from, to int) time.Time {
	if s.Nap {
		rate := petAsleep.rest
		if !s.Tucked {
			rate = petRugRest
		}
		full := cur.Add(time.Duration((100 - s.Rest) / rate * float64(time.Hour)))
		if full.Before(cur) {
			full = cur
		}
		if inSpan(minuteOf(full), from, to) { // its nap ran into its night: it sleeps on
			return nextAt(full, to)
		}
		return full
	}
	bed := time.UnixMilli(s.Bed)
	if cur.Sub(bed) > 24*time.Hour { // (asleep since long ago: a state from elsewhere)
		return cur
	}
	w := nextAt(bed.Add(time.Minute), to)
	if w.Before(cur) {
		return cur
	}
	return w
}

// dozesAt is when a pet that is up falls asleep by itself, seen from cur, and
// whether that is a nap: at its bedtime, or in the day when it can't keep its
// eyes open any more. Never while something is being done with it.
func (s *petState) dozesAt(cur time.Time, from, to int) (time.Time, bool) {
	quiet := time.UnixMilli(s.Touched).Add(petQuiet)
	later := func(a time.Time) time.Time {
		if a.Before(quiet) {
			a = quiet
		}
		if a.Before(cur) {
			a = cur
		}
		return a
	}
	start := nextAt(cur, from)
	if inSpan(minuteOf(cur), from, to) {
		start = lastAt(cur, from)
	}
	night := later(start.Add(petDoze))
	if end := nextAt(start.Add(time.Minute), to); !night.Before(end) { // this night is over by then: the next one
		night = later(nextAt(end, from).Add(petDoze))
	}
	nap := later(cur.Add(time.Duration((s.Rest - petFloor) / -petAwake.rest * float64(time.Hour))))
	if nap.Before(night) && !inSpan(minuteOf(nap), from, to) {
		return nap, true
	}
	return night, false
}

// sane takes what lies in the future out of a state whose clock was set back:
// nothing is undone, and nothing runs backwards.
func (s *petState) sane(t time.Time) {
	ms := t.UnixMilli()
	for _, v := range []*int64{&s.At, &s.Bed, &s.Touched, &s.Seen, &s.BathAt, &s.SickAt, &s.Teeth} {
		if *v > ms {
			*v = ms
		}
	}
	most := func(v *int64, d time.Duration) {
		if *v > t.Add(d).UnixMilli() {
			*v = 0
		}
	}
	most(&s.DidUntil, petDoing)
	if s.SayUntil > t.Add(petSaying).UnixMilli() {
		s.Say, s.SayUntil = "", 0 // (both: a saying without an end is news that waits for a look, petfriends.go)
	}
	most(&s.Grumpy, petGrump)
	most(&s.Back, petHello)
	if s.Due > t.Add(petDigest).UnixMilli() {
		s.Due = t.Add(petDigest).UnixMilli()
	}
	if s.Well > t.Add(48*time.Hour).UnixMilli() {
		s.Well = t.Add(48 * time.Hour).UnixMilli()
	}
}

// live brings the pet to t: what the clock did to it since it was last
// reckoned. It says whether something happened that is worth keeping.
func (p *petKeeper) live(s *petState, t time.Time) bool {
	if s.Hatched == 0 || s.hatching(t) {
		return false
	}
	changed := false
	if s.At == 0 { // new out of its egg (or one from before it had needs)
		s.At = time.UnixMilli(s.Hatched).Add(petHatching).UnixMilli()
		s.Food, s.Rest, s.Clean, s.Fun, s.Close = 60, 90, 100, 70, 80
		changed = true
	}
	s.sane(t)
	if s.endHide(t) { // it has hidden long enough, and comes out by itself (petgames.go)
		changed = true
	}
	if s.endVisits(t) { // the hour at a friend's is over, or a guest's here (petfriends.go)
		changed = true
	}
	if s.Visit != nil { // at a friend's it is looked after: nothing runs down at home
		s.At = t.UnixMilli()
		return changed
	}
	cur := time.UnixMilli(s.At)
	if t.Sub(cur) > petSpan {
		cur = t.Add(-petSpan)
	}
	began := cur
	from, to := p.bedtime(t)
	for n := 0; cur.Before(t) && n < 400; n++ {
		const (
			evNone = iota
			evWake
			evDoze
			evNap
			evMess
		)
		var next time.Time
		ev := evNone
		r := petAwake
		if s.Bed != 0 {
			next, ev = s.wakesAt(cur, from, to), evWake
			r = petAsleep
			if !s.Tucked {
				r.rest = petRugRest
			}
		} else {
			var nap bool
			next, nap = s.dozesAt(cur, from, to)
			ev = evDoze
			if nap {
				ev = evNap
			}
			if len(s.Mess) > 0 {
				r.clean *= 2
			}
			if s.Due != 0 {
				d := time.UnixMilli(s.Due)
				if s.Trained < petTrained { // it waits for its owner as long as it can
					d = d.Add(petHold)
				}
				if d.Before(next) {
					next, ev = d, evMess
					if next.Before(cur) {
						next = cur
					}
				}
			}
		}
		end := next
		if end.After(t) {
			end = t
		}
		h := end.Sub(cur).Hours()
		s.Food, s.Rest, s.Clean, s.Fun, s.Close = fall(s.Food, r.food*h), fall(s.Rest, r.rest*h), fall(s.Clean, r.clean*h), fall(s.Fun, r.fun*h), fall(s.Close, r.close*h)
		cur = end
		if next.After(t) {
			break
		}
		changed = true
		switch ev {
		case evWake:
			s.Bed, s.Tucked, s.Nap = 0, false, false
			if s.Due != 0 && s.Due < cur.Add(10*time.Minute).UnixMilli() { // first thing in the morning
				s.Due = cur.Add(10 * time.Minute).UnixMilli()
			}
		case evDoze, evNap:
			s.Bed, s.Tucked, s.Nap, s.Where = cur.UnixMilli(), false, ev == evNap, "" // (it comes in to sleep)
		case evMess:
			s.Due = 0
			if s.Trained < petTrained && len(s.Mess) < petMessMost {
				s.Mess = append(s.Mess, "drop")
				s.Clean = fall(s.Clean, -8)
			}
		}
	}
	s.At = t.UnixMilli()
	// its weight comes back to what its size asks for; a hungry one gets thinner
	if d := t.Sub(began).Hours() / 24; d > 0 {
		switch {
		case s.Food <= petFloor+0.5:
			s.Fat = math.Max(-0.15, s.Fat-0.02*d)
		case s.Fat > 0:
			s.Fat = math.Max(0, s.Fat-0.01*d)
		case s.Fat < 0:
			s.Fat = math.Min(0, s.Fat+0.01*d)
		}
	}
	// left in the tub: it climbs out by itself, wet as it is
	if s.Bath != 0 && !t.Before(time.UnixMilli(s.BathAt).Add(petBathMost)) {
		s.leaveTub(time.UnixMilli(s.BathAt).Add(petBathMost), false)
		changed = true
	}
	if s.Sick != "" && t.UnixMilli() >= s.Well {
		s.Sick, s.Found, s.Cure, s.Well = "", false, 0, 0
		changed = true
	}
	for len(s.Sweets) > 0 && t.Sub(time.UnixMilli(s.Sweets[0])) > petSweetSpan {
		s.Sweets = s.Sweets[1:]
		changed = true
	}
	if s.grow(t) {
		changed = true
	}
	return changed
}

// grow takes a picture for the album at each age it has reached, and decides
// what it has become at the ages that show it.
func (s *petState) grow(t time.Time) bool {
	born := time.UnixMilli(s.Hatched)
	days := int(t.Sub(born) / (24 * time.Hour))
	if days < 0 {
		days = 0
	}
	age := petAge(days)
	idx := func(a string) int {
		for i, v := range petAges {
			if v == a {
				return i
			}
		}
		return 0
	}
	if idx(age) <= idx(s.Aged) { // (a clock set back makes it no younger)
		return false
	}
	at := map[string]int{"baby": 0, "child": 3, "young": 10, "grown": 30, "wise": 120}
	seen := s.Aged == ""
	for _, a := range petAges[1:] { // every age since the last one it was seen at
		if !seen {
			seen = a == s.Aged
			continue
		}
		if a == "young" || a == "grown" {
			s.Shape = petShapeOf(s.Care)
		}
		when := born.Add(time.Duration(at[a]) * 24 * time.Hour)
		mm, g := s.size(when)
		s.Photos++
		s.Album = append(s.Album, petPhoto{ID: s.Photos, At: when.UnixMilli(), Age: a, Mood: "glad", Shape: s.Shape, Days: at[a], Grams: g, MM: mm})
		if a == age {
			break
		}
	}
	s.Aged = age
	return true
}

// mark notes today's height and weight for the chart: one a day at most.
func (s *petState) mark(t time.Time) bool {
	day := int(t.Sub(time.UnixMilli(s.Hatched)) / (24 * time.Hour))
	if day < 0 {
		return false
	}
	mm, g := s.size(t)
	if n := len(s.Marks); n > 0 && s.Marks[n-1].Day >= day {
		if s.Marks[n-1].Day == day && s.Marks[n-1].Grams != g { // today's, as it is now
			s.Marks[n-1].Grams, s.Marks[n-1].MM = g, mm
			return true
		}
		return false
	}
	s.Marks = append(s.Marks, petMark{Day: day, Grams: g, MM: mm})
	for len(s.Marks) > petMarksMost { // the oldest go two into one
		s.Marks = append(s.Marks[:1], s.Marks[2:]...)
	}
	return true
}

// leaveTub ends a bath: dried by its owner, or having climbed out wet.
func (s *petState) leaveTub(at time.Time, dried bool) {
	if s.Bath >= 2 { // rinsed: as clean as there was foam
		s.Clean = math.Max(s.Clean, 40+20*float64(s.Foam))
	} else {
		s.Clean = fall(s.Clean, 10)
	}
	if !dried && s.Sick == "" {
		s.Sick, s.SickAt, s.Well, s.Found, s.Cure = "cold", at.UnixMilli(), at.Add(48*time.Hour).UnixMilli(), false, 0
	}
	s.Bath, s.Foam, s.BathAt = 0, 0, 0
}

// petNeed is one need as a page shows it.
type petNeed struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	V    int    `json:"v"`    // 0 to 100
	Word string `json:"word"` // how that is called
}

func petWord(v float64, words [4]string) string {
	switch {
	case v >= 75:
		return words[0]
	case v >= 40:
		return words[1]
	case v >= petWantsAt:
		return words[2]
	}
	return words[3]
}

func (s *petState) needs() []petNeed {
	n := func(id, name string, v float64, w [4]string) petNeed {
		return petNeed{ID: id, Name: name, V: int(math.Round(v)), Word: petWord(v, w)}
	}
	health := petNeed{ID: "health", Name: "Health", V: 100, Word: "Well"}
	switch {
	case s.Sick != "" && s.Cure != 0:
		health.V, health.Word = 70, "Getting better"
	case s.Sick == "cold":
		health.V, health.Word = 35, "A cold"
	case s.Sick == "tummy":
		health.V, health.Word = 45, "A tummy ache"
	}
	if s.Sick != "" && !s.Found && s.Cure == 0 {
		health.Word = "Not well"
	}
	return []petNeed{
		n("food", "Food", s.Food, [4]string{"Full", "Fine", "Peckish", "Hungry"}),
		n("rest", "Energy", s.Rest, [4]string{"Wide awake", "Fine", "Getting tired", "Tired"}),
		n("clean", "Clean", s.Clean, [4]string{"Clean", "Fine", "A bit dusty", "Wants a wash"}),
		n("fun", "Fun", s.Fun, [4]string{"Happy", "Fine", "A bit bored", "Bored"}),
		n("close", "Closeness", s.Close, [4]string{"Close to you", "Fine", "Wants a cuddle", "Misses you"}),
		health,
	}
}

// wish is what it wants most, if anything: food | sleep | wash | play | cuddle.
func (s *petState) wish() string {
	low, what := petWantsAt, ""
	for _, n := range []struct {
		v    float64
		what string
	}{{s.Food, "food"}, {s.Rest, "sleep"}, {s.Clean, "wash"}, {s.Fun, "play"}, {s.Close, "cuddle"}} {
		if n.v < low {
			low, what = n.v, n.what
		}
	}
	return what
}

// untilStep is how long until a need has moved on to its next five: a page's
// levels are then drawn anew, and not before.
func (s *petState) untilStep() time.Duration {
	r := petAwake
	if s.Bed != 0 {
		r = petAsleep
		if !s.Tucked {
			r.rest = petRugRest
		}
	} else if len(s.Mess) > 0 {
		r.clean *= 2
	}
	best := 24 * time.Hour
	one := func(v, rate float64) {
		var d float64
		switch {
		case rate < 0 && v > petFloor:
			to := math.Floor((v-0.001)/5) * 5
			if to < petFloor {
				to = petFloor
			}
			d = (v - to) / -rate
		case rate > 0 && v < 100:
			d = (math.Floor(v/5)*5 + 5 - v) / rate
		default:
			return
		}
		if dd := time.Duration(d*float64(time.Hour)) + time.Second; dd < best {
			best = dd
		}
	}
	one(s.Food, r.food)
	one(s.Rest, r.rest)
	one(s.Clean, r.clean)
	one(s.Fun, r.fun)
	one(s.Close, r.close)
	return best
}

func petGrams(g int) string {
	if g < 1000 {
		return strconv.Itoa(g) + " g"
	}
	return strconv.FormatFloat(math.Round(float64(g)/100)/10, 'f', 1, 64) + " kg"
}

func petCm(mm int) string { return strconv.FormatFloat(float64(mm)/10, 'f', 1, 64) + " cm" }
