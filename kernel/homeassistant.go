package main

// Home Assistant, for the Wall dashboard: kosd talks to Home Assistant's REST
// API on the home network, so the access token stays in the kernel (secret
// "haToken", never sent back) and the shell needs no cross-origin access.
//
//   GET  /api/ha/config          { url, hasToken, demo }
//   POST /api/ha/config          { url, token? }  ("" token: keep it; "-": forget it)
//   GET  /api/ha/states?ids=a,b  the entities asked for (all when no ids), trimmed
//   POST /api/ha/toggle {id}     toggles a light, switch, fan or input_boolean,
//                                runs a scene or a script; then its new state
//   POST /api/ha/climate {id, target}  sets a climate entity's target
//                                temperature (stepped and kept in its range);
//                                then its new state
//   GET  /api/ha/history?id=     a number sensor's last 24 hours, 48 points at
//                                most (each half hour's last value), cached
//                                for 10 minutes: { id, points: [{t, v}], min, max }
//   POST /api/wall/awake {on}    keeps the screen on while the Wall shows (a
//                                hold that lapses 15 minutes after the last
//                                "on", so a page that went away can't keep it)
//
// Locks, alarm panels and covers are shown, never worked from the wall.
// Climate entities are worked with − and + (their target temperature).
//
// The simulator with no address set uses a made-up home ("demo"), so the Wall
// can be tried and tested without a Home Assistant.

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"net/url"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

const haSecret = "haToken"

// a tile: what the Wall needs of an entity
type haEntity struct {
	ID     string `json:"id"`
	Name   string `json:"name"`
	State  string `json:"state"`
	Unit   string `json:"unit,omitempty"`
	Domain string `json:"domain"`
	Class  string `json:"class,omitempty"`  // device_class: door, window, motion, …
	Toggle bool   `json:"toggle,omitempty"` // can be worked from the wall

	// climate: the state is its mode (heat, cool, auto, off…)
	Target  *float64 `json:"target,omitempty"`  // the temperature it aims for
	Current *float64 `json:"current,omitempty"` // the room's temperature now
	Min     float64  `json:"min,omitempty"`
	Max     float64  `json:"max,omitempty"`
	Step    float64  `json:"step,omitempty"`
}

func fptr(v float64) *float64 { return &v }

var haToggle = map[string]string{"light": "toggle", "switch": "toggle", "fan": "toggle", "input_boolean": "toggle", "scene": "turn_on", "script": "turn_on"}

type homeAssistant struct {
	k      *Kernel
	client *http.Client
	mu     sync.Mutex
	demo   map[string]*haEntity // the simulator's made-up home
	wall   *time.Timer
	hist   map[string]haHistory // id → the last answer, for 10 minutes
	now    func() time.Time     // for tests
}

type haPoint struct {
	T int64   `json:"t"` // ms
	V float64 `json:"v"`
}

type haHistory struct {
	ID     string    `json:"id"`
	Points []haPoint `json:"points"`
	Min    float64   `json:"min"`
	Max    float64   `json:"max"`
	at     time.Time
}

func (h *homeAssistant) clock() time.Time {
	if h.now != nil {
		return h.now()
	}
	return wall()
}

func newHomeAssistant(k *Kernel) *homeAssistant {
	return &homeAssistant{k: k, client: &http.Client{Timeout: 10 * time.Second}}
}

func (h *homeAssistant) url() string {
	return strings.TrimRight(strings.TrimSpace(h.k.Settings.String("ha.url")), "/")
}

func (h *homeAssistant) isDemo() bool { return h.k.Sim && h.url() == "" }

func (h *homeAssistant) demoHome() map[string]*haEntity {
	if h.demo == nil {
		h.demo = map[string]*haEntity{}
		for _, e := range []haEntity{
			{ID: "sensor.living_room_temperature", Name: "Living room", State: "21.5", Unit: "°C", Domain: "sensor", Class: "temperature"},
			{ID: "sensor.outside_humidity", Name: "Outside humidity", State: "64", Unit: "%", Domain: "sensor", Class: "humidity"},
			{ID: "light.kitchen", Name: "Kitchen light", State: "on", Domain: "light", Toggle: true},
			{ID: "light.bedroom", Name: "Bedroom light", State: "off", Domain: "light", Toggle: true},
			{ID: "switch.coffee_machine", Name: "Coffee machine", State: "off", Domain: "switch", Toggle: true},
			{ID: "binary_sensor.front_door", Name: "Front door", State: "off", Domain: "binary_sensor", Class: "door"},
			{ID: "lock.front_door", Name: "Front door lock", State: "locked", Domain: "lock"},
			{ID: "scene.movie_night", Name: "Movie night", State: "scening", Domain: "scene", Toggle: true},
			{ID: "climate.living_room", Name: "Thermostat", State: "heat", Unit: "°C", Domain: "climate", Target: fptr(21), Current: fptr(20.5), Min: 7, Max: 30, Step: 0.5},
		} {
			e := e
			h.demo[e.ID] = &e
		}
	}
	return h.demo
}

func trimEntity(raw map[string]any) haEntity {
	id, _ := raw["entity_id"].(string)
	st, _ := raw["state"].(string)
	attrs, _ := raw["attributes"].(map[string]any)
	name, _ := attrs["friendly_name"].(string)
	unit, _ := attrs["unit_of_measurement"].(string)
	class, _ := attrs["device_class"].(string)
	domain := id
	if i := strings.Index(id, "."); i > 0 {
		domain = id[:i]
	}
	if name == "" {
		name = id
	}
	_, tog := haToggle[domain]
	e := haEntity{ID: id, Name: name, State: st, Unit: unit, Domain: domain, Class: class, Toggle: tog}
	if domain == "climate" {
		num := func(k string) (float64, bool) { v, ok := attrs[k].(float64); return v, ok }
		if v, ok := num("temperature"); ok {
			e.Target = fptr(v)
		}
		if v, ok := num("current_temperature"); ok {
			e.Current = fptr(v)
		}
		e.Min, e.Max, e.Step = 7, 35, 0.5
		if v, ok := num("min_temp"); ok {
			e.Min = v
		}
		if v, ok := num("max_temp"); ok && v > e.Min {
			e.Max = v
		}
		if v, ok := num("target_temp_step"); ok && v > 0 {
			e.Step = v
		}
		if e.Unit == "" {
			e.Unit = "°"
		}
	}
	return e
}

// stepTarget is a climate target moved to its step and kept in its range.
func stepTarget(e haEntity, v float64) float64 {
	step := e.Step
	if step <= 0 {
		step = 0.5
	}
	v = math.Round(v/step) * step
	if e.Max > e.Min {
		v = math.Max(e.Min, math.Min(e.Max, v))
	}
	return math.Round(v*100) / 100
}

// SetClimate sets a climate entity's target temperature.
func (h *homeAssistant) SetClimate(id string, target float64) (haEntity, error) {
	if !strings.HasPrefix(id, "climate.") {
		return haEntity{}, errors.New("That isn’t a thermostat")
	}
	if math.IsNaN(target) || math.IsInf(target, 0) {
		return haEntity{}, errors.New("a temperature, please")
	}
	if h.isDemo() {
		h.mu.Lock()
		defer h.mu.Unlock()
		e, ok := h.demoHome()[id]
		if !ok {
			return haEntity{}, errors.New("Home Assistant doesn’t know that")
		}
		e.Target = fptr(stepTarget(*e, target))
		return *e, nil
	}
	var raw map[string]any
	if err := h.call("GET", "/api/states/"+url.PathEscape(id), nil, &raw); err != nil {
		return haEntity{}, err
	}
	v := stepTarget(trimEntity(raw), target)
	if err := h.call("POST", "/api/services/climate/set_temperature", map[string]any{"entity_id": id, "temperature": v}, nil); err != nil {
		return haEntity{}, err
	}
	if err := h.call("GET", "/api/states/"+url.PathEscape(id), nil, &raw); err != nil {
		return haEntity{}, err
	}
	e := trimEntity(raw)
	if e.Target == nil || *e.Target != v { // Home Assistant may not have it yet
		e.Target = fptr(v)
	}
	return e, nil
}

// demoHistory is a made-up day for the sample home's number sensors: a slow
// daily wave and a little noise, the same for the same half hour; the 47 half
// hours before this one, then the state now (48 points, always).
func demoHistory(e haEntity, now time.Time) []haPoint {
	base, amp := 21.0, 1.6
	if e.Class == "humidity" {
		base, amp = 62, 9
	}
	end := now.Truncate(30 * time.Minute)
	var pts []haPoint
	for i := 47; i >= 1; i-- {
		t := end.Add(-time.Duration(i) * 30 * time.Minute)
		hr := float64(t.Hour()) + float64(t.Minute())/60
		noise := float64((t.Unix()/1800)%7-3) / 10
		v := base + amp*math.Sin((hr-9)/24*2*math.Pi) + noise
		pts = append(pts, haPoint{T: t.UnixMilli(), V: math.Round(v*10) / 10})
	}
	if n, err := strconv.ParseFloat(e.State, 64); err == nil {
		pts = append(pts, haPoint{T: now.UnixMilli(), V: n})
	}
	return pts
}

// halfHours keeps each half hour's last point (and the very last one), so a
// sensor that reports every few seconds still draws as 48 points.
func halfHours(pts []haPoint) []haPoint {
	var out []haPoint
	for i, p := range pts {
		if i+1 < len(pts) && pts[i+1].T/1800000 == p.T/1800000 {
			continue
		}
		out = append(out, p)
	}
	return out
}

// History is a number sensor's last 24 hours.
func (h *homeAssistant) History(id string) (haHistory, error) {
	h.mu.Lock()
	if c, ok := h.hist[id]; ok && h.clock().Sub(c.at) < 10*time.Minute {
		h.mu.Unlock()
		return c, nil
	}
	h.mu.Unlock()
	now := h.clock()
	var pts []haPoint
	if h.isDemo() {
		h.mu.Lock()
		e, ok := h.demoHome()[id]
		h.mu.Unlock()
		if !ok {
			return haHistory{}, errors.New("Home Assistant doesn’t know that")
		}
		if _, err := strconv.ParseFloat(e.State, 64); err != nil {
			return haHistory{}, errors.New("That sensor has no numbers to draw")
		}
		pts = demoHistory(*e, now)
	} else {
		var raw [][]struct {
			State   string `json:"state"`
			Changed string `json:"last_changed"`
		}
		start := now.Add(-24 * time.Hour).UTC().Format(time.RFC3339)
		q := "/api/history/period/" + url.PathEscape(start) + "?filter_entity_id=" + url.QueryEscape(id) + "&minimal_response&no_attributes"
		if err := h.call("GET", q, nil, &raw); err != nil {
			return haHistory{}, err
		}
		for _, list := range raw {
			for _, s := range list {
				v, err := strconv.ParseFloat(s.State, 64)
				t, terr := time.Parse(time.RFC3339Nano, s.Changed)
				if err != nil || terr != nil || math.IsNaN(v) || math.IsInf(v, 0) {
					continue // unavailable, unknown
				}
				if t.Before(now.Add(-24 * time.Hour)) {
					t = now.Add(-24 * time.Hour) // the state at the start
				}
				pts = append(pts, haPoint{T: t.UnixMilli(), V: v})
			}
		}
		sort.SliceStable(pts, func(i, j int) bool { return pts[i].T < pts[j].T })
	}
	pts = halfHours(pts)
	if len(pts) == 0 {
		return haHistory{}, errors.New("No numbers in the last 24 hours")
	}
	out := haHistory{ID: id, Points: pts, Min: pts[0].V, Max: pts[0].V, at: now}
	for _, p := range pts {
		out.Min = math.Min(out.Min, p.V)
		out.Max = math.Max(out.Max, p.V)
	}
	h.mu.Lock()
	if h.hist == nil {
		h.hist = map[string]haHistory{}
	}
	h.hist[id] = out
	h.mu.Unlock()
	return out, nil
}

// call makes a request to Home Assistant with the token.
func (h *homeAssistant) call(method, path string, body any, out any) error {
	base := h.url()
	u, err := url.Parse(base)
	if base == "" || err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" {
		return errors.New("Set the address of your Home Assistant first, such as http://homeassistant.local:8123")
	}
	tok, _ := h.k.Secrets.Get(haSecret).(string)
	if tok == "" {
		return errors.New("Add a long-lived access token from your Home Assistant profile")
	}
	var rd io.Reader
	if body != nil {
		b, _ := json.Marshal(body)
		rd = bytes.NewReader(b)
	}
	req, err := http.NewRequest(method, base+path, rd)
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+tok)
	req.Header.Set("Content-Type", "application/json")
	resp, err := h.client.Do(req)
	if err != nil {
		return fmt.Errorf("Can’t reach Home Assistant at %s", u.Host)
	}
	defer resp.Body.Close()
	switch {
	case resp.StatusCode == 401:
		return errors.New("Home Assistant refused the token: make a new one in your profile")
	case resp.StatusCode == 404:
		return errors.New("Home Assistant doesn’t know that")
	case resp.StatusCode >= 300:
		return fmt.Errorf("Home Assistant answered %d", resp.StatusCode)
	}
	if out == nil {
		_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 1<<20))
		return nil
	}
	switch err := jsonAnswer(resp, 8<<20, out); err {
	case errOdd, errSignIn:
		return fmt.Errorf("What answers at %s isn’t Home Assistant", u.Host)
	default:
		return err
	}
}

// States: the entities asked for, in that order (all, by name, when none).
func (h *homeAssistant) States(ids []string) ([]haEntity, error) {
	h.mu.Lock()
	defer h.mu.Unlock()
	out := []haEntity{}
	if h.isDemo() {
		home := h.demoHome()
		if len(ids) == 0 {
			for _, e := range home {
				out = append(out, *e)
			}
			sort.Slice(out, func(i, j int) bool { return out[i].Name < out[j].Name })
			return out, nil
		}
		for _, id := range ids {
			if e, ok := home[id]; ok {
				out = append(out, *e)
			} else {
				out = append(out, haEntity{ID: id, Name: id, State: "unavailable"})
			}
		}
		return out, nil
	}
	var all []map[string]any
	if err := h.call("GET", "/api/states", nil, &all); err != nil {
		return nil, err
	}
	byID := map[string]haEntity{}
	for _, raw := range all {
		e := trimEntity(raw)
		byID[e.ID] = e
	}
	if len(ids) == 0 {
		for _, e := range byID {
			out = append(out, e)
		}
		sort.Slice(out, func(i, j int) bool { return out[i].Name < out[j].Name })
		return out, nil
	}
	for _, id := range ids {
		if e, ok := byID[id]; ok {
			out = append(out, e)
		} else {
			out = append(out, haEntity{ID: id, Name: id, State: "unavailable"})
		}
	}
	return out, nil
}

// Toggle works an entity that can be worked from the wall.
func (h *homeAssistant) Toggle(id string) (haEntity, error) {
	domain := id
	if i := strings.Index(id, "."); i > 0 {
		domain = id[:i]
	}
	svc, ok := haToggle[domain]
	if !ok {
		return haEntity{}, errors.New("That can’t be worked from the wall")
	}
	if h.isDemo() {
		h.mu.Lock()
		defer h.mu.Unlock()
		e, ok := h.demoHome()[id]
		if !ok {
			return haEntity{}, errors.New("Home Assistant doesn’t know that")
		}
		if svc == "toggle" {
			if e.State == "on" {
				e.State = "off"
			} else {
				e.State = "on"
			}
		}
		return *e, nil
	}
	if err := h.call("POST", "/api/services/"+domain+"/"+svc, map[string]string{"entity_id": id}, nil); err != nil {
		return haEntity{}, err
	}
	var raw map[string]any
	if err := h.call("GET", "/api/states/"+url.PathEscape(id), nil, &raw); err != nil {
		return haEntity{}, err
	}
	return trimEntity(raw), nil
}

// wallHold keeps the screen on while the Wall shows; each "on" renews it for
// 15 minutes (the Wall renews it every 5).
func (h *homeAssistant) wallHold(on bool) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.wall != nil {
		h.wall.Stop()
		h.wall = nil
	}
	h.k.Awake("wall", on)
	if on {
		h.wall = time.AfterFunc(15*time.Minute, func() { h.k.Awake("wall", false) })
	}
}

func (k *Kernel) haRoutes(mux *routeMux) {
	ha := k.HA
	mux.HandleFunc("/api/ha/config", func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodGet:
		case http.MethodPost:
			var in struct{ URL, Token string }
			if err := readJSON(r, &in); err != nil {
				writeErr(w, 400, err)
				return
			}
			u := strings.TrimRight(strings.TrimSpace(in.URL), "/")
			if u != "" {
				if !strings.Contains(u, "://") {
					u = "http://" + u
				}
				p, err := url.Parse(u)
				if err != nil || (p.Scheme != "http" && p.Scheme != "https") || p.Host == "" {
					writeErr(w, 400, errors.New("An address such as http://homeassistant.local:8123"))
					return
				}
			}
			if err := k.Settings.Merge(map[string]any{"ha": map[string]any{"url": u}}); err != nil {
				writeErr(w, 500, err)
				return
			}
			ha.mu.Lock()
			ha.hist = nil // another home's numbers
			ha.mu.Unlock()
			switch tok := strings.TrimSpace(in.Token); tok {
			case "":
			case "-":
				_ = k.Secrets.Set(haSecret, nil)
			default:
				if err := k.Secrets.Set(haSecret, tok); err != nil {
					writeErr(w, 500, err)
					return
				}
			}
		default:
			writeErr(w, 405, errors.New("GET or POST"))
			return
		}
		tok, _ := k.Secrets.Get(haSecret).(string)
		writeJSON(w, map[string]any{"url": ha.url(), "hasToken": tok != "", "demo": ha.isDemo()})
	})
	mux.HandleFunc("/api/ha/states", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			writeErr(w, 405, errors.New("GET only"))
			return
		}
		var ids []string
		for _, id := range strings.Split(r.URL.Query().Get("ids"), ",") {
			if id = strings.TrimSpace(id); id != "" {
				ids = append(ids, id)
			}
		}
		list, err := ha.States(ids)
		if err != nil {
			writeErr(w, 502, err)
			return
		}
		writeJSON(w, list)
	})
	mux.HandleFunc("/api/ha/toggle", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("POST only"))
			return
		}
		var in struct{ ID string }
		if err := readJSON(r, &in); err != nil || in.ID == "" {
			writeErr(w, 400, errors.New("which entity?"))
			return
		}
		e, err := ha.Toggle(in.ID)
		if err != nil {
			writeErr(w, 502, err)
			return
		}
		writeJSON(w, e)
	})
	mux.HandleFunc("/api/ha/climate", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("POST only"))
			return
		}
		var in struct {
			ID     string
			Target *float64
		}
		if err := readJSON(r, &in); err != nil || in.ID == "" || in.Target == nil {
			writeErr(w, 400, errors.New("which thermostat, and what temperature?"))
			return
		}
		e, err := ha.SetClimate(in.ID, *in.Target)
		if err != nil {
			writeErr(w, 502, err)
			return
		}
		writeJSON(w, e)
	})
	mux.HandleFunc("/api/ha/history", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			writeErr(w, 405, errors.New("GET only"))
			return
		}
		id := strings.TrimSpace(r.URL.Query().Get("id"))
		if id == "" {
			writeErr(w, 400, errors.New("which sensor?"))
			return
		}
		hs, err := ha.History(id)
		if err != nil {
			writeErr(w, 502, err)
			return
		}
		writeJSON(w, hs)
	})
	mux.HandleFunc("/api/wall/awake", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("POST only"))
			return
		}
		var in struct{ On bool }
		if err := readJSON(r, &in); err != nil {
			writeErr(w, 400, err)
			return
		}
		ha.wallHold(in.On)
		writeJSON(w, map[string]any{"on": in.On, "awake": k.awakeBy()})
	})
}
