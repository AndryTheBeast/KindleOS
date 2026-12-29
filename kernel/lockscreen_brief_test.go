package main

import (
	"fmt"
	"image"
	"testing"
	"time"
)

func TestLockscreenMorningBrief(t *testing.T) {
	k := newTestKernel(t)
	l := k.Lock
	at := func(d, h, m int) time.Time { return time.Date(2026, 12, d, h, m, 0, 0, time.Local) } // the 16th is a Wednesday
	// off: nothing, even in the preview's "always"
	if _, _, ok := l.briefWindow(at(16, 8, 0)); ok || l.briefNow(at(16, 8, 0), false) != nil || l.briefNow(at(16, 8, 0), true) != nil {
		t.Fatal("off, but a brief")
	}
	k.Settings.Merge(map[string]any{"lockscreen": map[string]any{"brief": true}})
	// no alarm: 07:00 until noon
	if from, to, ok := l.briefWindow(at(16, 8, 0)); !ok || !from.Equal(at(16, 7, 0)) || !to.Equal(at(16, 12, 0)) {
		t.Fatalf("window %v %v %v", from, to, ok)
	}
	for _, c := range []struct {
		h, m int
		on   bool
	}{{6, 59, false}, {7, 0, true}, {11, 59, true}, {12, 0, false}, {18, 0, false}} {
		if got := l.briefNow(at(16, c.h, c.m), false) != nil; got != c.on {
			t.Errorf("%02d:%02d: brief %v", c.h, c.m, got)
		}
	}
	// the first alarm before noon starts it: weekdays at 06:30, not on Saturday;
	// one at 13:00 and one that's off don't count
	putKV(t, k, "clock", "alarms", []map[string]any{
		{"id": "a", "time": "06:30", "on": true, "days": []int{1, 2, 3, 4, 5}},
		{"id": "b", "time": "13:00", "on": true},
		{"id": "c", "time": "05:00", "on": false},
	})
	if from, _, _ := l.briefWindow(at(16, 8, 0)); !from.Equal(at(16, 6, 30)) {
		t.Fatalf("Wednesday: from %v, want 06:30", from)
	}
	if from, _, _ := l.briefWindow(at(19, 8, 0)); !from.Equal(at(19, 7, 0)) {
		t.Fatalf("Saturday: from %v, want the set time", from)
	}
	k.Settings.Merge(map[string]any{"lockscreen": map[string]any{"briefFrom": "09:15"}})
	if from, _, _ := l.briefWindow(at(19, 8, 0)); !from.Equal(at(19, 9, 15)) {
		t.Fatalf("Saturday at 09:15: from %v", from)
	}
	k.Settings.Merge(map[string]any{"lockscreen": map[string]any{"briefFrom": "12:30"}})
	if _, _, ok := l.briefWindow(at(19, 8, 0)); ok {
		t.Fatal("a set time after noon: no brief")
	}
	// wakes: where it starts, at noon, then tomorrow's start
	k.Settings.Merge(map[string]any{"lockscreen": map[string]any{"briefFrom": "07:00"}})
	for _, c := range []struct{ now, want time.Time }{
		{at(16, 5, 0), at(16, 6, 30)}, {at(16, 8, 0), at(16, 12, 0)}, {at(16, 13, 0), at(17, 6, 30)}, {at(18, 13, 0), at(19, 7, 0)},
	} {
		if got := l.briefWake(c.now); !got.Equal(c.want) {
			t.Errorf("wake after %v: %v, want %v", c.now, got, c.want)
		}
	}
	// what it says: the first event still to come, the tasks due
	putKV(t, k, "calendar", "events", []map[string]any{
		{"title": "Run", "date": "2026-12-16", "time": "07:30", "end": "08:00"},
		{"title": "Dentist", "date": "2026-12-16", "time": "09:30"},
		{"title": "Holiday", "date": "2026-12-16", "allDay": true},
	})
	putKV(t, k, "todo", "items", []map[string]any{
		{"id": "1", "text": "Overdue", "due": "2026-12-14"}, {"id": "2", "text": "Today", "due": "2026-12-16"},
		{"id": "3", "text": "Tomorrow", "due": "2026-12-17"}, {"id": "4", "text": "Done", "due": "2026-12-16", "done": true},
		{"id": "5", "text": "Undated"},
	})
	b := l.briefNow(at(16, 7, 45), false)
	if b == nil || b.EvTitle != "Run" || b.EvTime != "07:30" || b.Due != 2 || !b.Tasks {
		t.Fatalf("07:45: %+v", b)
	}
	b = l.briefNow(at(16, 8, 30), false)
	if b == nil || b.EvTitle != "Dentist" || b.EvTime != "09:30" {
		t.Fatalf("08:30: %+v", b)
	}
	if got := fmt.Sprint(b.parts()); got != "[[09:30 bold] [ Dentist regular] [ ·  regular] [2 bold] [ due regular]]" {
		t.Fatalf("parts %s", got)
	}
	// after the last timed event: the all-day one; 12-hour clock
	k.Settings.Merge(map[string]any{"clock24h": false})
	if b = l.briefNow(at(16, 11, 0), false); b.EvTitle != "Holiday" || b.EvTime != "All day" {
		t.Fatalf("11:00: %+v", b)
	}
	if b = l.briefNow(at(16, 8, 30), false); b.EvTime != "9:30 AM" {
		t.Fatalf("12-hour: %q", b.EvTime)
	}
	// locked apps say nothing; nothing due says so
	putKV(t, k, "todo", "items", []any{})
	if got := fmt.Sprint(l.briefNow(at(16, 8, 30), false).parts()); got != "[[9:30 AM bold] [ Dentist regular] [ ·  regular] [Nothing due regular]]" {
		t.Fatalf("nothing due: %s", got)
	}
	if err := k.setAppLockPin("2580"); err != nil {
		t.Fatal(err)
	}
	if err := k.setAppLock([]string{"todo", "calendar"}); err != nil || !k.lockedApp("todo") {
		t.Fatalf("app lock: %v", err)
	}
	if b = l.briefNow(at(16, 8, 30), false); b.Tasks || b.EvTitle != "" {
		t.Fatalf("locked: %+v", b)
	}
	_ = k.setAppLock(nil)
	// drawn in every style, in the bottom card's place: the picture changes
	// there, and an alert still comes first
	k.Settings.Merge(map[string]any{"lockscreen": map[string]any{"brief": false}})
	diff := func(a, b *image.Gray, y0, y1 int) int {
		n := 0
		for y := y0; y < y1; y++ {
			for x := 0; x < a.Rect.Dx(); x++ {
				if a.GrayAt(x, y).Y != b.GrayAt(x, y).Y {
					n++
				}
			}
		}
		return n
	}
	for _, style := range []string{"tab", "classic", "minimal", "big", "ink", "word"} {
		var with, without *image.Gray
		for at := ""; at != k.now().Format("15:04"); { // both in one minute: the clock is above the card
			at = k.now().Format("15:04")
			k.Settings.Merge(map[string]any{"lockscreen": map[string]any{"style": style, "brief": true}})
			with = l.render(1072, 1448, true).(*image.Gray)
			k.Settings.Merge(map[string]any{"lockscreen": map[string]any{"brief": false}})
			without = l.render(1072, 1448, false).(*image.Gray)
		}
		if n := diff(with, without, 1448-330, 1448-80); n < 500 {
			t.Errorf("%s: the brief changed %d pixels at the bottom", style, n)
		}
		// (the word style centres its word in the room left, as for an alert)
		if n := diff(with, without, 0, 1448-420); n != 0 && style != "word" {
			t.Errorf("%s: the brief changed %d pixels above the card", style, n)
		}
	}
}
