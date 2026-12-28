package main

import (
	"encoding/json"
	"strconv"
	"strings"
	"testing"
	"time"
)

// petNeighbours are two Kindles that know each other (paired on a Beam with
// the PIN), each with the pet's test clock at noon.
func petNeighbours(t *testing.T) (a, b *Kernel) {
	t.Helper()
	a, b = shareKernel(t, "Bedroom Kindle"), shareKernel(t, "Kitchen Kindle")
	a.Peers.failDelay, b.Peers.failDelay = 0, 0
	// (a Kindle that doesn't answer is looked for on no real network here)
	a.Peers.candidates = func(string) []string { return nil }
	b.Peers.candidates = func(string) []string { return nil }
	b.Drop.listenAddr = func() (string, error) { return freeAddr(t), nil }
	b.Drop.failDelay = 0
	st := b.Drop.Start()
	if !st.On {
		t.Fatal(st.Error)
	}
	raw, _ := json.Marshal([]map[string]any{{"id": "n1", "title": "Hello", "body": "text", "tags": []any{}}})
	_ = a.KV.Put("notes", "items", raw)
	addr := strings.TrimSuffix(strings.TrimPrefix(st.URL, "http://"), "/drop")
	if _, err := a.BeamTo(addr, st.PIN, "note", "n1", true, ""); err != nil {
		t.Fatalf("pairing: %v", err)
	}
	b.Drop.Stop("")
	a.Pet.plain, b.Pet.plain = true, true
	return a, b
}

func petMsg(err error) string {
	if err == nil {
		return ""
	}
	return err.Error()
}

func cardsOf(t *testing.T, k *Kernel) []petCard {
	t.Helper()
	return k.Pet.cardList()
}

func TestPetVisit(t *testing.T) {
	a, b := petNeighbours(t)
	toB, toA := a.Peers.List()[0].ID, b.Peers.List()[0].ID

	// nobody to send, nobody at home, a Kindle that isn't known
	if err := a.Pet.visitGo(toB); petCode(err) != 409 || petMsg(err) != "There is nobody to send yet." {
		t.Fatalf("no pet here: %v", err)
	}
	hatched(t, a, "fox", "Pip")
	if err := a.Pet.visitGo("0123456789abcdef0123456789abcdef"); petCode(err) != 404 {
		t.Fatalf("a Kindle nobody knows: %v", err)
	}
	if err := a.Pet.visitGo(toB); petCode(err) != 409 || petMsg(err) != "Nobody is at home there yet." {
		t.Fatalf("no pet there: %v", err)
	}
	petDo(t, b, petAsk{What: "choose", Kind: "owl", Name: "Momo"})
	if err := a.Pet.visitGo(toB); petMsg(err) != "Nobody is at home there yet." {
		t.Fatalf("an egg there: %v", err)
	}
	petDo(t, b, petAsk{What: "goodbye", Sure: true})
	hatched(t, b, "owl", "Momo")
	if s := a.Pet.load(); s.Visit != nil || s.VisitDay != "" {
		t.Fatalf("a visit that was refused counts as none: %+v %q", s.Visit, s.VisitDay)
	}
	// asleep there; not well here
	petAt(b, "23:30")
	petSee(b)
	if err := a.Pet.visitGo(toB); petMsg(err) != "Momo is asleep. Come by in the day." {
		t.Fatalf("asleep there: %v", err)
	}
	petAt(b, "12:00")
	petSee(b)
	petSet(t, a, func(s *petState) {
		now := a.Pet.now()
		s.Sick, s.SickAt, s.Well, s.Found, s.Cure, s.Bed = "cold", now.UnixMilli(), now.Add(48*time.Hour).UnixMilli(), false, 0, 0
	})
	if err := a.Pet.visitGo(toB); petMsg(err) != "Pip is not well, and stays in." {
		t.Fatalf("not well: %v", err)
	}
	petSet(t, a, func(s *petState) {
		s.Sick, s.SickAt, s.Well, s.Food, s.Fun = "", 0, 0, 50, 40
		s.Own, s.On = []string{"cap"}, map[string]string{"hat": "cap"} // (what is worn is owned)
	})
	petSet(t, b, func(s *petState) { s.Leaves = 7 })

	// over it goes
	if err := a.Pet.visitGo(toB); err != nil {
		t.Fatalf("the visit: %v", err)
	}
	va := petSee(a)
	if o := va.Pet.Visiting; o == nil || o.Name != "Momo" || o.At != "Kitchen Kindle" || o.Back != "13:00" || va.Pet.Line != "At Momo\u2019s until 13:00." {
		t.Fatalf("at home it is said to be out: %+v, %q", va.Pet.Visiting, va.Pet.Line)
	}
	if g := a.Pet.glance(96); g == nil || g.Word != "Out visiting" {
		t.Errorf("around the OS: %+v", g)
	}
	empty, _ := a.Pet.do(petAsk{What: "feed", Food: "apple"})
	if _, err := a.Pet.do(petAsk{What: "feed", Food: "apple"}); petCode(err) != 409 || petMsg(err) != "Pip is at Momo\u2019s until 13:00." {
		t.Errorf("fed while it is out: %v (%v)", err, empty.Pet != nil)
	}
	if err := a.Pet.visitGo(toB); petMsg(err) != "Pip is out visiting already." {
		t.Errorf("sent twice: %v", err)
	}
	petAdd(a, 30*time.Minute)
	if s := a.Pet.load(); func() bool { a.Pet.live(s, a.Pet.now()); return s.Food < 49.9 || s.Fun < 39.9 }() { // (a moment's worth ran down before it left)
		t.Errorf("its needs ran down while it was looked after elsewhere: food %.1f, fun %.1f", s.Food, s.Fun)
	}
	if s := a.Pet.load(); s.Today == nil || !petHas(s.Today.Got, "visit:Momo|Kitchen Kindle") {
		t.Errorf("its diary's note: %+v", s.Today)
	}
	if n := len(cardsOf(t, a)); n != 0 {
		t.Errorf("%d postcards before it is back", n)
	}
	// at the other Kindle: a guest, its present, a postcard, a notification
	vb := petSee(b)
	sb := b.Pet.load()
	if g := sb.Guest; g == nil || g.Name != "Pip" || g.From != "Bedroom Kindle" || g.Look.Kind != "fox" || g.Look.Hat != "cap" || sb.Leaves != 7+petVisitGift {
		t.Fatalf("the guest: %+v, leaves %d", sb.Guest, sb.Leaves)
	}
	if o := vb.Pet.Guest; o == nil || o.Name != "Pip" || o.At != "Bedroom Kindle" || o.Back != "13:00" || vb.Pet.Line != "Pip is here, and brought 5 leaves!" {
		t.Errorf("its host's page: %+v, %q", vb.Pet.Guest, vb.Pet.Line)
	}
	petAdd(b, time.Minute)
	if vb = petSee(b); vb.Pet.Line != "Pip is here until 13:00." {
		t.Errorf("its line a minute later: %q", vb.Pet.Line)
	}
	if !petHas(sb.Today.Got, "guest:Pip|Bedroom Kindle") {
		t.Errorf("the host's diary: %+v", sb.Today)
	}
	if c := cardsOf(t, b); len(c) != 1 || !c[0].Here || c[0].With != "Pip" || c[0].At != "Bedroom Kindle" || c[0].Look.Hat != "cap" || c[0].Mine.Kind != "owl" || sb.Cards != 1 {
		t.Errorf("the host's postcard: %+v (%d)", c, sb.Cards)
	}
	fr := b.Pet.friends(120)
	if g, _ := fr["guest"].(petOut); !strings.HasPrefix(g.Picture, "<svg") || g.Label != "Pip, from Bedroom Kindle" || fr["why"] != nil {
		t.Errorf("the host's Friends page: %+v", fr)
	}
	if err := b.Pet.visitGo(toA); petMsg(err) != "Momo has a visitor, and stays at home for them." {
		t.Errorf("the host goes out with a guest at home: %v", err)
	}
	var log []claudeLog
	_ = b.KV.GetInto("notify", "shared", &log)
	if len(log) == 0 || log[0].Title != "Pip is visiting Momo" || log[0].Body != "From Bedroom Kindle, for an hour" {
		t.Errorf("the notification: %+v", log)
	}
	fa := a.Pet.friends(120)
	if v, _ := fa["visiting"].(petOut); !strings.HasPrefix(v.Picture, "<svg") || v.Label != "Momo, who lives on Kitchen Kindle" || len(fa["list"].([]map[string]string)) != 1 {
		t.Errorf("the Friends page at home: %+v", fa)
	}

	// the hour is over: home with a postcard, fed and played with; the guest has gone
	petAdd(a, 31*time.Minute)
	va = petSee(a)
	sa := a.Pet.load()
	if sa.Visit != nil || va.Pet.Visiting != nil || va.Pet.Line != "Back from Momo\u2019s! I brought a postcard." || sa.Food < 79 || sa.Fun < 89 {
		t.Fatalf("back home: %+v, %q, food %.1f, fun %.1f", sa.Visit, va.Pet.Line, sa.Food, sa.Fun)
	}
	if c := cardsOf(t, a); len(c) != 1 || c[0].Here || c[0].With != "Momo" || c[0].At != "Kitchen Kindle" || c[0].Mine.Hat != "cap" || c[0].Look.Kind != "owl" || sa.Cards != 1 || va.Pet.Cards != 1 {
		t.Errorf("its postcard: %+v (%d)", c, sa.Cards)
	}
	cv := a.Pet.cards(240)["cards"]
	if raw, _ := json.Marshal(cv); !strings.Contains(string(raw), "With Momo, at “Kitchen Kindle”") || !strings.Contains(string(raw), `"label":"Pip and Momo"`) || !strings.Contains(string(raw), `"picture":"\u003csvg`) {
		t.Errorf("the postcards' page: %.300s", raw)
	}
	if raw, _ := json.Marshal(b.Pet.cards(0)["cards"]); !strings.Contains(string(raw), "Pip came over from “Bedroom Kindle”") || strings.Contains(string(raw), `"picture"`) {
		t.Errorf("the host's postcards: %.300s", raw)
	}
	if _, err := a.Pet.do(petAsk{What: "feed", Food: "apple"}); err != nil {
		t.Errorf("fed at home again: %v", err)
	}
	petAdd(b, 60*time.Minute)
	vb = petSee(b)
	if sb = b.Pet.load(); sb.Guest != nil || vb.Pet.Guest != nil || vb.Pet.Line != "Pip has gone home." {
		t.Errorf("the guest has gone: %+v, %q", sb.Guest, vb.Pet.Line)
	}
	// its diary says so, on both
	if text := a.Pet.diaryText(sa, sa.Today, a.Pet.now(), nil); !strings.Contains(text, "Momo") || !strings.Contains(text, "“Kitchen Kindle”") {
		t.Errorf("its diary: %q", text)
	}
	if text := b.Pet.diaryText(sb, sb.Today, b.Pet.now(), nil); !strings.Contains(text, "Pip") || !strings.Contains(text, "“Bedroom Kindle”") {
		t.Errorf("the host's diary: %q", text)
	}

	// once a day; the day after, again, and called home early
	if err := a.Pet.visitGo(toB); petMsg(err) != "Pip has been out visiting today. Tomorrow again." {
		t.Errorf("twice in a day: %v", err)
	}
	if fa = a.Pet.friends(0); fa["why"] != "Pip has been out visiting today. Tomorrow again." {
		t.Errorf("why not, on the page: %v", fa["why"])
	}
	petAdd(a, 23*time.Hour)
	petAt(a, "12:00")
	petAdd(b, 23*time.Hour)
	petAt(b, "12:00")
	petSet(t, a, func(s *petState) {
		s.Food, s.Rest, s.Clean, s.Fun, s.Close, s.Bed, s.Sick, s.Mess, s.Due = 90, 90, 90, 90, 90, 0, "", nil, 0
	})
	petSet(t, b, func(s *petState) {
		s.Food, s.Rest, s.Clean, s.Fun, s.Close, s.Bed, s.Sick, s.Mess, s.Due = 90, 90, 90, 90, 90, 0, "", nil, 0
	})
	if err := a.Pet.visitGo(toB); err != nil {
		t.Fatalf("the day after: %v", err)
	}
	if err := a.Pet.visitHome(); err != nil {
		t.Fatalf("called home: %v", err)
	}
	if sa = a.Pet.load(); sa.Visit != nil || len(cardsOf(t, a)) != 2 {
		t.Errorf("called home: %+v, %d postcards", sa.Visit, len(cardsOf(t, a)))
	}
	if err := a.Pet.visitHome(); petCode(err) != 409 {
		t.Errorf("called home twice: %v", err)
	}
	gone := false
	for i := 0; i < 60 && !gone; i++ { // (the other Kindle is told in the background)
		time.Sleep(50 * time.Millisecond)
		gone = b.Pet.load().Guest == nil
	}
	if !gone {
		t.Error("the host still has its guest after it was called home")
	}

	// the other way round, and a host that is out is not at home
	petAdd(a, 24*time.Hour)
	petAdd(b, 24*time.Hour)
	petSet(t, a, func(s *petState) {
		s.Food, s.Rest, s.Clean, s.Fun, s.Close, s.Bed, s.Sick, s.Mess, s.Due = 90, 90, 90, 90, 90, 0, "", nil, 0
	})
	petSet(t, b, func(s *petState) {
		s.Food, s.Rest, s.Clean, s.Fun, s.Close, s.Bed, s.Sick, s.Mess, s.Due = 90, 90, 90, 90, 90, 0, "", nil, 0
	})
	if err := b.Pet.visitGo(toA); err != nil {
		t.Fatalf("the other way round: %v", err)
	}
	if err := a.Pet.visitGo(toB); petMsg(err) != "Pip has a visitor, and stays at home for them." {
		t.Errorf("the host leaves its guest: %v", err)
	}
	if s := a.Pet.load(); s.Guest == nil || s.Guest.Name != "Momo" || s.Guest.Look.Kind != "owl" {
		t.Errorf("Momo at Pip's: %+v", s.Guest)
	}

	// a Kindle that doesn't answer; one that was forgotten
	b.Share.close()
	petAdd(a, 25*time.Hour)
	petSet(t, a, func(s *petState) {
		s.Food, s.Rest, s.Clean, s.Fun, s.Close, s.Bed, s.Sick, s.Mess, s.Due = 90, 90, 90, 90, 90, 0, "", nil, 0
	})
	if err := a.Pet.visitGo(toB); petCode(err) != 502 || !strings.HasPrefix(petMsg(err), "Can\u2019t reach Kitchen Kindle") {
		t.Errorf("a Kindle that is off: %v", err)
	}
	if s := a.Pet.load(); s.Visit != nil || s.VisitDay == a.Pet.now().Format(petDay) {
		t.Errorf("a visit that never began counts: %+v %q", s.Visit, s.VisitDay)
	}
	_ = a.Peers.Forget(toB, false)
	if err := a.Pet.visitGo(toB); petCode(err) != 404 {
		t.Errorf("a forgotten Kindle: %v", err)
	}
}

// A postcard's picture: the two of them together lie in the middle of the
// frame by their ink, and neither touches it nor the other's box.
func TestPetPairIsInTheMiddleByItsInk(t *testing.T) {
	for _, w := range []int{300, 437, 600, 900} {
		h := (w*11 + 10) / 20
		for i, ka := range petKinds {
			kb := petKinds[(i+3)%len(petKinds)]
			for j, age := range petAges[1:] {
				other := petAges[1:][(j+2)%(len(petAges)-1)]
				a, b := petLook{Kind: ka.ID, Age: age, Mood: "calm"}, petLook{Kind: kb.ID, Age: other, Mood: "calm"}
				what := ka.ID + "/" + age + " with " + kb.ID + "/" + other + " at " + strconv.Itoa(w)
				pic := petPair(w, a, b, "x")
				if !strings.Contains(pic, `width="`+strconv.Itoa(w)+`"`) || !strings.Contains(pic, `height="`+strconv.Itoa(h)+`"`) {
					t.Fatalf("%s: its size: %.120s", what, pic)
				}
				g, err := svgRaster([]byte(pic), w, h)
				if err != nil {
					t.Fatal(err)
				}
				box, _ := inkOf(g)
				left, r, top, bottom := box.Min.X, w-box.Max.X, box.Min.Y, h-box.Max.Y
				if d := left - r; d < -2 || d > 2 {
					t.Errorf("%s: %d px of paper at the left, %d at the right", what, left, r)
				}
				if d := top - bottom; d < -2 || d > 2 {
					t.Errorf("%s: %d px of paper above, %d below", what, top, bottom)
				}
				if left < 2 || r < 2 || top < 2 || bottom < 2 {
					t.Errorf("%s: it touches its frame (%d %d %d %d)", what, left, top, r, bottom)
				}
			}
		}
	}
}

// What another Kindle says of its pet is drawn only as far as this one knows it.
func TestPetWireIsChecked(t *testing.T) {
	for _, bad := range []petWire{{Kind: "dragon", Age: "young"}, {Kind: "fox", Age: "egg"}, {Kind: "fox", Age: "ancient"}, {Kind: "", Age: ""}} {
		if _, ok := bad.clean(); ok {
			t.Errorf("%+v passed", bad)
		}
	}
	w, ok := petWire{Kind: "fox", Age: "young", Shape: "<script>", Hat: "rug-check", Specs: "nonsense", Neck: "cap"}.clean()
	if !ok || w != (petWire{Kind: "fox", Age: "young"}) {
		t.Errorf("what it wears: %+v", w)
	}
	var hat, neck string
	for _, g := range petGoods {
		if g.Slot == "hat" && hat == "" {
			hat = g.ID
		}
		if g.Slot == "neck" && neck == "" {
			neck = g.ID
		}
	}
	if w, ok = (petWire{Kind: "owl", Age: "wise", Shape: "bright", Hat: hat, Neck: neck}).clean(); !ok || w.Hat != hat || w.Neck != neck || w.Shape != "bright" {
		t.Errorf("a real one: %+v", w)
	}
	// a guest's name is a name, and its look one this Kindle can draw
	a, b := petNeighbours(t)
	hatched(t, b, "owl", "Momo")
	kk := b.Peers.find(b.Peers.List()[0].ID)
	for name, look := range map[string]petWire{strings.Repeat("x", 80): {Kind: "fox", Age: "young"}, "": {Kind: "fox", Age: "young"}, "Pip": {Kind: "dragon", Age: "young"}} {
		if _, err := b.Pet.guestCome(kk, name, look); petCode(err) != 400 {
			t.Errorf("%q %+v: %v", name, look, err)
		}
	}
	if s := b.Pet.load(); s.Guest != nil || len(b.Pet.cardList()) != 0 {
		t.Errorf("a guest that was refused left something: %+v", s.Guest)
	}
	_ = a
}

// News waits for a look. What happens while nobody need be looking (a guest who comes, a guest who
// goes, the way back from a friend's) was said for six seconds from the moment it happened: on the
// Kindle, where closing two pages takes longer than that, "Momo has gone home." was over before
// the room was seen again (the Kindle's run of 27 Dec 2026, "Companion friends › A visitor").
func TestPetNewsWaitsForALook(t *testing.T) {
	a, b := petNeighbours(t)
	toB := a.Peers.List()[0].ID
	hatched(t, a, "fox", "Pip")
	hatched(t, b, "owl", "Momo")
	petAt(a, "12:00")
	petAt(b, "12:00")
	petSee(a)
	petSee(b)
	if err := a.Pet.visitGo(toB); err != nil {
		t.Fatalf("the visit: %v", err)
	}
	// the host looks ten minutes later: who came, and with what, is said then
	petAdd(b, 10*time.Minute)
	if g := b.Pet.glance(96); g == nil || strings.Contains(g.Line, "brought") {
		t.Errorf("around the OS, before a look: %+v", g)
	}
	// (and for its whole time from this look: the page counts v.Next from when it has drawn it)
	if v := petSee(b); v.Pet.Line != "Pip is here, and brought 5 leaves!" || v.Next != int64(petSaying/time.Millisecond) {
		t.Errorf("ten minutes after it came, the host looks: %q, the next look in %d ms", v.Pet.Line, v.Next)
	}
	if v := petSee(b); v.Pet.Line != "Pip is here, and brought 5 leaves!" {
		t.Errorf("a second look in the same moment: %q", v.Pet.Line)
	}
	petAdd(b, petSaying+time.Second)
	if v := petSee(b); v.Pet.Line != "Pip is here until 13:00." {
		t.Errorf("and after it was said: %q", v.Pet.Line)
	}
	// the hour ends while nobody looks, on both; each is told at its own next look
	petAdd(a, 61*time.Minute)
	petAdd(b, 51*time.Minute)
	_, _ = a.Pet.glance(96), b.Pet.glance(96) // (Home's widget asks: the pet lives on, the visit ends)
	if sa, sb := a.Pet.load(), b.Pet.load(); sa.Visit != nil || sb.Guest != nil {
		t.Fatalf("the hour is over: %+v, %+v", sa.Visit, sb.Guest)
	}
	petAdd(a, 3*time.Hour)
	petAdd(b, 3*time.Hour)
	if v := petSee(a); v.Pet.Line != "Back from Momo\u2019s! I brought a postcard." {
		t.Errorf("three hours after it came back, its owner looks: %q", v.Pet.Line)
	}
	if v := petSee(b); v.Pet.Line != "Pip has gone home." {
		t.Errorf("three hours after it went, the host looks: %q", v.Pet.Line)
	}
	petAdd(b, petSaying+time.Second)
	if v := petSee(b); strings.Contains(v.Pet.Line, "Pip") {
		t.Errorf("said once: %q", v.Pet.Line)
	}
	// something done for it in between is the newer thing: the news gives way
	petSet(t, b, func(s *petState) { s.Say, s.SayUntil = "Pip has gone home.", 0 })
	petAdd(b, time.Minute)
	if v := petDo(t, b, petAsk{What: "stroke", W: 984, H: 804}); strings.Contains(v.Pet.Line, "gone home") {
		t.Errorf("stroked before the news was seen: %q", v.Pet.Line)
	}
	if v := petSee(b); strings.Contains(v.Pet.Line, "gone home") {
		t.Errorf("and it does not come after the stroke: %q", v.Pet.Line)
	}
}

// A guest that came and went unseen: the host hears of both in one line, the present too.
func TestPetGuestThatNobodySaw(t *testing.T) {
	a, b := petNeighbours(t)
	toB := a.Peers.List()[0].ID
	hatched(t, a, "fox", "Pip")
	hatched(t, b, "owl", "Momo")
	petAt(a, "12:00")
	petAt(b, "12:00")
	petSee(a)
	petSee(b)
	if err := a.Pet.visitGo(toB); err != nil {
		t.Fatalf("the visit: %v", err)
	}
	petAdd(b, 5*time.Hour)
	if v := petSee(b); v.Pet.Line != "Pip was here, and brought 5 leaves." || v.Pet.Guest != nil {
		t.Errorf("the host looks five hours later: %q", v.Pet.Line)
	}
}
