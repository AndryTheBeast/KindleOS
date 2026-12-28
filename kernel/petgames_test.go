package main

import (
	"encoding/json"
	"errors"
	"strings"
	"testing"
	"time"
)

// toJSON is v as a page gets it: through JSON, into maps.
func toJSON(t *testing.T, v any) map[string]any {
	t.Helper()
	b, err := json.Marshal(v)
	if err != nil {
		t.Fatal(err)
	}
	out := map[string]any{}
	if err := json.Unmarshal(b, &out); err != nil {
		t.Fatal(err)
	}
	return out
}

// Games with the pet: what can be played and when, the scores and the bests,
// the leaves (one a game, three a day), the riddle of the day, hide and seek
// in the apps with its empty room, and the Store's games beside its owner.
func TestPetGames(t *testing.T) {
	k := newTestKernel(t)
	type M = map[string]any
	_ = k.Settings.Merge(M{"appLock": M{"apps": []any{}}})
	code := func(err error) int {
		var pe *petError
		if errors.As(err, &pe) {
			return pe.code
		}
		if err != nil {
			return 500
		}
		return 200
	}
	// nobody yet, and an egg
	if _, err := k.Pet.gamesView(); code(err) != 409 {
		t.Fatalf("the games with nobody there: %v", err)
	}
	if _, err := k.Pet.gameDo(petGameIn{Game: "rps", Result: "won"}); code(err) != 409 {
		t.Fatalf("a game with nobody there: %v", err)
	}
	petDo(t, k, petAsk{What: "choose", Kind: "fox", Name: "Pip"})
	if v, err := k.Pet.gamesView(); err != nil || v["can"] != "Pip is still in its egg." {
		t.Fatalf("the games of an egg: %v %v", v["can"], err)
	}
	if _, err := k.Pet.gameDo(petGameIn{Game: "rps", Result: "won"}); code(err) != 409 || !strings.Contains(err.Error(), "egg") {
		t.Fatalf("a game with an egg: %v", err)
	}
	petDo(t, k, petAsk{What: "goodbye", Sure: true})
	hatched(t, k, "fox", "Pip")
	petAt(k, "10:00")
	well := func() {
		petSet(t, k, func(s *petState) {
			s.Food, s.Rest, s.Clean, s.Fun, s.Close = 80, 80, 80, 40, 40
			s.Bed, s.Tucked, s.Nap, s.Bath, s.BathAt, s.Sick, s.SickAt, s.Well = 0, false, false, 0, 0, "", 0, 0
			s.Seen, s.Touched = k.Pet.now().UnixMilli(), k.Pet.now().UnixMilli()
		})
	}
	well()
	state := func() petState {
		var out petState
		petSet(t, k, func(s *petState) { out = *s })
		return out
	}
	day := func() string { return k.Pet.now().Format(petDay) }

	// what the page is told
	v, err := k.Pet.gamesView()
	if err != nil {
		t.Fatal(err)
	}
	var ids []string
	raw := toJSON(t, v)
	for _, g := range raw["games"].([]any) {
		ids = append(ids, g.(M)["id"].(string))
	}
	if got := strings.Join(ids, ","); got != "rps,ttt,pairs,catch,word,hide,fetch,riddle" {
		t.Fatalf("the games: %s", got)
	}
	if raw["can"] != "" || raw["lively"] != "" || raw["level"] != 0.0 || raw["age"] != "baby" || raw["name"] != "Pip" || raw["store"] != nil || raw["hiding"] != nil {
		t.Fatalf("a baby that can play: %v", raw)
	}
	if lv := raw["leaves"].(M); lv["today"] != 0.0 || lv["most"] != 3.0 || lv["each"] != 1.0 {
		t.Fatalf("the leaves of games: %v", lv)
	}
	rd := raw["riddle"].(M)
	if !strings.HasSuffix(rd["text"].(string), "?") || len(rd["options"].([]any)) != 3 || rd["picked"] != -1.0 || rd["right"] != nil {
		t.Fatalf("the riddle before it is answered (the right one is not told): %v", rd)
	}
	for age, want := range map[string]int{"egg": 0, "baby": 0, "child": 1, "young": 2, "grown": 3, "wise": 4} {
		if petLevel(age) != want {
			t.Errorf("a %s plays at %d, not %d", age, petLevel(age), want)
		}
	}

	// a game won: what it says, the score, what it does to the pet, a leaf
	before := state()
	out, err := k.Pet.gameDo(petGameIn{Game: "rps", Result: "won"})
	if err != nil {
		t.Fatal(err)
	}
	say, _ := out["say"].(string)
	known := false
	for _, l := range petWonSay {
		known = known || say == strings.Replace(l, "%s", "Pip", 1)
	}
	after := state()
	if !known || out["leaves"] != 1 || out["best"] != false || after.Games["rps"].Played != 1 || after.Games["rps"].Won != 1 ||
		!near(after.Fun, before.Fun+10) || !near(after.Rest, before.Rest-1) || !near(after.Close, before.Close+3) || after.Paid[day()]["games"] != 1 || after.Leaves != before.Leaves+1 {
		t.Fatalf("a game won: %q %v; fun %v→%v rest %v→%v; %+v", say, out, before.Fun, after.Fun, before.Rest, after.Rest, after.Games["rps"])
	}
	// lost, drawn, and one with nobody to beat; never a word of blame
	for res, list := range map[string][]string{"lost": petLostSay, "draw": petDrawSay, "": petAloneSay} {
		out, err := k.Pet.gameDo(petGameIn{Game: "ttt", Result: res})
		if err != nil {
			t.Fatal(err)
		}
		ok := false
		for _, l := range list {
			ok = ok || out["say"] == strings.Replace(l, "%s", "Pip", 1)
		}
		if !ok {
			t.Errorf("a game %q: it says %q", res, out["say"])
		}
	}
	for _, list := range [][]string{petWonSay, petLostSay, petDrawSay, petAloneSay} {
		for _, l := range list {
			for _, w := range []string{"lose", "loser", "beat you", "too easy", "bad", "wrong", "ha", "silly", "stupid", "again?!"} {
				if strings.Contains(" "+strings.ToLower(l)+" ", " "+w+" ") {
					t.Errorf("it says %q, with %q in it", l, w)
				}
			}
		}
	}
	// three leaves a day: the fourth game of the day brought the third, the fifth none
	if s := state(); s.Games["ttt"].Played != 3 || s.Games["ttt"].Lost != 1 || s.Games["ttt"].Drawn != 1 || s.Games["ttt"].Won != 0 || s.Paid[day()]["games"] != 3 {
		t.Fatalf("after four games: %+v, paid %v", s.Games["ttt"], s.Paid[day()])
	}
	if out, _ := k.Pet.gameDo(petGameIn{Game: "rps", Result: "lost"}); out["leaves"] != 0 {
		t.Errorf("a fifth game of the day brought %v leaves", out["leaves"])
	}
	// what is no game, no result, no score
	for _, in := range []petGameIn{{Game: "poker", Result: "won"}, {Game: "rps", Result: "cheated"}, {Game: "pairs", Result: "won", Score: 9}, {Game: "catch", Score: -1}, {Game: "catch", Score: 41}} {
		if _, err := k.Pet.gameDo(in); code(err) != 400 {
			t.Errorf("%+v: %v", in, err)
		}
	}
	// a best: said the first time, and when it is beaten; not when it isn't
	bests := []struct {
		score int
		tail  string
		best  bool
	}{{5, " 5 throws in a row.", true}, {3, "", false}, {5, "", false}, {9, " A new best: 9 throws in a row.", true}, {1, "", false}}
	for _, b := range bests {
		out, err := k.Pet.gameDo(petGameIn{Game: "catch", Score: b.score})
		if err != nil {
			t.Fatal(err)
		}
		if out["best"] != b.best || (b.tail != "" && !strings.HasSuffix(out["say"].(string), b.tail)) || (b.tail == "" && strings.Contains(out["say"].(string), "throw")) {
			t.Errorf("catch with %d: %v", b.score, out)
		}
	}
	if out, _ := k.Pet.gameDo(petGameIn{Game: "catch", Score: 1}); out["bestWord"] != "9 throws in a row" {
		t.Errorf("its best in words: %v", out["bestWord"])
	}
	if petCount(1, "throw", "throws") != "1 throw" {
		t.Error("one throw is not “1 throws”")
	}
	// tired: it runs no more, and plays a quiet game; asleep, in the tub, ill: none
	petSet(t, k, func(s *petState) { s.Rest = 10 })
	if _, err := k.Pet.gameDo(petGameIn{Game: "catch", Score: 2}); code(err) != 409 || err.Error() != "Pip is too tired to run. A quiet game?" {
		t.Errorf("catch with a tired pet: %v", err)
	}
	if _, err := k.Pet.gameDo(petGameIn{Game: "hide", Start: true, Apps: []string{"notes", "clock", "weather"}}); code(err) != 409 {
		t.Errorf("hide and seek with a tired pet: %v", err)
	}
	if _, err := k.Pet.gameDo(petGameIn{Game: "pairs", Result: "draw", Score: 4}); err != nil {
		t.Errorf("a quiet game with a tired pet: %v", err)
	}
	if v, _ := k.Pet.gamesView(); v["lively"] != "Pip is too tired to run. A quiet game?" || v["can"] != "" {
		t.Errorf("the page with a tired pet: %v / %v", v["can"], v["lively"])
	}
	for why, shape := range map[string]func(s *petState){
		"Pip is asleep.":     func(s *petState) { s.Bed = k.Pet.now().UnixMilli() },
		"Pip is in the tub.": func(s *petState) { s.Bath, s.BathAt = 1, k.Pet.now().UnixMilli() },
		"Pip doesn’t feel like playing.": func(s *petState) {
			s.Sick, s.SickAt, s.Well = "cold", k.Pet.now().UnixMilli(), k.Pet.now().Add(24*time.Hour).UnixMilli()
		},
	} {
		well()
		petSet(t, k, shape)
		if _, err := k.Pet.gameDo(petGameIn{Game: "rps", Result: "won"}); code(err) != 409 || err.Error() != why {
			t.Errorf("a game when %q: %v", why, err)
		}
		if v, _ := k.Pet.gamesView(); v["can"] != why {
			t.Errorf("the page when %q: %v", why, v["can"])
		}
	}
	well()

	// --- the riddle of the day
	seen := map[int]bool{}
	for i := 0; i < len(petRiddles); i++ {
		n, text, options, right := riddleOf(time.Date(2027, 1, 1+i, 12, 0, 0, 0, time.Local))
		seen[n] = true
		if text != petRiddles[n][0] || len(options) != 3 || options[right] != petRiddles[n][1] {
			t.Fatalf("riddle %d: %q %v, right is %d", n, text, options, right)
		}
		for _, wrong := range petRiddles[n][2:] {
			if !petHas(options, wrong) {
				t.Fatalf("riddle %d has lost an answer: %v", n, options)
			}
		}
	}
	if len(seen) != len(petRiddles) {
		t.Errorf("in %d days only %d of the riddles come", len(petRiddles), len(seen))
	}
	at := map[int]int{}
	for i := 0; i < 60; i++ {
		_, _, _, right := riddleOf(time.Date(2027, 1, 1+i, 12, 0, 0, 0, time.Local))
		at[right]++
	}
	if at[0] < 10 || at[1] < 10 || at[2] < 10 {
		t.Errorf("the right answer stands at the same place too often: %v", at)
	}
	texts := map[string]bool{}
	for i, r := range petRiddles {
		if !strings.HasSuffix(r[0], "?") || r[1] == "" || r[2] == "" || r[3] == "" || r[1] == r[2] || r[1] == r[3] || r[2] == r[3] || texts[r[0]] {
			t.Errorf("riddle %d is not whole: %v", i, r)
		}
		texts[r[0]] = true
		for _, a := range r[1:] {
			if len([]rune(a)) > 18 {
				t.Errorf("riddle %d: the answer %q is too long for its button", i, a)
			}
		}
	}
	_, _, options, right := riddleOf(k.Pet.now())
	wrong := (right + 1) % 3
	bad := 3
	if _, err := k.Pet.gameDo(petGameIn{Game: "riddle"}); code(err) != 400 {
		t.Errorf("a riddle with no answer: %v", err)
	}
	if _, err := k.Pet.gameDo(petGameIn{Game: "riddle", Pick: &bad}); code(err) != 400 {
		t.Errorf("a fourth answer: %v", err)
	}
	out, err = k.Pet.gameDo(petGameIn{Game: "riddle", Pick: &wrong})
	lower := strings.ToLower(options[right][:1]) + options[right][1:]
	if err != nil || out["say"] != "It was “"+lower+"”. A good guess, says Pip." || out["right"] != right || out["picked"] != wrong {
		t.Fatalf("a wrong answer: %v %v", out, err)
	}
	if _, err := k.Pet.gameDo(petGameIn{Game: "riddle", Pick: &right}); code(err) != 409 {
		t.Errorf("the riddle answered twice: %v", err)
	}
	if rd := toJSON(t, mustGames(t, k))["riddle"].(M); rd["picked"] != float64(wrong) || rd["right"] != float64(right) {
		t.Errorf("the riddle afterwards: %v", rd)
	}
	petAt(k, "10:00") // the next day
	well()
	_, _, _, right = riddleOf(k.Pet.now())
	if rd := toJSON(t, mustGames(t, k))["riddle"].(M); rd["picked"] != -1.0 || rd["right"] != nil {
		t.Errorf("the next day's riddle: %v", rd)
	}
	if out, err = k.Pet.gameDo(petGameIn{Game: "riddle", Pick: &right}); err != nil || out["say"] != "Right! Pip knew you would know." {
		t.Fatalf("the right answer: %v %v", out, err)
	}
	if s := state(); s.Games["riddle"].Played != 2 || s.Games["riddle"].Won != 1 || s.Games["riddle"].Lost != 1 {
		t.Errorf("the riddles' score: %+v", s.Games["riddle"])
	}

	// --- hide and seek
	for id, clue := range petHideClues {
		name := petHideName(k, id)
		if name == id || !strings.HasPrefix(clue, "I am ") || !strings.HasSuffix(clue, ".") {
			t.Errorf("the hiding place %q: name %q, clue %q", id, name, clue)
		}
		// (a clue that names its app is none)
		for _, w := range strings.Fields(strings.ToLower(strings.TrimPrefix(name, "the "))) {
			if len(w) > 3 && strings.Contains(strings.ToLower(clue), w) {
				t.Errorf("the clue for %q gives it away: %q", id, clue)
			}
		}
	}
	apps := []string{"notes", "clock", "weather", "notes", "settings", "bogus", "pet"}
	if _, err := k.Pet.gameDo(petGameIn{Game: "hide", Start: true, Apps: []string{"notes", "clock", "settings", "pet"}}); code(err) != 409 || err.Error() != "There are too few apps to hide in." {
		t.Errorf("two places to hide in: %v", err)
	}
	_ = k.Secrets.Set(appLockPinSecret, "salt$hash")
	_ = k.Settings.Merge(M{"appLock": M{"apps": []any{"notes"}}})
	if _, err := k.Pet.gameDo(petGameIn{Game: "hide", Start: true, Apps: apps}); code(err) != 409 {
		t.Errorf("a locked app is no hiding place: %v", err)
	}
	_ = k.Settings.Merge(M{"appLock": M{"apps": []any{}}})
	if _, err := k.Pet.gameDo(petGameIn{Game: "hide", Look: "notes"}); code(err) != 409 || err.Error() != "Pip is not hiding." {
		t.Errorf("a look with nobody hiding: %v", err)
	}
	room := k.Pet.view(984, 804)
	out, err = k.Pet.gameDo(petGameIn{Game: "hide", Start: true, Apps: apps})
	if err != nil {
		t.Fatal(err)
	}
	where := state().Hide.App
	if !petHas([]string{"notes", "clock", "weather"}, where) || out["clue"] != petHideClues[where] || out["looks"] != 0 || out["most"] != petHideLooks || out["app"] != nil {
		t.Fatalf("it hides in %q: %v", where, out)
	}
	// its room stands empty, and says so; nothing can be done for somebody who isn't there
	empty := k.Pet.view(984, 804)
	if !empty.Pet.Hiding || empty.Pet.Line != "“"+petHideClues[where]+"”" || len(empty.Picture) >= len(room.Picture) || empty.Pet.Wish != "" {
		t.Fatalf("its room while it hides: %q, the picture %d long (with it: %d)", empty.Pet.Line, len(empty.Picture), len(room.Picture))
	}
	if g := k.Pet.glance(0); g == nil || !g.Hiding {
		t.Errorf("the glance while it hides: %+v", g)
	}
	if _, err := k.Pet.do(petAsk{What: "feed", Food: "apple"}); code(err) != 409 || err.Error() != "Pip is hiding. Find it first, or call it out." {
		t.Errorf("a meal for somebody who hides: %v", err)
	}
	if v := toJSON(t, mustGames(t, k)); v["hiding"].(M)["clue"] != petHideClues[where] || v["hiding"].(M)["looks"] != 0.0 {
		t.Errorf("the page while it hides: %v", v["hiding"])
	}
	// looks: a wrong one counts once, its own app and no app not at all
	var others []string
	for _, a := range []string{"notes", "clock", "weather", "todo", "calendar", "journal"} {
		if a != where {
			others = append(others, a)
		}
	}
	out, _ = k.Pet.gameDo(petGameIn{Game: "hide", Look: others[0]})
	if out["found"] != false || out["say"] != "Pip isn’t here." || out["looks"] != 1 || out["over"] != nil {
		t.Fatalf("a wrong look: %v", out)
	}
	for _, again := range []string{others[0], "pet", ""} {
		if out, _ = k.Pet.gameDo(petGameIn{Game: "hide", Look: again}); out["found"] != false || out["looks"] != 1 || out["say"] != nil {
			t.Errorf("a look into %q: %v", again, out)
		}
	}
	out, err = k.Pet.gameDo(petGameIn{Game: "hide", Look: where})
	if err != nil || out["found"] != true || out["over"] != true || out["app"] != where || out["say"] != "You found Pip! Found at look 2." || out["best"] != true {
		t.Fatalf("found at the second look: %v %v", out, err)
	}
	if s := state(); s.Hide != nil || s.Games["hide"].Won != 1 || s.Games["hide"].Best != 2 {
		t.Fatalf("after it was found: %+v %+v", s.Hide, s.Games["hide"])
	}
	if v := k.Pet.view(984, 804); v.Pet.Hiding || len(v.Picture) <= len(empty.Picture) {
		t.Error("found, and its room is still empty")
	}
	// found at the first look: a new best, the lowest; at the third: none
	_, _ = k.Pet.gameDo(petGameIn{Game: "hide", Start: true, Apps: apps})
	if out, _ = k.Pet.gameDo(petGameIn{Game: "hide", Look: state().Hide.App}); out["say"] != "You found Pip! A new best: found at look 1." {
		t.Errorf("found at the first look: %v", out)
	}
	// given up: it comes out and says where it was
	_, _ = k.Pet.gameDo(petGameIn{Game: "hide", Start: true, Apps: apps})
	where = state().Hide.App
	if out, _ = k.Pet.gameDo(petGameIn{Game: "hide", GiveUp: true}); out["say"] != "Here I am! I was in "+petHideName(k, where)+"." || out["app"] != where || out["over"] != true {
		t.Errorf("given up: %v", out)
	}
	// five wrong looks: it comes out by itself
	_, _ = k.Pet.gameDo(petGameIn{Game: "hide", Start: true, Apps: apps})
	where = state().Hide.App
	n := 0
	for _, a := range []string{"todo", "calendar", "journal", "habits", "focus"} {
		out, _ = k.Pet.gameDo(petGameIn{Game: "hide", Look: a})
		n++
		if n < petHideLooks && (out["over"] != nil || out["looks"] != n) {
			t.Fatalf("wrong look %d: %v", n, out)
		}
	}
	if out["over"] != true || out["say"] != "Not here either. Here I am! I was in "+petHideName(k, where)+"." || state().Hide != nil {
		t.Errorf("after five wrong looks: %v", out)
	}
	if s := state(); s.Games["hide"].Played != 4 || s.Games["hide"].Won != 2 || s.Games["hide"].Lost != 2 || s.Games["hide"].Best != 1 {
		t.Errorf("hide and seek's score: %+v", s.Games["hide"])
	}
	// left alone for half an hour, it comes out, and nothing is counted
	_, _ = k.Pet.gameDo(petGameIn{Game: "hide", Start: true, Apps: apps})
	_, _ = k.Pet.clock(int64((petHideFor+time.Minute)/time.Millisecond), "", false)
	if v := toJSON(t, mustGames(t, k)); v["hiding"] != nil {
		t.Errorf("half an hour later it still hides: %v", v["hiding"])
	}
	if s := state(); s.Hide != nil || s.Games["hide"].Played != 4 {
		t.Errorf("it came out by itself, and that was counted: %+v", s.Games["hide"])
	}
	// in the Kids profile only the child's apps are hiding places
	well()
	_ = k.Settings.Merge(M{"kids": M{"on": true, "apps": []any{"pet", "notes", "clock"}}})
	if _, err := k.Pet.gameDo(petGameIn{Game: "hide", Start: true, Apps: apps}); code(err) != 409 {
		t.Errorf("a child with two apps to hide in: %v", err)
	}
	_ = k.Settings.Merge(M{"kids": M{"on": true, "apps": []any{"pet", "notes", "clock", "weather"}}})
	if _, err := k.Pet.gameDo(petGameIn{Game: "hide", Start: true, Apps: apps}); err != nil {
		t.Errorf("a child with three: %v", err)
	}
	_, _ = k.Pet.gameDo(petGameIn{Game: "hide", GiveUp: true})
	_ = k.Settings.Merge(M{"kids": M{"on": false}})

	// --- the Store's games beside its owner
	if _, err := k.Pet.gameDo(petGameIn{Game: "chess", Result: "won"}); err != nil {
		t.Fatal(err)
	}
	if out, err := k.Pet.gameDo(petGameIn{Game: "2048", Score: 2048}); err != nil || out["bestWord"] != "2048 points" {
		t.Fatalf("2048: %v %v", out, err)
	}
	var store []string
	for _, g := range toJSON(t, mustGames(t, k))["store"].([]any) {
		store = append(store, g.(M)["id"].(string)+":"+g.(M)["name"].(string))
	}
	if got := strings.Join(store, ","); got != "chess:Chess,2048:2048" {
		t.Errorf("the Store's games it has played: %s", got)
	}
	// --- the leaves' page knows the way
	found := false
	for _, w := range toJSON(t, k.Pet.leaves())["ways"].([]any) {
		found = found || w.(M)["name"] == "A game together"
	}
	if !found {
		t.Errorf("the leaves' page does not name the games: %v", toJSON(t, k.Pet.leaves())["ways"])
	}
	// every game has a name and a line under it, and what it does to the pet is something
	for _, m := range petMatches {
		if m.Name == "" || m.Sub == "" || m.Fun <= 0 || m.Rest > 0 || (m.Most > 0) != (m.unit != nil) {
			t.Errorf("the game %q is not whole: %+v", m.ID, m)
		}
	}
}

// (its needs go on by the clock between two looks: near enough is the same)
func near(a, b float64) bool { return a-b < 0.01 && b-a < 0.01 }

func mustGames(t *testing.T, k *Kernel) map[string]any {
	t.Helper()
	v, err := k.Pet.gamesView()
	if err != nil {
		t.Fatal(err)
	}
	return v
}

// Its scores, the day's riddle and where it hides are the pet's: a backup takes
// them along, a restore brings them back, and they go with a pet that moves away.
func TestPetGamesComeBackFromABackup(t *testing.T) {
	k := newTestKernel(t)
	type M = map[string]any
	_ = k.Settings.Merge(M{"appLock": M{"apps": []any{}}})
	hatched(t, k, "fox", "Pip")
	petAt(k, "10:00")
	petSet(t, k, func(s *petState) { s.Food, s.Rest, s.Clean, s.Fun, s.Close = 80, 80, 80, 80, 80 })
	for _, in := range []petGameIn{{Game: "rps", Result: "won"}, {Game: "ttt", Result: "draw"}, {Game: "catch", Score: 5}} {
		if _, err := k.Pet.gameDo(in); err != nil {
			t.Fatalf("%s: %v", in.Game, err)
		}
	}
	pick := 0
	if _, err := k.Pet.gameDo(petGameIn{Game: "riddle", Pick: &pick}); err != nil {
		t.Fatal(err)
	}
	if _, err := k.Pet.gameDo(petGameIn{Game: "hide", Start: true, Apps: []string{"clock", "notes", "todo", "weather"}}); err != nil {
		t.Fatal(err)
	}
	before := k.Pet.load()
	if before.Games["rps"] == nil || before.Games["rps"].Won != 1 || before.Games["catch"] == nil || before.Games["catch"].Best != 5 || before.Riddle == "" || before.Hide == nil {
		t.Fatalf("what was played is not kept: %s", asJSON(before))
	}
	info, err := k.writeBackup("manual")
	if err != nil {
		t.Fatal(err)
	}
	// it moves away: the next one has played nothing and hides nowhere
	petDo(t, k, petAsk{What: "goodbye", Sure: true})
	hatched(t, k, "owl", "Other")
	if s := k.Pet.load(); len(s.Games) != 0 || s.Riddle != "" || s.Hide != nil {
		t.Fatalf("the next pet has the old one's games: %s", asJSON(s))
	}
	if err := k.restore(info.Name); err != nil {
		t.Fatal(err)
	}
	after := k.Pet.load()
	if a, b := asJSON(after), asJSON(before); after == nil || a != b {
		t.Fatalf("restored %s, was %s", a, b)
	}
	if after.Games["rps"] == nil || after.Games["rps"].Won != 1 || after.Games["catch"].Best != 5 || after.Riddle != before.Riddle || after.Hide == nil || after.Hide.App != before.Hide.App {
		t.Errorf("restored without its scores, its riddle or its hiding place: %s", asJSON(after))
	}
	// and the games' page shows them (a hiding of long ago is over by then, which is right: it comes out by itself)
	v, err := k.Pet.gamesView()
	if err != nil {
		t.Fatal(err)
	}
	rows, _ := toJSON(t, v)["games"].([]any)
	won := false
	for _, r := range rows {
		if m, _ := r.(map[string]any); m != nil && m["id"] == "rps" && m["won"] == 1.0 {
			won = true
		}
	}
	if !won {
		t.Errorf("the games' page after the restore: %v", v["games"])
	}
}
