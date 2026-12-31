package main

import (
	"strconv"
	"strings"
	"testing"
)

type knowsPage struct {
	Facts  []petFact `json:"facts"`
	Struck []struct {
		ID, Name string
	} `json:"struck"`
	Told []toldThing `json:"told"`
	Room int         `json:"room"`
}

func knowsOf(t *testing.T, k *Kernel) knowsPage {
	t.Helper()
	out, err := k.Pet.knowsView()
	if err != nil {
		t.Fatalf("what it knows: %v", err)
	}
	var v knowsPage
	if err := jsonInto(out, &v); err != nil {
		t.Fatal(err)
	}
	return v
}

func (v knowsPage) fact(id string) string {
	for _, f := range v.Facts {
		if f.ID == id {
			return f.Text
		}
	}
	return ""
}

func (v knowsPage) gone(id string) bool {
	for _, s := range v.Struck {
		if s.ID == id {
			return true
		}
	}
	return false
}

// Everything it knows about its owner is a sentence on one page with where
// it has it from; struck out, it is gone and no longer used; known again, it
// is back.
func TestPetKnows(t *testing.T) {
	k := newTestKernel(t)
	k.Pet.plain = true
	if _, err := k.Pet.knowsView(); petCode(err) != 409 {
		t.Fatalf("without a pet: %v", err)
	}
	hatched(t, k, "fox", "Pip")
	if v := knowsOf(t, k); len(v.Facts) != 0 || len(v.Told) != 0 || len(v.Struck) != 0 || v.Room != petToldMost {
		t.Fatalf("a pet that knows nothing yet: %+v", v)
	}
	// --- from Settings: a name, the quiet hours, the weather
	_ = k.Settings.Merge(map[string]any{"owner": "Ana", "notify": map[string]any{"quiet": true, "quietFrom": "22:30", "quietTo": "06:15"}})
	_ = k.Pet.pin("snow", true, false)
	petDo(t, k, petAsk{What: "yours", Day: "03-14"})
	v := knowsOf(t, k)
	for id, want := range map[string]string{"name": "Your name is Ana.", "birthday": "Your birthday is on 14 March.", "bedtime": "22:30", "sky": "The sky over my garden"} {
		if !strings.Contains(v.fact(id), want) {
			t.Errorf("%s: %q, wanted %q in it", id, v.fact(id), want)
		}
	}
	for _, f := range v.Facts {
		if f.From == "" || !strings.HasSuffix(f.Text, ".") {
			t.Errorf("a line without its source, or no sentence: %+v", f)
		}
	}
	if from, to := k.Pet.bedtime(k.Pet.now()); from != 22*60+30 || to != 6*60+15 {
		t.Fatalf("its night with quiet hours: %d to %d", from, to)
	}
	if sky := k.Pet.sky(k.Pet.now()); sky.Kind != "snow" {
		t.Fatalf("the pinned sky: %+v", sky)
	}
	// --- struck out: gone from the page, and no longer used
	for _, id := range []string{"name", "bedtime", "sky", "birthday"} {
		if _, err := k.Pet.knowsDo(petKnowsIn{Strike: id}); err != nil {
			t.Fatalf("strike %s: %v", id, err)
		}
	}
	v = knowsOf(t, k)
	for _, id := range []string{"name", "bedtime", "sky", "birthday"} {
		if v.fact(id) != "" {
			t.Errorf("%s is still on the page: %q", id, v.fact(id))
		}
	}
	if !v.gone("name") || !v.gone("bedtime") || !v.gone("sky") || v.gone("birthday") || len(v.Struck) != 3 {
		t.Errorf("what is struck out: %+v", v.Struck)
	}
	s := k.Pet.load()
	if s.Yours != "" {
		t.Errorf("a birthday struck out is still kept: %q", s.Yours)
	}
	if from, to := k.Pet.bedtime(k.Pet.now()); from != petNightAt*60 || to != petDayAt*60 {
		t.Errorf("its night with the quiet hours struck out: %d to %d", from, to)
	}
	if sky := k.Pet.sky(k.Pet.now()); sky.Kind != "" {
		t.Errorf("the sky struck out: %+v", sky)
	}
	if k.Pet.ownerFor() != "" {
		t.Errorf("the name struck out is still used: %q", k.Pet.ownerFor())
	}
	if _, err := k.Pet.knowsDo(petKnowsIn{Strike: "birthday"}); petCode(err) != 404 {
		t.Errorf("a birthday struck out twice: %v", err)
	}
	if _, err := k.Pet.knowsDo(petKnowsIn{Strike: "shoe size"}); petCode(err) != 400 {
		t.Errorf("something it never knew: %v", err)
	}
	// --- and known again
	for _, id := range []string{"name", "bedtime", "sky"} {
		if _, err := k.Pet.knowsDo(petKnowsIn{Back: id}); err != nil {
			t.Fatalf("know %s again: %v", id, err)
		}
	}
	v = knowsOf(t, k)
	if len(v.Struck) != 0 || v.fact("name") == "" || v.fact("bedtime") == "" || v.fact("sky") == "" {
		t.Fatalf("known again: %+v", v)
	}
	k.Pet.load()
	if k.Pet.ownerFor() != "Ana" {
		t.Errorf("the name known again: %q", k.Pet.ownerFor())
	}
	// --- a 12-hour clock
	_ = k.Settings.Merge(map[string]any{"clock24h": false})
	if v = knowsOf(t, k); !strings.Contains(v.fact("bedtime"), "10:30 pm") {
		t.Errorf("the quiet hours by a 12-hour clock: %q", v.fact("bedtime"))
	}
	// --- a suggestion refused ("Not this kind again") is a line too, and struck out it is allowed again
	_ = k.Settings.Merge(map[string]any{"pet": map[string]any{"suggestKinds": map[string]any{"backup": false}}})
	if v = knowsOf(t, k); !strings.Contains(v.fact("tip:backup"), "backups") {
		t.Fatalf("a refused kind of suggestion: %+v", v.Facts)
	}
	if _, err := k.Pet.knowsDo(petKnowsIn{Strike: "tip:backup"}); err != nil {
		t.Fatal(err)
	}
	if v = knowsOf(t, k); v.fact("tip:backup") != "" || !k.Settings.Bool("pet.suggestKinds.backup", false) {
		t.Errorf("the refusal struck out: %+v", v.Facts)
	}
}

// What it notices by counting: when its owner reads and looks in, the book in
// hand, the words looked up, the game played most. Struck out, what was
// counted is thrown away and not counted again.
func TestPetKnowsNotices(t *testing.T) {
	k := newTestKernel(t)
	k.Pet.plain = true
	hatched(t, k, "fox", "Pip")
	petAt(k, "20:00")
	petDo(t, k, petAsk{What: "wake"})
	for i := 0; i < 5; i++ {
		if _, err := k.Pet.readWith(petReadIn{Path: "/b/emma.epub", Title: "Emma", Pages: 10, Minutes: 15, Percent: float64(10 + i)}); err != nil {
			t.Fatal(err)
		}
	}
	for i := 0; i < petNoticeGame; i++ {
		if _, err := k.Pet.gameDo(petGameIn{Game: "rps", Result: "won"}); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := k.Pet.wordsDo(petWordsIn{Add: &petKeptWord{W: "vex", G: "to annoy", From: "Emma"}}); err != nil {
		t.Fatal(err)
	}
	v := knowsOf(t, k)
	for id, want := range map[string]string{"reads": "in the evening", "book": "\u201CEmma\u201D", "words": "1 word ", "game": "rock, paper, scissors"} {
		if !strings.Contains(v.fact(id), want) {
			t.Errorf("%s: %q, wanted %q in it", id, v.fact(id), want)
		}
	}
	if v.fact("looks") != "" {
		t.Errorf("a few looks are no habit yet: %q", v.fact("looks"))
	}
	// twelve mornings of looking in
	for i := 0; i < petNoticeLook+2; i++ {
		petAt(k, "08:30")
		petSee(k)
	}
	if v = knowsOf(t, k); !strings.Contains(v.fact("looks"), "in the morning") {
		t.Errorf("looks: %q", v.fact("looks"))
	}
	for _, id := range []string{"reads", "looks", "book", "words", "game"} {
		if _, err := k.Pet.knowsDo(petKnowsIn{Strike: id}); err != nil {
			t.Fatalf("strike %s: %v", id, err)
		}
	}
	s := k.Pet.load()
	if len(s.ReadsAt) != 0 || len(s.LooksAt) != 0 || s.Read.Book != nil || len(s.Read.Words) != 0 {
		t.Fatalf("what was struck out is still kept: %s", asJSON(s))
	}
	// more of the same is not counted again
	petAt(k, "20:00")
	for i := 0; i < 5; i++ {
		_, _ = k.Pet.readWith(petReadIn{Path: "/b/emma.epub", Title: "Emma", Pages: 10, Minutes: 15, Percent: 30})
	}
	_, _ = k.Pet.wordsDo(petWordsIn{Add: &petKeptWord{W: "vex", G: "to annoy", From: "Emma"}})
	for i := 0; i < petNoticeLook+2; i++ {
		petAt(k, "08:30")
		petSee(k)
	}
	s = k.Pet.load()
	if len(s.ReadsAt) != 0 || len(s.LooksAt) != 0 || s.Read.Book != nil || len(s.Read.Words) != 0 {
		t.Fatalf("it noticed again what it may not know: reads %v looks %v book %v words %v", s.ReadsAt, s.LooksAt, s.Read.Book, s.Read.Words)
	}
	if s.Read.Pages != 100 {
		t.Errorf("reading along goes on all the same: %d pages", s.Read.Pages)
	}
	if v = knowsOf(t, k); len(v.Facts) != 0 || len(v.Struck) != 5 {
		t.Fatalf("after five strokes: %+v", v)
	}
	// the diary names no book that may not be known
	if pages, _ := diaryOf(t, k, ""); len(pages) == 0 || strings.Contains(pages[0].Text, "Emma") {
		t.Errorf("the diary of a day whose book was struck out: %+v", pages)
	}
}

// What its owner tells it is kept word for word, found again by a word of a
// question, and struck out for good.
func TestPetKnowsTold(t *testing.T) {
	k := newTestKernel(t)
	hatched(t, k, "fox", "Pip")
	for _, bad := range []string{"", "   ", "\n\t"} {
		if _, err := k.Pet.knowsDo(petKnowsIn{Tell: bad}); petCode(err) != 400 {
			t.Errorf("nothing told (%q): %v", bad, err)
		}
	}
	if _, err := k.Pet.knowsDo(petKnowsIn{Tell: "  My sister is\ncalled   Ana. "}); err != nil {
		t.Fatal(err)
	}
	if _, err := k.Pet.knowsDo(petKnowsIn{Tell: "my sister is called ana."}); petCode(err) != 409 {
		t.Errorf("the same thing twice: %v", err)
	}
	long := strings.Repeat("word ", 60)
	if _, err := k.Pet.knowsDo(petKnowsIn{Tell: long}); err != nil {
		t.Fatal(err)
	}
	v := knowsOf(t, k)
	if len(v.Told) != 2 || v.Told[1].Text != "My sister is called Ana." || len([]rune(v.Told[0].Text)) > petToldLong || v.Room != petToldMost-2 {
		t.Fatalf("what it was told: %+v", v)
	}
	for q, want := range map[string]int{"who is Ana?": 1, "what do you know about my sister": 1, "ANA": 1, "who is Bob": 0, "what is the": 0, "": 0} {
		if got := k.Pet.knowsAbout(q); len(got) != want || want == 1 && got[0] != "My sister is called Ana." {
			t.Errorf("%q finds %v", q, got)
		}
	}
	// a word that says something only in a question about its asker
	if _, err := k.Pet.knowsDo(petKnowsIn{Tell: "I like tea more than coffee"}); err != nil {
		t.Fatal(err)
	}
	for q, want := range map[string]int{"what is the weather like": 0, "what do I like": 1, "do I like tea": 1, "tea": 1, "more than anything": 0, "why not": 0} {
		if got := k.Pet.knowsAbout(q); len(got) != want || want == 1 && got[0] != "I like tea more than coffee" {
			t.Errorf("%q finds %v", q, got)
		}
	}
	if _, err := k.Pet.knowsDo(petKnowsIn{Strike: "told:" + strconv.Itoa(v.Told[1].ID)}); err != nil {
		t.Fatal(err)
	}
	if _, err := k.Pet.knowsDo(petKnowsIn{Strike: "told:" + strconv.Itoa(v.Told[1].ID)}); petCode(err) != 404 {
		t.Errorf("struck out twice: %v", err)
	}
	if got := k.Pet.knowsAbout("who is Ana?"); len(got) != 0 {
		t.Errorf("after it was struck out: %v", got)
	}
	// no more than it can keep, and an id is never used twice
	for i := 0; len(knowsOf(t, k).Told) < petToldMost; i++ {
		if _, err := k.Pet.knowsDo(petKnowsIn{Tell: "Thing number " + strconv.Itoa(i) + "."}); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := k.Pet.knowsDo(petKnowsIn{Tell: "One too many."}); petCode(err) != 409 {
		t.Errorf("more than it can keep: %v", err)
	}
	ids := map[int]bool{}
	for _, told := range knowsOf(t, k).Told {
		if ids[told.ID] || told.ID == v.Told[1].ID {
			t.Fatalf("id %d twice, or the struck one's again", told.ID)
		}
		ids[told.ID] = true
	}
	// the page is the owner's: a child's Kindle shows none of it
	h := k.Routes()
	_ = k.Settings.Merge(map[string]any{"kids": map[string]any{"on": true, "apps": []any{"pet"}}})
	for _, c := range [][2]string{{"GET", "/api/pet/knows"}, {"GET", "/api/pet/knows?q=ana"}, {"POST", "/api/pet/knows"}} {
		if code, _ := call(t, h, c[0], c[1], map[string]any{"tell": "x"}); code != 403 {
			t.Errorf("%s %s in the Kids profile: %d", c[0], c[1], code)
		}
	}
	_ = k.Settings.Merge(map[string]any{"kids": map[string]any{"on": false}})
	if code, out := call(t, h, "GET", "/api/pet/knows?q=which+number", nil); code != 200 || len(out["matches"].([]any)) != petToldMost-2 || out["told"] != float64(petToldMost) {
		t.Errorf("the owner asks: %d %v", code, out)
	}
	// a backup is a pet with what it knows: goodbye takes it all along
	petDo(t, k, petAsk{What: "goodbye", Sure: true})
	if keys, _ := k.KV.Keys("pet"); len(keys) != 0 {
		t.Fatalf("it left %v behind", keys)
	}

}
