package main

import (
	"encoding/json"
	"testing"
)

func TestHabitsTickThemselves(t *testing.T) {
	k := newTestKernel(t)
	h := k.Routes()
	now := k.now()
	day := func(n int) string { return now.AddDate(0, 0, -n).Format("2006-01-02") }
	habits := []map[string]any{
		{"id": "r", "name": "Read", "auto": "reading", "target": 7, "log": map[string]any{}},
		{"id": "j", "name": "Write", "auto": "journal", "target": 7, "log": map[string]any{}, "off": map[string]any{day(1): true}},
		{"id": "f", "name": "Focus", "auto": "focus", "target": 5},
		{"id": "c", "name": "Study", "auto": "cards", "target": 5, "log": map[string]any{day(3): true}},
		{"id": "m", "name": "Walk", "target": 3, "log": map[string]any{day(0): true}, "icon": "habit"},
	}
	put := func(app, key string, v any) {
		raw, _ := json.Marshal(v)
		if err := k.KV.Put(app, key, raw); err != nil {
			t.Fatal(err)
		}
	}
	put("habits", "items", habits)
	put("journal", "entries", map[string]any{
		day(0): map[string]any{"text": "fine", "mood": 4}, day(1): map[string]any{"text": "unticked by hand"},
		day(2): map[string]any{"text": "  ", "mood": 0}, day(20): map[string]any{"text": "too long ago"},
	})
	put("focus", "log", []map[string]any{{"date": day(0), "minutes": 25}, {"date": day(5), "minutes": 50}})
	put("cards", "state", map[string]hlCard{"d/1": {Last: day(0)}, "d/2": {Last: day(2)}})
	put("cards", "kidsState", map[string]hlCard{"d/1": {Last: day(4)}})

	if !k.HabitsAuto() {
		t.Fatal("nothing ticked")
	}
	var got []map[string]any
	_ = k.KV.GetInto("habits", "items", &got)
	ticks := func(i int) map[string]bool {
		out := map[string]bool{}
		lg, _ := got[i]["log"].(map[string]any)
		for d, v := range lg {
			if v == true {
				out[d] = true
			}
		}
		return out
	}
	// reading: the simulator's sample history, the days a book moved forward
	_, lg := simReading(now)
	want := 0
	for d, g := range lg.gains() {
		if g > 0 && d >= day(habitAutoDays-1) {
			want++
		}
	}
	if r := ticks(0); len(r) != want || want == 0 {
		t.Errorf("reading: %d days, want %d", len(r), want)
	}
	if j := ticks(1); len(j) != 1 || !j[day(0)] {
		t.Errorf("journal: %v (an empty entry, a day unticked by hand and one too long ago don't count)", j)
	}
	if f := ticks(2); len(f) != 2 || !f[day(0)] || !f[day(5)] {
		t.Errorf("focus: %v", f)
	}
	if c := ticks(3); len(c) != 3 || !c[day(0)] || !c[day(2)] || !c[day(3)] {
		t.Errorf("cards: %v (the kids' reviews don't count; a tick by hand stays)", c)
	}
	if m := ticks(4); len(m) != 1 || got[4]["icon"] != "habit" {
		t.Errorf("a habit by hand is left as it was: %v", got[4])
	}
	if k.HabitsAuto() {
		t.Error("a second run changed something")
	}

	// a journal entry written through the API ticks it at once
	put("journal", "entries", map[string]any{})
	c, _ := kidsCall(t, h, k.Token, "PUT", "/api/kv/journal/entries", `{"`+day(6)+`":{"text":"later","mood":3}}`)
	if c != 200 {
		t.Fatalf("PUT: %d", c)
	}
	_ = k.KV.GetInto("habits", "items", &got)
	if !ticks(1)[day(6)] {
		t.Errorf("the PUT didn't tick it: %v", ticks(1))
	}
	if c, out := kidsCall(t, h, k.Token, "POST", "/api/habits/auto", `{}`); c != 200 || out["changed"] != false {
		t.Errorf("route: %d %v", c, out)
	}
	if c, _ := kidsCall(t, h, k.Token, "GET", "/api/habits/auto", ""); c != 405 {
		t.Errorf("GET: %d", c)
	}
}
