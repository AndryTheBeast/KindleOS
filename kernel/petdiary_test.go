package main

import (
	"encoding/json"
	"errors"
	"strings"
	"testing"
	"time"
)

// jsonInto reads an answer as its page would: through JSON.
func jsonInto(v any, out any) error {
	b, err := json.Marshal(v)
	if err != nil {
		return err
	}
	return json.Unmarshal(b, out)
}

// petCode is the HTTP code a refusal of the pet's carries (0: none).
func petCode(err error) int {
	var pe *petError
	if errors.As(err, &pe) {
		return pe.code
	}
	return 0
}

type diaryPage struct {
	Day, Text, Letter string
	Today             bool
}

// diaryOf reads the diary as its page gets it.
func diaryOf(t *testing.T, k *Kernel, before string) ([]diaryPage, map[string]any) {
	t.Helper()
	out, err := k.Pet.diaryView(before)
	if err != nil {
		t.Fatalf("the diary: %v", err)
	}
	var v struct {
		Pages []diaryPage `json:"pages"`
	}
	if err := jsonInto(out, &v); err != nil {
		t.Fatalf("the diary: %v in %s", err, asJSON(out))
	}
	return v.Pages, out
}

// A day is written from what was done on it, reads the same the day after,
// and a day on which nothing was has no page.
func TestPetDiaryWritesTheDay(t *testing.T) {
	k := newTestKernel(t)
	k.Pet.plain = true
	hatched(t, k, "fox", "Pip")
	pages, out := diaryOf(t, k, "")
	if len(pages) != 1 || !pages[0].Today || !strings.Contains(pages[0].Text, "came out of my egg") {
		t.Fatalf("the day it hatched: %s", asJSON(out))
	}
	petDo(t, k, petAsk{What: "feed", Food: "porridge"})
	for i := 0; i < 2; i++ {
		if _, err := k.Pet.gameDo(petGameIn{Game: "rps", Result: "lost"}); err != nil {
			t.Fatalf("a game: %v", err)
		}
	}
	if _, err := k.Pet.readWith(petReadIn{Path: "/b/willows.epub", Title: "The Wind in the Willows", Pages: 12, Minutes: 15, Percent: 20}); err != nil {
		t.Fatalf("reading: %v", err)
	}
	pages, out = diaryOf(t, k, "")
	today := pages[0].Text
	for _, want := range []string{"came out of my egg", "12 pages", "\u201CThe Wind in the Willows\u201D", "rock, paper, scissors", "twice"} {
		if !strings.Contains(today, want) {
			t.Errorf("today lacks %q: %s", want, today)
		}
	}
	if strings.Contains(today, "picture") {
		t.Errorf("nobody took a picture: %s", today)
	}
	if s := k.Pet.load(); s.Today == nil || s.Today.N["fed"] != 1 || s.Today.N["lost"] != 2 || s.Today.N["pages"] != 12 {
		t.Fatalf("the day's note: %s", asJSON(s.Today))
	}
	if raw, _ := k.KV.Get("pet", "diary"); string(raw) != "null" {
		t.Fatalf("a page was written before its day was over: %s", raw)
	}
	// --- the next day: yesterday is a page now, with yesterday's words
	first := k.Pet.now().Format(petDay)
	petAdd(k, 24*time.Hour)
	petSee(k)
	pages, out = diaryOf(t, k, "")
	if len(pages) != 2 || !pages[0].Today || pages[1].Today || pages[1].Day != first || pages[1].Text != today {
		t.Fatalf("the day after:\n%s\nwanted yesterday as %q", asJSON(out), today)
	}
	if !strings.Contains(pages[0].Text, "quiet day") && !strings.Contains(pages[0].Text, "Not much happened") {
		t.Errorf("a day with a look and nothing else: %q", pages[0].Text)
	}
	// --- three days without a look: no pages for them, and it says so on the day its owner is back
	petAdd(k, 4*24*time.Hour)
	petSee(k)
	pages, _ = diaryOf(t, k, "")
	if len(pages) != 3 {
		t.Fatalf("after four days away there are %d pages: %s", len(pages), asJSON(pages))
	}
	if strings.Contains(pages[1].Text, "away") {
		t.Errorf("a look a day after the last one is no day away: %q", pages[1].Text)
	}
	if !strings.Contains(pages[0].Text, "days") || !strings.Contains(pages[0].Text, "4") {
		t.Errorf("back after four days: %q", pages[0].Text)
	}
	// --- a glance from elsewhere in the OS writes nothing
	before, _ := k.KV.Get("pet", "state")
	k.Pet.glance(0)
	if after, _ := k.KV.Get("pet", "state"); string(after) != string(before) {
		t.Error("a glance changed the state")
	}
}

// No kind of sentence has the same wording two days running, and a day's
// wording is the same whenever it is asked for.
func TestPetDiaryNeverTwiceTheSame(t *testing.T) {
	last := map[string]int{}
	day, was := time.Date(2026, 3, 1, 12, 0, 0, 0, time.UTC), -1
	for i := 0; i < 60; i++ {
		d := day.AddDate(0, 0, i).Format(petDay)
		got := petDiaryPick(d, "read", 2, last)
		if got == was {
			t.Fatalf("day %d: the wording of the day before again", i)
		}
		if got < 0 || got > 1 {
			t.Fatalf("day %d: wording %d of 2", i, got)
		}
		was = got
	}
	if a, b := petDiaryPick("2026-03-01", "read", 3, nil), petDiaryPick("2026-03-01", "read", 3, nil); a != b {
		t.Fatalf("one day, two wordings: %d and %d", a, b)
	}
	if petDiaryPick("2026-03-01", "one", 1, last) != 0 || petDiaryPick("2026-03-01", "none", 0, last) != 0 {
		t.Fatal("one wording, or none, is the first")
	}
}

// Every kind of thing a day can hold has its sentence, and none of them
// names a thing that is not there.
func TestPetDiarySentences(t *testing.T) {
	k := newTestKernel(t)
	k.Pet.plain = true
	hatched(t, k, "owl", "Momo")
	s := k.Pet.load()
	when := time.Date(2026, 12, 27, 12, 0, 0, 0, time.UTC)
	say := func(n map[string]int, got ...string) string {
		return k.Pet.diaryText(s, &petDayNote{Day: "2026-12-27", N: n, Got: got}, when, nil)
	}
	for _, c := range []struct {
		name string
		text string
		want []string
	}{
		{"nothing", say(nil), nil},
		{"a look", say(map[string]int{"looks": 1}), []string{"."}},
		{"an age", say(nil, "age:child"), []string{"child"}},
		{"a shape", say(nil, "shape:bookish"), []string{"a reader"}},
		{"a cold, looked after", say(nil, "sick:cold", "cure"), []string{"cold", "looked after me"}},
		{"well again", say(nil, "well"), []string{"."}},
		{"a hat", say(nil, "thing:cap"), []string{"a cap"}},
		{"two things", say(nil, "thing:cap", "thing:tophat"), []string{"a cap", "a top hat"}},
		{"a thing nobody sells", say(nil, "thing:nothing-of-the-kind"), nil},
		{"a favourite", say(map[string]int{"fed": 1}, "loves:soup", "ate:soup"), []string{"soup"}},
		{"a meal", say(map[string]int{"fed": 1}, "ate:fish"), []string{"fish"}},
		{"a finished book", say(nil, "done:Emma"), []string{"\u201CEmma\u201D"}},
		{"pages without a name", say(map[string]int{"pages": 1}), []string{"1 page "}},
		{"minutes only", say(map[string]int{"minutes": 7}), []string{"7 minutes"}},
		{"a word", say(nil, "word:portmanteau"), []string{"\u201Cportmanteau\u201D"}},
		{"a quiz", say(map[string]int{"asked": 5, "right": 4}), []string{"4 of 5"}},
		{"a won game", say(map[string]int{"games": 1, "play:ttt": 1, "won:ttt": 1}), []string{"noughts and crosses", "ou "}},
		{"a draw", say(map[string]int{"games": 1, "play:ttt": 1, "drawn:ttt": 1}), []string{"draw"}},
		{"a best", say(map[string]int{"games": 1, "play:catch": 1}, "best:catch:7"), []string{"catch", "7 throws in a row"}},
		{"2048 keeps its name", say(map[string]int{"games": 1, "play:2048": 1}), []string{"2048"}},
		{"a game nobody knows", say(map[string]int{"games": 1, "play:tennis": 1}), nil},
		{"a bath", say(map[string]int{"washed": 1}), []string{"."}},
		{"snow", say(map[string]int{"looks": 1}, "sky:snow"), []string{"snow"}},
		{"tucked in", say(map[string]int{"looks": 1}, "bed:21:10"), []string{"21:10"}},
		{"away", say(nil, "away:3"), []string{"3 days"}},
		{"its birthday", say(nil, "feast:its"), []string{"irthday"}},
		{"the riddle", say(nil, "riddle"), []string{"riddle"}},
	} {
		if c.want == nil {
			if c.text != "" && c.name != "a thing nobody sells" && c.name != "a game nobody knows" {
				t.Errorf("%s: %q", c.name, c.text)
			}
			if strings.Contains(c.text, "nothing-of-the-kind") || strings.Contains(c.text, "tennis") || strings.Contains(c.text, "  ") {
				t.Errorf("%s: %q", c.name, c.text)
			}
			continue
		}
		for _, w := range c.want {
			if !strings.Contains(c.text, w) {
				t.Errorf("%s lacks %q: %q", c.name, w, c.text)
			}
		}
		if strings.Contains(c.text, "  ") || strings.Contains(c.text, " .") || !strings.HasSuffix(c.text, ".") && !strings.HasSuffix(c.text, "!") {
			t.Errorf("%s is not a sentence: %q", c.name, c.text)
		}
	}
	// a day with more than fits keeps what stands out
	full := say(map[string]int{"fed": 3, "washed": 1, "cuddled": 5, "pages": 30, "minutes": 40, "games": 2, "play:rps": 2, "lost:rps": 2, "photo": 1},
		"age:young", "thing:cap", "loves:soup", "done:Emma", "book:Emma", "word:vex", "sky:snow", "bed:21:10")
	if n := len([]rune(full)); n > 520 || strings.Contains(full, "washed") || strings.Contains(full, "stroked") {
		t.Errorf("a full day is %d letters long, or tells the small things too: %s", n, full)
	}
	if !strings.Contains(full, "young") || !strings.Contains(full, "Emma") {
		t.Errorf("a full day lost what stands out: %s", full)
	}
	// a 12-hour clock says the bedtime its way
	_ = k.Settings.Merge(map[string]any{"clock24h": false})
	if text := say(map[string]int{"looks": 1}, "bed:21:10"); !strings.Contains(text, "9:10 pm") {
		t.Errorf("tucked in by a 12-hour clock: %q", text)
	}
}

// A Sunday's page has a letter about its week; the owner's name stands in it
// only while the pet may use it.
func TestPetDiaryLetter(t *testing.T) {
	k := newTestKernel(t)
	k.Pet.plain = true
	_ = k.Settings.Merge(map[string]any{"owner": "Ana"})
	hatched(t, k, "cat", "Mia")
	letters := 0
	for day := 0; day < 15; day++ {
		petDo(t, k, petAsk{What: "feed", Food: "porridge"})
		if day == 9 { // from then on it may not use the name
			if _, err := k.Pet.knowsDo(petKnowsIn{Strike: "name"}); err != nil {
				t.Fatal(err)
			}
		}
		petAdd(k, 24*time.Hour)
		petSee(k)
	}
	pages, _ := diaryOf(t, k, "")
	for _, pg := range pages {
		when, _ := time.Parse(petDay, pg.Day)
		if pg.Letter == "" {
			if when.Weekday() == time.Sunday && !pg.Today {
				t.Errorf("%s was a Sunday without a letter", pg.Day)
			}
			continue
		}
		letters++
		lines := strings.Split(pg.Letter, "\n")
		if when.Weekday() != time.Sunday {
			t.Errorf("a letter on %s, a %s", pg.Day, when.Weekday())
		}
		if len(lines) < 4 || len(lines) > 7 || lines[len(lines)-1] != "Yours, Mia" {
			t.Errorf("the letter of %s: %q", pg.Day, pg.Letter)
		}
		if lines[0] != "Dear Ana," && lines[0] != "Dear you," {
			t.Errorf("the letter of %s begins %q", pg.Day, lines[0])
		}
		if !strings.Contains(pg.Letter, "of this week") || !strings.Contains(pg.Letter, "You fed me") || !strings.Contains(pg.Letter, "Next week I should like") {
			t.Errorf("the letter of %s: %q", pg.Day, pg.Letter)
		}
	}
	if letters != 2 {
		t.Fatalf("%d letters in fifteen days", letters)
	}
	var first, second string
	for i := len(pages) - 1; i >= 0; i-- {
		if pages[i].Letter != "" {
			if first == "" {
				first = pages[i].Letter
			} else {
				second = pages[i].Letter
			}
		}
	}
	if !strings.HasPrefix(first, "Dear Ana,") && !strings.HasPrefix(second, "Dear you,") {
		t.Errorf("the name before and after it was struck out:\n%s\n--\n%s", first, second)
	}
	if strings.Contains(second, "Ana") {
		t.Errorf("the name after it was struck out: %s", second)
	}
}

// A page can be torn out: it is gone, that day is not written again, and
// the rest stays as it was.
func TestPetDiaryTear(t *testing.T) {
	k := newTestKernel(t)
	k.Pet.plain = true
	hatched(t, k, "fox", "Pip")
	for day := 0; day < 3; day++ {
		petDo(t, k, petAsk{What: "feed", Food: "porridge"})
		petAdd(k, 24*time.Hour)
		petSee(k)
	}
	pages, _ := diaryOf(t, k, "")
	if len(pages) != 4 {
		t.Fatalf("four days: %s", asJSON(pages))
	}
	old, today := pages[2].Day, pages[0].Day
	if _, err := k.Pet.diaryTear("2020-01-01"); petCode(err) != 404 {
		t.Fatalf("a page that isn't there: %v", err)
	}
	if _, err := k.Pet.diaryTear("yesterday"); petCode(err) != 400 {
		t.Fatalf("a day that is none: %v", err)
	}
	if _, err := k.Pet.diaryTear(old); err != nil {
		t.Fatal(err)
	}
	if _, err := k.Pet.diaryTear(today); err != nil {
		t.Fatal(err)
	}
	petDo(t, k, petAsk{What: "feed", Food: "porridge"}) // (more of a torn day is not noted)
	pages, _ = diaryOf(t, k, "")
	if len(pages) != 2 || pages[0].Today || pages[0].Day == today || pages[1].Day == old {
		t.Fatalf("after two pages were torn out: %s", asJSON(pages))
	}
	if s := k.Pet.load(); s.Today != nil {
		t.Fatalf("a torn day is noted again: %s", asJSON(s.Today))
	}
	petAdd(k, 24*time.Hour)
	petSee(k)
	if pages, _ = diaryOf(t, k, ""); len(pages) != 3 || pages[1].Day == today {
		t.Fatalf("the day after a torn one: %s", asJSON(pages))
	}
	// the page is the owner's to tear: not a child's
	h := k.Routes()
	_ = k.Settings.Merge(map[string]any{"kids": map[string]any{"on": true, "apps": []any{"pet"}}})
	if c, _ := call(t, h, "POST", "/api/pet/diary", map[string]any{"tear": pages[1].Day}); c != 403 {
		t.Errorf("a child tore a page out: %d", c)
	}
	if c, out := call(t, h, "GET", "/api/pet/diary", nil); c != 200 || len(out["pages"].([]any)) != 3 {
		t.Errorf("a child reads the diary: %d %v", c, out)
	}
	_ = k.Settings.Merge(map[string]any{"kids": map[string]any{"on": false}})
	// goodbye takes the diary along
	petDo(t, k, petAsk{What: "goodbye", Sure: true})
	if keys, _ := k.KV.Keys("pet"); len(keys) != 0 {
		t.Fatalf("it left %v behind", keys)
	}
}

// More pages than one answer holds come thirty at a time, "On this day"
// finds the page of a week ago, and the diary keeps no more than its most.
func TestPetDiaryLong(t *testing.T) {
	k := newTestKernel(t)
	k.Pet.plain = true
	hatched(t, k, "fox", "Pip")
	s := k.Pet.load()
	now := k.Pet.now()
	d := &petDiary{}
	for i := petDiaryMost + 20; i >= 1; i-- {
		d.Pages = append(d.Pages, petPage{Day: now.AddDate(0, 0, -i).Format(petDay), Text: "Day " + now.AddDate(0, 0, -i).Format(petDay) + "."})
	}
	d.Pages = append(d.Pages, petPage{Day: "not a day", Text: "x"}, petPage{Day: now.AddDate(0, 0, -3).Format(petDay), Text: "  "})
	if err := k.Pet.diarySave(d); err != nil {
		t.Fatal(err)
	}
	if got := k.Pet.diary(); len(got.Pages) > petDiaryMost || len(got.Pages) < petDiaryMost-2 { // (two of them are no pages)
		t.Fatalf("%d pages kept, of %d at the most", len(got.Pages), petDiaryMost)
	}
	_ = s
	pages, out := diaryOf(t, k, "")
	if len(pages) != petDiaryPage || out["more"] != true {
		t.Fatalf("the first answer: %d pages, more %v", len(pages), out["more"])
	}
	seen, last := map[string]bool{}, ""
	for n := 0; n < 40; n++ {
		for _, pg := range pages {
			if seen[pg.Day] || last != "" && pg.Day >= last {
				t.Fatalf("%s twice, or out of order after %s", pg.Day, last)
			}
			seen[pg.Day], last = true, pg.Day
		}
		if out["more"] != true {
			break
		}
		pages, out = diaryOf(t, k, last)
	}
	if len(seen) < petDiaryMost-2 {
		t.Fatalf("page by page %d days were seen", len(seen))
	}
	var on []struct{ Ago, Day, Text string }
	_, out = diaryOf(t, k, "")
	if err := jsonInto(out["onThisDay"], &on); err != nil || len(on) < 1 || on[0].Ago != "A week ago" || on[0].Day != now.AddDate(0, 0, -7).Format(petDay) {
		t.Fatalf("on this day: %s", asJSON(out["onThisDay"]))
	}
	year := false
	for _, o := range on {
		if o.Ago == "A year ago" && o.Day == now.AddDate(-1, 0, 0).Format(petDay) {
			year = true
		}
	}
	if !year {
		t.Errorf("a year ago is not among %s", asJSON(on))
	}
}
