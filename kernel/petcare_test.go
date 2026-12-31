package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"
)

func petAt(k *Kernel, hm string)           { _, _ = k.Pet.clock(0, hm, false) }
func petAdd(k *Kernel, d time.Duration)    { _, _ = k.Pet.clock(int64(d/time.Millisecond), "", false) }
func petSee(k *Kernel) petView             { return k.Pet.view(984, 804) }
func petSays(v petView, part string) bool  { return v.Pet != nil && strings.Contains(v.Pet.Line, part) }
func petHasTone(v petView, id string) bool { return strings.Contains(v.Picture, `id="`+id+`"`) }

func petNeedOf(t *testing.T, v petView, id string) petNeed {
	t.Helper()
	for _, n := range v.Pet.Needs {
		if n.ID == id {
			return n
		}
	}
	t.Fatalf("no need %q in %+v", id, v.Pet.Needs)
	return petNeed{}
}

// petSet changes the pet's state as it is now.
func petSet(t *testing.T, k *Kernel, fn func(s *petState)) {
	t.Helper()
	s := k.Pet.load()
	if s == nil {
		t.Fatal("no pet to change")
	}
	k.Pet.live(s, k.Pet.now())
	fn(s)
	if err := k.Pet.save(s); err != nil {
		t.Fatal(err)
	}
}

// What is said about something it does ends with the picture of it: the line
// about its tea never stands under a face that has to go. (Found by eye, in a
// scene: the line used to stay three seconds longer.)
func TestPetLineAndLookEndTogether(t *testing.T) {
	for _, c := range []struct {
		ask   petAsk
		doing string
		word  string
	}{
		{petAsk{What: "feed", Food: "berries"}, "eat", "berries"},
		{petAsk{What: "tea"}, "tea", "tea"},
		{petAsk{What: "play", Game: "ball"}, "play", "ball"},
		{petAsk{What: "play", Game: "peekaboo"}, "play", "Peekaboo"},
		{petAsk{What: "tickle"}, "tickle", "giggles"},
		{petAsk{What: "lift"}, "held", "Up you go"},
		{petAsk{What: "teeth"}, "brush", "Brushed"},
		{petAsk{What: "check"}, "thermometer", "thermometer"},
		{petAsk{What: "toilet"}, "toilet", "went"},
	} {
		k := newTestKernel(t)
		hatched(t, k, "fox", "Pip")
		petAt(k, "10:00")
		petSet(t, k, func(s *petState) {
			s.Seen, s.Missed, s.Back, s.Touched = k.Pet.now().UnixMilli(), 0, 0, k.Pet.now().UnixMilli()
			s.Due = k.Pet.now().Add(3 * time.Second).UnixMilli() // and in a moment it has to go
			s.Teeth = 0
		})
		v := petDo(t, k, c.ask)
		if v.Pet.Doing != c.doing || !petSays(v, c.word) {
			t.Fatalf("%+v: it does %q and says %q", c.ask, v.Pet.Doing, v.Pet.Line)
		}
		for i := 0; i < 20; i++ {
			petAdd(k, 500*time.Millisecond)
			v = petSee(k)
			if (v.Pet.Doing != "") != petSays(v, c.word) {
				t.Errorf("%+v, %d ms on: it does %q, looks %q, and the line is %q", c.ask, (i+1)*500, v.Pet.Doing, v.Pet.Mood, v.Pet.Line)
				break
			}
		}
		if c.doing != "toilet" && (v.Pet.Mood != "needs" || v.Pet.Line != "Pip has to go!") {
			t.Errorf("%+v, ten seconds on: %q, %q", c.ask, v.Pet.Mood, v.Pet.Line)
		}
	}
}

// Its needs fall by the clock, and never below "it wants something". It does
// not die, however long nobody comes, and whoever comes back is met with joy.
func TestPetNeedsFallByTheClockAndNeverBelowWanting(t *testing.T) {
	k := newTestKernel(t)
	hatched(t, k, "fox", "Pip")
	petSee(k) // (the first look of a day finds its leaves and says so, once: TestPetEarnsLeavesForWhatItsOwnerDid)
	v := petSee(k)
	for id, want := range map[string]int{"food": 60, "rest": 90, "clean": 100, "fun": 70, "close": 80, "health": 100} {
		if n := petNeedOf(t, v, id); n.V != want || n.Word == "" || n.Name == "" {
			t.Errorf("just out of its egg: %s is %+v, want %d", id, n, want)
		}
	}
	if v.Pet.Wish != "" || v.Pet.Mood != "calm" || len(v.Pet.Needs) != 6 {
		t.Fatalf("just out of its egg: %+v", v.Pet)
	}
	again := petSee(k)
	if a, b := asJSON(v.Pet), asJSON(again.Pet); a != b || v.Picture != again.Picture {
		t.Errorf("two looks in the same moment differ:\n%s\n%s", a, b)
	}
	petAdd(k, 2*time.Hour)
	v = petSee(k)
	for id, want := range map[string]int{"food": 53, "rest": 80, "clean": 97, "fun": 62, "close": 75} {
		if n := petNeedOf(t, v, id); n.V < want-1 || n.V > want+1 {
			t.Errorf("two hours on: %s is %d, want %d", id, n.V, want)
		}
	}
	if v.Next <= 0 || v.Next > int64(time.Hour/time.Millisecond) {
		t.Errorf("the next change of a level is in %d ms", v.Next)
	}
	// a month alone: every need has come to rest at "wants something", and it is glad
	petAdd(k, 30*24*time.Hour)
	v = petSee(k)
	for _, id := range []string{"food", "clean", "fun", "close"} {
		if n := petNeedOf(t, v, id); n.V != int(petFloor) {
			t.Errorf("a month alone: %s is %d, want its floor %d", id, n.V, int(petFloor))
		}
	}
	if n := petNeedOf(t, v, "food"); n.Word != "Hungry" {
		t.Errorf("a month alone it is %q", n.Word)
	}
	if v.Pet.Mood != "glad" || !petSays(v, "so glad that you are here") || v.Pet.Asleep {
		t.Fatalf("back after a month: %+v", v.Pet)
	}
	for _, bad := range []string{"alone", "forgot", "never", "why", "at last", "finally", "waited"} {
		if strings.Contains(strings.ToLower(v.Pet.Line), bad) {
			t.Errorf("it blames: %q", v.Pet.Line)
		}
	}
	petAdd(k, petHello+time.Second)
	v = petSee(k)
	if v.Pet.Mood != "wants" || v.Pet.Wish != "food" || !(petSays(v, "hungry") || petSays(v, "rumbles")) {
		t.Fatalf("after its hello: %+v", v.Pet)
	}
	// a shorter while away is met the same way, in other words
	petDo(t, k, petAsk{What: "feed", Food: "porridge"})
	petAdd(k, 3*24*time.Hour)
	if v = petSee(k); v.Pet.Mood != "glad" || !petSays(v, "You are back!") {
		t.Fatalf("back after three days: %+v", v.Pet)
	}
	// ten years on it is there, and well
	petAdd(k, 3650*24*time.Hour)
	v = petSee(k)
	if v.Pet == nil || v.Pet.Age != "wise" || petNeedOf(t, v, "health").Word != "Well" || v.Next <= 0 || v.Next > int64(24*time.Hour/time.Millisecond)+1 {
		t.Fatalf("ten years on: %+v next %d", v.Pet, v.Next)
	}
	wellFormed(t, "ten years on", v.Picture)
}

// Every pet has a taste of its own: what its kind loves, one thing more, and
// two it doesn't like. The same from its egg on.
func TestPetTasteIsItsOwn(t *testing.T) {
	seen := map[string]bool{}
	for _, kind := range petKinds {
		if _, ok := petFoodOf(petKindLoves[kind.ID]); !ok {
			t.Errorf("the %s loves something the larder has not: %q", kind.ID, petKindLoves[kind.ID])
		}
		for egg := int64(1); egg <= 40; egg++ {
			s := &petState{Kind: kind.ID, Egg: egg * 7919}
			loves, likes, not, all := 0, 0, 0, ""
			later := [3]int{} // (of the foods that came later: not liked, liked, loved)
			for _, f := range petFoods {
				taste := petTaste(s, f.ID)
				if taste != petTaste(s, f.ID) {
					t.Fatalf("%s: its taste for %s changes", kind.ID, f.ID)
				}
				switch taste {
				case 2:
					loves++
				case 1:
					likes++
				case -1:
					not++
				default:
					t.Fatalf("%s: a taste of %d for %s", kind.ID, taste, f.ID)
				}
				if f.New {
					later[map[int]int{-1: 0, 1: 1, 2: 2}[taste]]++
				}
				all += strconv.Itoa(taste)
			}
			if loves != 3 || not != 3 || likes != len(petFoods)-6 || petTaste(s, petKindLoves[kind.ID]) != 2 || later != [3]int{1, 4, 1} {
				t.Fatalf("%s, egg %d: loves %d, likes %d, doesn't like %d; of the later foods %v", kind.ID, egg, loves, likes, not, later)
			}
			seen[kind.ID+all] = true
		}
	}
	if len(seen) < 150 {
		t.Errorf("only %d tastes among 400 pets", len(seen))
	}
	if petTaste(&petState{Kind: "fox", Egg: 5}, "stone") != 1 {
		t.Error("something the larder doesn't have has a taste")
	}
}

// Six foods came later (29 Dec 2026), and a pet that lived here already must
// go on liking what it liked: the tastes of the first twelve, as the KindleOS
// before that gave them.
func TestPetTasteStays(t *testing.T) {
	for _, c := range []struct {
		kind string
		egg  int64
		want string
	}{
		{"fox", 1767000000000, "....++..-..-"},
		{"fox", 7919, "....+..-+..-"},
		{"owl", 1766900000000, ".++-....-..."},
		{"blot", 15838, "..-.....+-+."},
		{"cat", 1766800000000, "..+......--+"},
		{"hedgehog", 23757, "..-+....+.-."},
		{"tortoise", 1766700000000, "..-..+.-..+."},
		{"worm", 31676, "-.++.......-"},
		{"bird", 1766600000000, "+.-..-..+..."},
		{"hamster", 39595, ".+....+--..."},
		{"rabbit", 1766500000000, "-.+..+-....."},
	} {
		got := ""
		for _, id := range []string{"porridge", "soup", "fish", "apple", "berries", "carrot", "nuts", "cheese", "seeds", "cake", "honey", "biscuit"} {
			got += map[int]string{2: "+", 1: ".", -1: "-"}[petTaste(&petState{Kind: c.kind, Egg: c.egg}, id)]
		}
		if got != c.want {
			t.Errorf("the %s of egg %d: %s, and it was %s", c.kind, c.egg, got, c.want)
		}
	}
}

// The larder: eighteen things in four groups; what it thinks of each is found
// out by offering it; it is full when it is full, and sweets have their price.
func TestPetIsFedFromItsLarder(t *testing.T) {
	k := newTestKernel(t)
	hatched(t, k, "fox", "Pip")
	type larder struct {
		Groups []struct {
			ID, Name string
			Foods    []struct {
				ID, Name, Group, Picture string
				Taste                    int
			}
		}
	}
	read := func(w int) larder {
		var l larder
		b, _ := json.Marshal(k.Pet.larder(w))
		if err := json.Unmarshal(b, &l); err != nil {
			t.Fatal(err)
		}
		return l
	}
	l := read(150)
	if len(l.Groups) != 4 {
		t.Fatalf("%d groups in the larder", len(l.Groups))
	}
	n := 0
	for _, g := range l.Groups {
		// (six of what fills it, three of the rest: the owner's six more foods, 29 Dec 2026)
		if want := map[string]int{"meal": 6, "fruit": 6}[g.ID]; g.Name == "" || len(g.Foods) != want && (want != 0 || len(g.Foods) != 3) {
			t.Errorf("group %s: %d things", g.ID, len(g.Foods))
		}
		for _, f := range g.Foods {
			n++
			wellFormed(t, f.ID, f.Picture)
			if f.Taste != 0 || f.Group != g.ID || !strings.Contains(f.Picture, `width="150" height="150"`) {
				t.Errorf("%s: taste %d before it was tried, group %s", f.ID, f.Taste, f.Group)
			}
			if strings.Contains(f.Picture, "transform") || strings.Contains(f.Picture, "<g") {
				t.Errorf("%s is scaled by whoever draws it", f.ID)
			}
		}
	}
	if n != len(petFoods) || read(0).Groups[0].Foods[0].Picture != "" {
		t.Fatalf("%d things, and a picture nobody asked for", n)
	}
	// what its kind loves
	before := petSee(k)
	v := petDo(t, k, petAsk{What: "feed", Food: "berries", W: 984, H: 804})
	if got := petNeedOf(t, v, "food").V; got != 70 || v.Pet.Mood != "eating" || v.Pet.Doing != "eat" || v.Pet.Line != "Now you know: Pip loves berries!" || v.Picture == before.Picture {
		t.Fatalf("its favourite: food %d, %+v", got, v.Pet)
	}
	if v.Next <= 0 || v.Next > int64(petDoing/time.Millisecond)+1 {
		t.Errorf("it eats for %d ms", v.Next)
	}
	if v = petDo(t, k, petAsk{What: "feed", Food: "berries"}); v.Pet.Line != "Pip loves berries!" {
		t.Errorf("the second time: %q", v.Pet.Line)
	}
	for _, g := range read(0).Groups {
		for _, f := range g.Foods {
			if (f.ID == "berries") != (f.Taste == 2) {
				t.Errorf("the larder says taste %d for %s", f.Taste, f.ID)
			}
		}
	}
	petAdd(k, petDoing+petSaying)
	if v = petSee(k); v.Pet.Mood != "calm" || v.Pet.Doing != "" || petSays(v, "berries") {
		t.Fatalf("after its meal: %+v", v.Pet)
	}
	// something it doesn't like, something it just likes
	s := k.Pet.load()
	not, likes := "", ""
	for _, f := range petFoods {
		switch petTaste(s, f.ID) {
		case -1:
			if not == "" {
				not = f.ID
			}
		case 1:
			if likes == "" && f.Group == "meal" {
				likes = f.ID
			}
		}
	}
	nf, _ := petFoodOf(not)
	lf, _ := petFoodOf(likes)
	food := petNeedOf(t, petSee(k), "food").V
	if v = petDo(t, k, petAsk{What: "feed", Food: not}); v.Pet.Line != "Now you know: Pip doesn’t like "+nf.Many+"." || petNeedOf(t, v, "food").V != food || v.Pet.Mood == "eating" {
		t.Fatalf("what it doesn't like, the first time: %+v", v.Pet)
	}
	if v = petDo(t, k, petAsk{What: "feed", Food: not}); v.Pet.Line != "Pip turns away: it doesn’t like "+nf.Many+"." {
		t.Errorf("the second time: %q", v.Pet.Line)
	}
	petSet(t, k, func(s *petState) { s.Food = 30 })
	if v = petDo(t, k, petAsk{What: "feed", Food: not}); !petSays(v, "would rather have something else") || petNeedOf(t, v, "food").V <= 30 {
		t.Errorf("hungry enough for what it doesn't like: %+v", v.Pet)
	}
	if v = petDo(t, k, petAsk{What: "feed", Food: likes}); v.Pet.Line != "Pip eats the "+lf.Name+"." {
		t.Errorf("what it likes: %q", v.Pet.Line)
	}
	// full
	petSet(t, k, func(s *petState) { s.Food = 99 })
	if v = petDo(t, k, petAsk{What: "feed", Food: likes}); v.Pet.Line != "Pip is full." || v.Pet.Mood == "eating" {
		t.Errorf("full: %+v", v.Pet)
	}
	if _, err := k.Pet.do(petAsk{What: "feed", Food: "stone"}); err == nil || !strings.Contains(err.Error(), "stone") {
		t.Errorf("a stone from the larder: %v", err)
	}
	if _, err := k.Pet.do(petAsk{What: "feed"}); err == nil {
		t.Error("nothing from the larder was eaten")
	}
	// a biscuit leaves crumbs, once; the fourth sweet in a row is one too many
	petSet(t, k, func(s *petState) { s.Food, s.Sweets, s.Mess = 20, nil, nil })
	for i := 1; i <= 4; i++ {
		petSet(t, k, func(s *petState) { s.Food = 20 })
		v = petDo(t, k, petAsk{What: "feed", Food: "biscuit", W: 984, H: 804})
		if (i == 4) != (v.Pet.Sick != "") || (i == 4) != petSays(v, "One sweet too many") || v.Pet.Mess != 1 {
			t.Fatalf("biscuit %d: sick %q, mess %d, %q", i, v.Pet.Sick, v.Pet.Mess, v.Pet.Line)
		}
	}
	if n := petNeedOf(t, v, "health"); n.Word != "Not well" || n.V >= 100 || v.Pet.Sick != "unknown" {
		t.Errorf("a tummy ache nobody has looked at: %+v, sick %q", n, v.Pet.Sick)
	}
	if v = petDo(t, k, petAsk{What: "feed", Food: "honey"}); v.Pet.Line != "No sweets with a tummy ache." {
		t.Errorf("a sweet with a tummy ache: %q", v.Pet.Line)
	}
	// treats of four hours ago count no more
	petSet(t, k, func(s *petState) { s.Sick, s.Well = "", 0 })
	petAdd(k, petSweetSpan+time.Minute)
	petSet(t, k, func(s *petState) { s.Food = 20 })
	if v = petDo(t, k, petAsk{What: "feed", Food: "cake"}); v.Pet.Sick != "" || len(k.Pet.load().Sweets) != 1 {
		t.Errorf("a slice of cake after four hours: sick %q, %d sweets counted", v.Pet.Sick, len(k.Pet.load().Sweets))
	}
	// it puts on weight with food, and a ball takes it off again
	petSet(t, k, func(s *petState) { s.Fat = 0 })
	_, g0 := k.Pet.load().size(k.Pet.now())
	petSet(t, k, func(s *petState) { s.Food = 20 })
	petDo(t, k, petAsk{What: "feed", Food: "cake"})
	_, g1 := k.Pet.load().size(k.Pet.now())
	petDo(t, k, petAsk{What: "play", Game: "ball"})
	petDo(t, k, petAsk{What: "play", Game: "ball"})
	_, g2 := k.Pet.load().size(k.Pet.now())
	if g1 <= g0 || g2 >= g1 {
		t.Errorf("its weight: %d g, after cake %d g, after two games %d g", g0, g1, g2)
	}
}

// After a meal it has to go. In time on the potty it learns to go by itself;
// too late there is something on the floor, which makes it dusty sooner.
func TestPetHasToGoAndLearnsTo(t *testing.T) {
	k := newTestKernel(t)
	hatched(t, k, "hamster", "Nut")
	if v := petDo(t, k, petAsk{What: "toilet"}); v.Pet.Line != "Nut doesn’t have to go." || v.Pet.Urgent {
		t.Fatalf("before any meal: %+v", v.Pet)
	}
	petDo(t, k, petAsk{What: "feed", Food: "soup"})
	petAdd(k, petDigest-time.Minute)
	if v := petSee(k); v.Pet.Urgent || v.Next > int64(time.Minute/time.Millisecond)+1 {
		t.Fatalf("a minute before: urgent %v, next %d", v.Pet.Urgent, v.Next)
	}
	petAdd(k, time.Minute+time.Second)
	v := petSee(k)
	if !v.Pet.Urgent || v.Pet.Mood != "needs" || v.Pet.Line != "Nut has to go!" {
		t.Fatalf("two hours after its meal: %+v", v.Pet)
	}
	v = petDo(t, k, petAsk{What: "toilet", W: 984, H: 804})
	if v.Pet.Line != "Well done, Nut!" || v.Pet.Urgent || v.Pet.Doing != "toilet" || v.Pet.Mood != "glad" || k.Pet.load().Trained != 1 {
		t.Fatalf("on the potty in time: %+v", v.Pet)
	}
	// a little early is fine, and teaches nothing
	petSet(t, k, func(s *petState) { s.Food = 30 })
	petDo(t, k, petAsk{What: "feed", Food: "soup"})
	petAdd(k, petDigest-50*time.Minute)
	if v = petDo(t, k, petAsk{What: "toilet"}); v.Pet.Line != "Nut went, to be on the safe side." || k.Pet.load().Trained != 1 || k.Pet.load().Due != 0 {
		t.Fatalf("a little early: %+v", v.Pet)
	}
	// too late: something lies on the floor
	day := func() { // (these are things of the day: at night it sleeps through them)
		if h := k.Pet.now().Hour(); h >= 17 || h < 8 {
			petAt(k, "09:00")
		}
	}
	late := func() petView {
		day()
		petSet(t, k, func(s *petState) { s.Food, s.Rest = 30, 90 })
		petDo(t, k, petAsk{What: "feed", Food: "soup"})
		petAdd(k, petDigest+petHold+time.Minute)
		return petSee(k)
	}
	clean := petNeedOf(t, petSee(k), "clean").V
	v = late()
	if v.Pet.Mess != 1 || v.Pet.Urgent || len(v.Spots) == 0 || petNeedOf(t, v, "clean").V >= clean-8 {
		t.Fatalf("too late: mess %d, clean %d (was %d)", v.Pet.Mess, petNeedOf(t, v, "clean").V, clean)
	}
	hasSpot := func(v petView, id string) bool {
		for _, s := range v.Spots {
			if s.ID == id {
				return true
			}
		}
		return false
	}
	if !hasSpot(v, "mess") {
		t.Error("what lies on the floor can't be touched")
	}
	late()
	late()
	if v = late(); v.Pet.Mess != petMessMost {
		t.Fatalf("four times too late: %d things on the floor", v.Pet.Mess)
	}
	// with something on the floor it gets dusty twice as fast
	day()
	petSet(t, k, func(s *petState) { s.Clean, s.Rest, s.Touched = 90, 100, k.Pet.now().UnixMilli() })
	petAdd(k, 4*time.Hour)
	if got := petNeedOf(t, petSee(k), "clean").V; got < 77 || got > 79 {
		t.Errorf("four hours with a mess: clean %d, want 78", got)
	}
	v = petDo(t, k, petAsk{What: "tidy", W: 984, H: 804})
	if v.Pet.Mess != 0 || v.Pet.Line != "All tidy again." || hasSpot(v, "mess") {
		t.Fatalf("tidied: %+v", v.Pet)
	}
	if v = petDo(t, k, petAsk{What: "tidy"}); v.Pet.Line != "Nothing lies about." {
		t.Errorf("tidied twice: %q", v.Pet.Line)
	}
	day()
	petSet(t, k, func(s *petState) { s.Clean, s.Rest, s.Touched = 90, 100, k.Pet.now().UnixMilli() })
	petAdd(k, 4*time.Hour)
	if got := petNeedOf(t, petSee(k), "clean").V; got < 83 || got > 85 {
		t.Errorf("four hours without: clean %d, want 84", got)
	}
	// five times in time, and it goes by itself from then on
	for i := k.Pet.load().Trained + 1; i <= petTrained; i++ {
		day()
		petSet(t, k, func(s *petState) { s.Food, s.Rest = 30, 90 })
		petDo(t, k, petAsk{What: "feed", Food: "soup"})
		petAdd(k, petDigest+time.Minute)
		v = petDo(t, k, petAsk{What: "toilet"})
		if want := "Well done, Nut!"; i < petTrained && v.Pet.Line != want {
			t.Fatalf("time %d: %q", i, v.Pet.Line)
		}
	}
	if v.Pet.Line != "Well done! From now on Nut goes by itself." || !v.Pet.Trained {
		t.Fatalf("the fifth time: %+v", v.Pet)
	}
	day()
	petSet(t, k, func(s *petState) { s.Food, s.Rest = 30, 90 })
	petDo(t, k, petAsk{What: "feed", Food: "soup"})
	petAdd(k, petDigest+time.Second)
	if v = petSee(k); v.Pet.Urgent || v.Pet.Mess != 0 || k.Pet.load().Due != 0 {
		t.Fatalf("house-trained, two hours after a meal: %+v", v.Pet)
	}
	petAdd(k, petHold+time.Hour)
	if v = petSee(k); v.Pet.Mess != 0 {
		t.Fatalf("house-trained and left alone: %d things on the floor", v.Pet.Mess)
	}
}

// Asleep it has to go when it wakes, not before.
func TestPetGoesFirstThingInTheMorning(t *testing.T) {
	k := newTestKernel(t)
	hatched(t, k, "cat", "Tom")
	petAt(k, "20:30")
	petSet(t, k, func(s *petState) { s.Food = 40 })
	petDo(t, k, petAsk{What: "feed", Food: "fish"})
	petAt(k, "21:10")
	if v := petDo(t, k, petAsk{What: "sleep"}); !v.Pet.Asleep || !v.Pet.Tucked {
		t.Fatalf("to bed at ten past nine: %+v", v.Pet)
	}
	petAt(k, "03:00")
	if v := petSee(k); v.Pet.Urgent || v.Pet.Mess != 0 || !v.Pet.Asleep {
		t.Fatalf("at three in the night: %+v", v.Pet)
	}
	petAt(k, "07:05")
	if v := petSee(k); v.Pet.Asleep || v.Pet.Urgent || v.Pet.Mess != 0 {
		t.Fatalf("five minutes after it woke: %+v", v.Pet)
	}
	petAt(k, "07:11")
	if v := petSee(k); !v.Pet.Urgent {
		t.Fatalf("eleven minutes after it woke: %+v", v.Pet)
	}
}

// A bath, step by step: soap, rinse, towel. Each step says what comes next,
// and one out of turn says so. Left in the water it catches a cold.
func TestPetBath(t *testing.T) {
	k := newTestKernel(t)
	hatched(t, k, "rabbit", "Bun")
	petSet(t, k, func(s *petState) { s.Clean = 20 })
	if v := petSee(k); v.Pet.Mood != "wants" || v.Pet.Wish != "wash" || !(petSays(v, "wash") || petSays(v, "dusty")) {
		t.Fatalf("dusty: %+v", v.Pet)
	}
	do := func(what, line string, bath, foam int) petView {
		t.Helper()
		v := petDo(t, k, petAsk{What: what, W: 984, H: 804})
		if v.Pet.Line != line || v.Pet.Bath != bath || v.Pet.Foam != foam {
			t.Fatalf("%s: %q, bath %d, foam %d; want %q, %d, %d", what, v.Pet.Line, v.Pet.Bath, v.Pet.Foam, line, bath, foam)
		}
		wellFormed(t, what, v.Picture)
		return v
	}
	if v := petDo(t, k, petAsk{What: "rinse"}); v.Pet.Line != "Bun is not in the tub." {
		t.Errorf("rinsed on the rug: %q", v.Pet.Line)
	}
	dry := petSee(k).Picture
	v := do("bath", "Into the tub! Now the soap.", 1, 0)
	// (the tub stands in the bathroom, where no lamp is: the pet is all there is to touch)
	if v.Pet.Mood != "bath" || v.Picture == dry || len(v.Spots) != 1 || v.Spots[0].Do != "rub" || v.Spots[0].Label != "Rub Bun" || v.Pet.Where != "bath" {
		t.Fatalf("in the tub: %+v spots %+v", v.Pet, v.Spots)
	}
	do("bath", "Bun is in the tub already.", 1, 0)
	do("rinse", "No foam yet: the soap first.", 1, 0)
	a := do("soap", "More foam!", 1, 1)
	do("dry", "First rinse the foam off.", 1, 1)
	b := do("soap", "Almost a cloud.", 1, 2)
	c := do("soap", "All foam. Now rinse it off.", 1, 3)
	if a.Picture == b.Picture || b.Picture == c.Picture {
		t.Error("more foam looks the same")
	}
	do("soap", "More won’t fit. Now rinse it off.", 1, 3)
	for _, what := range []string{"feed", "teeth", "toilet", "play", "sleep", "lift", "check", "tea", "medicine", "tickle"} {
		if v := petDo(t, k, petAsk{What: what, Food: "soup", Game: "ball"}); v.Pet.Line != "Bun is in the tub." || v.Pet.Bath != 1 {
			t.Errorf("%s in the tub: %q", what, v.Pet.Line)
		}
	}
	r := do("rinse", "Rinsed. Now the towel.", 2, 3)
	if r.Picture == c.Picture {
		t.Error("rinsed, and the foam is still on")
	}
	do("soap", "The foam is rinsed off already.", 2, 3)
	do("rinse", "Rinsed already. Now the towel.", 2, 3)
	do("dry", "A little more rubbing.", 3, 3)
	v = do("dry", "All clean and fluffy!", 0, 0)
	if got := petNeedOf(t, v, "clean"); got.V != 100 || got.Word != "Clean" || v.Pet.Mood != "glad" || k.Pet.load().Care["washed"] != 1 {
		t.Fatalf("after its bath: %+v, %+v", got, v.Pet)
	}
	// the same with a finger on it: a rub is the soap while there is foam to make, then the towel
	petSet(t, k, func(s *petState) { s.Clean = 20 })
	do("bath", "Into the tub! Now the soap.", 1, 0)
	do("rub", "More foam!", 1, 1)
	do("stroke", "Almost a cloud.", 1, 2)
	do("rinse", "Rinsed. Now the towel.", 2, 2)
	do("rub", "A little more rubbing.", 3, 2)
	v = do("rub", "Clean again.", 0, 0)
	if got := petNeedOf(t, v, "clean").V; got != 80 {
		t.Errorf("a bath with two of three foams: clean %d, want 80", got)
	}
	// only wet
	petSet(t, k, func(s *petState) { s.Clean = 20 })
	do("bath", "Into the tub! Now the soap.", 1, 0)
	v = do("dry", "Dry again.", 0, 0)
	if got := petNeedOf(t, v, "clean").V; got != 30 || v.Pet.Sick != "" {
		t.Errorf("in and out of the water: clean %d, sick %q", got, v.Pet.Sick)
	}
	do("rub", "Bun is not in the tub.", 0, 0)
	// left in the tub: it climbs out by itself and has caught a cold
	do("bath", "Into the tub! Now the soap.", 1, 0)
	do("soap", "More foam!", 1, 1)
	petAdd(k, petBathMost-time.Second)
	if v = petSee(k); v.Pet.Bath != 1 || v.Next > 1001 {
		t.Fatalf("a second before it climbs out: bath %d, next %d", v.Pet.Bath, v.Next)
	}
	petAdd(k, 2*time.Second)
	v = petSee(k)
	if v.Pet.Bath != 0 || v.Pet.Sick != "unknown" || v.Pet.Mood != "sick" || v.Pet.Line != "Bun doesn’t feel well." {
		t.Fatalf("left in the tub: %+v", v.Pet)
	}
	if v = petDo(t, k, petAsk{What: "bath"}); v.Pet.Line != "Not with a cold: Bun stays dry today." || v.Pet.Bath != 0 {
		t.Errorf("a bath with a cold: %+v", v.Pet)
	}
	// asleep it is not bathed
	petSet(t, k, func(s *petState) { s.Sick, s.Well, s.Rest = "", 0, 30 })
	petDo(t, k, petAsk{What: "sleep"})
	if v = petDo(t, k, petAsk{What: "bath"}); v.Pet.Line != "Bun is asleep." || v.Pet.Bath != 0 {
		t.Errorf("a bath in its sleep: %+v", v.Pet)
	}
}

func TestPetTeeth(t *testing.T) {
	k := newTestKernel(t)
	hatched(t, k, "owl", "Ulla")
	petSet(t, k, func(s *petState) { s.Clean = 50 })
	v := petDo(t, k, petAsk{What: "teeth", W: 984, H: 804})
	if v.Pet.Line != "Brushed. Ulla shows its teeth." || petNeedOf(t, v, "clean").V != 58 || v.Pet.Doing != "brush" {
		t.Fatalf("brushed: %+v", v.Pet)
	}
	if v = petDo(t, k, petAsk{What: "teeth"}); v.Pet.Line != "They shine already." || petNeedOf(t, v, "clean").V != 58 {
		t.Errorf("brushed twice: %+v", v.Pet)
	}
	petDo(t, k, petAsk{What: "feed", Food: "fish"})
	if v = petDo(t, k, petAsk{What: "teeth"}); !petSays(v, "Brushed") {
		t.Errorf("after a meal: %q", v.Pet.Line)
	}
	if v = petDo(t, k, petAsk{What: "teeth"}); !petSays(v, "shine already") {
		t.Errorf("and once more: %q", v.Pet.Line)
	}
	petAt(k, "08:00")
	if v = petDo(t, k, petAsk{What: "teeth"}); !petSays(v, "Brushed") {
		t.Errorf("the next morning: %q", v.Pet.Line)
	}
}

func TestPetPlays(t *testing.T) {
	k := newTestKernel(t)
	hatched(t, k, "bird", "Tii")
	calm := petSee(k)
	v := petDo(t, k, petAsk{What: "play", Game: "ball", W: 984, H: 804})
	if v.Pet.Mood != "playing" || !strings.HasPrefix(v.Pet.Line, "Tii runs after the ball!") || petNeedOf(t, v, "fun").V != 100 || petNeedOf(t, v, "rest").V != 82 || v.Picture == calm.Picture {
		t.Fatalf("a ball: %+v", v.Pet)
	}
	petSet(t, k, func(s *petState) { s.Fun = 40 })
	ball := v.Picture
	v = petDo(t, k, petAsk{What: "play", Game: "peekaboo", W: 984, H: 804})
	// (its favourite game, which is its own from the egg on, is more fun and said so the first time: TestPetPlaysWithItsToys)
	line, fun := "Peekaboo! Tii laughs.", 58
	if petFavGame(k.Pet.load()) == "peekaboo" {
		line, fun = line+" Its favourite game!", fun+petFavFun
	}
	if v.Pet.Line != line || petNeedOf(t, v, "fun").V != fun || v.Picture == ball {
		t.Fatalf("peekaboo: %+v", v.Pet)
	}
	petSet(t, k, func(s *petState) { s.Rest = 15 })
	if v = petDo(t, k, petAsk{What: "play", Game: "ball"}); v.Pet.Line != "Tii is too tired to play." || v.Pet.Mood == "playing" {
		t.Errorf("a ball for a tired one: %+v", v.Pet)
	}
	if v = petDo(t, k, petAsk{What: "play", Game: "peekaboo"}); v.Pet.Mood != "playing" {
		t.Errorf("peekaboo for a tired one: %+v", v.Pet)
	}
	petSet(t, k, func(s *petState) { s.Sick, s.Well, s.Rest = "cold", k.Pet.now().Add(time.Hour).UnixMilli(), 80 })
	if v = petDo(t, k, petAsk{What: "play", Game: "ball"}); v.Pet.Line != "Tii doesn’t feel like playing." {
		t.Errorf("a ball for a sick one: %q", v.Pet.Line)
	}
	for _, game := range []string{"", "chess", "Ball"} {
		if _, err := k.Pet.do(petAsk{What: "play", Game: game}); err == nil {
			t.Errorf("the game %q was played", game)
		}
	}
	if c := k.Pet.load().Care["played"]; c != 3 {
		t.Errorf("%d games counted, want 3", c)
	}
}

// Its night is its owner's: quiet hours, else the night light's hours, else
// nine to seven. It falls asleep by itself, wakes by itself, and is grumpy
// Put to bed and woken again at once, it had not fallen asleep yet: nothing
// to be grumpy about. A slip of the finger on the lamp, which is a place to
// tap in its room, costs nothing. (Seen on a sweep's picture, 27 Dec 2026:
// the lamp tapped twice in a row left a pet grumpy for half an hour.)
func TestPetPutToBedAndWokenAtOnce(t *testing.T) {
	k := newTestKernel(t)
	hatched(t, k, "fox", "Pip")
	// a nap by the lamp at noon, and the lamp again
	petSet(t, k, func(s *petState) { s.Rest = 50 })
	if v := petDo(t, k, petAsk{What: "lamp"}); !v.Pet.Asleep {
		t.Fatalf("the lamp at noon, tired: %+v", v.Pet)
	}
	petAdd(k, 20*time.Second)
	v := petDo(t, k, petAsk{What: "lamp"})
	if v.Pet.Asleep || v.Pet.Line != "Pip hadn’t fallen asleep yet." || v.Pet.Mood == "grumpy" {
		t.Fatalf("the lamp again 20 s later: %+v", v.Pet)
	}
	petAdd(k, petSaying+time.Second)
	if v = petSee(k); v.Pet.Mood == "grumpy" || petSays(v, "grumpy") {
		t.Fatalf("a moment later: %+v", v.Pet)
	}
	if s := k.Pet.load(); s.Grumpy != 0 || s.Bed != 0 {
		t.Fatalf("kept: grumpy %d, bed %d", s.Grumpy, s.Bed)
	}
	// just under two minutes: the same; just over: it was asleep
	petSet(t, k, func(s *petState) { s.Rest = 50 })
	petDo(t, k, petAsk{What: "sleep"})
	petAdd(k, petSettle-time.Second)
	if v = petDo(t, k, petAsk{What: "wake"}); v.Pet.Line != "Pip hadn’t fallen asleep yet." {
		t.Errorf("a second before it is asleep: %q", v.Pet.Line)
	}
	petSet(t, k, func(s *petState) { s.Rest = 50 })
	petDo(t, k, petAsk{What: "sleep"})
	petAdd(k, petSettle+time.Second)
	if v = petDo(t, k, petAsk{What: "wake"}); v.Pet.Line != "Pip was fast asleep. It is grumpy now." {
		t.Errorf("a second after: %q", v.Pet.Line)
	}
	// the same in its night: to bed and up again at once
	petSet(t, k, func(s *petState) { s.Grumpy = 0 })
	petAt(k, "22:00")
	petSee(k)
	petSet(t, k, func(s *petState) {
		s.Bed, s.Tucked, s.Nap, s.Grumpy, s.Touched = 0, false, false, 0, k.Pet.now().UnixMilli()
	})
	if v = petDo(t, k, petAsk{What: "sleep"}); !v.Pet.Asleep || v.Pet.Line != "Good night, Pip." {
		t.Fatalf("to bed at ten: %+v", v.Pet)
	}
	petAdd(k, time.Minute)
	if v = petDo(t, k, petAsk{What: "wake"}); v.Pet.Asleep || v.Pet.Line != "Pip hadn’t fallen asleep yet." || v.Pet.Mood == "grumpy" {
		t.Fatalf("up again a minute later: %+v", v.Pet)
	}
	// one that fell asleep on the rug by itself was asleep, however short ago
	petSet(t, k, func(s *petState) {
		s.Bed, s.Tucked, s.Nap, s.Touched = k.Pet.now().Add(-30*time.Second).UnixMilli(), false, false, k.Pet.now().Add(-time.Hour).UnixMilli()
	})
	if v = petDo(t, k, petAsk{What: "wake"}); v.Pet.Line != "Pip was fast asleep. It is grumpy now." {
		t.Errorf("woken half a minute after it dozed off by itself: %q", v.Pet.Line)
	}
}

// when it is woken before its time.
func TestPetSleepsByItsOwnersNight(t *testing.T) {
	k := newTestKernel(t)
	hatched(t, k, "tortoise", "Olm")
	if v := petDo(t, k, petAsk{What: "sleep"}); v.Pet.Line != "Olm isn’t tired." || v.Pet.Asleep {
		t.Fatalf("to bed at noon, wide awake: %+v", v.Pet)
	}
	if v := petDo(t, k, petAsk{What: "wake"}); v.Pet.Line != "Olm is up already." {
		t.Errorf("woken while up: %q", v.Pet.Line)
	}
	petAt(k, "20:59")
	if v := petSee(k); v.Pet.Mood == "sleepy" || v.Pet.Asleep || v.Next > 60001 {
		t.Fatalf("a minute before its bedtime: %+v next %d", v.Pet, v.Next)
	}
	petAt(k, "21:00")
	v := petSee(k)
	if v.Pet.Mood != "sleepy" || v.Pet.Asleep || !v.Night {
		t.Fatalf("at its bedtime: %+v", v.Pet)
	}
	if v.Next > int64(petDoze/time.Millisecond)+1 {
		t.Errorf("at its bedtime the next change is in %d ms", v.Next)
	}
	petAt(k, "21:31")
	v = petSee(k)
	if !v.Pet.Asleep || v.Pet.Tucked || v.Pet.Mood != "asleep" || v.Pet.Line != "Olm fell asleep on the rug." || petHasTone(v, "g75") {
		t.Fatalf("half an hour later, left alone: %+v", v.Pet)
	}
	if v.Spots[0].ID != "pet" || v.Spots[0].Label != "Olm, asleep" {
		t.Errorf("asleep, its spot is %+v", v.Spots[0])
	}
	// a stroke doesn't wake it; the lamp tucks it in
	if v = petDo(t, k, petAsk{What: "stroke"}); !v.Pet.Asleep || v.Pet.Line != "Olm smiles in its sleep." {
		t.Fatalf("stroked in its sleep: %+v", v.Pet)
	}
	if v = petDo(t, k, petAsk{What: "tickle"}); !v.Pet.Asleep || v.Pet.Line != "Olm wriggles in its sleep." {
		t.Errorf("tickled in its sleep: %+v", v.Pet)
	}
	v = petDo(t, k, petAsk{What: "lamp", W: 984, H: 804})
	if !v.Pet.Tucked || v.Pet.Line != "Lamp off. Sleep well, Olm." || !petHasTone(v, "g75") {
		t.Fatalf("the lamp, with it asleep on the rug: %+v", v.Pet)
	}
	if v = petDo(t, k, petAsk{What: "sleep"}); v.Pet.Line != "Olm is asleep already." {
		t.Errorf("to bed twice: %q", v.Pet.Line)
	}
	for _, what := range []string{"feed", "teeth", "toilet", "play", "lift", "check", "tea", "medicine"} {
		if v := petDo(t, k, petAsk{What: what, Food: "soup", Game: "ball"}); v.Pet.Line != "Olm is asleep." || !v.Pet.Asleep {
			t.Errorf("%s in its sleep: %q", what, v.Pet.Line)
		}
	}
	petAt(k, "06:59")
	if v = petSee(k); !v.Pet.Asleep || v.Next > 60001 {
		t.Fatalf("a minute before it wakes: %+v next %d", v.Pet, v.Next)
	}
	petAt(k, "07:00")
	v = petSee(k)
	if v.Pet.Asleep || v.Pet.Tucked || v.Night || petNeedOf(t, v, "rest").V != 100 || petHasTone(v, "g75") {
		t.Fatalf("at seven: %+v", v.Pet)
	}
	// something done with it keeps it up: twenty minutes after the last of it
	petAt(k, "21:25")
	petDo(t, k, petAsk{What: "stroke"})
	petAt(k, "21:40")
	if v = petSee(k); v.Pet.Asleep {
		t.Fatal("asleep a quarter of an hour after a stroke")
	}
	petAt(k, "21:46")
	if v = petSee(k); !v.Pet.Asleep {
		t.Fatal("still up twenty minutes after the last stroke")
	}
	// woken in the night: grumpy, and back to sleep when it is left alone
	v = petDo(t, k, petAsk{What: "wake"})
	if v.Pet.Asleep || v.Pet.Mood != "sleepy" && v.Pet.Mood != "grumpy" || v.Pet.Line != "Olm was fast asleep. It is grumpy now." {
		t.Fatalf("woken at a quarter to ten: %+v", v.Pet)
	}
	petAdd(k, petSaying+time.Second)
	if v = petSee(k); v.Pet.Mood != "grumpy" || !petSays(v, "woken too early") {
		t.Fatalf("a moment later: %+v", v.Pet)
	}
	if v = petDo(t, k, petAsk{What: "tickle"}); v.Pet.Line != "Olm is not in the mood." {
		t.Errorf("a grumpy one tickled: %q", v.Pet.Line)
	}
	if v = petDo(t, k, petAsk{What: "play", Game: "peekaboo"}); k.Pet.load().Grumpy != 0 {
		t.Errorf("a game doesn't cheer it up: %+v", v.Pet)
	}
	petAdd(k, petQuiet+time.Minute)
	if v = petSee(k); !v.Pet.Asleep {
		t.Fatalf("left alone in the night it sleeps again: %+v", v.Pet)
	}
	// put to bed by its owner: the lamp off at once
	petAt(k, "07:00")
	petAt(k, "21:05")
	v = petDo(t, k, petAsk{What: "lamp", W: 984, H: 804})
	if !v.Pet.Asleep || !v.Pet.Tucked || v.Pet.Line != "Good night, Olm." || !petHasTone(v, "g75") {
		t.Fatalf("the lamp at five past nine: %+v", v.Pet)
	}
	petAdd(k, 10*time.Minute) // (at once it would not be asleep yet: TestPetPutToBedAndWokenAtOnce)
	if v = petDo(t, k, petAsk{What: "lamp"}); v.Pet.Asleep || !petSays(v, "grumpy") {
		t.Fatalf("the lamp again, ten minutes on: %+v", v.Pet)
	}
}

func TestPetNaps(t *testing.T) {
	k := newTestKernel(t)
	hatched(t, k, "fox", "Pip")
	petSet(t, k, func(s *petState) { s.Rest = 50 })
	v := petDo(t, k, petAsk{What: "sleep", W: 984, H: 804})
	if !v.Pet.Asleep || !v.Pet.Tucked || v.Pet.Line != "A little nap for Pip." || v.Night {
		t.Fatalf("a nap: %+v", v.Pet)
	}
	petAdd(k, petSaying+time.Second)
	if v = petSee(k); v.Pet.Line != "Pip is asleep. Sleep well." {
		t.Errorf("in its nap: %q", v.Pet.Line)
	}
	petAdd(k, 4*time.Hour) // 50 of 100 at 12 an hour: four hours and ten minutes
	if v = petSee(k); !v.Pet.Asleep || v.Next > int64(11*time.Minute/time.Millisecond) {
		t.Fatalf("four hours into its nap: %+v next %d", v.Pet, v.Next)
	}
	petAdd(k, 11*time.Minute)
	if v = petSee(k); v.Pet.Asleep || petNeedOf(t, v, "rest").V < 99 {
		t.Fatalf("rested: %+v", v.Pet)
	}
	// woken from a nap before it is rested
	petSet(t, k, func(s *petState) { s.Rest = 30 })
	petDo(t, k, petAsk{What: "sleep"})
	petAdd(k, 10*time.Minute)
	if v = petDo(t, k, petAsk{What: "wake"}); !petSays(v, "grumpy") {
		t.Errorf("woken ten minutes into its nap: %q", v.Pet.Line)
	}
	// and after it is rested enough: no hard feelings
	petSet(t, k, func(s *petState) { s.Grumpy, s.Rest = 0, 30 })
	petDo(t, k, petAsk{What: "sleep"})
	petAdd(k, 5*time.Hour-30*time.Minute)
	petSet(t, k, func(s *petState) {
		if s.Bed == 0 { // it woke by itself: asleep again for the test
			s.Bed, s.Nap, s.Tucked, s.Rest = k.Pet.now().UnixMilli(), true, true, 85
		}
	})
	if v = petDo(t, k, petAsk{What: "wake"}); v.Pet.Line != "Good morning, Pip!" || v.Pet.Asleep {
		t.Errorf("woken when rested: %+v", v.Pet)
	}
	// so tired that its eyes fall shut: it naps by itself, on the rug
	petAt(k, "10:00")
	petSet(t, k, func(s *petState) { s.Rest, s.Touched = 12, k.Pet.now().Add(-time.Hour).UnixMilli() })
	if v = petSee(k); v.Pet.Mood != "sleepy" || v.Pet.Wish != "sleep" || v.Pet.Asleep {
		t.Fatalf("very tired: %+v", v.Pet)
	}
	petAdd(k, 30*time.Minute)
	if v = petSee(k); !v.Pet.Asleep || v.Pet.Tucked || v.Pet.Line != "Pip is having a nap." {
		t.Fatalf("half an hour later: %+v", v.Pet)
	}
}

func TestPetBedtimeFollowsQuietHoursAndTheNightLight(t *testing.T) {
	k := newTestKernel(t)
	hatched(t, k, "cat", "Tom")
	if from, to := k.Pet.bedtime(k.Pet.now()); from != 21*60 || to != 7*60 {
		t.Fatalf("with nothing set its night is %d to %d", from, to)
	}
	k.Settings.Merge(map[string]any{"nightLight": map[string]any{"mode": "custom", "from": "20:00", "to": "08:00"}})
	if from, to := k.Pet.bedtime(k.Pet.now()); from != 20*60 || to != 8*60 {
		t.Fatalf("with a night light from eight to eight its night is %d to %d", from, to)
	}
	k.Settings.Merge(map[string]any{"notify": map[string]any{"quiet": true, "quietFrom": "22:30", "quietTo": "06:15"}})
	if from, to := k.Pet.bedtime(k.Pet.now()); from != 22*60+30 || to != 6*60+15 {
		t.Fatalf("with quiet hours its night is %d to %d", from, to)
	}
	petAt(k, "21:45")
	petSet(t, k, func(s *petState) { s.Food, s.Rest, s.Clean, s.Fun, s.Close = 90, 90, 90, 90, 90 })
	if v := petSee(k); v.Pet.Mood == "sleepy" || v.Pet.Asleep {
		t.Fatalf("at a quarter to ten, quiet hours from half past: %+v", v.Pet)
	}
	petAt(k, "22:30")
	if v := petSee(k); v.Pet.Mood != "sleepy" {
		t.Fatalf("at half past ten: %+v", v.Pet)
	}
	petAt(k, "23:01")
	if v := petSee(k); !v.Pet.Asleep {
		t.Fatalf("at eleven: %+v", v.Pet)
	}
	petAt(k, "06:14")
	if v := petSee(k); !v.Pet.Asleep {
		t.Fatalf("a minute before quiet hours end: %+v", v.Pet)
	}
	petAt(k, "06:15")
	if v := petSee(k); v.Pet.Asleep {
		t.Fatalf("when quiet hours end: %+v", v.Pet)
	}
	// quiet hours of no length are none
	k.Settings.Merge(map[string]any{"notify": map[string]any{"quietFrom": "06:15"}})
	if from, to := k.Pet.bedtime(k.Pet.now()); from != 20*60 || to != 8*60 {
		t.Errorf("quiet hours from a quarter past six to a quarter past six: its night is %d to %d", from, to)
	}
}

func TestPetHealth(t *testing.T) {
	k := newTestKernel(t)
	hatched(t, k, "hedgehog", "Igel")
	if v := petDo(t, k, petAsk{What: "check", W: 984, H: 804}); v.Pet.Line != "The thermometer says: Igel is well." || v.Pet.Doing != "thermometer" {
		t.Fatalf("looked at, well: %+v", v.Pet)
	}
	if v := petDo(t, k, petAsk{What: "medicine"}); v.Pet.Line != "Igel is well and needs none." {
		t.Errorf("medicine for a well one: %q", v.Pet.Line)
	}
	if v := petDo(t, k, petAsk{What: "tea"}); v.Pet.Line != "Igel sips its tea." || v.Pet.Doing != "tea" {
		t.Errorf("tea for a well one: %+v", v.Pet)
	}
	cold := func() {
		petAt(k, "12:00")
		petSet(t, k, func(s *petState) {
			now := k.Pet.now()
			s.Sick, s.SickAt, s.Well, s.Found, s.Cure, s.Bed = "cold", now.UnixMilli(), now.Add(48*time.Hour).UnixMilli(), false, 0, 0
			s.Rest, s.Food, s.Fun, s.Close, s.Clean = 90, 90, 90, 90, 90
			s.Seen, s.Missed, s.Back = now.UnixMilli(), 0, 0 // (and its owner was there all along)
		})
		petAdd(k, petDoing+petSaying)
	}
	cold()
	v := petSee(k)
	if v.Pet.Mood != "sick" || v.Pet.Sick != "unknown" || v.Pet.Line != "Igel doesn’t feel well." || petNeedOf(t, v, "health").Word != "Not well" {
		t.Fatalf("a cold nobody has looked at: %+v", v.Pet)
	}
	if v = petDo(t, k, petAsk{What: "check"}); v.Pet.Line != "The thermometer says: Igel has a cold." || v.Pet.Sick != "cold" {
		t.Fatalf("looked at: %+v", v.Pet)
	}
	petAdd(k, petDoing+petSaying)
	if v = petSee(k); v.Pet.Line != "Igel has a cold." || petNeedOf(t, v, "health").Word != "A cold" {
		t.Errorf("a cold that is known: %+v", v.Pet)
	}
	if v = petDo(t, k, petAsk{What: "medicine"}); v.Pet.Line != "Igel swallows it bravely." || !v.Pet.Better {
		t.Fatalf("medicine: %+v", v.Pet)
	}
	if v = petDo(t, k, petAsk{What: "medicine"}); v.Pet.Line != "One spoon a day is enough." {
		t.Errorf("medicine twice: %q", v.Pet.Line)
	}
	if v = petDo(t, k, petAsk{What: "tea"}); v.Pet.Line != "Warm tea. That helps." {
		t.Errorf("tea: %q", v.Pet.Line)
	}
	petAdd(k, petDoing+petSaying)
	if v = petSee(k); v.Pet.Line != "Igel is getting better." || petNeedOf(t, v, "health").Word != "Getting better" {
		t.Errorf("with medicine and tea: %+v", v.Pet)
	}
	petAdd(k, 2*time.Hour-petDoing-petSaying-time.Minute)
	if v = petSee(k); v.Pet.Sick == "" || v.Next > 60001 {
		t.Fatalf("a minute before it is well: %+v next %d", v.Pet, v.Next)
	}
	petAdd(k, time.Minute+time.Second)
	if v = petSee(k); v.Pet.Sick != "" || petNeedOf(t, v, "health").Word != "Well" || v.Pet.Mood == "sick" {
		t.Fatalf("two hours after medicine and tea: %+v", v.Pet)
	}
	// medicine alone: half a day; tea alone: a day; nothing at all: two days. It never gets worse.
	for _, c := range []struct {
		what string
		d    time.Duration
	}{{"medicine", 12 * time.Hour}, {"tea", 24 * time.Hour}, {"", 48 * time.Hour}} {
		cold()
		if c.what != "" {
			petDo(t, k, petAsk{What: c.what})
		}
		petAdd(k, c.d-petDoing-petSaying-time.Minute)
		if v = petSee(k); v.Pet.Sick == "" {
			t.Errorf("with %q it is well before %v", c.what, c.d)
		}
		petAdd(k, 2*time.Minute)
		if v = petSee(k); v.Pet.Sick != "" {
			t.Errorf("with %q it is still sick after %v: %+v", c.what, c.d, v.Pet)
		}
	}
	// a tummy ache: medicine is not the thing, tea is
	petAt(k, "12:00")
	petSet(t, k, func(s *petState) {
		now := k.Pet.now()
		s.Sick, s.SickAt, s.Well, s.Found, s.Cure, s.Bed, s.Rest = "tummy", now.UnixMilli(), now.Add(12*time.Hour).UnixMilli(), false, 0, 0, 90
		s.Seen, s.Missed, s.Back = now.UnixMilli(), 0, 0
	})
	if v = petDo(t, k, petAsk{What: "check"}); v.Pet.Line != "No fever: it is Igel’s tummy. Too many sweets." || v.Pet.Sick != "tummy" {
		t.Errorf("a tummy ache looked at: %+v", v.Pet)
	}
	if v = petDo(t, k, petAsk{What: "medicine"}); v.Pet.Line != "Medicine doesn’t help a tummy ache. Tea does." || v.Pet.Better {
		t.Errorf("medicine for a tummy ache: %+v", v.Pet)
	}
	petDo(t, k, petAsk{What: "tea"})
	petAdd(k, time.Hour+time.Second)
	if v = petSee(k); v.Pet.Sick != "" {
		t.Errorf("an hour after tea its tummy still aches: %+v", v.Pet)
	}
}

func TestPetCuddles(t *testing.T) {
	k := newTestKernel(t)
	hatched(t, k, "blot", "Dot")
	petSet(t, k, func(s *petState) { s.Fun, s.Close = 50, 50 })
	calm := petSee(k)
	if len(calm.Spots) != 3 || calm.Spots[0].Label != "Stroke Dot" || calm.Spots[0].Do != "stroke" || calm.Spots[1].Label != "Tickle Dot" || calm.Spots[1].Do != "tickle" || calm.Spots[2].Do != "lamp" {
		t.Fatalf("its spots: %+v", calm.Spots)
	}
	v := petDo(t, k, petAsk{What: "tickle", W: 984, H: 804})
	if v.Pet.Line != "Dot giggles." || v.Pet.Mood != "glad" || petNeedOf(t, v, "fun").V != 60 || petNeedOf(t, v, "close").V != 56 {
		t.Fatalf("tickled: %+v", v.Pet)
	}
	v = petDo(t, k, petAsk{What: "lift", W: 984, H: 804})
	if v.Pet.Line != "Up you go, Dot!" || v.Pet.Mood != "held" || petNeedOf(t, v, "close").V != 66 || v.Picture == calm.Picture {
		t.Fatalf("picked up: %+v", v.Pet)
	}
	if v.Spots[0].Y >= calm.Spots[0].Y {
		t.Errorf("held up, its spot is at %d, on the rug at %d", v.Spots[0].Y, calm.Spots[0].Y)
	}
	v = petDo(t, k, petAsk{What: "stroke"})
	if v.Pet.Mood != "glad" || petNeedOf(t, v, "close").V != 72 || petNeedOf(t, v, "fun").V != 62 || v.Pet.Doing != "" {
		t.Fatalf("stroked: %+v", v.Pet)
	}
	if c := k.Pet.load().Care["cuddled"]; c != 3 {
		t.Errorf("%d cuddles counted, want 3", c)
	}
}

// What it becomes is decided by how it was looked after, at the ages that
// show it; and the album has a picture of each age.
func TestPetGrowsUpByHowItWasLookedAfter(t *testing.T) {
	for _, c := range []struct {
		fed, washed, played, cuddled int
		want                         string
	}{{0, 0, 0, 0, "dreamy"}, {3, 0, 1, 2, "dreamy"}, {30, 2, 4, 10, "round"}, {10, 12, 4, 10, "neat"}, {10, 1, 20, 10, "sporty"},
		{10, 1, 2, 60, "cuddly"}, {12, 4, 8, 24, "bright"}} {
		if got := petShapeOf(map[string]int{"fed": c.fed, "washed": c.washed, "played": c.played, "cuddled": c.cuddled}); got != c.want {
			t.Errorf("fed %d, washed %d, played %d, cuddled %d: %s, want %s", c.fed, c.washed, c.played, c.cuddled, got, c.want)
		}
	}
	for id, sh := range petShapes {
		if sh[0] == "" || sh[1] == "" || strings.HasSuffix(sh[1], ".") {
			t.Errorf("shape %s: %q", id, sh)
		}
	}
	k := newTestKernel(t)
	hatched(t, k, "fox", "Pip")
	for i := 0; i < 12; i++ {
		petSet(t, k, func(s *petState) { s.Rest = 90 })
		petDo(t, k, petAsk{What: "play", Game: "ball"})
	}
	day := 24 * time.Hour
	petAdd(k, 5*day)
	v := petSee(k)
	if v.Pet.Age != "child" || v.Pet.Shape != "" || k.Pet.load().Shape != "" {
		t.Fatalf("a child has no shape yet: %+v", v.Pet)
	}
	petAdd(k, 6*day)
	v = petSee(k)
	if v.Pet.Age != "young" || v.Pet.Shape != "sporty" || v.Pet.ShapeName != "Quick and strong" || v.Pet.ShapeWhy == "" {
		t.Fatalf("young, after all those games: %+v", v.Pet)
	}
	petSet(t, k, func(s *petState) { s.Shape = "" })
	if plain := petSee(k); plain.Picture == v.Picture || plain.Pet.ShapeName != "" {
		t.Error("what it became is not to be seen on it")
	}
	petSet(t, k, func(s *petState) { s.Shape = "sporty" })
	// fed a lot from then on: grown, it is round
	for i := 0; i < 40; i++ {
		petSet(t, k, func(s *petState) { s.Food, s.Bed = 30, 0 })
		petDo(t, k, petAsk{What: "feed", Food: "porridge"})
	}
	petAdd(k, 20*day)
	if v = petSee(k); v.Pet.Age != "grown" || v.Pet.Shape != "round" {
		t.Fatalf("grown, after all that porridge: %s, %s", v.Pet.Age, v.Pet.Shape)
	}
	petAdd(k, 100*day)
	if v = petSee(k); v.Pet.Age != "wise" || v.Pet.Shape != "round" {
		t.Fatalf("wise: %s, %s", v.Pet.Age, v.Pet.Shape)
	}
	// the album: one of each age, in their order, each on the day it began
	type album struct {
		Photos []struct {
			ID, Days                            int
			At                                  int64
			Age, Shape, Weight, Height, Picture string
			Label                               string
			Own                                 bool
		}
		Own, Most int
	}
	read := func(w int) album {
		var a album
		b, _ := json.Marshal(k.Pet.album(w))
		if err := json.Unmarshal(b, &a); err != nil {
			t.Fatal(err)
		}
		return a
	}
	a := read(200)
	if len(a.Photos) != 5 || a.Own != 0 || a.Most != petOwnPhotos {
		t.Fatalf("%d pictures in the album of a wise one, %d its owner's", len(a.Photos), a.Own)
	}
	hatch := k.Pet.load().Hatched
	for i, want := range []struct {
		age   string
		days  int
		shape string
	}{{"baby", 0, ""}, {"child", 3, ""}, {"young", 10, "sporty"}, {"grown", 30, "round"}, {"wise", 120, "round"}} {
		ph := a.Photos[i]
		if ph.Age != want.age || ph.Days != want.days || ph.Shape != want.shape || ph.Own || ph.At != hatch+int64(want.days)*int64(day/time.Millisecond) {
			t.Errorf("picture %d: %+v, want %+v", i, ph, want)
		}
		if ph.Weight == "" || ph.Height == "" || !strings.Contains(ph.Label, "Pip") || !strings.Contains(ph.Picture, `width="200"`) {
			t.Errorf("picture %d: %q %q %q", i, ph.Weight, ph.Height, ph.Label)
		}
		wellFormed(t, ph.Age, ph.Picture)
	}
	if read(0).Photos[0].Picture != "" {
		t.Error("a picture nobody asked for")
	}
	// its owner's own pictures: as many as the album holds, and out again
	v = petDo(t, k, petAsk{What: "photo"})
	if v.Pet.Line != "Click! That one is in the album." {
		t.Errorf("a picture: %q", v.Pet.Line)
	}
	for i := 1; i < petOwnPhotos; i++ {
		petDo(t, k, petAsk{What: "photo"})
	}
	if _, err := k.Pet.do(petAsk{What: "photo"}); err == nil || !strings.Contains(err.Error(), "full") {
		t.Fatalf("picture %d: %v", petOwnPhotos+1, err)
	}
	a = read(0)
	if len(a.Photos) != 5+petOwnPhotos || a.Own != petOwnPhotos || !a.Photos[5].Own || a.Photos[5].Age != "wise" {
		t.Fatalf("%d pictures, %d its owner's", len(a.Photos), a.Own)
	}
	if _, err := k.Pet.do(petAsk{What: "unphoto", ID: a.Photos[0].ID}); err == nil || !strings.Contains(err.Error(), "stay") {
		t.Errorf("the picture of the baby taken out: %v", err)
	}
	if _, err := k.Pet.do(petAsk{What: "unphoto", ID: 9999}); err == nil {
		t.Error("a picture that is not there was taken out")
	}
	petDo(t, k, petAsk{What: "unphoto", ID: a.Photos[7].ID})
	b := read(0)
	if len(b.Photos) != len(a.Photos)-1 || b.Own != petOwnPhotos-1 {
		t.Fatalf("one out: %d pictures", len(b.Photos))
	}
	for _, ph := range b.Photos {
		if ph.ID == a.Photos[7].ID {
			t.Error("the picture is still there")
		}
	}
	petDo(t, k, petAsk{What: "photo"}) // and there is room for one again
	if ids := read(0).Photos; ids[len(ids)-1].ID <= a.Photos[len(a.Photos)-1].ID {
		t.Error("a new picture got a number that was used before")
	}
	// a clock set back takes no picture out and adds none
	petAdd(k, -200*day)
	petSee(k)
	if n := len(read(0).Photos); n != 5+petOwnPhotos {
		t.Errorf("with the clock set back: %d pictures", n)
	}
}

// A pet from before it had needs (the first part's) gets them, and the
// pictures of the ages it has been through.
func TestPetFromBeforeItHadNeeds(t *testing.T) {
	k := newTestKernel(t)
	petAt(k, "12:00")
	now := k.Pet.now()
	hatch := now.Add(-12*24*time.Hour - time.Hour).UnixMilli()
	_ = k.KV.Put("pet", "state", []byte(`{"kind":"fox","name":"Pip","egg":`+strconv.FormatInt(hatch-5000, 10)+`,"warm":6,"hatched":`+strconv.FormatInt(hatch, 10)+`,"strokes":3,"said":3}`))
	v := petSee(k)
	if v.Pet == nil || v.Pet.Age != "young" || len(v.Pet.Needs) != 6 || v.Pet.Asleep {
		t.Fatalf("a pet of twelve days from before: %+v", v.Pet)
	}
	s := k.Pet.load()
	if len(s.Album) != 3 || s.Album[2].Age != "young" || s.Shape != "dreamy" || s.At == 0 || len(s.Marks) != 1 {
		t.Fatalf("what was kept of it: album %+v, shape %q, marks %+v", s.Album, s.Shape, s.Marks)
	}
}

func TestPetBirthday(t *testing.T) {
	k := newTestKernel(t)
	k.Pet.plain = false                                                        // (the calendar's feast days are kept here)
	k.Pet.did = func(time.Time) map[string]map[string]int { return didDays{} } // (and the owner did nothing else)
	// a day of the year with no other feast near it, whatever day the test runs on
	petAdd(k, time.Date(2027, time.May, 10, 12, 0, 0, 0, time.Local).Sub(k.Pet.now()))
	hatched(t, k, "rabbit", "Bun")
	now := k.Pet.now()
	born := func(y int, m time.Month, d int) {
		petSet(t, k, func(s *petState) {
			s.Hatched = time.Date(y, m, d, 9, 0, 0, 0, now.Location()).UnixMilli()
			s.Egg, s.Aged, s.Album = s.Hatched, "", nil
			s.Food, s.Rest, s.Clean, s.Fun, s.Close, s.Missed, s.Seen = 90, 90, 90, 90, 90, 0, now.UnixMilli()
		})
	}
	born(now.Year()-1, now.Month(), now.Day())
	// the first look of the day says what it brought: leaves for looking in, and for the feast day
	v := petSee(k)
	if v.Pet.Birthday != 1 || v.Found == nil || v.Found.Leaves != 22 || v.Pet.Line != "22 new leaves: a feast day and looking in." {
		t.Fatalf("the first look on its birthday: %+v, %+v", v.Found, v.Pet)
	}
	v = petSee(k)
	if v.Pet.Birthday != 1 || v.Pet.Feast != "its" || v.Pet.Mood != "glad" || v.Pet.Line != "Happy birthday, Bun! One year together." {
		t.Fatalf("a year old today: %+v", v.Pet)
	}
	plain := petRoom(984, 804, petLook{Kind: "rabbit", Mood: "glad", Age: v.Pet.Age, Shape: v.Pet.Shape}, petScene{}, "x")
	if len(v.Picture) <= len(plain) {
		t.Error("no cake on its birthday")
	}
	born(now.Year()-3, now.Month(), now.Day())
	if v = petSee(k); v.Pet.Birthday != 3 || v.Pet.Line != "Happy birthday, Bun! 3 years together." {
		t.Fatalf("three years old today: %+v", v.Pet)
	}
	yesterday := now.AddDate(0, 0, -1)
	born(now.Year()-1, yesterday.Month(), yesterday.Day())
	if v = petSee(k); v.Pet.Birthday != 0 || petSays(v, "birthday") {
		t.Fatalf("a year and a day: %+v", v.Pet)
	}
	born(now.Year(), now.Month(), now.Day())
	if v = petSee(k); v.Pet.Birthday != 0 {
		t.Fatalf("hatched today: %+v", v.Pet)
	}
	// born on a leap day: in other years the day before the first of March
	to := time.Date(2027, time.February, 28, 12, 0, 0, 0, now.Location())
	petAdd(k, to.Sub(k.Pet.now()))
	now = k.Pet.now()
	born(2024, time.February, 29)
	if v = petSee(k); v.Pet.Birthday != 3 {
		t.Fatalf("born on 29 February 2024, on 28 February 2027: %+v", v.Pet)
	}
	petAdd(k, 24*time.Hour)
	petSet(t, k, func(s *petState) { s.Food, s.Rest, s.Clean, s.Fun, s.Close = 90, 90, 90, 90, 90 })
	if v = petSee(k); v.Pet.Birthday != 0 {
		t.Fatalf("and on 1 March: %+v", v.Pet)
	}
}

// Its height and weight: a mark for each day its owner looked in, and it grows.
func TestPetGrowthChart(t *testing.T) {
	last := map[string]int{}
	for _, kind := range petKinds {
		s := &petState{Kind: kind.ID, Hatched: 1}
		for d := 0; d < 200; d++ {
			mm, g := s.size(time.UnixMilli(1).Add(time.Duration(d) * 24 * time.Hour))
			if mm < last[kind.ID+"mm"] || g < last[kind.ID+"g"] || mm <= 0 || g <= 0 {
				t.Fatalf("%s shrinks at day %d: %d mm, %d g", kind.ID, d, mm, g)
			}
			last[kind.ID+"mm"], last[kind.ID+"g"] = mm, g
		}
		if sz := petSizes[kind.ID]; float64(last[kind.ID+"mm"]) < sz[0]*0.99 || float64(last[kind.ID+"g"]) < sz[1]*0.97 {
			t.Errorf("a grown %s is %d mm and %d g, want %v", kind.ID, last[kind.ID+"mm"], last[kind.ID+"g"], sz)
		}
	}
	if petGrams(999) != "999 g" || petGrams(1000) != "1.0 kg" || petGrams(4960) != "5.0 kg" || petCm(125) != "12.5 cm" || petCm(400) != "40.0 cm" {
		t.Errorf("as words: %s %s %s %s %s", petGrams(999), petGrams(1000), petGrams(4960), petCm(125), petCm(400))
	}
	k := newTestKernel(t)
	type growth struct {
		Marks          []petMark
		Height, Weight string
		Days           int
	}
	read := func() growth {
		var g growth
		b, _ := json.Marshal(k.Pet.growth())
		if err := json.Unmarshal(b, &g); err != nil {
			t.Fatal(err)
		}
		return g
	}
	if g := read(); g.Marks == nil || len(g.Marks) != 0 {
		t.Fatalf("with no pet: %+v", g)
	}
	hatched(t, k, "owl", "Ulla")
	petSee(k)
	petSee(k)
	g := read()
	if len(g.Marks) != 1 || g.Marks[0].Day != 0 || g.Height == "" || g.Weight == "" {
		t.Fatalf("on its first day: %+v", g)
	}
	for d := 1; d <= 5; d++ {
		petAdd(k, 24*time.Hour)
		if d != 3 { // a day nobody looked in leaves no mark
			petSee(k)
		}
	}
	g = read()
	if len(g.Marks) != 5 || g.Days != 5 || g.Marks[3].Day != 4 || g.Marks[4].MM <= g.Marks[0].MM {
		t.Fatalf("after five days, four of them looked in: %+v", g)
	}
	// more days than are kept: the oldest go, the first and the newest stay
	petSet(t, k, func(s *petState) {
		s.Marks = nil
		for d := 0; d < petMarksMost+50; d++ {
			s.Marks = append(s.Marks, petMark{Day: d, Grams: 100 + d, MM: 100 + d})
		}
		s.Hatched = k.Pet.now().Add(-time.Duration(petMarksMost+60) * 24 * time.Hour).UnixMilli()
		s.Egg = s.Hatched
	})
	petSee(k)
	if s := k.Pet.load(); len(s.Marks) != petMarksMost || s.Marks[0].Day != 0 || s.Marks[len(s.Marks)-1].Day != petMarksMost+60 {
		t.Fatalf("%d marks kept, from day %d to day %d", len(s.Marks), s.Marks[0].Day, s.Marks[len(s.Marks)-1].Day)
	}
}

// Every scene of its care is a picture drawn whole, in whole pixels, at every
// size of room; and what can be touched in it lies inside it, large enough
// for a finger, and no two of them on top of each other.
func TestPetScenesAreDrawnAndCanBeTouched(t *testing.T) {
	scenes := []struct {
		mood string
		sc   petScene
		l    petLook
	}{
		{"calm", petScene{}, petLook{}}, {"sleepy", petScene{Night: true}, petLook{}}, {"grumpy", petScene{}, petLook{}}, {"sick", petScene{Prop: "tea"}, petLook{}},
		{"needs", petScene{}, petLook{}}, {"wants", petScene{}, petLook{Wish: "food"}}, {"wants", petScene{}, petLook{Wish: "wash", Dusty: true}},
		{"wants", petScene{}, petLook{Wish: "play"}}, {"wants", petScene{}, petLook{Wish: "cuddle"}}, {"eating", petScene{Prop: "cake", Mess: []string{"crumbs"}}, petLook{}},
		{"playing", petScene{Prop: "ball"}, petLook{}}, {"playing", petScene{Prop: "peekaboo"}, petLook{}}, {"held", petScene{Held: true}, petLook{}},
		{"bath", petScene{Tub: 1}, petLook{}}, {"bath", petScene{Tub: 1, Foam: 3}, petLook{}}, {"bath", petScene{Tub: 2, Foam: 2}, petLook{}}, {"bath", petScene{Tub: 3, Foam: 1}, petLook{}},
		{"asleep", petScene{Night: true}, petLook{}}, {"asleep", petScene{Night: true, LampOff: true, Blanket: true}, petLook{}},
		{"calm", petScene{Mess: []string{"drop", "crumbs", "drop", "drop", "drop"}}, petLook{Shape: "neat"}}, {"glad", petScene{Prop: "potty"}, petLook{Shape: "cuddly"}},
		{"glad", petScene{Prop: "brush"}, petLook{}}, {"sick", petScene{Prop: "medicine"}, petLook{}}, {"calm", petScene{Prop: "thermometer"}, petLook{}}, {"glad", petScene{Prop: "birthday"}, petLook{}},
	}
	for _, f := range petFoods {
		scenes = append(scenes, struct {
			mood string
			sc   petScene
			l    petLook
		}{"eating", petScene{Prop: f.ID}, petLook{}})
	}
	seen := map[string]bool{}
	for _, size := range [][2]int{{988, 800}, {984, 494}, {600, 720}, {461, 378}, {200, 160}, {2400, 2400}} {
		for ki, kind := range petKinds {
			for si, sc := range scenes {
				if (ki+si)%3 != 0 && size[0] != 988 { // every scene of every kind at the usual size, a third of them at the others
					continue
				}
				for _, age := range []string{"baby", "child", "grown", "wise"} {
					if age != "grown" && (ki+si)%4 != 0 {
						continue
					}
					l := sc.l
					l.Kind, l.Mood, l.Age = kind.ID, sc.mood, age
					what := kind.ID + "/" + age + "/" + sc.mood + "/" + sc.sc.Prop + " at " + strconv.Itoa(size[0]) + "x" + strconv.Itoa(size[1])
					svg := petRoom(size[0], size[1], l, sc.sc, what)
					wellFormed(t, what, svg)
					for _, bad := range []string{"transform", "<g", "NaN", "Inf", "scale("} {
						if strings.Contains(svg, bad) {
							t.Fatalf("%s has %q in it", what, bad)
						}
					}
					if size[0] == 988 && age == "grown" {
						seen[svg] = true
						if _, err := svgRaster([]byte(svg), size[0], size[1]); err != nil {
							t.Fatalf("%s: kosd can't draw it: %v", what, err)
						}
					}
					f := &petFace{Kind: kind.ID, Name: "Pip", Age: age, Asleep: sc.mood == "asleep"}
					spots := petSpots(size[0], size[1], f, sc.sc)
					want := 2 // itself, and the lamp
					if sc.sc.Tub == 0 && sc.mood != "asleep" {
						want++ // its head and its tummy
					}
					if len(sc.sc.Mess) > 0 {
						want++
					}
					if len(spots) != want && size[0] >= 461 || len(spots) == 0 || len(spots) > want {
						t.Fatalf("%s: %d spots, want %d: %+v", what, len(spots), want, spots)
					}
					for i, s := range spots {
						if s.X < 0 || s.Y < 0 || s.X+s.W > size[0] || s.Y+s.H > size[1] || s.Label == "" || s.Do == "" || s.ID == "" {
							t.Errorf("%s: spot %+v is not inside the picture", what, s)
						}
						if least := 60; size[0] >= 461 && (s.W < least || s.H < least) {
							t.Errorf("%s: spot %s is %d x %d: too small for a finger", what, s.ID, s.W, s.H)
						}
						for _, o := range spots[i+1:] {
							if s.X < o.X+o.W && o.X < s.X+s.W && s.Y < o.Y+o.H && o.Y < s.Y+s.H {
								t.Errorf("%s: spots %s and %s lie on top of each other: %+v %+v", what, s.ID, o.ID, s, o)
							}
						}
					}
				}
			}
		}
	}
	if want := len(petKinds) * (len(scenes) - 1); len(seen) < want { // (two of the scenes differ only in what lies on the floor beyond the third thing)
		t.Errorf("%d different pictures of %d scenes", len(seen), want)
	}
	// an egg has one spot, itself
	if s := petSpots(984, 804, &petFace{Kind: "owl", Name: "Ulla", Age: "egg"}, petScene{}); len(s) != 1 || s[0].Label != "The egg" || s[0].Do != "stroke" {
		t.Errorf("an egg's spots: %+v", s)
	}
}

// What a restored backup or another version wrote about its care is taken as
// What the larder says about a food is what the pet does with it. The kept
// list only says which foods were tried: a list that says otherwise (a state
// written by another hand, an egg whose day was mended on loading) is put
// right, and never a "No thanks" under something it then eats with joy.
// (Found by eye on a sweep's picture, 27 Dec 2026: the sample pet's larder
// said "No thanks" under the cheese, and the pet ate it.)
func TestPetLarderSaysWhatItDoes(t *testing.T) {
	k := newTestKernel(t)
	petAt(k, "12:00")
	now := k.Pet.now().UnixMilli()
	raw := `{"kind":"fox","name":"Pip","egg":` + strconv.FormatInt(now-3600000, 10) + `,"warm":6,"hatched":` + strconv.FormatInt(now-3600000, 10) + `,"at":` + strconv.FormatInt(now, 10) + `,"food":50}`
	if err := k.KV.Put("pet", "state", []byte(raw)); err != nil {
		t.Fatal(err)
	}
	truth, wrong := map[string]int{}, map[string]int{}
	s := k.Pet.load()
	for _, f := range petFoods {
		truth[f.ID] = petTaste(s, f.ID)
		wrong[f.ID] = map[int]int{2: -1, 1: 2, -1: 2}[truth[f.ID]] // each one the other way round
	}
	petSet(t, k, func(s *petState) { s.Tastes = wrong })
	shown := func() map[string]int {
		out := map[string]int{}
		b, _ := json.Marshal(k.Pet.larder(0))
		var l struct {
			Groups []struct {
				Foods []struct {
					ID    string `json:"id"`
					Taste int    `json:"taste"`
				} `json:"foods"`
			} `json:"groups"`
		}
		if err := json.Unmarshal(b, &l); err != nil {
			t.Fatal(err)
		}
		for _, g := range l.Groups {
			for _, f := range g.Foods {
				out[f.ID] = f.Taste
			}
		}
		return out
	}
	for id, got := range shown() {
		if got != truth[id] {
			t.Errorf("the larder says %d under the %s, and the pet makes %d of it", got, id, truth[id])
		}
	}
	// and each food does what its label said
	for _, f := range petFoods {
		petSet(t, k, func(s *petState) { s.Food, s.Sweets, s.Sick, s.DidUntil, s.Bed = 50, nil, "", 0, 0 })
		v := petDo(t, k, petAsk{What: "feed", Food: f.ID})
		switch truth[f.ID] {
		case 2:
			if !petSays(v, "loves "+f.Many) {
				t.Errorf("%s, loved: %q", f.ID, v.Pet.Line)
			}
		case -1:
			if !petSays(v, "turns away") {
				t.Errorf("%s, not liked and known so: %q", f.ID, v.Pet.Line)
			}
		default:
			if !petSays(v, "eats the "+f.Name+".") {
				t.Errorf("%s, liked: %q", f.ID, v.Pet.Line)
			}
		}
	}
	// a food never tried stays unknown, whatever else is put right
	petSet(t, k, func(s *petState) { s.Tastes = map[string]int{"soup": wrong["soup"]} })
	got := shown()
	if got["soup"] != truth["soup"] || got["fish"] != 0 || got["cake"] != 0 {
		t.Errorf("one food tried: soup %d (is %d), fish %d, cake %d", got["soup"], truth["soup"], got["fish"], got["cake"])
	}
}

// A kept state with a value of the wrong kind in it (text where a number
// belongs, a number among names, nothing where a picture belongs) is still the
// pet: that value is lost, not the companion. (Found by the page's self-test on
// 27 Dec 2026: one such value, and the kernel offered the ten eggs again, and
// the next choice would have written over the pet.)
func TestPetStateOfTheWrongKindsIsStillThePet(t *testing.T) {
	k := newTestKernel(t)
	petAt(k, "12:00")
	now := k.Pet.now().UnixMilli()
	n := func(v int64) string { return strconv.FormatInt(v, 10) }
	base := `"kind":"fox","name":"Pip","egg":` + n(now-3600000) + `,"warm":6,"hatched":` + n(now-3600000) + `,"at":` + n(now) + `,"food":55`
	for _, odd := range []string{
		`"clean":"dusty"`,
		`"fun":null,"rest":true`,
		`"mess":["drop",7,"crumbs"]`,
		`"mess":"crumbs"`,
		`"album":[{"id":-1,"own":true,"age":"dragon"},null,7,"x"]`,
		`"album":{"a":1}`,
		`"marks":[{"d":-3},{"d":1000000000,"g":-1,"mm":-1},null,"x"]`,
		`"tastes":{"stone":5,"soup":"yes"}`,
		`"tastes":[1,2]`,
		`"care":{"fed":-9,"played":"often"}`,
		`"sweets":[1,"two",3]`,
		`"bed":"late","tucked":7,"nap":"yes"`,
		`"sick":7,"found":"no","cure":"tea"`,
		`"did":7,"say":["a"],"didUntil":"x","sayUntil":{}`,
		`"strokes":"many","said":1.5,"trained":"yes","bath":"on","foam":[3]`,
		`"shape":7,"aged":false,"photos":"all","bday":"today","fat":"very"`,
		`"clean":"dusty","mess":["drop",7],"album":[null],"marks":"none","tastes":7,"care":7,"sweets":7,"bed":"x","sick":7,"did":7,"say":7,"strokes":"x","shape":7,"fat":"x","close":1e300,"grumpy":"x","due":"x","well":"x","glad":"x","touched":"x","seen":"x","missed":"x","back":"x","meals":"x","teeth":"x","sickAt":"x","bathAt":"x"`,
	} {
		raw := `{` + base + `,` + odd + `}`
		if err := k.KV.Put("pet", "state", []byte(raw)); err != nil {
			t.Fatal(err)
		}
		v := petSee(k)
		if v.Pet == nil {
			t.Errorf("%s: the pet is gone", odd)
			continue
		}
		if v.Pet.Name != "Pip" || v.Pet.Kind != "fox" || v.Pet.Age != "baby" || len(v.Pet.Needs) != 6 || petNeedOf(t, v, "food").V != 55 {
			t.Errorf("%s: %+v", odd, v.Pet)
		}
		wellFormed(t, odd, v.Picture)
		if v.Next <= 0 || v.Next > int64(24*time.Hour/time.Millisecond)+1 || len(v.Spots) < 2 {
			t.Errorf("%s: next in %d ms, %d places", odd, v.Next, len(v.Spots))
		}
		// and everything can still be done with it, and looked at
		for _, what := range []petAsk{{What: "stroke"}, {What: "feed", Food: "soup"}, {What: "tidy"}, {What: "photo"}, {What: "check"}, {What: "lamp"}, {What: "wake"}} {
			if _, err := k.Pet.do(what); err != nil {
				t.Errorf("%s, then %s: %v", odd, what.What, err)
			}
		}
		if a := k.Pet.album(120); a["photos"] == nil {
			t.Errorf("%s: no album", odd)
		}
		if g := k.Pet.growth(); g["marks"] == nil {
			t.Errorf("%s: no chart", odd)
		}
		k.Pet.larder(120)
		if s := k.Pet.load(); s == nil || s.Name != "Pip" {
			t.Errorf("%s: after all that the pet is gone", odd)
		}
	}
	// what is no pet at all stays none: nothing, a list, a number, a pet of no kind, one of a kind nobody knows
	for _, none := range []string{`null`, `[1,2]`, `7`, `"fox"`, `{}`, `{"name":"Pip"}`, `{"kind":7,"name":"Pip"}`, `{"kind":"dragon","name":"Pip"}`} {
		if err := k.KV.Put("pet", "state", []byte(none)); err != nil {
			t.Fatal(err)
		}
		if v := petSee(k); v.Pet != nil {
			t.Errorf("%s is a pet: %+v", none, v.Pet)
		}
	}
}

// far as it makes sense, and a clock set back undoes nothing.
func TestPetCareTakesAnOddState(t *testing.T) {
	k := newTestKernel(t)
	petAt(k, "12:00")
	now := k.Pet.now().UnixMilli()
	n := func(v int64) string { return strconv.FormatInt(v, 10) }
	put := func(v string) petView {
		t.Helper()
		if err := k.KV.Put("pet", "state", []byte(v)); err != nil {
			t.Fatal(err)
		}
		v2 := petSee(k)
		if v2.Pet == nil {
			t.Fatalf("no pet from %s", v)
		}
		wellFormed(t, v, v2.Picture)
		if v2.Next <= 0 || v2.Next > int64(24*time.Hour/time.Millisecond)+1 {
			t.Errorf("%s: next in %d ms", v, v2.Next)
		}
		return v2
	}
	base := `"kind":"fox","name":"Pip","egg":` + n(now-3600000) + `,"warm":6,"hatched":` + n(now-3600000) + `,"at":` + n(now)
	v := put(`{` + base + `,"food":900,"rest":-50,"clean":1e308,"fun":0,"close":55.8,"fat":77,"foam":-2,"bath":9,"trained":-3,"shape":"dragon","sick":"plague","mess":["drop","x","crumbs","drop","drop","drop"]}`)
	for id, want := range map[string]int{"food": 100, "rest": 10, "clean": 100, "fun": 10, "close": 56} {
		if got := petNeedOf(t, v, id).V; got != want {
			t.Errorf("needs out of their range: %s is %d, want %d", id, got, want)
		}
	}
	if v.Pet.Bath != 0 || v.Pet.Foam != 0 || v.Pet.Mess != petMessMost || v.Pet.Sick != "" || v.Pet.Shape != "" || v.Pet.Trained {
		t.Errorf("an odd state: %+v", v.Pet)
	}
	// an egg that says it is asleep, sick and in the tub: an egg
	v = put(`{"kind":"owl","name":"Ulla","egg":` + n(now) + `,"bed":5,"bath":2,"sick":"cold","mess":["drop"],"due":7,"at":9}`)
	if v.Pet.Age != "egg" || v.Pet.Asleep || v.Pet.Bath != 0 || v.Pet.Sick != "" || v.Pet.Mess != 0 || len(v.Pet.Needs) != 0 {
		t.Errorf("an egg with a pet's troubles: %+v", v.Pet)
	}
	// everything in a time to come (its clock was wrong, and is right now)
	far := n(now + 400*24*3600*1000)
	v = put(`{` + base + `,"food":50,"rest":50,"clean":50,"fun":50,"close":50,"bed":` + far + `,"tucked":true,"grumpy":` + far + `,"didUntil":` + far + `,"did":"eat:cake","say":"x","sayUntil":` + far +
		`,"due":` + far + `,"well":` + far + `,"sick":"cold","back":` + far + `,"missed":3,"touched":` + far + `,"seen":` + far + `,"bathAt":` + far + `,"glad":` + far + `}`)
	if v.Pet.Doing != "" || v.Pet.Line == "x" || v.Pet.Mood == "grumpy" || v.Pet.Mood == "glad" {
		t.Errorf("a state from a time to come: %+v", v.Pet)
	}
	s := k.Pet.load()
	k.Pet.live(s, k.Pet.now())
	now = k.Pet.now().UnixMilli() // (what came before took more than a second on a busy computer)
	if s.Well > now+int64(49*time.Hour/time.Millisecond) || s.Due > now+int64(petDigest/time.Millisecond)+1000 || s.Bed > now+1000 {
		t.Errorf("what lies in a time to come stays there: well %d, due %d, bed %d (now %d)", s.Well, s.Due, s.Bed, now)
	}
	// asleep, in the tub, sick: and the clock falls back a year. Nothing is undone, nothing breaks
	hatchedAt := k.Pet.now()
	_ = k.KV.DropApp("pet")
	hatched(t, k, "cat", "Tom")
	petSet(t, k, func(s *petState) { s.Rest = 40 })
	petDo(t, k, petAsk{What: "sleep"})
	petAdd(k, -365*24*time.Hour)
	if v = petSee(k); v.Pet == nil || v.Pet.Days != 0 || v.Next <= 0 {
		t.Fatalf("asleep, and the clock a year back: %+v", v.Pet)
	}
	wellFormed(t, "asleep, the clock a year back", v.Picture)
	for _, what := range []string{"wake", "feed", "bath", "soap", "rinse", "dry", "dry", "play", "tickle", "lift", "teeth", "tidy", "toilet", "check", "tea", "medicine", "photo", "stroke", "sleep", "lamp", "lamp"} {
		if v, err := k.Pet.do(petAsk{What: what, Food: "soup", Game: "ball", W: 600, H: 400}); err != nil || v.Pet == nil || v.Pet.Line == "" || v.Next <= 0 {
			t.Fatalf("%s with the clock set back: %v %+v", what, err, v.Pet)
		}
	}
	_ = hatchedAt
	// what care needs a pet out of its egg for
	_ = k.KV.DropApp("pet")
	petDo(t, k, petAsk{What: "choose", Kind: "owl", Name: "Ulla"})
	for what := range petCare {
		if _, err := k.Pet.do(petAsk{What: what, Food: "soup", Game: "ball"}); err == nil || !strings.Contains(err.Error(), "egg") {
			t.Errorf("%s with an egg: %v", what, err)
		}
	}
}

func TestPetCareRoutes(t *testing.T) {
	k := newTestKernel(t)
	mux := newRouteMux()
	k.Pet.routes(mux)
	srv := httptest.NewServer(mux)
	defer srv.Close()
	get := func(path string, into any) int {
		t.Helper()
		res, err := http.Get(srv.URL + path)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		if into != nil {
			if err := json.NewDecoder(res.Body).Decode(into); err != nil {
				t.Fatalf("%s: %v", path, err)
			}
		}
		return res.StatusCode
	}
	post := func(body string, into any) int {
		t.Helper()
		res, err := http.Post(srv.URL+"/api/pet/do", "application/json", strings.NewReader(body))
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		if into != nil {
			_ = json.NewDecoder(res.Body).Decode(into)
		}
		return res.StatusCode
	}
	var l struct {
		Groups []struct {
			Foods []struct{ ID, Picture string }
		}
	}
	if code := get("/api/pet/larder?w=120", &l); code != 200 || len(l.Groups) != 4 || !strings.Contains(l.Groups[3].Foods[2].Picture, "<svg") {
		t.Fatalf("the larder with no pet: %d %+v", code, l)
	}
	var a struct {
		Photos []struct{ Picture string }
		Most   int
	}
	if code := get("/api/pet/album?w=120", &a); code != 200 || a.Photos == nil || len(a.Photos) != 0 || a.Most != petOwnPhotos {
		t.Fatalf("the album with no pet: %d %+v", code, a)
	}
	var g struct{ Marks []petMark }
	if code := get("/api/pet/growth", &g); code != 200 || g.Marks == nil {
		t.Fatalf("the chart with no pet: %d %+v", code, g)
	}
	if code := post(`{"what":"feed","food":"soup"}`, nil); code != 409 {
		t.Errorf("fed with no pet: %d", code)
	}
	hatched(t, k, "fox", "Pip")
	var v petView
	if code := post(`{"what":"feed","food":"soup","w":600,"h":400}`, &v); code != 200 || v.Pet == nil || v.Pet.Doing != "eat" || v.Pet.Where != "kitchen" || len(v.Spots) != 2 || !strings.Contains(v.Picture, "<svg") {
		t.Fatalf("fed: %d %+v", code, v.Pet)
	}
	for body, want := range map[string]int{`{"what":"feed","food":"stone"}`: 400, `{"what":"play","game":"chess"}`: 400, `{"what":"unphoto","id":77}`: 404, `{"what":"dance"}`: 400} {
		if code := post(body, nil); code != want {
			t.Errorf("%s: %d, want %d", body, code, want)
		}
	}
	if code := post(`{"what":"photo"}`, nil); code != 200 {
		t.Errorf("a picture: %d", code)
	}
	if code := get("/api/pet/album?w=120", &a); code != 200 || len(a.Photos) != 2 || !strings.Contains(a.Photos[1].Picture, "<svg") {
		t.Fatalf("the album: %d, %d pictures", code, len(a.Photos))
	}
	if code := get("/api/pet/growth", &g); code != 200 || len(g.Marks) != 1 {
		t.Fatalf("the chart: %d %+v", code, g)
	}
}
