package main

// The pet's collection book and its feast days (item 75, part 3).
//
// The book is what it has found so far: its things by where they go, the
// foods it has tasted, the games it has played, the places of its home it
// has been in, the skies it has seen over its garden, the seasons it has
// lived through, the ages it has been, and the feast days kept with it.
// Nothing in it is a task and nothing in it can be lost: it fills by living
// with the pet. What is still to find is counted, never named.
//
// A feast day is a day of the calendar that is the pet's or its owner's: the
// owner's birthday (told to it once, day and month only, and forgotten again
// whenever they like), its own, every hundredth day together, and New
// Year's Day. On such a day it says so, on a birthday a cake stands in its
// room, and the day brings leaves once (petWays' "feast").
//
//	GET  /api/pet/collection  {name, have, of, groups: [{name, rows: [{id, name, have, of, found: [name]}]}]}
//	POST /api/pet/do          {what: "yours", day: "MM-DD" | ""}

import (
	"math"
	"strconv"
	"strings"
	"time"
)

// petFeast is a day kept with the pet.
type petFeast struct {
	ID   string
	Name string // in its book
	Cake bool   // a cake with a candle stands in its room
}

var petFeasts = []petFeast{
	{"yours", "Your birthday", true},
	{"its", "Its birthday", true},
	{"days", "A hundredth day", false},
	{"newyear", "New Year’s Day", false},
}

const (
	petRound     = 100 // every so many days together is a feast
	petYoursRest = 300 // the owner's birthday brings leaves once in so many days, whatever day they call theirs
	petOwnerMost = 24  // a longer name of the owner's is left out of its line
)

func petFeastOf(id string) (petFeast, bool) {
	for _, f := range petFeasts {
		if f.ID == id {
			return f, true
		}
	}
	return petFeast{}, false
}

// petYearDay says whether t is that day of its year; a 29th of February is
// kept on the 28th in a year that has none.
func petYearDay(month time.Month, day int, t time.Time) bool {
	if month == time.February && day == 29 && time.Date(t.Year(), time.March, 0, 0, 0, 0, 0, t.Location()).Day() == 28 {
		day = 28
	}
	return t.Month() == month && t.Day() == day
}

// petYours reads a day of the year as the pet keeps its owner's: "MM-DD".
func petYours(v string) (time.Month, int, bool) {
	if len(v) != 5 || v[2] != '-' {
		return 0, 0, false
	}
	m, err1 := strconv.Atoi(v[:2])
	d, err2 := strconv.Atoi(v[3:])
	if err1 != nil || err2 != nil || m < 1 || m > 12 || d < 1 {
		return 0, 0, false
	}
	if d > time.Date(2000, time.Month(m)+1, 0, 0, 0, 0, 0, time.UTC).Day() { // (2000 has a 29th of February)
		return 0, 0, false
	}
	return time.Month(m), d, true
}

// petDayWords is a day of the year in words: "14 March".
func petDayWords(m time.Month, d int) string { return strconv.Itoa(d) + " " + m.String() }

// petMidnight is the beginning of t's day.
func petMidnight(t time.Time) time.Time {
	return time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, t.Location())
}

// petDaysApart counts the days of the calendar from a to b (an hour more or
// less, where the clocks change, is no day).
func petDaysApart(a, b time.Time) int {
	return int(math.Round(petMidnight(b).Sub(petMidnight(a)).Hours() / 24))
}

// feasts says which feast days t is for this pet, the one it speaks of
// first. None before the day it came out of its egg.
func (s *petState) feasts(t time.Time) []string {
	if s.Hatched == 0 {
		return nil
	}
	born := time.UnixMilli(s.Hatched).In(t.Location())
	together := petDaysApart(born, t)
	if together < 0 {
		return nil
	}
	var out []string
	if m, d, ok := petYours(s.Yours); ok && petYearDay(m, d, t) {
		out = append(out, "yours")
	}
	if t.Year() > born.Year() && petYearDay(born.Month(), born.Day(), t) {
		out = append(out, "its")
	}
	if together > 0 && together%petRound == 0 {
		out = append(out, "days")
	}
	if t.Month() == time.January && t.Day() == 1 && together > 0 {
		out = append(out, "newyear")
	}
	return out
}

// feastsOf are the day's feasts as this keeper keeps them: none where a test
// has put them aside.
func (p *petKeeper) feastsOf(s *petState, t time.Time) []string {
	if p.plain {
		return nil
	}
	return s.feasts(t)
}

// feastDays puts the feast days aside or back (the test clock's).
func (p *petKeeper) feastDays(on *bool, reset bool) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if reset {
		p.plain = false
	}
	if on != nil {
		p.plain = !*on
	}
}

// petYearsWords: "One year together.", "3 years together."
func petYearsWords(years int) string {
	if years == 1 {
		return "One year together."
	}
	return strconv.Itoa(years) + " years together."
}

// feastLine is what it says on a feast day: of the first of the day's
// feasts, and of both birthdays where they fall on one day. The owner is
// called by name where Settings have one; in the Kids profile, where the
// reader is not the owner, the birthday is spoken of and nobody is
// congratulated.
func (p *petKeeper) feastLine(s *petState, ids []string, t time.Time) string {
	if len(ids) == 0 {
		return ""
	}
	name, owner, kids := s.Name, "", false
	if p.k != nil && p.k.Settings != nil {
		owner = strings.Join(strings.Fields(p.k.Settings.String("owner")), " ")
		if len([]rune(owner)) > petOwnerMost {
			owner = ""
		}
		kids = p.k.kidsOn()
	}
	born := time.UnixMilli(s.Hatched).In(t.Location())
	years := t.Year() - born.Year()
	switch ids[0] {
	case "yours":
		switch {
		case petHas(ids, "its"):
			return "Two birthdays today: " + name + "’s and yours! " + petYearsWords(years)
		case kids && owner != "":
			return "It is " + owner + "’s birthday today! " + name + " has a cake ready."
		case kids:
			return "A birthday today! " + name + " has a cake ready."
		case owner != "":
			return "Happy birthday, " + owner + "! " + name + " has a cake for you."
		}
		return "Happy birthday! " + name + " has a cake for you."
	case "its":
		return "Happy birthday, " + name + "! " + petYearsWords(years)
	case "days":
		n := petDaysApart(born, t)
		if n == petRound {
			return "A hundred days together! " + name + " is proud."
		}
		return strconv.Itoa(n) + " days together! " + name + " is proud."
	case "newyear":
		return "A happy new year from " + name + "!"
	}
	return ""
}

// feastPays says whether the feast way is due for that day: any feast day,
// but the owner's birthday alone only once in most of a year, so a day
// that is called a birthday again and again brings nothing more.
func (s *petState) feastPays(day time.Time) bool {
	ids := s.feasts(day)
	if len(ids) == 0 {
		return false
	}
	if len(ids) > 1 || ids[0] != "yours" {
		return true
	}
	key := day.Format(petDay)
	if s.YoursPaid == "" || s.YoursPaid == key {
		return true
	}
	last, err := time.ParseInLocation(petDay, s.YoursPaid, day.Location())
	if err != nil {
		return true
	}
	apart := petDaysApart(last, day)
	return apart >= petYoursRest || apart <= -petYoursRest // (so far back only a clock that was set wrong comes)
}

// feastPaid notes that the owner's birthday has brought its leaves.
func (s *petState) feastPaid(day time.Time) {
	if petHas(s.feasts(day), "yours") {
		s.YoursPaid = day.Format(petDay)
	}
}

// setYours keeps the owner's birthday, or forgets it (""), and says so.
func (s *petState) setYours(day string) (string, error) {
	if day == "" {
		if s.Yours == "" {
			return "%s keeps no birthday of yours.", nil
		}
		s.Yours = ""
		return "Forgotten: %s keeps no birthday of yours now.", nil
	}
	m, d, ok := petYours(day)
	if !ok {
		return "", petErr(400, "That is no day of the year.")
	}
	s.Yours = day
	return "%s will remember: " + petDayWords(m, d) + ".", nil
}

// ------------------------------------------------------------------ what it has found

var petSkyNames = []struct{ ID, Name string }{{"clear", "Clear"}, {"cloud", "Cloud"}, {"fog", "Fog"}, {"rain", "Rain"}, {"snow", "Snow"}, {"storm", "Storm"}}

var petSeasonNames = []string{"spring", "summer", "autumn", "winter"}

// petCapital is a name with a capital first letter: "Woolly hat".
func petCapital(s string) string {
	if s == "" {
		return s
	}
	r := []rune(s)
	return strings.ToUpper(string(r[:1])) + string(r[1:])
}

// notes keeps what a look into its room shows for the first time: the place
// it is seen in, the sky over the garden when it is out there, the season,
// a feast day. It says whether something was new.
func (p *petKeeper) notes(s *petState, sc petScene, t time.Time) bool {
	if s.Hatched == 0 || s.hatching(t) {
		return false
	}
	keep := false
	add := func(list *[]string, id string) {
		if id != "" && !petHas(*list, id) {
			*list, keep = append(*list, id), true
		}
	}
	where := sc.Place
	if where == "" {
		where = "room"
	}
	if _, ok := petWhereOf(where); ok {
		add(&s.Been, where)
	}
	if where == "garden" {
		for _, k := range petSkyNames {
			if k.ID == sc.Sky {
				add(&s.Skies, sc.Sky)
			}
		}
	}
	add(&s.Seasons, p.season(t))
	for _, id := range p.feastsOf(s, t) {
		add(&s.Feasts, id)
	}
	return keep
}

// tidyFinds leaves of what it has found only what can be: each once, and
// nothing the book doesn't know; and of its owner's birthday only a day of
// the year.
func (s *petState) tidyFinds() {
	only := func(list []string, known func(string) bool) []string {
		var out []string
		for _, id := range list {
			if known(id) && !petHas(out, id) {
				out = append(out, id)
			}
		}
		return out
	}
	s.Been = only(s.Been, func(id string) bool { _, ok := petWhereOf(id); return ok })
	s.Skies = only(s.Skies, func(id string) bool {
		for _, k := range petSkyNames {
			if k.ID == id {
				return true
			}
		}
		return false
	})
	s.Seasons = only(s.Seasons, func(id string) bool { return petHas(petSeasonNames, id) })
	s.Feasts = only(s.Feasts, func(id string) bool { _, ok := petFeastOf(id); return ok })
	if _, _, ok := petYours(s.Yours); !ok {
		s.Yours = ""
	}
	if _, err := time.Parse(petDay, s.YoursPaid); err != nil {
		s.YoursPaid = ""
	}
}

type petCollectRow struct {
	ID    string   `json:"id"`
	Name  string   `json:"name"`
	Have  int      `json:"have"`
	Of    int      `json:"of"`
	Found []string `json:"found"` // what is found, by name, in the book's own order
}

type petCollectGroup struct {
	Name string          `json:"name"`
	Rows []petCollectRow `json:"rows"`
}

// collected is its book: every group with what is found in it.
func (s *petState) collected(t time.Time) (groups []petCollectGroup, have, of int) {
	row := func(id, name string, all []string, has func(i int) bool, names func(i int) string) petCollectRow {
		r := petCollectRow{ID: id, Name: name, Of: len(all), Found: []string{}}
		for i := range all {
			if has(i) {
				r.Have++
				r.Found = append(r.Found, names(i))
			}
		}
		have, of = have+r.Have, of+r.Of
		return r
	}
	things := petCollectGroup{Name: "Its things"}
	for _, slot := range petSlots {
		var ids, names []string
		for _, g := range petGoods {
			if g.Slot == slot.ID {
				ids, names = append(ids, g.ID), append(names, petCapital(g.Name))
			}
		}
		things.Rows = append(things.Rows, row(slot.ID, slot.Name, ids, func(i int) bool { return petHas(s.Own, ids[i]) }, func(i int) string { return names[i] }))
	}
	life := petCollectGroup{Name: "Its days"}
	var foods []string
	for _, f := range petFoods {
		foods = append(foods, f.ID)
	}
	life.Rows = append(life.Rows, row("foods", "Foods tasted", foods, func(i int) bool { _, ok := s.Tastes[foods[i]]; return ok }, func(i int) string { return petCapital(petFoods[i].Name) }))
	var games []string
	for _, g := range petGames {
		games = append(games, g.ID)
	}
	life.Rows = append(life.Rows, row("games", "Games played", games, func(i int) bool { return s.Toys[games[i]] > 0 }, func(i int) string { return petGames[i].Name }))
	var wheres []string
	for _, w := range petWheres {
		wheres = append(wheres, w.ID)
	}
	life.Rows = append(life.Rows, row("places", "Places it has been", wheres, func(i int) bool { return petHas(s.Been, wheres[i]) }, func(i int) string { return petWheres[i].Name }))
	var skies []string
	for _, k := range petSkyNames {
		skies = append(skies, k.ID)
	}
	life.Rows = append(life.Rows, row("skies", "Skies over its garden", skies, func(i int) bool { return petHas(s.Skies, skies[i]) }, func(i int) string { return petSkyNames[i].Name }))
	life.Rows = append(life.Rows, row("seasons", "Seasons", petSeasonNames, func(i int) bool { return petHas(s.Seasons, petSeasonNames[i]) }, func(i int) string { return petCapital(petSeasonNames[i]) }))
	ages, reached := petAges[1:], 0 // (an egg is no age to have been)
	if s.Hatched != 0 && !s.hatching(t) {
		days := int(t.Sub(time.UnixMilli(s.Hatched)) / (24 * time.Hour))
		if days < 0 {
			days = 0
		}
		for i, a := range ages {
			if a == petAge(days) {
				reached = i + 1
			}
		}
	}
	life.Rows = append(life.Rows, row("ages", "Ages", ages, func(i int) bool { return i < reached }, func(i int) string { return petCapital(ages[i]) }))
	var feasts []string
	for _, f := range petFeasts {
		feasts = append(feasts, f.ID)
	}
	life.Rows = append(life.Rows, row("feasts", "Feast days kept", feasts, func(i int) bool { return petHas(s.Feasts, feasts[i]) }, func(i int) string { return petFeasts[i].Name }))
	return []petCollectGroup{things, life}, have, of
}

// collection answers the page: the whole book of a pet that is out of its egg.
func (p *petKeeper) collection() (map[string]any, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	s, t := p.load(), p.now()
	if s == nil {
		return nil, petErr(409, "There is no companion yet.")
	}
	p.live(s, t)
	if s.Hatched == 0 || s.hatching(t) {
		return nil, petErr(409, s.Name+" is still in its egg.")
	}
	groups, have, of := s.collected(t)
	return map[string]any{"name": s.Name, "have": have, "of": of, "groups": groups}, nil
}
