package main

import (
	"fmt"
	"math"
	"testing"
	"time"
)

// weekFrom is a forecast that came at t: 168 hours (the temperature is the
// number of the hour, every third one raining) and seven days (highs 30, 31…).
func weekFrom(t time.Time) *Forecast {
	_, off := t.Zone()
	f := &Forecast{Place: "Quebec", Units: "metric", Temp: 99, Feels: 98, Text: "Clear", Icon: "sun", IsDay: true, Updated: t.Unix(), Offset: &off}
	h := time.Date(t.Year(), t.Month(), t.Day(), t.Hour(), 0, 0, 0, t.Location())
	for i := 0; i < 168; i++ {
		code := 0
		if i%3 == 0 {
			code = 61
		}
		f.Hourly = append(f.Hourly, Hour{Time: h.Add(time.Duration(i) * time.Hour).Format("2006-01-02T15:04"), Temp: float64(i), Code: code})
	}
	for i := 0; i < 7; i++ {
		d := t.AddDate(0, 0, i).Format("2006-01-02")
		f.Daily = append(f.Daily, Day{Date: d, Max: float64(30 + i), Sunrise: d + "T07:00", Sunset: d + "T17:30"})
	}
	return f
}

// A forecast says what it says about this hour, not about the one it came in.
func TestForecastAtThisHour(t *testing.T) {
	zone := time.FixedZone("", 2*3600)
	came := time.Date(2026, 12, 24, 23, 10, 0, 0, zone)
	f := weekFrom(came)
	for _, c := range []struct {
		after     time.Duration
		temp, max float64
		icon      string
		day       bool
		hours     int
	}{
		{0, 99, 30, "sun", true, 168},                          // just come: what was measured
		{49 * time.Minute, 99, 30, "sun", true, 168},           // 23:59
		{51 * time.Minute, 99, 31, "sun", true, 167},           // 0:01, still fresh: but the day is the next one
		{2 * time.Hour, 2, 31, "sun", false, 166},              // 1:10
		{9 * time.Hour, 9, 31, "rain", true, 159},              // 8:10 the next morning
		{3*24*time.Hour + time.Hour, 73, 34, "sun", false, 95}, // four midnights later
	} {
		// (the Kindle's own clock may stand in another zone: the place's counts)
		g := f.At(came.Add(c.after).UTC())
		if g == nil {
			t.Fatalf("after %v: nothing", c.after)
		}
		if g.Temp != c.temp || g.Daily[0].Max != c.max || g.Icon != c.icon || g.IsDay != c.day || len(g.Hourly) != c.hours {
			t.Errorf("after %v: %v°, high %v, %s, day %v, %d hours; want %+v", c.after, g.Temp, g.Daily[0].Max, g.Icon, g.IsDay, len(g.Hourly), c)
		}
	}
	if g := f.At(came.Add(8 * 24 * time.Hour)); g != nil {
		t.Errorf("eight days later it still says %v°", g.Temp)
	}
	if f.Temp != 99 || len(f.Hourly) != 168 || len(f.Daily) != 7 {
		t.Error("the kept forecast itself was changed")
	}
	// a clock set back a day (or a wrong one at the start): nothing is dropped, nothing breaks
	if g := f.At(came.Add(-24 * time.Hour)); g == nil || len(g.Daily) != 7 {
		t.Errorf("a day earlier: %+v", g)
	}
	// saved by an older KindleOS: a day of hours, no zone
	f.Offset, f.Hourly = nil, f.Hourly[:24]
	if g := f.At(came.Add(20 * time.Hour)); g == nil || g.Temp != 20 {
		t.Errorf("an old one, 20 hours later: %+v", g)
	}
	if g := f.At(came.Add(25 * time.Hour)); g != nil {
		t.Errorf("an old one, 25 hours later, knows nothing about now: %v°", g.Temp)
	}
	if g := (&Forecast{Temp: 5}).At(came); g == nil || g.Temp != 5 {
		t.Error("one without hours and days")
	}
}

// Without Wi-Fi the lock screen has the forecast for as long as it holds.
func TestCachedForecastAfterANight(t *testing.T) {
	k := newTestKernel(t)
	key := fmt.Sprintf("%.3f,%.3f,%s", k.Settings.Float("location.lat"), k.Settings.Float("location.lon"), k.Settings.String("units"))
	put := func(ago time.Duration) {
		at := time.Now().Add(-ago)
		k.Weather.mu.Lock()
		k.Weather.cache[key] = cachedWeather{at: at.Round(0), data: weekFrom(at)}
		k.Weather.mu.Unlock()
	}
	put(10 * time.Hour)
	if f := k.Weather.Cached(); f == nil || f.Temp != 10 || f.Feels != 98 {
		t.Errorf("ten hours old: %+v", f)
	}
	put(9 * 24 * time.Hour)
	if f := k.Weather.Cached(); f != nil {
		t.Errorf("nine days old: %v°", f.Temp)
	}
}

// Started again without Wi-Fi: the lock screen takes what the pages kept, only
// your own city's, in the units you read.
func TestForecastKeptOverARestart(t *testing.T) {
	k := newTestKernel(t)
	if err := k.Settings.Merge(map[string]any{"location": map[string]any{"name": "Milan", "lat": 45.46, "lon": 9.19}, "units": "metric"}); err != nil {
		t.Fatal(err)
	}
	if f := k.Weather.Cached(); f != nil {
		t.Fatalf("a forecast from nowhere: %+v", f)
	}
	week := weekFrom(time.Now().Add(-10 * time.Hour))
	week.Place, week.Units, week.Wind = "Porto", "metric", 16.09344
	putKV(t, k, "weather", "last", week)
	if f := k.Weather.Cached(); f != nil {
		t.Errorf("another city's: %+v", f)
	}
	week.Place = "Milan"
	putKV(t, k, "weather", "last", week)
	if f := k.Weather.Cached(); f == nil || f.Temp != 10 || len(f.Daily) == 0 {
		t.Fatalf("ten hours old: %+v", f)
	}
	if err := k.Settings.Merge(map[string]any{"units": "imperial"}); err != nil {
		t.Fatal(err)
	}
	if f := k.Weather.Cached(); f == nil || f.Temp != 50 || math.Abs(f.Wind-10) > 0.001 || f.Units != "imperial" {
		t.Errorf("in Fahrenheit and miles: %+v", f)
	}
	putKV(t, k, "weather", "last", "not a forecast")
	k.Weather.cache = map[string]cachedWeather{}
	if f := k.Weather.Cached(); f != nil {
		t.Errorf("from rubbish: %+v", f)
	}
	// and it is asked for again as soon as there is Wi-Fi: what was kept is old
	putKV(t, k, "weather", "last", week)
	if k.Weather.Cached() == nil {
		t.Fatal("not taken")
	}
	for _, c := range k.Weather.cache {
		if ageOf(c.at) < 9*time.Hour {
			t.Errorf("kept as if it had just come: %v", ageOf(c.at))
		}
	}
}

// What is kept while the Kindle sleeps goes by the clock on the wall. Go's own
// difference of two times stands still in sleep: a time taken with wall() has
// none of it, and ageOf counts without it.
func TestWallCountsSleep(t *testing.T) {
	if w := wall(); w != w.Round(0) {
		t.Error("wall() carries the clock that stands still")
	}
	if w := time.Now(); w == w.Round(0) {
		t.Skip("no such clock here")
	}
	// a time whose two clocks disagree can't be made here; that both sides of
	// ageOf are stripped shows on one taken now
	now := time.Now()
	if d := ageOf(now.Add(-8 * time.Hour)); d < 8*time.Hour || d > 8*time.Hour+time.Minute {
		t.Errorf("eight hours ago is %v", d)
	}
}

// A kept wake-up that has passed is gone, also when the Kindle slept through it.
func TestKeptWakePasses(t *testing.T) {
	d := &KindleDevice{}
	d.pending = wall().Add(-time.Second)
	if p := d.PendingWake(); !p.IsZero() {
		t.Errorf("a wake-up of a second ago still lies ahead: %v", p)
	}
	d.pending = wall().Add(time.Minute)
	if p := d.PendingWake(); p.IsZero() || p != p.Round(0) {
		t.Errorf("in a minute: %v", p)
	}
	if s := secondsUntil(d.pending); s < 59 || s > 60 {
		t.Errorf("seconds until it: %d", s)
	}
}

// The hours to come are the place's: at 10:28 here it is 12:28 in Athens, and
// the next one there is 13:00.
func TestForecastNextHours(t *testing.T) {
	athens, here := time.FixedZone("", 2*3600), time.FixedZone("", 0)
	now := time.Date(2026, 12, 24, 10, 28, 0, 0, here)
	f := weekFrom(now.Add(-3 * time.Hour).In(athens)).At(now)
	h := f.next(now, 4)
	if len(h) != 4 || h[0].Time != "2026-12-24T13:00" || h[3].Time != "2026-12-24T16:00" {
		t.Errorf("Athens: %+v", h)
	}
	f.Offset = nil // an older forecast: by the Kindle's clock
	if h := f.next(now.In(athens), 4); len(h) != 4 || h[0].Time != "2026-12-24T13:00" {
		t.Errorf("without a zone: %+v", h)
	}
	if h := (&Forecast{}).next(now, 4); len(h) != 0 {
		t.Errorf("no hours: %+v", h)
	}
}

// Since 25 Dec 2026 a forecast knows how it feels, the wind and the humidity of
// every hour: hours later they are this hour's, one without them keeps the old
// ones, and a unit chosen without Wi-Fi changes all of them (nil stays nil).
func TestForecastFiguresOfTheHour(t *testing.T) {
	v := func(x float64) *float64 { return &x }
	came := time.Now().Add(-5 * time.Hour)
	f := weekFrom(came)
	f.Wind, f.Humid = 97, 96
	if g := f.At(time.Now()); g == nil || g.Wind != 97 || g.Humid != 96 || g.Feels != 98 {
		t.Fatalf("an older KindleOS's forecast: %+v", g)
	}
	for i := range f.Hourly {
		x := float64(i)
		f.Hourly[i].Feels, f.Hourly[i].Wind, f.Hourly[i].Humid = v(x-10), v(x*1.609344), v(x+40)
	}
	f.Hourly[5].Gust, f.Hourly[5].Wet, f.Hourly[5].From = v(16.09344), v(25.4), v(225)
	g := f.At(time.Now())
	if g == nil || g.Feels != -5 || math.Abs(g.Wind-5*1.609344) > 1e-9 || g.Humid != 45 {
		t.Fatalf("five hours later: %+v", g)
	}

	k := newTestKernel(t)
	if err := k.Settings.Merge(map[string]any{"location": map[string]any{"name": "Quebec", "lat": 46.8, "lon": -71.2}}); err != nil {
		t.Fatal(err)
	}
	putKV(t, k, "weather", "last", f)
	near := func(what string, got *float64, want float64) {
		t.Helper()
		if got == nil || math.Abs(*got-want) > 1e-6 {
			t.Errorf("%s: %v, not %v", what, got, want)
		}
	}
	s := k.Weather.saved("imperial")
	if s == nil {
		t.Fatal("nothing kept")
	}
	h := s.Hourly[5]
	near("feels, °F", h.Feels, 23)
	near("wind, mph", h.Wind, 5)
	near("gusts, mph", h.Gust, 10)
	near("rain, inches", h.Wet, 1)
	near("humidity", h.Humid, 45)
	near("from", h.From, 225)
	if o := s.Hourly[6]; o.Gust != nil || o.Wet != nil || o.From != nil {
		t.Errorf("an hour without them got some: %+v", o)
	}
	near("asked twice: feels", k.Weather.saved("imperial").Hourly[5].Feels, 23)
	near("in its own units", k.Weather.saved("metric").Hourly[5].Wet, 25.4)
}
