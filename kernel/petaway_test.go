package main

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

type awayPage struct {
	List []petAwayOut `json:"list"`
	Days int          `json:"days"`
	Here string       `json:"here"`
}

func awayOf(t *testing.T, k *Kernel, w int) awayPage {
	t.Helper()
	var v awayPage
	if err := jsonInto(k.Pet.away(w), &v); err != nil {
		t.Fatal(err)
	}
	return v
}

// A goodbye that keeps: everything of the pet leaves its place, is kept
// beside it for 30 days, and comes back whole when it is called: its state,
// its diary, what it was told, its postcards. It comes home well, says so,
// and writes it into its diary.
func TestPetIsCalledBack(t *testing.T) {
	k := newTestKernel(t)
	k.Pet.plain = true
	_, _ = k.Pet.clock(0, "12:00", false)
	hatched(t, k, "fox", "Pip")
	petSet(t, k, func(s *petState) {
		s.Leaves, s.Earned, s.Own, s.On = 40, 95, []string{"cap", "kite"}, map[string]string{"hat": "cap"}
		s.Yours, s.Cards = "03-14", 1
		s.Food, s.Rest, s.Clean, s.Fun, s.Close = 20, 30, 40, 50, 60
		s.Sick, s.SickAt, s.Well, s.Mess = "cold", s.At, s.At+int64(48*time.Hour/time.Millisecond), []string{"crumbs"}
	})
	_ = k.KV.Put("pet", "diary", json.RawMessage(`{"pages":[{"day":"2026-01-02","text":"A day."}]}`))
	_ = k.KV.Put("pet", "cards", json.RawMessage(`[{"id":1,"day":"2026-01-02","with":"Momo","at":"Kitchen Kindle","mine":{"kind":"fox","age":"young"},"look":{"kind":"owl","age":"grown"}}]`))
	if _, err := k.Pet.knowsDo(petKnowsIn{Tell: "My sister is called Ana."}); err != nil {
		t.Fatalf("telling it: %v", err)
	}
	before, _ := k.KV.Keys("pet")
	if len(before) < 4 {
		t.Fatalf("its own before: %v", before)
	}
	if a := awayOf(t, k, 0); len(a.List) != 0 || a.Here != "Pip" || a.Days != 30 {
		t.Fatalf("nobody is away yet: %+v", a)
	}
	// nobody is called back while it lives here
	if _, err := k.Pet.do(petAsk{What: "callback"}); petCode(err) != 409 || petMsg(err) != "Pip lives here now, and there is room for one." {
		t.Fatalf("called back with one here: %v", err)
	}

	v := petDo(t, k, petAsk{What: "goodbye", Sure: true, Keep: true, W: 984, H: 804})
	if v.Pet != nil || v.Picture != "" || v.Away != 1 {
		t.Fatalf("after the goodbye: pet %v, away %d", v.Pet, v.Away)
	}
	if keys, _ := k.KV.Keys("pet"); len(keys) != 0 {
		t.Fatalf("it left %v behind", keys)
	}
	a := awayOf(t, k, 96)
	if len(a.List) != 1 || a.Here != "" {
		t.Fatalf("who is away: %+v", a)
	}
	one := a.List[0]
	if one.Name != "Pip" || one.Kind != "the fox" || one.Days != 30 || one.Label != "Pip, the fox" || one.ID == "" {
		t.Fatalf("the one away: %+v", one)
	}
	wellFormed(t, "the portrait of the one away", one.Picture)
	if !strings.Contains(one.Picture, `width="96"`) {
		t.Fatalf("its picture is not as wide as asked: %.120s", one.Picture)
	}
	if awayOf(t, k, 0).List[0].Picture != "" {
		t.Fatal("a picture nobody asked for")
	}

	// 29 days on it has a day left; called back, everything is its own again
	_, _ = k.Pet.clock(int64(29*24*time.Hour/time.Millisecond), "", false)
	if d := awayOf(t, k, 0).List[0].Days; d != 1 {
		t.Fatalf("after 29 days it has %d days left", d)
	}
	if _, err := k.Pet.do(petAsk{What: "callback", Who: "nobody"}); petCode(err) != 404 {
		t.Fatalf("somebody who is not there: %v", err)
	}
	v = petDo(t, k, petAsk{What: "callback", Who: one.ID, W: 984, H: 804})
	if v.Pet == nil || v.Pet.Name != "Pip" || v.Picture == "" || v.Away != 0 {
		t.Fatalf("called back: %+v", v.Pet)
	}
	if v.Pet.Line != "I am back! The garden was nice, but this is home." {
		t.Fatalf("it says %q", v.Pet.Line)
	}
	s := k.Pet.load()
	if s.Leaves != 40 || s.Earned != 95 || len(s.Own) != 2 || s.On["hat"] != "cap" || s.Yours != "03-14" || s.Cards != 1 {
		t.Fatalf("its things: %s", asJSON(s))
	}
	if s.Sick != "" || len(s.Mess) != 0 || s.Food < 79 || s.Rest < 79 || s.Clean < 79 || s.Fun < 79 || s.Close < 79 {
		t.Fatalf("it comes home well: sick %q, mess %v, %v %v %v %v %v", s.Sick, s.Mess, s.Food, s.Rest, s.Clean, s.Fun, s.Close)
	}
	if s.Today == nil || !petHas(s.Today.Got, "home:29") {
		t.Fatalf("the diary has no note of it: %+v", s.Today)
	}
	after, _ := k.KV.Keys("pet")
	for _, key := range before {
		if !petHas(after, key) {
			t.Fatalf("%q did not come back: %v", key, after)
		}
	}
	if c := cardsOf(t, k); len(c) != 1 || c[0].With != "Momo" {
		t.Fatalf("its postcards: %+v", c)
	}
	if told := asJSON(knowsOf(t, k)); !strings.Contains(told, "My sister is called Ana.") {
		t.Fatalf("what it was told: %s", told)
	}
	pages, _ := diaryOf(t, k, "")
	if len(pages) < 2 || !pages[0].Today || !strings.Contains(pages[0].Text, "29 days in a friend’s garden") || pages[len(pages)-1].Text != "A day." {
		t.Fatalf("its diary: %+v", pages)
	}
	if a := awayOf(t, k, 0); len(a.List) != 0 || a.Here != "Pip" {
		t.Fatalf("nobody is away now: %+v", a)
	}
	if keys, _ := k.KV.Keys("petaway"); len(keys) != 0 {
		t.Fatalf("kept after it came back: %v", keys)
	}
	// nobody is left to call
	petDo(t, k, petAsk{What: "goodbye", Sure: true})
	if _, err := k.Pet.do(petAsk{What: "callback"}); petCode(err) != 404 || petMsg(err) != "It is not in a friend’s garden any more." {
		t.Fatalf("called back with nobody away: %v", err)
	}
	if v := petDo(t, k, petAsk{What: "choose", Kind: "bird", Name: "Tui"}); v.Pet == nil || v.Pet.Age != "egg" {
		t.Fatalf("another one after it: %+v", v.Pet)
	}
}

// After the 30 days it stays: what was kept is gone the next time anybody
// looks. A goodbye without "keep" keeps nothing. The same day it is "a few
// hours"; the day after, "a day".
func TestPetAwayEndsAfterThirtyDays(t *testing.T) {
	k := newTestKernel(t)
	k.Pet.plain = true
	_, _ = k.Pet.clock(0, "12:00", false)
	hatched(t, k, "owl", "Momo")
	petDo(t, k, petAsk{What: "goodbye", Sure: true})
	if a := awayOf(t, k, 0); len(a.List) != 0 {
		t.Fatalf("a goodbye for good kept %+v", a.List)
	}
	if keys, _ := k.KV.Keys("petaway"); len(keys) != 0 {
		t.Fatalf("kept: %v", keys)
	}

	day := int64(24 * time.Hour / time.Millisecond)
	for _, c := range []struct {
		add  int64
		note string
		in   []string // its two ways to say it
	}{
		{0, "home:0", []string{"you called me back before the evening", "a few hours"}},
		{day, "home:1", []string{"after a day in a friend’s garden", "One day in a friend’s garden"}},
		{3 * day, "home:3", []string{"after 3 days in a friend’s garden", "3 days in a friend’s garden were"}},
	} {
		hatched(t, k, "owl", "Momo")
		petDo(t, k, petAsk{What: "goodbye", Sure: true, Keep: true})
		_, _ = k.Pet.clock(c.add, "", false)
		petDo(t, k, petAsk{What: "callback"})
		s := k.Pet.load()
		if s.Today == nil || !petHas(s.Today.Got, c.note) {
			t.Fatalf("after %d days the diary notes %+v, not %s", c.add/day, s.Today, c.note)
		}
		// Both of its ways, whatever the day: which one a day begins with hangs on the date (this
		// test asked for one of them only, and fell on 28 Dec 2026, the first day that began with
		// the other). Said after the first way it takes the second, and after the second the first.
		said := map[string]bool{}
		for last := 1; last <= 2; last++ {
			text := k.Pet.diaryText(s, s.Today, k.Pet.now(), map[string]int{"home": last})
			if !strings.Contains(text, c.in[0]) && !strings.Contains(text, c.in[1]) {
				t.Fatalf("after %d days it writes %q", c.add/day, text)
			}
			said[text] = true
		}
		if len(said) != 2 {
			t.Fatalf("after %d days it has one way to say it, not two: %v", c.add/day, said)
		}
		petDo(t, k, petAsk{What: "goodbye", Sure: true})
	}

	hatched(t, k, "owl", "Momo")
	petDo(t, k, petAsk{What: "goodbye", Sure: true, Keep: true})
	_, _ = k.Pet.clock(30*day-60000, "", false)
	if a := awayOf(t, k, 0); len(a.List) != 1 || a.List[0].Days != 1 {
		t.Fatalf("a minute before the end: %+v", a.List)
	}
	_, _ = k.Pet.clock(60000, "", false)
	if a := awayOf(t, k, 0); len(a.List) != 0 {
		t.Fatalf("after 30 days: %+v", a.List)
	}
	if keys, _ := k.KV.Keys("petaway"); len(keys) != 0 {
		t.Fatalf("kept after its 30 days: %v", keys)
	}
	if _, err := k.Pet.do(petAsk{What: "callback"}); petCode(err) != 404 {
		t.Fatalf("called back after 30 days: %v", err)
	}
	if v := k.Pet.view(0, 0); v.Pet != nil || v.Away != 0 {
		t.Fatalf("the view after 30 days: %+v", v)
	}
}

// More than one can be away: each is called by its own id, the one who left
// last stands first, and with nobody named it is that one. An egg is kept as
// an egg. One is let go for good by its owner only. The thirteenth makes the
// first one's room.
func TestPetAwaySeveral(t *testing.T) {
	k := newTestKernel(t)
	k.Pet.plain = true
	_, _ = k.Pet.clock(0, "12:00", false)
	hatched(t, k, "fox", "Pip")
	petDo(t, k, petAsk{What: "goodbye", Sure: true, Keep: true})
	_, _ = k.Pet.clock(int64(time.Hour/time.Millisecond), "", false)
	petDo(t, k, petAsk{What: "choose", Kind: "tortoise", Name: "Slow"})
	petDo(t, k, petAsk{What: "stroke"})
	petDo(t, k, petAsk{What: "goodbye", Sure: true, Keep: true})
	a := awayOf(t, k, 120)
	if len(a.List) != 2 || a.List[0].Name != "Slow" || a.List[0].Kind != "an egg, the tortoise" || a.List[1].Name != "Pip" || a.List[0].ID == a.List[1].ID {
		t.Fatalf("two away: %+v", a.List)
	}
	wellFormed(t, "the egg away", a.List[0].Picture)

	// through its door: a child may call one back, and lets nobody go for good
	srv := httptest.NewServer(k.Routes())
	defer srv.Close()
	call := func(method, path string, body any) (int, map[string]any) {
		t.Helper()
		b, _ := json.Marshal(body)
		req, _ := http.NewRequest(method, srv.URL+path, bytes.NewReader(b))
		req.Header.Set("Content-Type", "application/json")
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer resp.Body.Close()
		var out map[string]any
		_ = json.NewDecoder(resp.Body).Decode(&out)
		return resp.StatusCode, out
	}
	if code, out := call("GET", "/api/pet/away?w=120", nil); code != 200 || len(out["list"].([]any)) != 2 {
		t.Fatalf("GET /api/pet/away: %d %v", code, out)
	}
	if code, out := call("GET", "/api/pet", nil); code != 200 || out["pet"] != nil || out["away"] != float64(2) {
		t.Fatalf("GET /api/pet with two away: %d %v", code, out)
	}
	if code, _ := call("PUT", "/api/pet/away", nil); code != 405 {
		t.Fatalf("PUT /api/pet/away: %d", code)
	}
	_ = k.Settings.Merge(map[string]any{"kids": map[string]any{"on": true, "apps": []any{"pet"}}})
	if code, out := call("POST", "/api/pet/away", map[string]any{"forget": a.List[1].ID}); code != 403 || out["error"] != petOwnersOnly {
		t.Fatalf("a child lets one go for good: %d %v", code, out)
	}
	if code, out := call("POST", "/api/pet/do", map[string]any{"what": "goodbye", "sure": true, "keep": true}); code != 409 && code != 403 {
		t.Fatalf("a child's goodbye with nobody here: %d %v", code, out)
	}
	if code, out := call("POST", "/api/pet/do", map[string]any{"what": "callback", "who": a.List[0].ID}); code != 200 || out["pet"] == nil {
		t.Fatalf("a child calls the egg back: %d %v", code, out)
	}
	_ = k.Settings.Merge(map[string]any{"kids": map[string]any{"on": false}})
	if s := k.Pet.load(); s == nil || s.Name != "Slow" || s.Hatched != 0 || s.Warm != 1 || s.Say != "" {
		t.Fatalf("the egg as it was: %s", asJSON(s))
	}
	if code, out := call("POST", "/api/pet/away", map[string]any{"forget": "nobody"}); code != 404 {
		t.Fatalf("letting nobody go: %d %v", code, out)
	}
	if code, out := call("POST", "/api/pet/away", map[string]any{"forget": a.List[1].ID}); code != 200 || len(out["list"].([]any)) != 0 || out["here"] != "Slow" {
		t.Fatalf("its owner lets Pip stay: %d %v", code, out)
	}
	if keys, _ := k.KV.Keys("petaway"); len(keys) != 0 {
		t.Fatalf("kept after it was let go: %v", keys)
	}

	// thirteen goodbyes: the twelve who left last can be called
	petDo(t, k, petAsk{What: "goodbye", Sure: true})
	for i := 0; i < petAwayMost+1; i++ {
		petDo(t, k, petAsk{What: "choose", Kind: "cat", Name: "Cat " + string(rune('A'+i))})
		petDo(t, k, petAsk{What: "goodbye", Sure: true, Keep: true}) // (all in the same moment: each has an id of its own all the same)
	}
	l := awayOf(t, k, 0).List
	ids := map[string]bool{}
	for _, e := range l {
		ids[e.ID] = true
	}
	if len(l) != petAwayMost || len(ids) != petAwayMost || l[0].Name != "Cat M" || l[len(l)-1].Name != "Cat B" {
		t.Fatalf("after thirteen: %d away, %d ids, first %q, last %q", len(l), len(ids), l[0].Name, l[len(l)-1].Name)
	}
	petDo(t, k, petAsk{What: "callback", Who: l[5].ID})
	if s := k.Pet.load(); s == nil || s.Name != l[5].Name {
		t.Fatalf("called %q, came %s", l[5].Name, asJSON(s))
	}
}

// What was kept and can't be read brings nobody back, and nothing half.
func TestPetAwayTakesAnOddList(t *testing.T) {
	k := newTestKernel(t)
	k.Pet.plain = true
	_, _ = k.Pet.clock(0, "12:00", false)
	now := k.Pet.now().UnixMilli()
	for _, raw := range []string{`"nonsense"`, `{"list": 3}`, `[null, 3, "x", {}]`, `[{"id":"a","at":` + asJSON(now) + `,"name":"X","look":{"kind":"dragon"},"keys":{"state":{"kind":"dragon"}}}]`,
		`[{"id":"a","at":` + asJSON(now) + `,"name":"X","look":{"kind":"fox","age":"young"},"keys":{}}]`, `[{"id":"","at":` + asJSON(now) + `,"name":"X","look":{"kind":"fox"},"keys":{"state":{"kind":"fox"}}}]`} {
		_ = k.KV.Put("petaway", "list", json.RawMessage(raw))
		if a := awayOf(t, k, 96); len(a.List) != 0 {
			t.Fatalf("%s: %+v", raw, a.List)
		}
		if _, err := k.Pet.do(petAsk{What: "callback"}); petCode(err) != 404 {
			t.Fatalf("%s: called back: %v", raw, err)
		}
	}
	// one whose look is known and whose state is nonsense: it stays where it is, and nothing of it is here
	_ = k.KV.Put("petaway", "list", json.RawMessage(`[{"id":"a","at":`+asJSON(now)+`,"name":"Odd","look":{"kind":"fox","age":"young"},"keys":{"state":"nonsense","diary":{"pages":[]}}}]`))
	if a := awayOf(t, k, 96); len(a.List) != 1 || a.List[0].Picture == "" {
		t.Fatalf("the odd one: %+v", a.List)
	}
	if _, err := k.Pet.do(petAsk{What: "callback", Who: "a"}); petCode(err) != 500 || petMsg(err) != "Odd can’t come back: what was kept of it can’t be read." {
		t.Fatalf("the odd one called back: %v", err)
	}
	if keys, _ := k.KV.Keys("pet"); len(keys) != 0 || k.Pet.load() != nil {
		t.Fatalf("half of it is here: %v", keys)
	}
	if a := awayOf(t, k, 0); len(a.List) != 1 {
		t.Fatalf("it is gone from the garden too: %+v", a.List)
	}
	// a look of the wrong kinds is drawn as far as it makes sense
	_ = k.KV.Put("petaway", "list", json.RawMessage(`[{"id":"b","at":`+asJSON(now)+`,"name":"Wig","look":{"kind":"fox","age":"ancient","hat":"crown of nothing","shape":"?"},"keys":{"state":{"kind":"fox","name":"Wig","egg":1}}}]`))
	if a := awayOf(t, k, 96); len(a.List) != 1 {
		t.Fatalf("an odd look: %+v", a.List)
	} else {
		wellFormed(t, "an odd look", a.List[0].Picture)
	}
}

// It leaves from a friend's: the visit ends, and it is kept as one at home.
func TestPetGoodbyeFromAVisit(t *testing.T) {
	a, b := petNeighbours(t)
	_, _ = a.Pet.clock(0, "12:00", false)
	_, _ = b.Pet.clock(0, "12:00", false)
	hatched(t, a, "fox", "Pip")
	hatched(t, b, "owl", "Momo")
	if err := a.Pet.visitGo(a.Peers.List()[0].ID); err != nil {
		t.Fatalf("the visit: %v", err)
	}
	if s := b.Pet.load(); s.Guest == nil {
		t.Fatal("no guest over there")
	}
	petDo(t, a, petAsk{What: "goodbye", Sure: true, Keep: true})
	for i := 0; i < 100 && b.Pet.load().Guest != nil; i++ { // (the other Kindle is told in the background)
		time.Sleep(20 * time.Millisecond)
	}
	if s := b.Pet.load(); s.Guest != nil {
		t.Fatal("the guest is still there after its goodbye")
	}
	petDo(t, a, petAsk{What: "callback"})
	s := a.Pet.load()
	if s == nil || s.Visit != nil || s.Guest != nil {
		t.Fatalf("called back from a visit: %s", asJSON(s))
	}
	// (called back from Settings: it says so when its room is looked into, however much later)
	if f, _, _ := a.Pet.face(s, a.Pet.now()); f.Visiting != nil || !s.newsWaits() {
		t.Fatalf("its face: visiting %v, %q; its news waits: %v", f.Visiting, f.Line, s.newsWaits())
	}
	petAdd(a, 10*time.Minute)
	if v := petSee(a); v.Pet.Visiting != nil || v.Pet.Line != "I am back! The garden was nice, but this is home." {
		t.Fatalf("its room, ten minutes later: visiting %v, %q", v.Pet.Visiting, v.Pet.Line)
	}
}

// A backup takes along its diary, what it knows, its postcards and the one
// who is in a friend's garden, and a restore brings them back as they were.
func TestPetBackupTakesItsBookAndTheOneAway(t *testing.T) {
	k := newTestKernel(t)
	k.Pet.plain = true
	_, _ = k.Pet.clock(0, "12:00", false)
	hatched(t, k, "rabbit", "Old")
	petDo(t, k, petAsk{What: "goodbye", Sure: true, Keep: true})
	hatched(t, k, "hamster", "Nut")
	_ = k.KV.Put("pet", "diary", json.RawMessage(`{"pages":[{"day":"2026-01-02","text":"A day."}]}`))
	_ = k.KV.Put("pet", "cards", json.RawMessage(`[{"id":1,"day":"2026-01-02","with":"Momo","at":"Kitchen Kindle","mine":{"kind":"hamster","age":"young"},"look":{"kind":"owl","age":"grown"}}]`))
	if _, err := k.Pet.knowsDo(petKnowsIn{Tell: "I like tea more than coffee."}); err != nil {
		t.Fatal(err)
	}
	tight := func(raw json.RawMessage) string { // (a backup writes its values in lines: the same value all the same)
		var b bytes.Buffer
		if err := json.Compact(&b, raw); err != nil {
			return string(raw)
		}
		return b.String()
	}
	want := map[string]string{}
	for _, app := range []string{"pet", "petaway"} {
		keys, _ := k.KV.Keys(app)
		for _, key := range keys {
			raw, _ := k.KV.Get(app, key)
			want[app+"/"+key] = tight(raw)
		}
	}
	for _, key := range []string{"pet/state", "pet/diary", "pet/knows", "pet/cards", "petaway/list"} {
		if want[key] == "" {
			t.Fatalf("%s is not kept before the backup: %v", key, want)
		}
	}
	info, err := k.writeBackup("manual")
	if err != nil {
		t.Fatal(err)
	}
	petDo(t, k, petAsk{What: "goodbye", Sure: true})
	_ = k.KV.DropApp("petaway")
	petDo(t, k, petAsk{What: "choose", Kind: "owl", Name: "Other"})
	if err := k.restore(info.Name); err != nil {
		t.Fatal(err)
	}
	for key, raw := range want {
		app, name, _ := strings.Cut(key, "/")
		got, _ := k.KV.Get(app, name)
		if tight(got) != raw {
			t.Fatalf("%s restored as %.200s, was %.200s", key, got, raw)
		}
	}
	if a := awayOf(t, k, 0); len(a.List) != 1 || a.List[0].Name != "Old" || a.Here != "Nut" {
		t.Fatalf("after the restore: %+v", a)
	}
}
