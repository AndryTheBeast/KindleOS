package main

// Habits that tick themselves. A habit with "auto" set is ticked on the days
// its source shows you did it:
//
//   reading    a book moved forward (the Reading log, the stock reader and
//              KOReader alike)
//   journal    a journal entry was written (or a mood set)
//   focus      a focus session was finished
//   cards      Flashcards were reviewed
//
// The ticks are written into the habit's own log (kv habits/items), so
// everything that shows habits (Habits, Today, the Home widget, the lock
// screen, the week in review) counts them with no change. Ticks are only
// added, for the last 14 days; a day you untick by hand goes into the habit's
// "off" and is left alone after that.
//
// It runs when the habits or a source change (a kv write), after each
// Reading scan, after a Flashcards review, and on POST /api/habits/auto (the
// shell asks when Habits or Today opens).

import (
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"sync"
	"time"
)

const habitAutoDays = 14

var (
	habitSources = map[string]bool{"reading": true, "journal": true, "focus": true, "cards": true}
	habitAutoMu  sync.Mutex
)

// habitSourceKeys are the kv writes that can tick a habit.
var habitSourceKeys = map[string]bool{"habits/items": true, "journal/entries": true, "focus/log": true}

// habitDays: the days in the last habitAutoDays on which source had something.
func (k *Kernel) habitDays(source string, now time.Time) map[string]bool {
	out := map[string]bool{}
	from := now.AddDate(0, 0, -habitAutoDays+1).Format("2006-01-02")
	to := now.Format("2006-01-02")
	in := func(d string) bool { return d >= from && d <= to }
	switch source {
	case "reading":
		var g map[string]float64
		if k.Sim {
			_, lg := simReading(now)
			g = lg.gains()
		} else {
			g = k.Reading.log().gains()
		}
		for d, v := range g {
			if v > 0 && in(d) {
				out[d] = true
			}
		}
	case "journal":
		var e map[string]struct {
			Text string  `json:"text"`
			Mood float64 `json:"mood"`
		}
		_ = k.KV.GetInto("journal", "entries", &e)
		for d, x := range e {
			if in(d) && (strings.TrimSpace(x.Text) != "" || x.Mood > 0) {
				out[d] = true
			}
		}
	case "focus":
		var l []struct {
			Date    string  `json:"date"`
			Minutes float64 `json:"minutes"`
		}
		_ = k.KV.GetInto("focus", "log", &l)
		for _, x := range l {
			if in(x.Date) {
				out[x.Date] = true
			}
		}
	case "cards":
		// the owner's reviews (the Kids profile's don't tick the owner's habits)
		m := map[string]hlCard{}
		_ = k.KV.GetInto("cards", "state", &m)
		for _, c := range m {
			if c.Last != "" && in(c.Last) {
				out[c.Last] = true
			}
		}
	}
	return out
}

// HabitsAuto ticks the habits that tick themselves; it says whether any
// changed.
func (k *Kernel) HabitsAuto() bool {
	habitAutoMu.Lock()
	defer habitAutoMu.Unlock()
	var items []map[string]any
	was, err := k.KV.Get("habits", "items")
	if err != nil || json.Unmarshal(was, &items) != nil || len(items) == 0 {
		return false
	}
	now := k.now()
	cache := map[string]map[string]bool{}
	changed := false
	for _, it := range items {
		src, _ := it["auto"].(string)
		if !habitSources[src] {
			continue
		}
		days, ok := cache[src]
		if !ok {
			days = k.habitDays(src, now)
			cache[src] = days
		}
		lg, _ := it["log"].(map[string]any)
		if lg == nil {
			lg = map[string]any{}
		}
		off, _ := it["off"].(map[string]any)
		for d := range days {
			if on, _ := off[d].(bool); on {
				continue
			}
			if v, _ := lg[d].(bool); !v {
				lg[d] = true
				changed = true
			}
		}
		it["log"] = lg
	}
	if !changed {
		return false
	}
	raw, err := json.Marshal(items)
	if err != nil {
		return false
	}
	if _, err := k.KV.PutItems("habits", "items", was, raw); err != nil {
		return false
	}
	k.Events.Publish("kv", map[string]any{"app": "habits", "key": "items", "by": "kernel"})
	return true
}

func (k *Kernel) habitRoutes(mux *routeMux) {
	mux.HandleFunc("/api/habits/auto", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("POST only"))
			return
		}
		writeJSON(w, map[string]bool{"changed": k.HabitsAuto()})
	})
}
