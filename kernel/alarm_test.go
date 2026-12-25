package main

import (
	"testing"
	"time"
)

func TestNextRing(t *testing.T) {
	wed := time.Date(2026, 12, 16, 8, 0, 0, 0, time.Local) // a Wednesday
	cases := []struct {
		al   alarmDef
		want string
	}{
		{alarmDef{Time: "07:00", On: true}, "2026-12-17 07:00"},                             // once: tomorrow, 07:00 has passed
		{alarmDef{Time: "09:30", On: true}, "2026-12-16 09:30"},                             // once: later today
		{alarmDef{Time: "07:00", On: true, Days: []int{1, 2, 3, 4, 5}}, "2026-12-17 07:00"}, // weekdays
		{alarmDef{Time: "07:00", On: true, Days: []int{0, 6}}, "2026-12-19 07:00"},          // weekends: Saturday
		{alarmDef{Time: "07:00", On: true, Days: []int{3}}, "2026-12-23 07:00"},             // Wednesdays: next week
		{alarmDef{Time: "07:00", On: false}, ""},
		{alarmDef{Time: "7am", On: true}, ""},
	}
	for _, c := range cases {
		got := nextRing(c.al, wed)
		s := ""
		if !got.IsZero() {
			s = got.Format("2006-01-02 15:04")
		}
		if s != c.want {
			t.Errorf("%+v: %q, want %q", c.al, s, c.want)
		}
	}
}

func alarmKernel(t *testing.T, at time.Time) (*Kernel, *time.Time) {
	t.Helper()
	k := newTestKernel(t)
	now := at
	k.Alarms.now = func() time.Time { return now }
	return k, &now
}

func TestAlarmSunrise(t *testing.T) {
	k, now := alarmKernel(t, time.Date(2026, 12, 16, 6, 30, 0, 0, time.Local))
	_ = k.Dev.SetFrontlight(3)
	putKV(t, k, "clock", "alarms", []alarmDef{{ID: "a1", Time: "07:00", On: true, Sunrise: 20, Level: 20, Days: []int{1, 2, 3, 4, 5}}})

	// before the sunrise: nothing, the wake-up is at 06:40
	if d := k.Alarms.step(); d != time.Minute {
		t.Fatalf("wait before the sunrise: %v", d)
	}
	if w := k.Alarms.NextWake(); !w.Equal(time.Date(2026, 12, 16, 6, 40, 0, 0, time.Local)) {
		t.Fatalf("NextWake = %v", w)
	}
	// 06:40: the light starts low
	*now = time.Date(2026, 12, 16, 6, 40, 0, 0, time.Local)
	k.Alarms.step()
	if k.Alarms.active == nil || k.Alarms.active.State != "sunrise" || k.Dev.Status().Frontlight != 1 {
		t.Fatalf("sunrise start: %+v light %d", k.Alarms.active, k.Dev.Status().Frontlight)
	}
	// half way: a quarter of the level (dawn is slow)
	*now = time.Date(2026, 12, 16, 6, 50, 0, 0, time.Local)
	if d := k.Alarms.step(); d != alarmStep {
		t.Fatalf("step during the sunrise: %v", d)
	}
	if l := k.Dev.Status().Frontlight; l != 5 {
		t.Fatalf("half way: light %d, want 5", l)
	}
	// 07:00: it rings at the full level
	*now = time.Date(2026, 12, 16, 7, 0, 0, 0, time.Local)
	k.Alarms.step()
	if k.Alarms.active == nil || k.Alarms.active.State != "ring" || k.Dev.Status().Frontlight != 20 {
		t.Fatalf("ring: %+v light %d", k.Alarms.active, k.Dev.Status().Frontlight)
	}
	// nobody there: after 30 minutes it stops and the light is as it was
	*now = time.Date(2026, 12, 16, 7, 30, 0, 0, time.Local)
	k.Alarms.step()
	if k.Alarms.active != nil || k.Dev.Status().Frontlight != 3 {
		t.Fatalf("after 30 min: %+v light %d", k.Alarms.active, k.Dev.Status().Frontlight)
	}
	// the next one is tomorrow's, not this one again
	if n := k.Alarms.upcoming(*now); n == nil || n.at.Day() != 17 {
		t.Fatalf("next: %+v", n)
	}
}

func TestAlarmSnoozeStopOnce(t *testing.T) {
	k, now := alarmKernel(t, time.Date(2026, 12, 16, 7, 0, 0, 0, time.Local))
	h := k.Routes()
	putKV(t, k, "clock", "alarms", []alarmDef{{ID: "o1", Time: "07:01", On: true, Sunrise: 0, Level: 12}})
	if c, _ := kidsCall(t, h, k.Token, "POST", "/api/alarm/snooze", `{}`); c != 409 {
		t.Fatalf("snooze with nothing ringing: %d", c)
	}
	*now = time.Date(2026, 12, 16, 7, 1, 0, 0, time.Local)
	k.Alarms.step()
	if k.Alarms.active == nil || k.Alarms.active.State != "ring" || k.Dev.Status().Frontlight != 12 {
		t.Fatalf("no sunrise: rings at once: %+v", k.Alarms.active)
	}
	// a once-only alarm turns itself off
	var l []alarmDef
	_ = k.KV.GetInto("clock", "alarms", &l)
	if len(l) != 1 || l[0].On {
		t.Fatalf("once: still on: %+v", l)
	}
	// snooze: 9 minutes, the light stays
	c, out := kidsCall(t, h, k.Token, "POST", "/api/alarm/snooze", `{}`)
	if c != 200 || k.Alarms.active != nil || k.Dev.Status().Frontlight != 12 {
		t.Fatalf("snooze: %d %v %+v", c, out, k.Alarms.active)
	}
	if int64(out["at"].(float64)) != time.Date(2026, 12, 16, 7, 10, 0, 0, time.Local).UnixMilli() {
		t.Fatalf("snooze until %v", out["at"])
	}
	*now = time.Date(2026, 12, 16, 7, 10, 0, 0, time.Local)
	k.Alarms.step()
	if k.Alarms.active == nil || !k.Alarms.active.Snooze || k.Alarms.active.State != "ring" {
		t.Fatalf("after the snooze: %+v", k.Alarms.active)
	}
	// stop: the light stays on to read by
	if c, _ := kidsCall(t, h, k.Token, "POST", "/api/alarm/stop", `{}`); c != 200 || k.Alarms.active != nil || k.Dev.Status().Frontlight != 12 {
		t.Fatalf("stop: %d %+v", c, k.Alarms.active)
	}
	if n := k.Alarms.upcoming(*now); n != nil {
		t.Fatalf("a once-only alarm, stopped, has nothing next: %+v", n)
	}
}

func TestAlarmTryAndLateStart(t *testing.T) {
	k, now := alarmKernel(t, time.Date(2026, 12, 16, 6, 0, 0, 0, time.Local))
	h := k.Routes()
	_ = k.Dev.SetFrontlight(4)
	if c, _ := kidsCall(t, h, k.Token, "POST", "/api/alarm/try", `{"level":16}`); c != 200 || k.Alarms.active == nil || !k.Alarms.active.Try {
		t.Fatalf("try: %d", c)
	}
	*now = now.Add(alarmTryFor)
	k.Alarms.step()
	if k.Alarms.active != nil || k.Dev.Status().Frontlight != 4 {
		t.Fatalf("after the try: %+v light %d", k.Alarms.active, k.Dev.Status().Frontlight)
	}
	// the Kindle woke late, in the middle of the sunrise: it starts where it would be
	putKV(t, k, "clock", "alarms", []alarmDef{{ID: "a2", Time: "06:30", On: true, Sunrise: 30, Level: 24, Days: []int{3}}})
	*now = time.Date(2026, 12, 16, 6, 15, 0, 0, time.Local)
	k.Alarms.step()
	if k.Alarms.active == nil || k.Dev.Status().Frontlight != 6 {
		t.Fatalf("late start: %+v light %d, want 6", k.Alarms.active, k.Dev.Status().Frontlight)
	}
	// the lock screen wakes the Kindle for the next step
	if w := k.Lock; w != nil {
		if s, ok := w.alarmWake(*now); !ok || s != 20 {
			t.Fatalf("alarm wake while running: %d %v", s, ok)
		}
	}
}

// The Kindle slept through the ring (woken late): it still rings, up to 30
// minutes late; an alarm only set now for a time long past doesn't.
func TestAlarmSleptThrough(t *testing.T) {
	k, now := alarmKernel(t, time.Date(2026, 12, 16, 6, 0, 0, 0, time.Local))
	putKV(t, k, "clock", "alarms", []alarmDef{{ID: "s1", Time: "07:00", On: true, Level: 10, Days: []int{3}}})
	k.Alarms.step()
	*now = time.Date(2026, 12, 16, 7, 12, 0, 0, time.Local)
	k.Alarms.step()
	if k.Alarms.active == nil || k.Alarms.active.State != "ring" {
		t.Fatalf("slept through: %+v", k.Alarms.active)
	}
	k2, now2 := alarmKernel(t, time.Date(2026, 12, 16, 9, 0, 0, 0, time.Local))
	k2.Alarms.step()
	putKV(t, k2, "clock", "alarms", []alarmDef{{ID: "s2", Time: "08:00", On: true, Level: 10, Days: []int{3}}})
	*now2 = now2.Add(2 * time.Second)
	k2.Alarms.step()
	if k2.Alarms.active != nil {
		t.Fatalf("an alarm set at 09:00 for 08:00 rang: %+v", k2.Alarms.active)
	}
}
