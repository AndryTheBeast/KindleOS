package main

import (
	"testing"
	"time"
)

func TestSunTimes(t *testing.T) {
	west := time.FixedZone("WEST", 3600)
	rise, set, ok := sunTimes(time.Date(2026, 6, 21, 12, 0, 0, 0, west), 38.72, -9.14) // Lisbon
	if !ok {
		t.Fatal("Lisbon has a sunrise")
	}
	near := func(got time.Time, h, m int) bool {
		want := time.Date(2026, 6, 21, h, m, 0, 0, west)
		d := got.Sub(want)
		return d > -4*time.Minute && d < 4*time.Minute
	}
	if !near(rise, 6, 12) || !near(set, 21, 5) {
		t.Fatalf("Lisbon, midsummer: %v – %v, want about 06:12 – 21:05", rise.Format("15:04"), set.Format("15:04"))
	}
	if _, _, ok := sunTimes(time.Date(2026, 6, 21, 12, 0, 0, 0, time.UTC), 69.65, 18.96); ok {
		t.Fatal("Tromsø at midsummer: the sun doesn't set")
	}
}

func TestInSpan(t *testing.T) {
	for _, c := range []struct {
		m, from, to int
		want        bool
	}{{22 * 60, 21 * 60, 7 * 60, true}, {3 * 60, 21 * 60, 7 * 60, true}, {7 * 60, 21 * 60, 7 * 60, false},
		{12 * 60, 21 * 60, 7 * 60, false}, {10 * 60, 9 * 60, 17 * 60, true}, {5, 5, 5, false}} {
		if inSpan(c.m, c.from, c.to) != c.want {
			t.Errorf("inSpan(%d, %d, %d) != %v", c.m, c.from, c.to, c.want)
		}
	}
}

func nightKernel(t *testing.T, at time.Time, cfg map[string]any) (*Kernel, *time.Time) {
	t.Helper()
	k := newTestKernel(t)
	now := at
	k.Night.now = func() time.Time { return now }
	_ = k.Settings.Merge(map[string]any{"nightLight": cfg, "theme": "paper"})
	return k, &now
}

func TestNightLightPhases(t *testing.T) {
	d := func(h, m int) time.Time { return time.Date(2026, 12, 16, h, m, 0, 0, time.Local) }
	k, now := nightKernel(t, d(20, 0), map[string]any{"mode": "custom", "from": "21:00", "to": "07:00", "windDown": true, "bedtime": "23:00"})
	for _, c := range []struct {
		at   time.Time
		want string
	}{{d(20, 0), "day"}, {d(21, 0), "night"}, {d(22, 29), "night"}, {d(22, 30), "wind"}, {d(23, 59), "wind"},
		{d(3, 0), "wind"}, {d(6, 59), "wind"}, {d(7, 0), "day"}} {
		*now = c.at
		if p := k.Night.phase(c.at); p != c.want {
			t.Errorf("%s: %s, want %s", c.at.Format("15:04"), p, c.want)
		}
	}
	// no schedule, no wind-down: always day; "sun" without a location: day
	_ = k.Settings.Merge(map[string]any{"nightLight": map[string]any{"mode": "sun", "windDown": false}})
	if p := k.Night.phase(d(23, 0)); p != "day" {
		t.Fatalf("sun without a location: %s", p)
	}
}

func TestNightLightRampAndMorning(t *testing.T) {
	d := func(h, m int) time.Time { return time.Date(2026, 12, 16, h, m, 0, 0, time.Local) }
	k, now := nightKernel(t, d(20, 59), map[string]any{"mode": "custom", "from": "21:00", "to": "07:00", "level": 6, "warmth": 18, "ink": true})
	_ = k.Dev.SetFrontlight(12)
	k.Night.step()
	if sv := k.Night.saved(); sv.Phase != "day" {
		t.Fatalf("before 21:00: %+v", sv)
	}
	*now = d(21, 0)
	if w := k.Night.step(); w != rampStep {
		t.Fatalf("the ramp steps every %v, got %v", rampStep, w)
	}
	if k.Settings.String("theme") != "ink" {
		t.Fatal("Ink at night")
	}
	*now = d(21, 5)
	k.Night.step()
	if l := k.Dev.Status().Frontlight; l != 9 {
		t.Fatalf("half way: light %d, want 9", l)
	}
	*now = d(21, 10)
	k.Night.step()
	if l := k.Dev.Status().Frontlight; l != 6 {
		t.Fatalf("after 10 min: light %d, want 6", l)
	}
	// changed by hand later in the night: left alone
	_ = k.Dev.SetFrontlight(8)
	*now = d(23, 0)
	k.Night.step()
	if l := k.Dev.Status().Frontlight; l != 8 {
		t.Fatalf("a change by hand was undone: %d", l)
	}
	// while an alarm runs, nothing changes
	k.Alarms.active = &alarmRun{ID: "x"}
	*now = d(7, 0)
	k.Night.step()
	if k.Night.saved().Phase != "night" {
		t.Fatal("the night light moved during an alarm")
	}
	k.Alarms.active = nil
	// the morning: as it was
	k.Night.step()
	if l := k.Dev.Status().Frontlight; l != 12 || k.Settings.String("theme") != "paper" || k.Night.saved().Phase != "day" {
		t.Fatalf("morning: light %d theme %s phase %s", l, k.Settings.String("theme"), k.Night.saved().Phase)
	}
}

func TestNightLightNeverBrighter(t *testing.T) {
	k, now := nightKernel(t, time.Date(2026, 12, 16, 20, 59, 0, 0, time.Local), map[string]any{"mode": "custom", "from": "21:00", "to": "07:00", "level": 10})
	_ = k.Dev.SetFrontlight(3)
	k.Night.step()
	*now = time.Date(2026, 12, 16, 21, 20, 0, 0, time.Local)
	k.Night.step()
	if l := k.Dev.Status().Frontlight; l != 3 {
		t.Fatalf("the night light raised the light to %d", l)
	}
}

func TestWindNotice(t *testing.T) {
	k, _ := nightKernel(t, time.Now(), map[string]any{"windDown": true, "bedtime": "23:00"})
	d := func(day, h, m int) time.Time { return time.Date(2026, 12, day, h, m, 0, 0, time.Local) }
	if w := k.Night.windNotice(d(16, 22, 29)); w != nil {
		t.Fatalf("22:29: %+v", w)
	}
	w := k.Night.windNotice(d(16, 22, 45))
	if w == nil || w.ID != "wind:2026-12-16" || w.Title != "Time to wind down" || w.Body != "Bedtime at 23:00: the light is dimming" {
		t.Fatalf("22:45: %+v", w)
	}
	if w := k.Night.windNotice(d(16, 23, 59)); w == nil {
		t.Fatal("23:59: still there")
	}
	if w := k.Night.windNotice(d(17, 0, 30)); w != nil {
		t.Fatalf("00:30: gone, got %+v", w)
	}
	_ = k.Settings.Merge(map[string]any{"nightLight": map[string]any{"bedtime": "00:30"}})
	if w := k.Night.windNotice(d(17, 0, 10)); w == nil || w.ID != "wind:2026-12-17" {
		t.Fatalf("bedtime after midnight: %+v", w)
	}
	if w := k.Night.windNotice(d(16, 23, 59)); w != nil {
		t.Fatalf("bedtime 00:30: it starts at 00:00, got %+v at 23:59", w)
	}
	// a Kindle without a light has nothing to dim
	k.Dev.(*SimDevice).Play("basic-8")
	if w := k.Night.windNotice(d(17, 0, 10)); w == nil || w.Body != "Bedtime at 00:30" {
		t.Fatalf("no light: %+v", w)
	}
}

// TestNightLightInkSwitchAtNight: "Ink theme at night" turned on when it's
// already night takes effect then (once: a theme changed by hand stays), and
// turned off puts the theme back.
func TestNightLightInkSwitchAtNight(t *testing.T) {
	d := func(h, m int) time.Time { return time.Date(2026, 12, 16, h, m, 0, 0, time.Local) }
	k, now := nightKernel(t, d(22, 0), map[string]any{"mode": "custom", "from": "21:00", "to": "07:00", "ink": false})
	k.Night.step()
	if sv := k.Night.saved(); sv.Phase != "night" || k.Settings.String("theme") != "paper" {
		t.Fatalf("night without Ink: %+v %s", sv, k.Settings.String("theme"))
	}
	_ = k.Settings.Merge(map[string]any{"nightLight": map[string]any{"ink": true}})
	*now = d(22, 1)
	k.Night.step()
	if k.Settings.String("theme") != "ink" {
		t.Fatalf("switched on at night: %s", k.Settings.String("theme"))
	}
	// by hand back to Paper: it stays
	_ = k.Settings.Merge(map[string]any{"theme": "paper"})
	*now = d(22, 2)
	k.Night.step()
	if k.Settings.String("theme") != "paper" {
		t.Fatalf("a theme changed by hand: %s", k.Settings.String("theme"))
	}
	// Ink again by hand, then the switch off: the theme from before
	_ = k.Settings.Merge(map[string]any{"theme": "ink"})
	_ = k.Settings.Merge(map[string]any{"nightLight": map[string]any{"ink": false}})
	*now = d(22, 3)
	k.Night.step()
	if k.Settings.String("theme") != "paper" {
		t.Fatalf("switched off at night: %s", k.Settings.String("theme"))
	}
}
