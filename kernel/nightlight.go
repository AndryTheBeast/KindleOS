package main

// Night light and wind-down.
//
// The "nightLight" setting:
//
//	{mode: "off"|"sun"|"custom", from "21:00", to "07:00", warmth 0–24, level,
//	 ink, windDown, bedtime "23:00", windLevel}
//
// Three phases a day: "day"; "night" (sunset to sunrise at the saved location,
// or from–to), when the warmth rises to `warmth` and the light comes down to
// `level` (never up) over 10 minutes; and, with wind-down on, "wind" (from 30
// minutes before bedtime to the morning), when the light comes down to
// `windLevel` and the warmth to the warmest over those 30 minutes, and
// Notifications say it's time to wind down. With `ink` the theme turns to Ink
// at night. In the morning the light, warmth and theme are as they were
// (kept in kv system/nightlight, so a restart in the night doesn't lose them).
// Nothing changes while an alarm runs (its sunrise owns the light).

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"net/http"
	"time"
)

const (
	nightRamp = 10 * time.Minute
	windRamp  = 30 * time.Minute
	rampStep  = 30 * time.Second
)

type nightSaved struct {
	Phase  string `json:"phase"`
	Light  int    `json:"light"`
	Warmth int    `json:"warmth"`
	Theme  string `json:"theme"`  // the theme before Ink ("" when it wasn't changed)
	Since  int64  `json:"since"`  // when the phase began (ms)
	From   int    `json:"from"`   // the light when it began (the ramp's start)
	FromW  int    `json:"fromW"`  // the warmth when it began
	Target int    `json:"target"` // the light it ramps to
	TargW  int    `json:"targW"`  // the warmth it ramps to
	Ink    bool   `json:"ink"`    // the "Ink theme at night" switch as last acted on
}

type NightLight struct {
	k    *Kernel
	poke chan struct{}
	now  func() time.Time
}

func NewNightLight(k *Kernel) *NightLight { return &NightLight{k: k, poke: make(chan struct{}, 1)} }

func (n *NightLight) clock() time.Time {
	t := wall()
	if n.now != nil {
		t = n.now()
	}
	if loc := n.k.Location(); loc != nil {
		t = t.In(loc)
	}
	return t
}

func (n *NightLight) Poke() {
	select {
	case n.poke <- struct{}{}:
	default:
	}
}

func hmMinutes(s string, def int) int {
	t, err := time.Parse("15:04", s)
	if err != nil {
		return def
	}
	return t.Hour()*60 + t.Minute()
}

// inSpan: is minute-of-day m within [from, to), which may cross midnight?
func inSpan(m, from, to int) bool {
	if from == to {
		return false
	}
	if from < to {
		return m >= from && m < to
	}
	return m >= from || m < to
}

// nightSpan is the night as minutes of the day (from, to), and ok=false when
// there is no schedule (off, or "sun" without a location or with no sunset).
func (n *NightLight) nightSpan(now time.Time) (int, int, bool) {
	s := n.k.Settings
	switch s.String("nightLight.mode") {
	case "custom":
		return hmMinutes(s.String("nightLight.from"), 21*60), hmMinutes(s.String("nightLight.to"), 7*60), true
	case "sun":
		lat, lon := s.Float("location.lat"), s.Float("location.lon")
		if lat == 0 && lon == 0 {
			return 0, 0, false
		}
		rise, set, ok := sunTimes(now, lat, lon)
		if !ok {
			return 0, 0, false
		}
		return set.Hour()*60 + set.Minute(), rise.Hour()*60 + rise.Minute(), true
	}
	return 0, 0, false
}

// morning: when the night (or the wind-down) ends, as a minute of the day.
func (n *NightLight) morning(now time.Time) int {
	if _, to, ok := n.nightSpan(now); ok {
		return to
	}
	return hmMinutes(n.k.Settings.String("nightLight.to"), 7*60)
}

// phase is what the time asks for now.
func (n *NightLight) phase(now time.Time) string {
	s := n.k.Settings
	m := now.Hour()*60 + now.Minute()
	if s.Bool("nightLight.windDown", false) {
		bed := hmMinutes(s.String("nightLight.bedtime"), 23*60)
		start := (bed - 30 + 24*60) % (24 * 60)
		if inSpan(m, start, n.morning(now)) {
			return "wind"
		}
	}
	if from, to, ok := n.nightSpan(now); ok && inSpan(m, from, to) {
		return "night"
	}
	return "day"
}

func (n *NightLight) saved() nightSaved {
	var v nightSaved
	_ = n.k.KV.GetInto("system", "nightlight", &v)
	if v.Phase == "" {
		v.Phase = "day"
	}
	return v
}

func (n *NightLight) save(v nightSaved) {
	if raw, err := json.Marshal(v); err == nil {
		_ = n.k.KV.Put("system", "nightlight", raw)
	}
}

// step brings the light to what the phase asks and says when to look again.
func (n *NightLight) step() time.Duration {
	k := n.k
	if k.Alarms != nil {
		k.Alarms.mu.Lock()
		busy := k.Alarms.active != nil
		k.Alarms.mu.Unlock()
		if busy {
			return time.Minute
		}
	}
	now := n.clock()
	want := n.phase(now)
	sv := n.saved()
	s := k.Settings
	st := k.Dev.Status()
	if want != sv.Phase {
		if sv.Phase == "day" {
			// leaving the day: keep it, to put back in the morning
			sv.Light, sv.Warmth, sv.Theme = st.Frontlight, st.Warmth, ""
		}
		if want == "day" {
			// the morning: as it was
			_ = k.Dev.SetFrontlight(sv.Light)
			if st.HasWarmth {
				_ = k.Dev.SetWarmth(sv.Warmth)
			}
			if sv.Theme != "" && s.String("theme") == "ink" {
				n.setTheme(sv.Theme)
			}
			n.save(nightSaved{Phase: "day", Since: now.UnixMilli()})
			k.Events.Publish("nightlight", map[string]any{"phase": "day"})
			return time.Minute
		}
		sv.Phase, sv.Since = want, now.UnixMilli()
		sv.From, sv.FromW = st.Frontlight, st.Warmth
		if want == "night" {
			sv.Target = minInt(st.Frontlight, clamp(int(s.Float("nightLight.level")), 0, 24))
			sv.TargW = clamp(int(s.Float("nightLight.warmth")), 0, 24)
		} else {
			wl := int(s.Float("nightLight.windLevel"))
			if wl <= 0 {
				wl = 2
			}
			sv.Target = minInt(st.Frontlight, clamp(wl, 0, 24))
			sv.TargW = 24
		}
		if s.Bool("nightLight.ink", false) && s.String("theme") != "ink" {
			if sv.Theme == "" {
				sv.Theme = s.String("theme")
				if sv.Theme == "" {
					sv.Theme = "paper"
				}
			}
			n.setTheme("ink")
		}
		sv.Ink = s.Bool("nightLight.ink", false)
		n.save(sv)
		k.Events.Publish("nightlight", map[string]any{"phase": want})
		k.Notify.Poke()
	} else if ink := s.Bool("nightLight.ink", false); want != "day" && ink != sv.Ink {
		// the switch moved during the night: act on it once (a theme
		// changed by hand afterwards stays)
		if ink && s.String("theme") != "ink" {
			sv.Theme = s.String("theme")
			if sv.Theme == "" {
				sv.Theme = "paper"
			}
			n.setTheme("ink")
		} else if !ink && sv.Theme != "" && s.String("theme") == "ink" {
			n.setTheme(sv.Theme)
			sv.Theme = ""
		}
		sv.Ink = ink
		n.save(sv)
	}
	// the ramp
	dur := nightRamp
	if sv.Phase == "wind" {
		dur = windRamp
	}
	frac := float64(now.UnixMilli()-sv.Since) / float64(dur.Milliseconds())
	if frac < 0 || frac > 1 {
		frac = 1
	}
	lv := int(math.Round(float64(sv.From) + float64(sv.Target-sv.From)*frac))
	wm := int(math.Round(float64(sv.FromW) + float64(sv.TargW-sv.FromW)*frac))
	// only while ramping, so a change made by hand afterwards stays
	if frac < 1 || now.UnixMilli()-sv.Since < (dur+rampStep*2).Milliseconds() {
		if st.FrontMax > 0 && st.Frontlight != lv {
			_ = k.Dev.SetFrontlight(lv)
		}
		if st.HasWarmth && st.Warmth != wm {
			_ = k.Dev.SetWarmth(wm)
		}
	}
	if frac < 1 {
		return rampStep
	}
	return time.Minute
}

func (n *NightLight) setTheme(theme string) {
	patch := map[string]any{"theme": theme}
	if err := n.k.Settings.Merge(patch); err == nil {
		n.k.Events.Publish("settings", patch)
	}
}

func minInt(a, b int) int {
	if a < b {
		return a
	}
	return b
}

func (n *NightLight) RunCtx(ctx context.Context) {
	for {
		wait := n.step()
		select {
		case <-ctx.Done():
			return
		case <-n.poke:
			time.Sleep(200 * time.Millisecond)
		case <-time.After(wait):
		}
	}
}

func (n *NightLight) Run() { n.RunCtx(context.Background()) }

// windNotice is Notifications' "Time to wind down" (nil outside it).
func (n *NightLight) windNotice(now time.Time) *notice {
	s := n.k.Settings
	if !s.Bool("nightLight.windDown", false) {
		return nil
	}
	bedS := s.String("nightLight.bedtime")
	bed := hmMinutes(bedS, 23*60)
	m := now.Hour()*60 + now.Minute()
	start := (bed - 30 + 24*60) % (24 * 60)
	end := (bed + 60) % (24 * 60)
	if !inSpan(m, start, end) {
		return nil
	}
	// the evening it began on (after midnight, yesterday's)
	day := now
	if m < start {
		day = now.AddDate(0, 0, -1)
	}
	at := time.Date(day.Year(), day.Month(), day.Day(), start/60, start%60, 0, 0, now.Location())
	if bedS == "" {
		bedS = "23:00"
	}
	body := "Bedtime at " + bedS
	if n.k.Dev.Status().FrontMax > 0 {
		body += ": the light is dimming"
	}
	return &notice{ID: "wind:" + day.Format("2006-01-02"), Kind: "winddown", Title: "Time to wind down",
		Body: body, At: at.UnixMilli(), App: "settings",
		Params: map[string]any{"section": "night", "only": true}}
}

// ---------------------------------------------------------------- the sun

// sunTimes is sunrise and sunset on now's day at lat/lon, in now's zone
// (NOAA's equations; within a minute or two). ok is false where the sun
// doesn't rise or set that day.
func sunTimes(now time.Time, lat, lon float64) (rise, set time.Time, ok bool) {
	rad := math.Pi / 180
	y, mo, d := now.Date()
	noonUTC := time.Date(y, mo, d, 12, 0, 0, 0, time.UTC)
	jd := float64(noonUTC.Unix())/86400 + 2440587.5
	n := jd - 2451545.0 + 0.0008
	js := n - lon/360
	m := math.Mod(357.5291+0.98560028*js, 360)
	c := 1.9148*math.Sin(m*rad) + 0.02*math.Sin(2*m*rad) + 0.0003*math.Sin(3*m*rad)
	l := math.Mod(m+c+180+102.9372, 360)
	jt := 2451545.0 + js + 0.0053*math.Sin(m*rad) - 0.0069*math.Sin(2*l*rad)
	dec := math.Asin(math.Sin(l*rad) * math.Sin(23.4397*rad))
	cosW := (math.Sin(-0.833*rad) - math.Sin(lat*rad)*math.Sin(dec)) / (math.Cos(lat*rad) * math.Cos(dec))
	if cosW < -1 || cosW > 1 {
		return time.Time{}, time.Time{}, false
	}
	w := math.Acos(cosW) / rad
	toTime := func(j float64) time.Time {
		sec := (j - 2440587.5) * 86400
		return time.Unix(int64(math.Round(sec)), 0).In(now.Location())
	}
	return toTime(jt - w/360), toTime(jt + w/360), true
}

// GET /api/nightlight: the phase now, and tonight's span ("21:00", "07:00";
// empty with no schedule) for Settings.
func (k *Kernel) nightRoutes(mux *routeMux) {
	mux.HandleFunc("/api/nightlight", func(w http.ResponseWriter, r *http.Request) {
		n := k.Night
		now := n.clock()
		out := map[string]any{"phase": n.phase(now), "from": "", "to": "", "hasWarmth": k.Dev.Status().HasWarmth}
		if from, to, ok := n.nightSpan(now); ok {
			out["from"] = fmt.Sprintf("%02d:%02d", from/60, from%60)
			out["to"] = fmt.Sprintf("%02d:%02d", to/60, to%60)
		}
		writeJSON(w, out)
	})
}
