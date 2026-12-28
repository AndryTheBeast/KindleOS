package main

import (
	"encoding/json"
	"fmt"
	"image"
	"math"
	"regexp"
	"sort"
	"strings"
	"testing"
	"time"
)

var _ = json.Marshal

// thingInk draws something round (ox, oy) of a sheet of 400 x 440 and says
// where its ink lies, in the thing's own numbers.
func thingInk(t *testing.T, ox, oy float64, fn func(p *petInk)) [4]float64 {
	t.Helper()
	var p petInk
	p.at(ox, oy, 1, func() { fn(&p) })
	g, err := svgRaster([]byte(petSVG(400, 440, "", p.defs(), p.b.String())), 400, 440)
	if err != nil {
		t.Fatal(err)
	}
	box, n := inkOf(g)
	if n == 0 {
		t.Fatal("nothing was drawn")
	}
	if box.Min.X <= 0 || box.Min.Y <= 0 || box.Max.X >= 400 || box.Max.Y >= 440 {
		t.Fatalf("the sheet is too small for it: %v", box)
	}
	return [4]float64{float64(box.Min.X) - ox, float64(box.Min.Y) - oy, float64(box.Max.X) - ox, float64(box.Max.Y) - oy}
}

// The tables that say where a thing's ink lies (a tile shows it in its middle
// by them, and a pet with a hat is as large as they say) are what is drawn.
func TestPetThingsBoxes(t *testing.T) {
	check := func(name string, table map[string][4]float64, slot string, ox, oy float64, draw func(p *petInk, id string)) {
		var lines []string
		bad := false
		for _, g := range petGoods {
			if g.Slot != slot {
				continue
			}
			got := thingInk(t, ox, oy, func(p *petInk) { draw(p, g.ID) })
			lines = append(lines, fmt.Sprintf("%q: {%g, %g, %g, %g}", g.ID, got[0], got[1], got[2], got[3]))
			want, ok := table[g.ID]
			if !ok {
				bad = true
				continue
			}
			for i := range got {
				if math.Abs(got[i]-want[i]) > 1 {
					bad = true
				}
			}
		}
		if bad {
			t.Errorf("%s is not what is drawn. Measured:\n%s", name, strings.Join(lines, ", "))
		}
	}
	check("petHatBox", petHatBox, "hat", 200, 200, func(p *petInk, id string) { p.hat(id, false) })
	check("petSpecsBox", petSpecsBox, "glasses", 200, 200, func(p *petInk, id string) {
		p.specs = id
		p.specsOn([2]float64{-34, 34}, 0, 26, petK, "")
	})
	check("petNeckBox", petNeckBox, "neck", 200, 200, func(p *petInk, id string) { p.neck(id, false) })
	check("petShelfBox", petShelfBox, "shelf", 100, 100, func(p *petInk, id string) { p.onShelf(id) })
	check("petToyBox", petToyBox, "toy", 100, 100, func(p *petInk, id string) { p.toy(id) })
	check("petWindowBox", petWindowBox, "window", 100, 100, func(p *petInk, id string) {
		p.rect(0, 0, 120, 190, 10, petP, petK, 6)
		p.atWindow(id)
	})
	// A tile shows the things of a kind at one scale (petSlotMost); what is
	// larger than that measure is made to fit, and nothing is so small in its
	// tile that it could not be told.
	for slot, table := range map[string]map[string][4]float64{"hat": petHatBox, "glasses": petSpecsBox, "neck": petNeckBox, "shelf": petShelfBox, "toy": petToyBox, "window": petWindowBox} {
		for id, b := range table {
			size := math.Max(b[2]-b[0], b[3]-b[1])
			if part := size / math.Max(petSlotMost[slot], size); part < 0.36 {
				t.Errorf("%s: only %.0f%% of what a tile has for a %s", id, 100*part, slot)
			}
		}
	}
	// …and in its tile every thing's ink is in the middle, with air round it
	for _, g := range petGoods {
		for _, w := range []int{96, 150, 233, 400} {
			img, err := svgRaster([]byte(petGoodPicture(w, g.ID, "x")), w, w)
			if err != nil {
				t.Fatal(err)
			}
			b, n := inkOf(img)
			if n == 0 {
				t.Fatalf("%s at %d: nothing drawn", g.ID, w)
			}
			l, r, top, bot := b.Min.X, w-b.Max.X, b.Min.Y, w-b.Max.Y
			air := int(math.Floor(float64(w) * 0.09))
			near := 2 + w/200 // (the tables are whole numbers of its own measure: a large tile shows a little more of that)
			if abs(l-r) > near || abs(top-bot) > near || l < air || top < air {
				t.Errorf("%s at %d: its ink has %d left, %d right, %d above, %d below", g.ID, w, l, r, top, bot)
			}
		}
	}
}

// What it wears is drawn inside its box at every age, and petBoxOf says where
// the whole of it lies then: a room places it by that, a portrait centres it.
func TestPetWearsItsThingsInsideItsBox(t *testing.T) {
	ink := func(l petLook) image.Rectangle {
		g, err := svgRaster([]byte(petPlain(l)), 400, 440)
		if err != nil {
			t.Fatal(err)
		}
		box, _ := inkOf(g)
		return box
	}
	for _, k := range petKinds {
		for _, age := range petAges[1:] {
			bare := ink(petLook{Kind: k.ID, Age: age, Mood: "calm"})
			for _, g := range petGoods {
				l := petLook{Kind: k.ID, Age: age, Mood: "calm"}
				switch g.Slot {
				case "hat":
					l.Hat = g.ID
				case "glasses":
					l.Specs = g.ID
				case "neck":
					l.Neck = g.ID
				default:
					continue
				}
				what := k.ID + "/" + age + " with the " + g.Name
				got := ink(l)
				if got.Min.X < 3 || got.Min.Y < 3 || got.Max.X > 397 || got.Max.Y > 438 { // (a bird stands on the last line but two)
					t.Errorf("%s: its ink %v reaches the edge of its box", what, got)
				}
				b, ok := petBoxOf(l)
				if !ok {
					t.Fatalf("%s: no box", what)
				}
				said := image.Rect(b[0], b[1], b[2], b[3])
				for i, d := range []int{got.Min.X - said.Min.X, got.Min.Y - said.Min.Y, got.Max.X - said.Max.X, got.Max.Y - said.Max.Y} {
					if d < -2 || d > 2 {
						t.Errorf("%s: its ink lies at %v, petBoxOf says %v (side %d is %d px off)", what, got, said, i, d)
						break
					}
				}
				if g.Slot != "hat" && got != bare && !got.In(bare.Inset(-1)) {
					t.Errorf("%s: it reaches out of the pet's own ink %v: %v", what, bare, got)
				}
			}
		}
	}
}

// A portrait with a hat is in the middle of its frame by all its ink too.
func TestPetPortraitWithAHatIsInTheMiddle(t *testing.T) {
	for _, k := range petKinds {
		for _, age := range []string{"baby", "child", "grown"} {
			for _, hat := range []string{"cap", "nightcap", "straw", "wizard", "crown", "flower"} {
				for _, mood := range []string{"calm", "glad", "asleep"} {
					for _, w := range []int{96, 150, 233, 300} {
						h := (w*11 + 5) / 10
						g, err := svgRaster([]byte(petPortrait(w, petLook{Kind: k.ID, Age: age, Mood: mood, Hat: hat}, "x")), w, h)
						if err != nil {
							t.Fatal(err)
						}
						box, _ := inkOf(g)
						l, r, top, bottom := box.Min.X, w-box.Max.X, box.Min.Y, h-box.Max.Y
						if d := l - r; d < -2 || d > 2 {
							t.Errorf("%s/%s/%s with the %s at %d: %d px of air on its left, %d on its right", k.ID, age, mood, hat, w, l, r)
						}
						if d := top - bottom; d < -2 || d > 2 {
							t.Errorf("%s/%s/%s with the %s at %d: %d px of air above, %d below", k.ID, age, mood, hat, w, top, bottom)
						}
					}
				}
			}
		}
	}
}

// did is what the owner is said to have done: day → way → times.
type didDays map[string]map[string]int

func (d didDays) on(day, way string, n int) didDays {
	if d[way] == nil {
		d[way] = map[string]int{}
	}
	d[way][day] = n
	return d
}

func dayOf(k *Kernel, back int) string { return k.Pet.now().AddDate(0, 0, -back).Format(petDay) }

// Leaves come from what the owner really did: counted at a look into its
// room, each day once, with a most for each way, up to a fortnight back and
// never from before it was out of its egg.
func TestPetEarnsLeavesForWhatItsOwnerDid(t *testing.T) {
	k := newTestKernel(t) // (no feast days: what they bring is TestPetFeastDaysBringLeaves's)
	did := didDays{}
	k.Pet.did = func(time.Time) map[string]map[string]int { return did }
	hatched(t, k, "fox", "Pip")
	s := k.Pet.load()
	if s.Leaves != 0 || s.Earned != 0 {
		t.Fatalf("before the first look: %d leaves", s.Leaves)
	}
	// a look without a size (the lock screen's, a widget's) earns nothing: only a look into its room does
	if v := k.Pet.view(0, 0); v.Found != nil || v.Pet.Leaves != 0 {
		t.Fatalf("a look from afar: %+v, %d leaves", v.Found, v.Pet.Leaves)
	}
	v := k.Pet.view(984, 804)
	if v.Found == nil || v.Found.Leaves != 2 || v.Pet.Leaves != 2 || v.Pet.Line != "2 new leaves: looking in." {
		t.Fatalf("the first look of a day: %+v, %d leaves, %q", v.Found, v.Pet.Leaves, v.Pet.Line)
	}
	// the same day again: nothing new, and its line is its own again
	if v = k.Pet.view(984, 804); v.Found != nil || v.Pet.Leaves != 2 || strings.Contains(v.Pet.Line, "leaves") {
		t.Fatalf("a second look: %+v, %d leaves, %q", v.Found, v.Pet.Leaves, v.Pet.Line)
	}
	// the owner reads, keeps three habits, focuses twice, writes, learns: each has its most
	today := dayOf(k, 0)
	did.on(today, "reading", 1).on(today, "habits", 3).on(today, "focus", 2).on(today, "journal", 1).on(today, "cards", 1)
	v = k.Pet.view(984, 804)
	if v.Found == nil || v.Found.Leaves != 6+6+4+3+3 || v.Pet.Leaves != 24 {
		t.Fatalf("after a busy day: %+v, %d leaves", v.Found, v.Pet.Leaves)
	}
	if v.Pet.Line != "22 new leaves: reading, habits and more." {
		t.Fatalf("its line: %q", v.Pet.Line)
	}
	// two more habits: up to the most of eight a day, and no further
	did.on(today, "habits", 9)
	if v = k.Pet.view(984, 804); v.Found == nil || v.Found.Leaves != 2 || v.Pet.Leaves != 26 || v.Pet.Line != "2 new leaves: habits." {
		t.Fatalf("more habits: %+v, %d leaves, %q", v.Found, v.Pet.Leaves, v.Pet.Line)
	}
	if v = k.Pet.view(984, 804); v.Found != nil {
		t.Fatalf("paid twice: %+v", v.Found)
	}
	// a habit unticked again takes nothing away
	did.on(today, "habits", 0)
	if v = k.Pet.view(984, 804); v.Found != nil || v.Pet.Leaves != 26 {
		t.Fatalf("unticked: %+v, %d leaves", v.Found, v.Pet.Leaves)
	}
	// What was done before it was out of its egg is not paid. Ten days away: the days
	// read meanwhile are paid when the owner comes back, each once.
	did.on(dayOf(k, 3), "reading", 1) // (three days before it hatched)
	_, _ = k.Pet.clock(int64(10*24*time.Hour/time.Millisecond), "", false)
	for _, back := range []int{1, 2, 5} {
		did.on(dayOf(k, back), "reading", 1)
	}
	v = k.Pet.view(984, 804)
	if v.Found == nil || v.Found.Leaves != 3*6+2 || v.Pet.Leaves != 46 {
		t.Fatalf("back after ten days: %+v, %d leaves", v.Found, v.Pet.Leaves)
	}
	// …but not what lies further back than a fortnight
	_, _ = k.Pet.clock(int64(20*24*time.Hour/time.Millisecond), "", false)
	did.on(dayOf(k, 16), "reading", 1).on(dayOf(k, 13), "reading", 1)
	if v = k.Pet.view(984, 804); v.Found == nil || v.Found.Leaves != 6+2 {
		t.Fatalf("back after twenty days more: %+v", v.Found)
	}
	// the list says where they came from, the newest day first, and adds up
	var l struct {
		Leaves, Earned int
		Days           []struct {
			Day   string
			Total int
			From  []struct {
				ID, Name string
				Leaves   int
			}
		}
		Ways []petWay
	}
	if err := json.Unmarshal([]byte(asJSON(k.Pet.leaves())), &l); err != nil {
		t.Fatal(err)
	}
	sum := 0
	for i, d := range l.Days {
		if i > 0 && d.Day >= l.Days[i-1].Day {
			t.Errorf("the list's days are not the newest first: %s after %s", d.Day, l.Days[i-1].Day)
		}
		part := 0
		for _, f := range d.From {
			part += f.Leaves
			if w, ok := petWayOf(f.ID); !ok || f.Leaves > w.Most || f.Name != w.Name {
				t.Errorf("%s: %+v is more than a day gives for it", d.Day, f)
			}
		}
		if part != d.Total || part == 0 {
			t.Errorf("%s: %d in all, its parts make %d", d.Day, d.Total, part)
		}
		sum += d.Total
	}
	if l.Leaves != 54 || l.Earned != 54 || sum != 54 || len(l.Ways) != len(petWays) {
		t.Fatalf("the list: %d leaves, %d earned, its days make %d: %+v", l.Leaves, l.Earned, sum, l.Days)
	}
	// what is older than the list keeps falls out of it, and no leaf with it
	_, _ = k.Pet.clock(int64(100*24*time.Hour/time.Millisecond), "", false)
	k.Pet.view(984, 804)
	s = k.Pet.load()
	if len(s.Paid) != 1 || s.Leaves != 56 || s.Earned != 56 {
		t.Fatalf("a hundred days on: %d days kept, %d leaves, %d earned", len(s.Paid), s.Leaves, s.Earned)
	}
}

// The list of its leaves has no day that is yet to come (a clock set back).
func TestPetLeavesListHasNoDayToCome(t *testing.T) {
	k := newTestKernel(t)
	k.Pet.did = func(time.Time) map[string]map[string]int { return nil }
	hatched(t, k, "fox", "Pip")
	k.Pet.view(984, 804)
	petSet(t, k, func(s *petState) {
		s.Paid[k.Pet.now().AddDate(0, 0, 1).Format(petDay)] = map[string]int{"reading": 6}
		s.Paid[k.Pet.now().AddDate(0, 0, -1).Format(petDay)] = map[string]int{"reading": 6}
	})
	raw := asJSON(k.Pet.leaves())
	if strings.Contains(raw, dayOf(k, -1)) || !strings.Contains(raw, dayOf(k, 0)) || !strings.Contains(raw, dayOf(k, 1)) {
		t.Fatalf("the list: %s", raw)
	}
	// nobody: an empty list, and the ways all the same
	k.KV.Delete("pet", "state")
	if raw = asJSON(k.Pet.leaves()); !strings.Contains(raw, `"days":[]`) || !strings.Contains(raw, `"leaves":0`) || !strings.Contains(raw, "A habit kept") {
		t.Fatalf("nobody's list: %s", raw)
	}
	if raw = asJSON(k.Pet.things(0)); !strings.Contains(raw, `"leaves":0`) || !strings.Contains(raw, `"owned":false`) || strings.Contains(raw, `"owned":true`) {
		t.Fatalf("nobody's things: %s", raw)
	}
}

// Looking after it brings a leaf each time it takes what is done, six a day.
func TestPetEarnsALeafForCare(t *testing.T) {
	k := newTestKernel(t)
	k.Pet.did = func(time.Time) map[string]map[string]int { return nil }
	hatched(t, k, "cat", "Mo")
	if s := k.Pet.load(); s.Leaves != 0 {
		t.Fatalf("out of its egg with %d leaves (warming an egg is no care yet)", s.Leaves)
	}
	for i := 1; i <= 9; i++ {
		v := petDo(t, k, petAsk{What: "stroke"})
		want := i
		if want > 6 {
			want = 6
		}
		if v.Pet.Leaves != want {
			t.Fatalf("after %d strokes: %d leaves, want %d", i, v.Pet.Leaves, want)
		}
	}
	// what it does not take brings none: play while it sleeps
	_, _ = k.Pet.clock(int64(24*time.Hour/time.Millisecond), "", false)
	petDo(t, k, petAsk{What: "sleep"})
	before := k.Pet.load().Leaves
	if v := petDo(t, k, petAsk{What: "play", Game: "ball"}); v.Pet.Leaves != before {
		t.Fatalf("a game it slept through brought leaves: %d, before %d", v.Pet.Leaves, before)
	}
	// the next day has its six again
	petDo(t, k, petAsk{What: "wake"})
	_, _ = k.Pet.clock(int64(40*time.Minute/time.Millisecond), "", false)
	if v := petDo(t, k, petAsk{What: "stroke"}); v.Pet.Leaves != before+1 {
		t.Fatalf("a stroke on another day: %d leaves, before %d", v.Pet.Leaves, before)
	}
}

// rich gives a pet leaves to spend.
func rich(t *testing.T, k *Kernel, n int) {
	t.Helper()
	s := k.Pet.load()
	s.Leaves, s.Earned = n, n
	if err := k.Pet.save(s); err != nil {
		t.Fatal(err)
	}
}

func petFails(t *testing.T, k *Kernel, in petAsk, code int, words string) {
	t.Helper()
	_, err := k.Pet.do(in)
	pe, ok := err.(*petError)
	if err == nil || !ok || pe.code != code || !strings.Contains(err.Error(), words) {
		t.Fatalf("%+v: want %d with %q, got %v", in, code, words, err)
	}
}

// The shop: a thing costs its leaves once, is put on at once, can be taken
// off and put on again, and is never taken away. What makes no sense is said.
func TestPetBuysAndWearsItsThings(t *testing.T) {
	k := newTestKernel(t)
	k.Pet.did = func(time.Time) map[string]map[string]int { return nil }
	// an egg has no things yet
	petDo(t, k, petAsk{What: "choose", Kind: "fox", Name: "Pip"})
	petFails(t, k, petAsk{What: "buy", Thing: "cap"}, 409, "still in its egg")
	k.KV.Delete("pet", "state")
	hatched(t, k, "fox", "Pip")
	petFails(t, k, petAsk{What: "buy", Thing: "cap"}, 409, "That takes 20 leaves, and Pip has 0.")
	petFails(t, k, petAsk{What: "buy", Thing: "umbrella"}, 400, "no such thing")
	petFails(t, k, petAsk{What: "use", Thing: "cap"}, 409, "Pip has no cap yet.")
	petFails(t, k, petAsk{What: "off", Slot: "hat"}, 409, "Nothing is there.")
	petFails(t, k, petAsk{What: "off", Slot: "pocket"}, 400, "no such place")
	petFails(t, k, petAsk{What: "off", Slot: "toy"}, 400, "no such place")
	rich(t, k, 100)
	v := petDo(t, k, petAsk{What: "buy", Thing: "cap", W: 984, H: 804})
	if v.Pet.Leaves != 80 || v.Pet.On["hat"] != "cap" || v.Pet.Line != "A cap for Pip!" {
		t.Fatalf("a cap: %d leaves, on %v, %q", v.Pet.Leaves, v.Pet.On, v.Pet.Line)
	}
	bare := petRoom(984, 804, petLook{Kind: "fox", Mood: "calm", Age: "baby"}, petScene{}, petLabel(v.Pet))
	if v.Picture == bare {
		t.Fatal("its picture has no cap")
	}
	petFails(t, k, petAsk{What: "buy", Thing: "cap"}, 409, "Pip has the cap already.")
	// glasses are many: "Square glasses for Pip!"
	if v = petDo(t, k, petAsk{What: "buy", Thing: "square"}); v.Pet.Line != "Square glasses for Pip!" || v.Pet.On["glasses"] != "square" || v.Pet.Leaves != 50 {
		t.Fatalf("glasses: %q, %v, %d", v.Pet.Line, v.Pet.On, v.Pet.Leaves)
	}
	// a second hat takes the place of the first, which stays its own
	if v = petDo(t, k, petAsk{What: "buy", Thing: "party"}); v.Pet.On["hat"] != "party" || v.Pet.Leaves != 35 {
		t.Fatalf("a second hat: %v, %d", v.Pet.On, v.Pet.Leaves)
	}
	if v = petDo(t, k, petAsk{What: "use", Thing: "cap"}); v.Pet.On["hat"] != "cap" || v.Pet.Leaves != 35 || v.Pet.Line != "Pip wears the cap." {
		t.Fatalf("the cap again: %v, %d, %q", v.Pet.On, v.Pet.Leaves, v.Pet.Line)
	}
	if v = petDo(t, k, petAsk{What: "off", Slot: "hat"}); v.Pet.On["hat"] != "" || v.Pet.Line != "Pip has taken off the cap." {
		t.Fatalf("off: %v, %q", v.Pet.On, v.Pet.Line)
	}
	if s := k.Pet.load(); len(s.Own) != 3 || s.Own[0] != "cap" || s.Own[1] != "square" || s.Own[2] != "party" {
		t.Fatalf("its own: %v", s.Own)
	}
	// something for its room
	if v = petDo(t, k, petAsk{What: "buy", Thing: "rugdots", W: 984, H: 804}); v.Pet.On["rug"] != "rugdots" || v.Pet.Line != "A dotted rug for Pip!" || v.Pet.Leaves != 5 {
		t.Fatalf("a rug: %v, %q, %d", v.Pet.On, v.Pet.Line, v.Pet.Leaves)
	}
	if v = petDo(t, k, petAsk{What: "off", Slot: "rug"}); v.Pet.Line != "Pip has put the dotted rug away." {
		t.Fatalf("the rug away: %q", v.Pet.Line)
	}
	if v = petDo(t, k, petAsk{What: "use", Thing: "rugdots"}); v.Pet.Line != "Pip\u2019s room has the dotted rug now." {
		t.Fatalf("the rug back: %q", v.Pet.Line)
	}
	// a toy is not put anywhere: it is a game it can play now
	rich(t, k, 40)
	v = petDo(t, k, petAsk{What: "buy", Thing: "kite"})
	if _, on := v.Pet.On["toy"]; on || v.Pet.Line != "A kite for Pip!" {
		t.Fatalf("a kite: %v, %q", v.Pet.On, v.Pet.Line)
	}
	petFails(t, k, petAsk{What: "use", Thing: "kite"}, 400, "under Play")
	names := ""
	for _, g := range v.Pet.Games {
		names += g.ID + " "
	}
	if names != "ball peekaboo kite " {
		t.Fatalf("what it can play: %q", names)
	}
	petFails(t, k, petAsk{What: "play", Game: "teddy"}, 409, "Pip has no teddy yet.")
	petFails(t, k, petAsk{What: "play", Game: "chess"}, 400, "doesn\u2019t know the game")
	// the shop's list says it all
	var th struct {
		Leaves, Owned, All int
		Season             string
		Groups             []struct {
			ID, Name string
			Things   []struct {
				ID, Name, Slot, Line, When, Picture string
				Price                               int
				Owned, On, Sold                     bool
			}
		}
	}
	if err := json.Unmarshal([]byte(asJSON(k.Pet.things(150))), &th); err != nil {
		t.Fatal(err)
	}
	if th.Leaves != 5 || th.Owned != 5 || th.All != len(petGoods) || len(th.Groups) != len(petSlots) {
		t.Fatalf("the shop: %d leaves, %d of %d, %d groups", th.Leaves, th.Owned, th.All, len(th.Groups))
	}
	seen := map[string]bool{}
	for _, g := range th.Groups {
		if len(g.Things) == 0 {
			t.Errorf("%s: nothing there", g.Name)
		}
		for _, x := range g.Things {
			seen[x.ID] = true
			own := x.ID == "cap" || x.ID == "square" || x.ID == "party" || x.ID == "rugdots" || x.ID == "kite"
			on := x.ID == "square" || x.ID == "rugdots"
			if x.Owned != own || x.On != on || x.Slot != g.ID || x.Price < 10 || x.Line == "" || !strings.HasPrefix(x.Picture, "<svg") {
				t.Errorf("%s: %+v", x.ID, x)
			}
			if x.Sold != (x.When == "" || x.When == th.Season) {
				t.Errorf("%s: sold %v in %s, its season is %q", x.ID, x.Sold, th.Season, x.When)
			}
			wellFormed(t, x.ID, x.Picture)
		}
	}
	if len(seen) != len(petGoods) {
		t.Fatalf("the shop shows %d of %d things", len(seen), len(petGoods))
	}
	// without a width: the list alone, no pictures
	if raw := asJSON(k.Pet.things(0)); strings.Contains(raw, "<svg") {
		t.Fatal("pictures though no width was asked for")
	}
}

// A thing of a season is sold in that season only, by the owner's side of the
// world, and what was got then is worn all year.
func TestPetShopFollowsTheSeasons(t *testing.T) {
	for _, c := range []struct {
		month int
		south bool
		want  string
	}{{12, false, "winter"}, {1, false, "winter"}, {2, false, "winter"}, {3, false, "spring"}, {5, false, "spring"}, {6, false, "summer"}, {8, false, "summer"},
		{9, false, "autumn"}, {11, false, "autumn"}, {12, true, "summer"}, {3, true, "autumn"}, {6, true, "winter"}, {9, true, "spring"}} {
		if got := petSeason(time.Date(2026, time.Month(c.month), 15, 12, 0, 0, 0, time.UTC), c.south); got != c.want {
			t.Errorf("month %d, south %v: %s, want %s", c.month, c.south, got, c.want)
		}
	}
	k := newTestKernel(t)
	k.Pet.did = func(time.Time) map[string]map[string]int { return nil }
	hatched(t, k, "owl", "Ada")
	rich(t, k, 500)
	now := k.Pet.now()
	season := k.Pet.season(now)
	var mine, other petGood
	for _, g := range petGoods {
		if g.When == season && mine.ID == "" {
			mine = g
		}
		if g.When != "" && g.When != season && other.ID == "" {
			other = g
		}
	}
	if mine.ID == "" || other.ID == "" {
		t.Fatalf("in %s the shop has nothing of the season, or everything", season)
	}
	petFails(t, k, petAsk{What: "buy", Thing: other.ID}, 409, "only in "+other.When)
	v := petDo(t, k, petAsk{What: "buy", Thing: mine.ID})
	if !petHas(k.Pet.load().Own, mine.ID) {
		t.Fatalf("the %s was not sold in %s: %q", mine.Name, season, v.Pet.Line)
	}
	// half a year on it is not sold any more, and still worn
	_, _ = k.Pet.clock(int64(182*24*time.Hour/time.Millisecond), "", false)
	if got := k.Pet.season(k.Pet.now()); got == season {
		t.Fatalf("half a year on it is still %s", got)
	}
	v = petDo(t, k, petAsk{What: "use", Thing: mine.ID})
	if v.Pet.On[mine.Slot] != mine.ID {
		t.Fatalf("half a year on: %v", v.Pet.On)
	}
	// on the other side of the world the seasons are the other way round
	if err := k.Settings.Merge(map[string]any{"location": map[string]any{"lat": -33.9, "lon": 18.4, "name": "Cape Town"}}); err != nil {
		t.Fatal(err)
	}
	if got := k.Pet.season(now); got == season {
		t.Fatalf("south of the equator it is %s too", got)
	}
}

// Its favourite game is its own from the egg on, found out by playing it; a
// toy is played like the two games it always knew.
func TestPetPlaysWithItsToys(t *testing.T) {
	k := newTestKernel(t)
	k.Pet.did = func(time.Time) map[string]map[string]int { return nil }
	hatched(t, k, "rabbit", "Bo")
	rich(t, k, 500)
	for _, toy := range []string{"blocks", "kite", "teddy"} {
		petDo(t, k, petAsk{What: "buy", Thing: toy})
	}
	s := k.Pet.load()
	fav := petFavGame(s)
	if _, ok := petGameOf(fav); !ok {
		t.Fatalf("its favourite game is %q", fav)
	}
	// the same pet, the same favourite; another egg may like another
	if again := petFavGame(k.Pet.load()); again != fav {
		t.Fatalf("its favourite changed: %s, %s", fav, again)
	}
	kinds := map[string]bool{}
	for i := int64(0); i < 400; i++ {
		kinds[petFavGame(&petState{Kind: "rabbit", Egg: 1000 + i})] = true
	}
	if len(kinds) != len(petGames) {
		t.Errorf("of 400 eggs only %d favourites: %v", len(kinds), kinds)
	}
	for _, g := range petGames {
		// rested, and an hour later: one game at a time
		_, _ = k.Pet.clock(int64(time.Hour/time.Millisecond), "", false)
		s = k.Pet.load()
		k.Pet.live(s, k.Pet.now())
		s.Rest, s.Fun, s.Food = 90, 20, 90
		_ = k.Pet.save(s)
		v := petDo(t, k, petAsk{What: "play", Game: g.ID, W: 984, H: 804})
		line := strings.Replace(g.Line, "%s", "Bo", 1)
		if g.ID == fav {
			line += " Its favourite game!"
		}
		if v.Pet.Mood != "playing" || v.Pet.Doing != "play" || v.Pet.Line != line {
			t.Fatalf("%s: %s, doing %q, %q (want %q)", g.ID, v.Pet.Mood, v.Pet.Doing, v.Pet.Line, line)
		}
		var prop petInk
		prop.prop(g.ID)
		if prop.b.Len() == 0 || !strings.Contains(v.Picture, "<svg") {
			t.Fatalf("%s: nothing to see of it", g.ID)
		}
		after := k.Pet.load()
		want := 20 + g.Fun
		if g.ID == fav {
			want += petFavFun
		}
		if math.Abs(after.Fun-want) > 0.5 {
			t.Errorf("%s: fun went from 20 to %.1f, want %.1f", g.ID, after.Fun, want)
		}
		for _, x := range v.Pet.Games {
			if x.Fav != (x.ID == fav && after.Toys[fav] > 0) {
				t.Errorf("after %s: %s is marked %v", g.ID, x.ID, x.Fav)
			}
		}
	}
	// the second time it is no news any more
	_, _ = k.Pet.clock(int64(time.Hour/time.Millisecond), "", false)
	if v := petDo(t, k, petAsk{What: "play", Game: fav}); strings.Contains(v.Pet.Line, "favourite") {
		t.Fatalf("said twice: %q", v.Pet.Line)
	}
	// a lively game is none for a tired one, a toy or not
	s = k.Pet.load()
	k.Pet.live(s, k.Pet.now())
	s.Rest = 12
	_ = k.Pet.save(s)
	_, _ = k.Pet.clock(int64(10*time.Second/time.Millisecond), "", false)
	if v := petDo(t, k, petAsk{What: "play", Game: "kite"}); v.Pet.Line != "Bo is too tired to play." {
		t.Fatalf("the kite, tired: %q", v.Pet.Line)
	}
	if v := petDo(t, k, petAsk{What: "play", Game: "teddy"}); v.Pet.Line != "Bo hugs its teddy." && v.Pet.Line != "Bo hugs its teddy. Its favourite game!" {
		t.Fatalf("the teddy, tired: %q", v.Pet.Line)
	}
}

// What it wears is in its pictures: the room's, a photo's, and nothing of it
// in the bath.
func TestPetIsSeenWithWhatItWears(t *testing.T) {
	k := newTestKernel(t)
	k.Pet.did = func(time.Time) map[string]map[string]int { return nil }
	hatched(t, k, "hamster", "Nut")
	rich(t, k, 500)
	bare := k.Pet.view(984, 804).Picture
	petDo(t, k, petAsk{What: "buy", Thing: "tophat"})
	petDo(t, k, petAsk{What: "buy", Thing: "monocle"})
	_, _ = k.Pet.clock(int64(time.Minute/time.Millisecond), "", false)
	worn := k.Pet.view(984, 804)
	if worn.Picture == bare || !strings.Contains(worn.Picture, "<svg") {
		t.Fatal("its room shows nothing of what it wears")
	}
	want := petRoom(984, 804, petLook{Kind: "hamster", Mood: worn.Pet.Mood, Age: "baby", Hat: "tophat", Specs: "monocle"}, petScene{}, petLabel(worn.Pet))
	if worn.Picture != want {
		t.Fatal("its room is not the room of a hamster with a top hat and a monocle")
	}
	// a photo keeps what it wore that day, whatever it wears later
	petDo(t, k, petAsk{What: "photo"})
	petDo(t, k, petAsk{What: "off", Slot: "hat"})
	s := k.Pet.load()
	last := s.Album[len(s.Album)-1]
	if !last.Own || last.Hat != "tophat" || last.Specs != "monocle" || last.Neck != "" {
		t.Fatalf("the photo: %+v", last)
	}
	var al struct {
		Photos []struct {
			ID      int
			Own     bool
			Picture string
		}
	}
	if err := json.Unmarshal([]byte(asJSON(k.Pet.album(150))), &al); err != nil {
		t.Fatal(err)
	}
	got := ""
	for _, ph := range al.Photos {
		if ph.ID == last.ID {
			got = ph.Picture
		}
	}
	plain := petPortrait(150, petLook{Kind: "hamster", Mood: last.Mood, Age: last.Age}, "x")
	if got == "" || len(got) <= len(plain) {
		t.Fatalf("the album's picture has no hat: %d bytes, a bare one has %d", len(got), len(plain))
	}
	// Asleep it wears only a nightcap: its hat and its glasses are off till it is up again.
	for _, c := range []struct {
		on          map[string]string
		asleep, tub bool
		want        string
	}{
		{map[string]string{"hat": "tophat", "glasses": "monocle", "neck": "bell"}, false, false, "tophat monocle bell"},
		{map[string]string{"hat": "tophat", "glasses": "monocle", "neck": "bell"}, true, false, "  bell"},
		{map[string]string{"hat": "nightcap", "glasses": "square"}, true, false, "nightcap  "},
		{map[string]string{"hat": "nightcap", "glasses": "square", "neck": "key"}, false, true, "  "},
		{nil, true, true, "  "},
	} {
		hat, specs, neck := petWearing(c.on, c.asleep, c.tub)
		if got := hat + " " + specs + " " + neck; got != c.want {
			t.Errorf("%v asleep %v in the tub %v: %q, want %q", c.on, c.asleep, c.tub, got, c.want)
		}
	}
	petDo(t, k, petAsk{What: "buy", Thing: "nightcap"})
	petDo(t, k, petAsk{What: "use", Thing: "tophat"})
	petSet(t, k, func(s *petState) { s.Rest = 40 })
	if v := petDo(t, k, petAsk{What: "sleep"}); !v.Pet.Asleep {
		t.Fatalf("it would not sleep: %q", v.Pet.Line)
	}
	asleep := k.Pet.view(984, 804).Picture
	petSet(t, k, func(s *petState) { s.On = map[string]string{} })
	if bare := k.Pet.view(984, 804).Picture; bare != asleep {
		t.Fatal("asleep, it still wears its top hat or its monocle")
	}
	petSet(t, k, func(s *petState) { s.On = map[string]string{"hat": "nightcap", "glasses": "monocle"} })
	if capped := k.Pet.view(984, 804).Picture; capped == asleep {
		t.Fatal("asleep, its nightcap is not seen")
	}
	// (a picture of a sleeper is as it was seen)
	petDo(t, k, petAsk{What: "photo"})
	s = k.Pet.load()
	if ph := s.Album[len(s.Album)-1]; ph.Mood != "asleep" || ph.Hat != "nightcap" || ph.Specs != "" {
		t.Fatalf("the photo of a sleeper: %+v", ph)
	}
	petDo(t, k, petAsk{What: "wake"})
	// in the bath it wears nothing, and afterwards its things are on again
	petDo(t, k, petAsk{What: "use", Thing: "tophat"})
	v := petDo(t, k, petAsk{What: "bath", W: 984, H: 804})
	if v.Pet.Bath == 0 {
		t.Fatalf("no bath: %q", v.Pet.Line)
	}
	tub := petRoom(984, 804, petLook{Kind: "hamster", Mood: v.Pet.Mood, Age: "baby"}, petScene{Tub: 1, Place: "bath"}, petLabel(v.Pet))
	if v.Picture != tub {
		t.Fatal("it wears something in the tub")
	}
	if v.Pet.On["hat"] != "tophat" {
		t.Fatalf("the bath took its hat away: %v", v.Pet.On)
	}
}

// A thing is seen on one's own companion, or in its room, before it is taken:
// that changes nothing, costs nothing, and shows the thing.
func TestPetTriesAThingOn(t *testing.T) {
	k := newTestKernel(t)
	k.Pet.did = func(time.Time) map[string]map[string]int { return nil }
	if _, err := k.Pet.try("cap", 300, 0); err == nil || !strings.Contains(err.Error(), "no companion") {
		t.Fatalf("nobody tries a cap on: %v", err)
	}
	petDo(t, k, petAsk{What: "choose", Kind: "cat", Name: "Mo"})
	if _, err := k.Pet.try("cap", 300, 0); err == nil || !strings.Contains(err.Error(), "still in its egg") {
		t.Fatalf("an egg tries a cap on: %v", err)
	}
	k.KV.Delete("pet", "state")
	hatched(t, k, "cat", "Mo")
	rich(t, k, 60)
	petDo(t, k, petAsk{What: "buy", Thing: "bell"})
	petDo(t, k, petAsk{What: "buy", Thing: "rugdots"})
	if _, err := k.Pet.try("umbrella", 300, 0); err == nil || !strings.Contains(err.Error(), "no such thing") {
		t.Fatalf("an umbrella: %v", err)
	}
	before, _ := k.KV.Get("pet", "state")
	bare := petPortrait(300, petLook{Kind: "cat", Mood: "calm", Age: "baby", Neck: "bell"}, "x")
	room := petRoom(600, 480, petLook{Kind: "cat", Mood: "calm", Age: "baby", Neck: "bell"}, petScene{Rug: "rugdots"}, "x")
	seen := map[string]bool{}
	for _, g := range petGoods {
		out, err := k.Pet.try(g.ID, 300, 0)
		if err != nil {
			t.Fatalf("%s: %v", g.ID, err)
		}
		pic, _ := out["picture"].(string)
		label, _ := out["label"].(string)
		wellFormed(t, g.ID, pic)
		if !strings.Contains(label, "Mo") || !strings.Contains(label, g.Name) || !strings.Contains(pic, label) {
			t.Errorf("%s: its picture is called %q", g.ID, label)
		}
		worn := g.Slot == "hat" || g.Slot == "glasses" || g.Slot == "neck"
		if out["room"] != !worn {
			t.Errorf("%s: room %v", g.ID, out["room"])
		}
		if worn {
			if !strings.Contains(pic, `width="300"`) || len(pic) == len(bare) && g.ID != "bell" {
				t.Errorf("%s: it is not seen on Mo", g.ID)
			}
		} else {
			// a room of the size asked for, four to five when no height is given
			if !strings.Contains(pic, `width="300" height="240"`) {
				t.Errorf("%s: its room is not 300 by 240", g.ID)
			}
			big, err := k.Pet.try(g.ID, 600, 480)
			if err != nil {
				t.Fatal(err)
			}
			if p2, _ := big["picture"].(string); p2 == strings.Replace(room, ">x<", ">"+label+"<", 1) && g.ID != "rugdots" {
				t.Errorf("%s: it is not seen in Mo's room", g.ID)
			}
		}
		if seen[pic] {
			t.Errorf("%s looks like another thing", g.ID)
		}
		seen[pic] = true
	}
	// without a width: what it is, no picture
	if out, err := k.Pet.try("cap", 0, 0); err != nil || out["picture"] != nil || out["thing"] != "cap" {
		t.Fatalf("no width: %v, %v", out, err)
	}
	// nothing was got, put on or paid by looking
	if after, _ := k.KV.Get("pet", "state"); string(after) != string(before) {
		t.Fatalf("trying things on changed what is kept:\n%s\n%s", before, after)
	}
}

// A state from a backup or another hand: of its things, what can be is kept.
func TestPetThingsOfAnOddState(t *testing.T) {
	k := newTestKernel(t)
	k.Pet.did = func(time.Time) map[string]map[string]int { return nil }
	hatched(t, k, "fox", "Pip")
	raw, _ := k.KV.Get("pet", "state")
	var m map[string]any
	_ = json.Unmarshal(raw, &m)
	today := dayOf(k, 0)
	m["leaves"] = -40
	m["earned"] = 3
	m["own"] = []any{"cap", "cap", "umbrella", 7, "kite", "rugdots", "square"}
	m["on"] = map[string]any{"hat": "square", "glasses": "square", "rug": "rugstar", "toy": "kite", "neck": 5, "pocket": "cap", "wall": "stripes"}
	m["toys"] = map[string]any{"kite": 3, "chess": 9, "ball": -2, "teddy": "often"}
	m["paid"] = map[string]any{today: map[string]any{"reading": 600, "visit": 2, "dancing": 4, "care": -1}, "soon": map[string]any{"visit": 2}, "2026-13-45": map[string]any{"visit": 2}, "2026-12-01": "all"}
	b, _ := json.Marshal(m)
	if err := k.KV.Put("pet", "state", b); err != nil {
		t.Fatal(err)
	}
	s := k.Pet.load()
	if s == nil {
		t.Fatal("the pet is gone")
	}
	if s.Leaves != 0 || s.Earned != 3 { // (no debt; what it once earned may be so)
		t.Errorf("leaves %d, earned %d", s.Leaves, s.Earned)
	}
	if strings.Join(s.Own, " ") != "cap kite rugdots square" {
		t.Errorf("its own: %v", s.Own)
	}
	if len(s.On) != 1 || s.On["glasses"] != "square" {
		t.Errorf("on: %v (a hat that is glasses, a rug and a wallpaper it has not, a toy, a place that is none)", s.On)
	}
	if len(s.Toys) != 1 || s.Toys["kite"] != 3 {
		t.Errorf("toys: %v", s.Toys)
	}
	if len(s.Paid) != 1 || len(s.Paid[today]) != 1 || s.Paid[today]["visit"] != 2 {
		t.Errorf("paid: %v", s.Paid)
	}
	// and it lives on: a look, a thing bought
	if v := k.Pet.view(984, 804); v.Pet == nil || v.Pet.On["glasses"] != "square" || !strings.Contains(v.Picture, "<svg") {
		t.Fatalf("a look at it: %+v", v.Pet)
	}
	rich(t, k, 50)
	if v := petDo(t, k, petAsk{What: "use", Thing: "cap"}); v.Pet.On["hat"] != "cap" {
		t.Fatalf("its cap: %v", v.Pet.On)
	}
	// leaves beyond counting stay a number
	s = k.Pet.load()
	s.Leaves = 30 * petLeavesTo // (a Kindle's numbers end at two thousand million)
	_ = k.Pet.save(s)
	if s = k.Pet.load(); s.Leaves != petLeavesTo || s.Earned != petLeavesTo {
		t.Errorf("too many leaves: %d, earned %d", s.Leaves, s.Earned)
	}
}

// A room with every thing in it is a picture, by day and in the dark, at
// every size a page asks for; an egg's room has none of them.
func TestPetRoomWithItsThings(t *testing.T) {
	sizes := [][2]int{{984, 804}, {1064, 400}, {600, 492}, {300, 240}, {1900, 700}}
	for _, g := range petGoods {
		sc := petScene{}
		switch g.Slot {
		case "wall":
			sc.Wall = g.ID
		case "rug":
			sc.Rug = g.ID
		case "shelf":
			sc.Shelf = g.ID
		case "window":
			sc.Window = g.ID
		case "toy":
			sc.Prop = g.ID
		default:
			continue
		}
		for _, sz := range sizes {
			for _, dark := range []bool{false, true} {
				sc.LampOff, sc.Night = dark, dark
				look := petLook{Kind: "fox", Mood: "calm", Age: "grown"}
				with := petRoom(sz[0], sz[1], look, sc, "x")
				plain := petRoom(sz[0], sz[1], look, petScene{LampOff: dark, Night: dark}, "x")
				what := fmt.Sprintf("%s at %dx%d (dark %v)", g.ID, sz[0], sz[1], dark)
				wellFormed(t, what, with)
				if with == plain && !(g.Slot == "wall" && dark) {
					t.Errorf("%s: nothing of it in the room", what)
				}
				if g.Slot == "wall" && dark && with != plain {
					t.Errorf("%s: a wallpaper is seen in the dark", what)
				}
				if _, err := svgRaster([]byte(with), sz[0], sz[1]); err != nil {
					t.Errorf("%s: %v", what, err)
				}
				// an egg's room has none of it
				egg := petLook{Kind: "fox", Mood: "calm", Age: "egg"}
				if g.Slot != "toy" && petRoom(sz[0], sz[1], egg, sc, "x") != petRoom(sz[0], sz[1], egg, petScene{LampOff: dark, Night: dark}, "x") {
					t.Errorf("%s: it is in an egg's room", what)
				}
			}
		}
	}
	// A wallpaper's pattern is made of whole pixels at every size: its step is even, its lines two wide.
	// And it has a name of its own: two pictures on one page (a room, the shop's tiles) share their
	// names, and the second wallpaper was the first one's (seen on the sheet of rooms, 27 Dec 2026).
	names, ids := map[string]bool{}, map[string]bool{}
	defer func() {
		if len(names) != len(ids) {
			t.Errorf("%d patterns under %d names: one name, two patterns", len(names), len(ids))
		}
	}()
	for _, id := range []string{"stripes", "dots", "checks", "stars", "waves"} {
		for _, u := range []float64{0.2, 0.5, 0.875, 1, 1.085, 1.9} {
			var p petInk
			fill := p.wall(id, u, 0, 0)
			if !strings.HasPrefix(fill, "url(#wall-"+id+"-") || len(p.pats) != 1 || !strings.Contains(p.pats[0], `id="`+fill[5:len(fill)-1]+`"`) {
				t.Fatalf("%s at %g: no pattern of its own name: %q", id, u, fill)
			}
			names[fill+"|"+p.pats[0]] = true
			ids[fill] = true
			for _, m := range regexp.MustCompile(`(?:width|height|x|y)="([^"]+)"`).FindAllStringSubmatch(p.pats[0], -1) {
				if strings.Contains(m[1], ".") {
					t.Errorf("%s at %g: a length of %s is no whole pixel: %s", id, u, m[1], p.pats[0])
				}
			}
		}
	}
	var p petInk
	if p.wall("", 1, 0, 0) != "" || p.wall("plaid", 1, 0, 0) != "" || len(p.pats) != 0 {
		t.Error("a wall with no paper, or one the shop has not, has a pattern")
	}
}

var _ = sort.Strings
var _ = sort.Strings
