package main

import (
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"
	"time"
)

func petDate(y int, m time.Month, d, h int) time.Time {
	return time.Date(y, m, d, h, 0, 0, 0, time.Local)
}

// petTo moves the pet's clock to a moment.
func petTo(k *Kernel, to time.Time) { petAdd(k, to.Sub(k.Pet.now())) }

// petAtPeace makes it a pet that wants nothing and has nothing to say, hatched
// at `born`, whose owner has told it no birthday: what it says then is its
// own line of the moment.
func petAtPeace(t *testing.T, k *Kernel, born time.Time, more func(s *petState)) {
	t.Helper()
	now := k.Pet.now()
	petSet(t, k, func(s *petState) {
		s.Hatched, s.Egg, s.Aged, s.Album = born.UnixMilli(), born.UnixMilli(), "", nil
		s.Food, s.Rest, s.Clean, s.Fun, s.Close = 90, 90, 90, 90, 90
		s.Missed, s.Back, s.Glad, s.Seen, s.Touched = 0, 0, 0, now.UnixMilli(), now.UnixMilli()
		s.Say, s.SayUntil, s.Did, s.DidUntil, s.Mess, s.Bed, s.Bath, s.Sick, s.Due, s.Grumpy = "", 0, "", 0, nil, 0, 0, "", 0, 0
		s.Yours = "" // (told anew by whoever wants it)
		if more != nil {
			more(s)
		}
	})
}

func petFaceNow(k *Kernel) (*petFace, petScene) {
	s, now := k.Pet.load(), k.Pet.now()
	k.Pet.live(s, now)
	f, sc, _ := k.Pet.face(s, now)
	return f, sc
}

// The days of the calendar that are feast days for a pet: its owner's
// birthday, its own, every hundredth day together, New Year's Day. None for
// an egg, none before it hatched, and a birthday on a leap day is kept on
// the 28th in a year that has none.
func TestPetFeastDays(t *testing.T) {
	at := func(y int, m time.Month, d int) time.Time { return petDate(y, m, d, 12) }
	born := func(y int, m time.Month, d int) *petState { return &petState{Hatched: petDate(y, m, d, 9).UnixMilli()} }
	with := func(s *petState, yours string) *petState { s.Yours = yours; return s }
	for _, c := range []struct {
		what string
		s    *petState
		on   time.Time
		want []string
	}{
		{"an egg", &petState{Egg: 1, Yours: "05-10"}, at(2027, 5, 10), nil},
		{"the day it hatched", born(2027, 5, 10), at(2027, 5, 10), nil},
		{"the day before it hatched (a clock set back)", born(2027, 5, 10), at(2027, 5, 9), nil},
		{"an ordinary day", born(2027, 5, 10), at(2027, 6, 2), nil},
		{"its first birthday", born(2026, 5, 10), at(2027, 5, 10), []string{"its"}},
		{"the day after", born(2026, 5, 10), at(2027, 5, 11), nil},
		{"its third", born(2024, 5, 10), at(2027, 5, 10), []string{"its"}},
		{"hatched on a leap day: the 28th in a year with none", born(2024, 2, 29), at(2027, 2, 28), []string{"its"}},
		{"…and not on the first of March", born(2024, 2, 29), at(2027, 3, 1), nil},
		{"…the 29th in a year that has one", born(2024, 2, 29), at(2028, 2, 29), []string{"its"}},
		{"…and not the 28th then", born(2024, 2, 29), at(2028, 2, 28), nil},
		{"its owner's birthday", with(born(2027, 5, 1), "05-10"), at(2027, 5, 10), []string{"yours"}},
		{"another day", with(born(2027, 5, 1), "05-10"), at(2027, 5, 9), nil},
		{"its owner's, on the day it hatched", with(born(2027, 5, 10), "05-10"), at(2027, 5, 10), []string{"yours"}},
		{"an owner born on a leap day", with(born(2026, 12, 1), "02-29"), at(2027, 2, 28), []string{"yours"}},
		{"…in a leap year", with(born(2026, 12, 1), "02-29"), at(2028, 2, 29), []string{"yours"}},
		{"…and not the 28th then", with(born(2026, 12, 1), "02-29"), at(2028, 2, 28), nil},
		{"both birthdays on one day: the owner's first", with(born(2026, 5, 10), "05-10"), at(2027, 5, 10), []string{"yours", "its"}},
		{"a day of the year that is none", with(born(2027, 5, 1), "13-40"), at(2027, 5, 10), nil},
		{"the hundredth day", born(2027, 1, 30), at(2027, 5, 10), []string{"days"}},
		{"the 99th", born(2027, 1, 31), at(2027, 5, 10), nil},
		{"the 101st", born(2027, 1, 29), at(2027, 5, 10), nil},
		{"the 200th", born(2026, 10, 22), at(2027, 5, 10), []string{"days"}},
		{"New Year's Day", born(2027, 12, 20), at(2028, 1, 1), []string{"newyear"}},
		{"hatched on New Year's Day", born(2028, 1, 1), at(2028, 1, 1), nil},
		{"the second of January", born(2027, 12, 20), at(2028, 1, 2), nil},
		{"its hundredth day on New Year's Day", born(2027, 9, 23), at(2028, 1, 1), []string{"days", "newyear"}},
		{"everything at once", with(born(2027, 1, 1), "01-01"), at(2028, 1, 1), []string{"yours", "its", "newyear"}},
	} {
		if got := c.s.feasts(c.on); !reflect.DeepEqual(got, c.want) {
			t.Errorf("%s (%s): %v, not %v", c.what, c.on.Format(petDay), got, c.want)
		}
	}
	// the whole of a day is that day, from its first minute to its last, and a clock that changes in the night moves nothing
	s := born(2026, 5, 10)
	for _, h := range []int{0, 1, 9, 23} {
		if got := s.feasts(petDate(2027, 5, 10, h)); len(got) != 1 || got[0] != "its" {
			t.Errorf("its birthday at %d o'clock: %v", h, got)
		}
	}
	if got := s.feasts(time.Date(2027, 5, 10, 23, 59, 59, 0, time.Local)); len(got) != 1 {
		t.Errorf("a minute before midnight: %v", got)
	}
	if a, b := petDate(2027, 3, 27, 23), petDate(2027, 3, 29, 1); petDaysApart(a, b) != 2 || petDaysApart(b, a) != -2 || petDaysApart(a, a) != 0 {
		t.Errorf("days apart over a night the clocks may change in: %d, %d", petDaysApart(a, b), petDaysApart(b, a))
	}
	// every feast has a name, and the book knows no other
	for _, f := range petFeasts {
		if got, ok := petFeastOf(f.ID); !ok || got.Name == "" || strings.ToUpper(got.Name[:1]) != got.Name[:1] {
			t.Errorf("the feast %q: %+v", f.ID, got)
		}
	}
	if _, ok := petFeastOf("easter"); ok {
		t.Error("a feast nobody keeps is known")
	}
}

// A day of the year as its owner tells it: two figures, a dash, two figures,
// and a day that month has (the 29th of February is one).
func TestPetYoursIsADayOfTheYear(t *testing.T) {
	for v, want := range map[string]string{
		"03-14": "14 March", "01-01": "1 January", "12-31": "31 December", "02-29": "29 February", "04-30": "30 April", "10-05": "5 October",
		"": "", "3-14": "", "03-1": "", "0314": "", "03/14": "", "00-10": "", "13-01": "", "02-30": "", "04-31": "", "06-00": "", "ab-cd": "", "03-14 ": "", "-3-14": "", "03--1": "", "1e-01": "",
		"２２-０１": "", "03-14-1990": "",
	} {
		m, d, ok := petYours(v)
		got := ""
		if ok {
			got = petDayWords(m, d)
		}
		if got != want {
			t.Errorf("%q: %q, not %q", v, got, want)
		}
	}
	k := newTestKernel(t)
	if _, err := k.Pet.do(petAsk{What: "yours", Day: "03-14"}); err == nil || err.(*petError).code != 409 {
		t.Fatalf("a birthday told to nobody: %v", err)
	}
	petTo(k, petDate(2027, time.May, 10, 12))
	petDo(t, k, petAsk{What: "choose", Kind: "owl", Name: "Pip"})
	if _, err := k.Pet.do(petAsk{What: "yours", Day: "03-14"}); err == nil || err.(*petError).code != 409 || !strings.Contains(err.Error(), "egg") {
		t.Fatalf("a birthday told to an egg: %v", err)
	}
	k = newTestKernel(t)
	petTo(k, petDate(2027, time.May, 10, 12))
	hatched(t, k, "owl", "Pip")
	v := petDo(t, k, petAsk{What: "yours", Day: " 03-14 "})
	if v.Pet.Line != "Pip will remember: 14 March." || v.Pet.Yours != "03-14" || k.Pet.load().Yours != "03-14" {
		t.Fatalf("told: %q, %q", v.Pet.Line, v.Pet.Yours)
	}
	if _, err := k.Pet.do(petAsk{What: "yours", Day: "02-30"}); err == nil || err.(*petError).code != 400 || err.Error() != "That is no day of the year." {
		t.Fatalf("the 30th of February: %v", err)
	}
	if got := k.Pet.load().Yours; got != "03-14" {
		t.Fatalf("after a day that is none, it keeps %q", got)
	}
	if v = petDo(t, k, petAsk{What: "yours", Day: "02-29"}); v.Pet.Line != "Pip will remember: 29 February." || v.Pet.Yours != "02-29" {
		t.Fatalf("told another day: %q", v.Pet.Line)
	}
	if v = petDo(t, k, petAsk{What: "yours"}); v.Pet.Line != "Forgotten: Pip keeps no birthday of yours now." || v.Pet.Yours != "" || k.Pet.load().Yours != "" {
		t.Fatalf("taken back: %q, %q", v.Pet.Line, v.Pet.Yours)
	}
	if v = petDo(t, k, petAsk{What: "yours"}); v.Pet.Line != "Pip keeps no birthday of yours." {
		t.Fatalf("taken back twice: %q", v.Pet.Line)
	}
	// asleep it is told all the same: it is its owner's to say
	petSet(t, k, func(s *petState) { s.Rest = 30 })
	petDo(t, k, petAsk{What: "sleep"})
	if v = petDo(t, k, petAsk{What: "yours", Day: "07-01"}); !v.Pet.Asleep || k.Pet.load().Yours != "07-01" {
		t.Fatalf("told to a sleeper: asleep %v, kept %q", v.Pet.Asleep, k.Pet.load().Yours)
	}
	// a state with a day that is none, or with finds the book doesn't know: read without them
	petSet(t, k, func(s *petState) {
		s.Yours, s.YoursPaid = "99-99", "soon"
		s.Been = []string{"attic", "garden", "garden", "room", ""}
		s.Skies = []string{"hail", "rain", "rain"}
		s.Seasons = []string{"monsoon", "winter", "winter"}
		s.Feasts = []string{"easter", "its", "its"}
	})
	s := k.Pet.load()
	if s.Yours != "" || s.YoursPaid != "" || !reflect.DeepEqual(s.Been, []string{"garden", "room"}) || !reflect.DeepEqual(s.Skies, []string{"rain"}) ||
		!reflect.DeepEqual(s.Seasons, []string{"winter"}) || !reflect.DeepEqual(s.Feasts, []string{"its"}) {
		t.Fatalf("read back: yours %q, paid %q, been %v, skies %v, seasons %v, feasts %v", s.Yours, s.YoursPaid, s.Been, s.Skies, s.Seasons, s.Feasts)
	}
	raw, _ := json.Marshal(map[string]any{"kind": "owl", "name": "Pip", "egg": 1, "hatched": 2, "yours": 7, "been": "garden", "skies": []any{1, "fog"}, "feasts": map[string]any{"its": true}})
	_ = k.KV.Put("pet", "state", json.RawMessage(raw))
	if s = k.Pet.load(); s == nil || s.Name != "Pip" || s.Yours != "" || len(s.Been) != 0 || len(s.Feasts) != 0 {
		t.Fatalf("a state with values of the wrong kind: %+v", s)
	}
}

// What it says on a feast day, and the cake on both birthdays. What it needs
// comes first, also on its birthday; at night and asleep it says what it
// says every night.
func TestPetFeastLines(t *testing.T) {
	k := newTestKernel(t)
	k.Pet.plain = false
	k.Pet.did = func(time.Time) map[string]map[string]int { return didDays{} }
	petTo(k, petDate(2027, time.May, 10, 12))
	hatched(t, k, "fox", "Pip")
	day := petDate(2027, time.May, 10, 12)
	says := func(what string, born time.Time, more func(s *petState), line string, cake bool) {
		t.Helper()
		petAtPeace(t, k, born, more)
		petSee(k) // (the first look of a day says the leaves it brought)
		petAtPeace(t, k, born, more)
		v := petSee(k)
		_, sc := petFaceNow(k)
		if v.Pet.Line != line || (line != "" && v.Pet.Mood != "glad") {
			t.Errorf("%s: %s, %q, not %q", what, v.Pet.Mood, v.Pet.Line, line)
		}
		if (sc.Prop == "birthday") != cake {
			t.Errorf("%s: what stands in its room is %q", what, sc.Prop)
		}
	}
	yours := func(s *petState) { s.Yours = "05-10" }
	says("its first birthday", petDate(2026, time.May, 10, 9), nil, "Happy birthday, Pip! One year together.", true)
	says("its fourth", petDate(2023, time.May, 10, 9), nil, "Happy birthday, Pip! 4 years together.", true)
	says("its owner's, with no name in Settings", petDate(2027, time.May, 1, 9), yours, "Happy birthday! Pip has a cake for you.", true)
	_ = k.Settings.Merge(map[string]any{"owner": "  Ada   Lovelace "})
	says("its owner's", petDate(2027, time.May, 1, 9), yours, "Happy birthday, Ada Lovelace! Pip has a cake for you.", true)
	says("both on one day", petDate(2026, time.May, 10, 9), yours, "Two birthdays today: Pip’s and yours! One year together.", true)
	says("both, its third", petDate(2024, time.May, 10, 9), yours, "Two birthdays today: Pip’s and yours! 3 years together.", true)
	_ = k.Settings.Merge(map[string]any{"owner": "A name that is far too long to stand in one line of its"})
	says("an owner with a very long name", petDate(2027, time.May, 1, 9), yours, "Happy birthday! Pip has a cake for you.", true)
	// in the Kids profile the reader is not the owner: the birthday is spoken of, nobody is congratulated
	_ = k.Settings.Merge(map[string]any{"owner": "Ada", "kids": map[string]any{"on": true}})
	says("its owner's, in the Kids profile", petDate(2027, time.May, 1, 9), yours, "It is Ada’s birthday today! Pip has a cake ready.", true)
	_ = k.Settings.Merge(map[string]any{"owner": ""})
	says("…of an owner without a name", petDate(2027, time.May, 1, 9), yours, "A birthday today! Pip has a cake ready.", true)
	says("its own, in the Kids profile", petDate(2026, time.May, 10, 9), nil, "Happy birthday, Pip! One year together.", true)
	_ = k.Settings.Merge(map[string]any{"kids": map[string]any{"on": false}})
	says("the hundredth day", petDate(2027, time.January, 30, 9), nil, "A hundred days together! Pip is proud.", false)
	says("the 300th", petDate(2026, time.July, 14, 9), nil, "300 days together! Pip is proud.", false)
	if v := petSee(k); v.Pet.Feast != "days" || v.Pet.Birthday != 0 {
		t.Errorf("the 300th day: feast %q, birthday %d", v.Pet.Feast, v.Pet.Birthday)
	}
	// what it needs comes first, on its birthday too; the cake stands there all the same
	petAtPeace(t, k, petDate(2026, time.May, 10, 9), func(s *petState) { s.Food = 10 })
	v := petSee(k)
	_, sc := petFaceNow(k)
	if v.Pet.Mood != "wants" || v.Pet.Wish != "food" || petSays(v, "birthday") || v.Pet.Feast != "its" || v.Pet.Birthday != 1 {
		t.Errorf("hungry on its birthday: %s, wish %q, %q, feast %q", v.Pet.Mood, v.Pet.Wish, v.Pet.Line, v.Pet.Feast)
	}
	if sc.Prop != "birthday" {
		t.Errorf("hungry on its birthday: what stands there is %q", sc.Prop)
	}
	// ill, it says that it is ill
	petAtPeace(t, k, petDate(2026, time.May, 10, 9), func(s *petState) {
		s.Sick, s.SickAt, s.Well = "cold", day.UnixMilli(), day.Add(48*time.Hour).UnixMilli()
	})
	if v = petSee(k); petSays(v, "birthday") || v.Pet.Mood == "glad" {
		t.Errorf("ill on its birthday: %s, %q", v.Pet.Mood, v.Pet.Line)
	}
	// in the tub and asleep no cake stands there, and nothing is said of the day
	petAtPeace(t, k, petDate(2026, time.May, 10, 9), nil)
	petDo(t, k, petAsk{What: "bath"})
	if _, sc = petFaceNow(k); sc.Prop == "birthday" {
		t.Error("a cake beside the tub")
	}
	petAtPeace(t, k, petDate(2026, time.May, 10, 9), func(s *petState) { s.Rest = 30 })
	petDo(t, k, petAsk{What: "sleep"})
	if f, sc := petFaceNow(k); sc.Prop == "birthday" || strings.Contains(f.Line, "birthday") || !f.Asleep {
		t.Errorf("asleep on its birthday: %q, %q", f.Line, sc.Prop)
	}
	// the day over, the cake is gone and it is a day like others
	petDo(t, k, petAsk{What: "wake"})
	petTo(k, petDate(2027, time.May, 11, 12))
	petAtPeace(t, k, petDate(2026, time.May, 10, 9), nil)
	petSee(k)
	petAtPeace(t, k, petDate(2026, time.May, 10, 9), nil)
	v = petSee(k)
	if _, sc = petFaceNow(k); v.Pet.Feast != "" || v.Pet.Birthday != 0 || sc.Prop == "birthday" || petSays(v, "birthday") {
		t.Errorf("the day after: feast %q, %q, %q", v.Pet.Feast, v.Pet.Line, sc.Prop)
	}
	// New Year's Day: a word, and no cake
	petTo(k, petDate(2028, time.January, 1, 12))
	says("New Year's Day", petDate(2027, time.December, 20, 9), nil, "A happy new year from Pip!", false)
	says("its hundredth day on New Year's Day: the hundred first", petDate(2027, time.September, 23, 9), nil, "A hundred days together! Pip is proud.", false)
	// the cake is drawn: the room differs from the room of an ordinary day, in its own room and out in the garden
	petTo(k, petDate(2028, time.May, 10, 12))
	for _, where := range []string{"", "kitchen", "garden", "library"} {
		petAtPeace(t, k, petDate(2027, time.May, 10, 9), func(s *petState) { s.Where = where })
		f, sc := petFaceNow(k)
		if sc.Prop != "birthday" || sc.Place != where {
			t.Errorf("on its birthday, sent to %q: it is in %q, and what stands there is %q", where, sc.Place, sc.Prop)
		}
		look := petLook{Kind: "fox", Mood: f.Mood, Age: f.Age, Shape: f.Shape}
		with := petRoom(984, 804, look, sc, "x")
		sc.Prop = ""
		if without := petRoom(984, 804, look, sc, "x"); len(with) <= len(without) {
			t.Errorf("on its birthday, in %q: no cake is drawn", where)
		}
	}
	// with the feast days put aside (a test of something else), no day is one
	k.Pet.plain = true
	petAtPeace(t, k, petDate(2027, time.May, 10, 9), yours)
	if v = petSee(k); v.Pet.Feast != "" || v.Pet.Birthday != 0 || petSays(v, "birthday") {
		t.Errorf("put aside: feast %q, %q", v.Pet.Feast, v.Pet.Line)
	}
}

// A feast day brings leaves once, for up to a fortnight back like every
// day; the owner's birthday once in most of a year, whatever day is called
// theirs; two feasts on one day bring what one brings.
func TestPetFeastDaysBringLeaves(t *testing.T) {
	k := newTestKernel(t)
	k.Pet.plain = false
	k.Pet.did = func(time.Time) map[string]map[string]int { return didDays{} }
	petTo(k, petDate(2027, time.May, 10, 12))
	hatched(t, k, "fox", "Pip")
	fresh := func(born time.Time, more func(s *petState)) {
		t.Helper()
		petAtPeace(t, k, born, func(s *petState) {
			s.Leaves, s.Earned, s.Paid, s.YoursPaid, s.Yours = 0, 0, nil, "", ""
			if more != nil {
				more(s)
			}
		})
	}
	look := func(what string, leaves int, line string) {
		t.Helper()
		v := k.Pet.view(984, 804)
		got := 0
		if v.Found != nil {
			got = v.Found.Leaves
		}
		if got != leaves || (line != "" && v.Pet.Line != line) {
			t.Fatalf("%s: %d new leaves and %q, not %d and %q", what, got, v.Pet.Line, leaves, line)
		}
	}
	way, ok := petWayOf("feast")
	if !ok || way.Each != 20 || way.Most != 20 || way.Name != "A feast day" {
		t.Fatalf("the way of a feast day: %+v", way)
	}
	// its birthday
	fresh(petDate(2026, time.May, 10, 9), nil)
	look("its birthday", 22, "22 new leaves: a feast day and looking in.")
	look("looked at again", 0, "Happy birthday, Pip! One year together.")
	if s := k.Pet.load(); s.Paid["2027-05-10"]["feast"] != 20 || s.Leaves != 22 || s.YoursPaid != "" {
		t.Fatalf("kept: %+v, %d leaves, yours paid %q", s.Paid, s.Leaves, s.YoursPaid)
	}
	// missed by three days: paid at the next look, once
	fresh(petDate(2026, time.May, 7, 9), nil)
	look("its birthday three days ago", 22, "22 new leaves: a feast day and looking in.")
	look("and no more", 0, "")
	if s := k.Pet.load(); s.Paid["2027-05-07"]["feast"] != 20 || s.Paid["2027-05-10"]["feast"] != 0 {
		t.Fatalf("paid for the wrong day: %+v", s.Paid)
	}
	// missed by three weeks: that is too long ago
	fresh(petDate(2026, time.April, 19, 9), nil)
	look("its birthday three weeks ago", 2, "2 new leaves: looking in.")
	// two feasts on one day bring what one brings
	fresh(petDate(2026, time.May, 10, 9), func(s *petState) { s.Yours = "05-10" })
	look("both birthdays", 22, "")
	if s := k.Pet.load(); s.YoursPaid != "2027-05-10" || s.Leaves != 22 {
		t.Fatalf("both birthdays, kept: yours paid %q, %d leaves", s.YoursPaid, s.Leaves)
	}
	// the owner's birthday: once in most of a year
	fresh(petDate(2027, time.April, 20, 9), func(s *petState) { s.Yours = "05-10" })
	look("the owner's birthday", 22, "22 new leaves: a feast day and looking in.")
	look("again", 0, "Happy birthday! Pip has a cake for you.")
	petDo(t, k, petAsk{What: "yours", Day: "05-09"}) // "it was yesterday, really"
	look("another day called theirs, the day before", 0, "")
	petTo(k, petDate(2027, time.May, 11, 12))
	petDo(t, k, petAsk{What: "yours", Day: "05-11"})
	petSet(t, k, func(s *petState) { s.Say, s.SayUntil = "", 0 })
	look("and a third, the day after: a look, no feast's leaves", 2, "2 new leaves: looking in.")
	if v := petSee(k); v.Pet.Feast != "yours" || !petSays(v, "birthday") {
		t.Fatalf("the day is kept all the same: %q, %q", v.Pet.Feast, v.Pet.Line)
	}
	if s := k.Pet.load(); s.YoursPaid != "2027-05-10" || s.Paid["2027-05-11"]["feast"] != 0 || s.Leaves != 24 {
		t.Fatalf("kept: yours paid %q, %+v, %d leaves", s.YoursPaid, s.Paid, s.Leaves)
	}
	// a year on, it brings them again
	petTo(k, petDate(2028, time.May, 11, 12))
	petSet(t, k, func(s *petState) {
		s.Seen = k.Pet.now().UnixMilli()
		s.Food, s.Rest, s.Clean, s.Fun, s.Close = 90, 90, 90, 90, 90
	})
	look("a year on", 22, "")
	if s := k.Pet.load(); s.YoursPaid != "2028-05-11" {
		t.Fatalf("a year on, kept: %q", s.YoursPaid)
	}
	// a clock that was set wrong by years, and back: the day is not lost for ever
	petSet(t, k, func(s *petState) { s.YoursPaid = "2035-01-01"; s.Paid = nil })
	look("paid in a year yet to come", 22, "")
	// the hundredth day, New Year's Day
	petTo(k, petDate(2027, time.May, 10, 12))
	fresh(petDate(2027, time.January, 30, 9), nil)
	look("the hundredth day", 22, "")
	petTo(k, petDate(2028, time.January, 1, 12))
	fresh(petDate(2027, time.September, 23, 9), nil)
	look("its hundredth day on New Year's Day", 22, "")
	// the list of its leaves names the day's feast as one way
	var l struct {
		Days []struct {
			Day  string
			From []struct {
				ID, Name string
				Leaves   int
			}
		}
		Ways []petWay
	}
	if err := json.Unmarshal([]byte(asJSON(k.Pet.leaves())), &l); err != nil {
		t.Fatal(err)
	}
	found := false
	for _, d := range l.Days {
		for _, f := range d.From {
			if f.ID == "feast" && f.Name == "A feast day" && f.Leaves == 20 && d.Day == "2028-01-01" {
				found = true
			}
		}
	}
	if !found || len(l.Ways) != len(petWays) {
		t.Fatalf("the list of its leaves: %+v", l.Days)
	}
	// put aside, a feast day brings nothing
	k.Pet.plain = true
	petTo(k, petDate(2027, time.May, 10, 12))
	fresh(petDate(2026, time.May, 10, 9), nil)
	look("put aside", 2, "2 new leaves: looking in.")
}

func petRowOf(t *testing.T, groups []petCollectGroup, id string) petCollectRow {
	t.Helper()
	for _, g := range groups {
		for _, r := range g.Rows {
			if r.ID == id {
				return r
			}
		}
	}
	t.Fatalf("the book has no row %q", id)
	return petCollectRow{}
}

// Its book fills by living with it: a thing got, a food tasted, a game
// played, a place it was seen in, a sky over its garden, a season, an age, a
// feast day kept. What is found stays found, is named in the book's own
// order, and adds up.
func TestPetBookFillsByLivingWithIt(t *testing.T) {
	k := newTestKernel(t)
	k.Pet.did = func(time.Time) map[string]map[string]int { return didDays{} }
	petTo(k, petDate(2027, time.May, 10, 12))
	hatched(t, k, "fox", "Pip")
	book := func() ([]petCollectGroup, int, int) {
		t.Helper()
		out, err := k.Pet.collection()
		if err != nil {
			t.Fatal(err)
		}
		return out["groups"].([]petCollectGroup), out["have"].(int), out["of"].(int)
	}
	has := func(what, id string, have int, names ...string) {
		t.Helper()
		g, _, _ := book()
		r := petRowOf(t, g, id)
		if names == nil {
			names = []string{}
		}
		if r.Have != have || !reflect.DeepEqual(r.Found, names) {
			t.Fatalf("%s: %q has %d: %v, not %d: %v", what, id, r.Have, r.Found, have, names)
		}
	}
	// before a look, nothing is noted; the book is there all the same, with everything still to find
	g, have, of := book()
	if len(g) != 2 || g[0].Name != "Its things" || g[1].Name != "Its days" || len(g[0].Rows) != len(petSlots) || len(g[1].Rows) != 7 {
		t.Fatalf("the book's groups: %+v", g)
	}
	sum := len(petGoods) + len(petFoods) + len(petGames) + len(petWheres) + 6 + 4 + 5 + len(petFeasts)
	if of != sum || of != 77 || have != 1 {
		t.Fatalf("a new one's book: %d of %d (the parts make %d)", have, of, sum)
	}
	for i, slot := range petSlots {
		r := g[0].Rows[i]
		n := 0
		for _, good := range petGoods {
			if good.Slot == slot.ID {
				n++
			}
		}
		if r.ID != slot.ID || r.Name != slot.Name || r.Of != n || r.Have != 0 || r.Found == nil || len(r.Found) != 0 {
			t.Errorf("the row of %q: %+v", slot.ID, r)
		}
	}
	ids := []string{}
	for _, r := range g[1].Rows {
		ids = append(ids, r.ID)
		if r.Name == "" || r.Of == 0 || r.Found == nil {
			t.Errorf("the row %q: %+v", r.ID, r)
		}
	}
	if strings.Join(ids, ",") != "foods,games,places,skies,seasons,ages,feasts" {
		t.Fatalf("the rows of its days: %v", ids)
	}
	has("just out of its egg", "ages", 1, "Baby")
	has("not looked at yet", "places", 0)
	// a look without a size (the lock screen's) notes nothing; a look into its room does
	k.Pet.view(0, 0)
	has("looked at from afar", "places", 0)
	v := petSee(k)
	has("looked at in its room", "places", 1, "Its room")
	has("in May", "seasons", 1, "Spring")
	if _, have, _ = book(); have != 3 || v.Pet.Finds != 3 || v.Pet.FindsOf != 77 {
		t.Fatalf("after the first look: %d, and its face says %d of %d", have, v.Pet.Finds, v.Pet.FindsOf)
	}
	// the places of its home, in the book's order whatever the order it went in
	for _, where := range []string{"library", "kitchen"} {
		petDo(t, k, petAsk{What: "go", Where: where})
		petSee(k)
	}
	has("been to two more", "places", 3, "Its room", "The kitchen", "The library")
	// sent somewhere and not looked at there: not been seen there
	petDo(t, k, petAsk{What: "go", Where: "garden"})
	petDo(t, k, petAsk{What: "go", Where: "room"})
	petSee(k)
	has("sent out and called back unseen", "places", 3, "Its room", "The kitchen", "The library")
	// the garden's skies: only those the Kindle knew
	_ = k.Pet.pin("none", false, false)
	petDo(t, k, petAsk{What: "go", Where: "garden"})
	petSee(k)
	has("out under a sky nobody knows", "skies", 0)
	has("out in the garden", "places", 4, "Its room", "The kitchen", "The garden", "The library")
	for _, sky := range []string{"storm", "clear", "storm"} {
		_ = k.Pet.pin(sky, false, false)
		petSee(k)
	}
	has("a storm and a clear day", "skies", 2, "Clear", "Storm")
	// in another place the sky is not seen
	petDo(t, k, petAsk{What: "go", Where: "room"})
	_ = k.Pet.pin("fog", false, false)
	petSee(k)
	has("fog, seen from indoors", "skies", 2, "Clear", "Storm")
	_ = k.Pet.pin("", false, true)
	// a meal in the kitchen is a place been and a food tasted; the bath is the bathroom
	petSet(t, k, func(s *petState) { s.Food, s.Been = 30, []string{"room"} })
	petDo(t, k, petAsk{What: "feed", Food: "soup"})
	petSee(k)
	has("fed", "foods", 1, "Soup")
	has("seen eating", "places", 2, "Its room", "The kitchen")
	petAdd(k, time.Minute)
	petSet(t, k, func(s *petState) { s.Food = 30 })
	petDo(t, k, petAsk{What: "feed", Food: "porridge"})
	has("fed twice", "foods", 2, "Porridge", "Soup")
	petAdd(k, time.Minute)
	petDo(t, k, petAsk{What: "bath"})
	petSee(k)
	has("in the tub", "places", 3, "Its room", "The kitchen", "The bathroom")
	petSet(t, k, func(s *petState) { s.Bath, s.Foam, s.Clean = 0, 0, 90 })
	// games
	petSet(t, k, func(s *petState) { s.Rest, s.Fun, s.Food = 90, 20, 90 })
	petDo(t, k, petAsk{What: "play", Game: "peekaboo"})
	has("a game", "games", 1, "Peekaboo")
	// done from its room (with the room's size), what is seen then is noted at once: the page shows it
	petSet(t, k, func(s *petState) { s.Been, s.Skies, s.Food = nil, nil, 30 })
	petDo(t, k, petAsk{What: "feed", Food: "soup", W: 984, H: 804})
	has("fed from its room", "places", 1, "The kitchen")
	petAdd(k, time.Minute)
	_ = k.Pet.pin("snow", false, false)
	petDo(t, k, petAsk{What: "go", Where: "garden", W: 984, H: 804})
	has("sent out from its room", "places", 2, "The kitchen", "The garden")
	has("…into the snow", "skies", 1, "Snow")
	petDo(t, k, petAsk{What: "go", Where: "room", W: 984, H: 804})
	_ = k.Pet.pin("", false, true)
	petSet(t, k, func(s *petState) { s.Been, s.Skies = []string{"room", "kitchen", "bath"}, []string{"clear", "storm"} })
	// things: found is what is its own, in the shop's order; taken off it is still its own
	petSet(t, k, func(s *petState) { s.Leaves = 500 })
	for _, thing := range []string{"party", "cap", "kite", "stars"} {
		petDo(t, k, petAsk{What: "buy", Thing: thing})
	}
	has("two hats", "hat", 2, "Cap", "Party hat")
	has("a wallpaper", "wall", 1, "Starry wallpaper")
	has("a toy", "toy", 1, "Kite")
	petDo(t, k, petAsk{What: "off", Slot: "hat"})
	has("its hat off", "hat", 2, "Cap", "Party hat")
	// ages: every age up to its own
	petAtPeace(t, k, petDate(2027, time.April, 1, 9), nil)
	has("39 days old", "ages", 4, "Baby", "Child", "Young", "Grown")
	petAtPeace(t, k, petDate(2026, time.January, 1, 9), nil)
	has("a year and more", "ages", 5, "Baby", "Child", "Young", "Grown", "Wise")
	// a feast day is kept by looking in on it
	k.Pet.plain = false
	petAtPeace(t, k, petDate(2026, time.May, 10, 9), func(s *petState) { s.Yours = "05-10" })
	has("its birthday, not looked at yet", "feasts", 0)
	petSee(k)
	has("both birthdays kept", "feasts", 2, "Your birthday", "Its birthday")
	petTo(k, petDate(2027, time.May, 11, 12))
	petSee(k)
	has("the day after: kept for good", "feasts", 2, "Your birthday", "Its birthday")
	// and it all adds up, in the book and in its face
	g, have, of = book()
	n := 0
	for _, grp := range g {
		for _, r := range grp.Rows {
			n += r.Have
			if r.Have != len(r.Found) || r.Have > r.Of {
				t.Errorf("the row %q: %d found, %v", r.ID, r.Have, r.Found)
			}
		}
	}
	v = petSee(k)
	if n != have || of != 77 || v.Pet.Finds != have || v.Pet.FindsOf != of || have < 20 {
		t.Fatalf("the book says %d of %d, its rows make %d, its face says %d of %d", have, of, n, v.Pet.Finds, v.Pet.FindsOf)
	}
	// a year later in another season: one more
	petTo(k, petDate(2027, time.November, 2, 12))
	petSee(k)
	has("in November too", "seasons", 2, "Spring", "Autumn")
	// south of the equator the seasons are the other way round
	_ = k.Settings.Merge(map[string]any{"location": map[string]any{"lat": -33.9}})
	petSee(k)
	has("…which is spring in the south, and that was seen already", "seasons", 2, "Spring", "Autumn")
	petTo(k, petDate(2028, time.January, 15, 12))
	petSee(k)
	has("January in the south", "seasons", 3, "Spring", "Summer", "Autumn")
}

func TestPetCollectionRoutes(t *testing.T) {
	k := newTestKernel(t)
	k.Pet.did = func(time.Time) map[string]map[string]int { return didDays{} }
	mux := newRouteMux()
	k.Pet.routes(mux)
	srv := httptest.NewServer(mux)
	defer srv.Close()
	type answer struct {
		Name     string
		Have, Of int
		Groups   []petCollectGroup
		Error    string
	}
	get := func() (int, answer, string) {
		t.Helper()
		res, err := http.Get(srv.URL + "/api/pet/collection")
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		var raw json.RawMessage
		_ = json.NewDecoder(res.Body).Decode(&raw)
		var a answer
		_ = json.Unmarshal(raw, &a)
		return res.StatusCode, a, string(raw)
	}
	post := func(path, body string, into any) int {
		t.Helper()
		res, err := http.Post(srv.URL+path, "application/json", strings.NewReader(body))
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		if into != nil {
			_ = json.NewDecoder(res.Body).Decode(into)
		}
		return res.StatusCode
	}
	if code, a, _ := get(); code != 409 || a.Error != "There is no companion yet." {
		t.Fatalf("the book of nobody: %d %+v", code, a)
	}
	if code := post("/api/pet/do", `{"what":"choose","kind":"cat","name":"Tom"}`, nil); code != 200 {
		t.Fatalf("choose: %d", code)
	}
	if code, a, _ := get(); code != 409 || a.Error != "Tom is still in its egg." {
		t.Fatalf("the book of an egg: %d %+v", code, a)
	}
	for i := 0; i < petWarmth; i++ {
		petDo(t, k, petAsk{What: "stroke"})
	}
	petAdd(k, petHatching+petHello+50*time.Millisecond)
	code, a, raw := get()
	if code != 200 || a.Name != "Tom" || a.Of != 77 || len(a.Groups) != 2 || len(a.Groups[0].Rows) != 8 || len(a.Groups[1].Rows) != 7 {
		t.Fatalf("its book: %d %+v", code, a)
	}
	// nothing found is an empty list in the answer, never null: the page counts it
	if strings.Contains(raw, "null") || !strings.Contains(raw, `"found":[]`) {
		t.Fatalf("the answer: %s", raw)
	}
	var v struct {
		Pet   petFace
		Error string
	}
	if code := post("/api/pet/do", `{"what":"yours","day":"03-14","w":984,"h":804}`, &v); code != 200 || v.Pet.Yours != "03-14" || v.Pet.Line != "Tom will remember: 14 March." {
		t.Fatalf("told its owner's birthday: %d %+v", code, v)
	}
	if code := post("/api/pet/do", `{"what":"yours","day":"14 March"}`, &v); code != 400 || v.Error != "That is no day of the year." {
		t.Fatalf("told in words: %d %q", code, v.Error)
	}
	if code := post("/api/pet/do", `{"what":"yours","day":""}`, &v); code != 200 || k.Pet.load().Yours != "" {
		t.Fatalf("taken back: %d, kept %q", code, k.Pet.load().Yours)
	}
	// the test clock puts the feast days aside and back, and a reset lets go of it
	type clock struct{ Now int64 }
	var c clock
	k.Pet.plain = false
	if code := post("/api/pet/clock", `{"feasts":false}`, &c); code != 200 || !k.Pet.plain {
		t.Fatalf("feasts put aside: %d, %v", code, k.Pet.plain)
	}
	if code := post("/api/pet/clock", `{"add":1000}`, &c); code != 200 || !k.Pet.plain {
		t.Fatalf("a clock moved: the feasts are back by themselves (%v)", k.Pet.plain)
	}
	if code := post("/api/pet/clock", `{"feasts":true}`, &c); code != 200 || k.Pet.plain {
		t.Fatalf("feasts back: %d, %v", code, k.Pet.plain)
	}
	_ = post("/api/pet/clock", `{"feasts":false}`, &c)
	if code := post("/api/pet/clock", `{"reset":true}`, &c); code != 200 || k.Pet.plain {
		t.Fatalf("a reset: %d, %v", code, k.Pet.plain)
	}
}

// In the Kids profile a child looks after the pet, and what is its owner's
// stays its owner's: it is not sent away, called otherwise, told a birthday
// or robbed of a picture; everything else goes on, and the owner has all of
// it again after leaving the profile.
func TestPetInTheKidsProfile(t *testing.T) {
	k := newTestKernel(t)
	_, _ = k.Pet.clock(0, "12:00", false)
	hatched(t, k, "fox", "Pip")
	petSet(t, k, func(s *petState) { s.Food, s.Yours = 40, "03-14" })
	petDo(t, k, petAsk{What: "photo"})
	own := 0
	for _, ph := range k.Pet.load().Album {
		if ph.Own {
			own = ph.ID
		}
	}
	if own == 0 {
		t.Fatal("no picture of the owner's in the album")
	}
	// (the face says how many pictures the album holds: the word under "Album" in its book)
	if v := petSee(k); v.Pet == nil || v.Pet.Pictures != len(k.Pet.load().Album) || v.Pet.Pictures < 2 {
		t.Fatalf("the face counts %d pictures, the album holds %d", v.Pet.Pictures, len(k.Pet.load().Album))
	}
	if err := k.Settings.Merge(map[string]any{"kids": map[string]any{"on": true, "apps": []any{"pet"}}}); err != nil {
		t.Fatal(err)
	}
	for _, in := range []petAsk{
		{What: "goodbye", Sure: true}, {What: "goodbye"}, {What: "name", Name: "Rex"},
		{What: "yours", Day: ""}, {What: "yours", Day: "07-01"}, {What: "unphoto", ID: own},
	} {
		_, err := k.Pet.do(in)
		var pe *petError
		if !errors.As(err, &pe) || pe.code != 403 || pe.Error() != petOwnersOnly {
			t.Errorf("%s in the Kids profile: %v", in.What, err)
		}
	}
	s := k.Pet.load()
	if s == nil || s.Name != "Pip" || s.Yours != "03-14" || len(s.Album) == 0 {
		t.Fatalf("after a child tried: %+v", s)
	}
	// a child looks after it, plays with it, dresses it and takes a picture
	if v := petDo(t, k, petAsk{What: "feed", Food: "porridge"}); v.Pet == nil || v.Pet.Line == "" {
		t.Errorf("fed by a child: %+v", v.Pet)
	}
	petAdd(k, time.Minute)
	petDo(t, k, petAsk{What: "play", Game: "peekaboo"})
	petAdd(k, time.Minute)
	petDo(t, k, petAsk{What: "photo"})
	// the owner again
	_ = k.Settings.Merge(map[string]any{"kids": map[string]any{"on": false}})
	petDo(t, k, petAsk{What: "name", Name: "Pippa"})
	petDo(t, k, petAsk{What: "unphoto", ID: own})
	petDo(t, k, petAsk{What: "yours", Day: ""})
	if s := k.Pet.load(); s.Name != "Pippa" || s.Yours != "" {
		t.Errorf("the owner's again: %q, %q", s.Name, s.Yours)
	}
	petDo(t, k, petAsk{What: "goodbye", Sure: true})
	if k.Pet.load() != nil {
		t.Error("its owner said goodbye, and it is still there")
	}
}
