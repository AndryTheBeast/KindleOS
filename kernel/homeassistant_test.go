package main

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"
)

func TestHomeAssistant(t *testing.T) {
	k := newTestKernel(t)
	h := k.Routes()

	// the simulator with no address: the made-up home
	c, out := kidsCall(t, h, k.Token, "GET", "/api/ha/config", "")
	if c != 200 || out["demo"] != true || out["hasToken"] != false {
		t.Fatalf("config: %d %v", c, out)
	}
	list, err := k.HA.States(nil)
	if err != nil || len(list) != 9 {
		t.Fatalf("demo home: %v %v", err, list)
	}
	e, err := k.HA.Toggle("light.bedroom")
	if err != nil || e.State != "on" {
		t.Fatalf("demo toggle: %v %+v", err, e)
	}
	if _, err := k.HA.Toggle("lock.front_door"); err == nil {
		t.Fatal("a lock was worked from the wall")
	}
	if got, _ := k.HA.States([]string{"light.bedroom", "sensor.nope"}); len(got) != 2 || got[0].State != "on" || got[1].State != "unavailable" {
		t.Fatalf("by id: %+v", got)
	}
	// the sample thermostat: − and + in half degrees, kept in 7–30
	for _, c := range []struct{ in, want float64 }{{21.5, 21.5}, {21.74, 21.5}, {21.76, 22}, {40, 30}, {-3, 7}} {
		if e, err := k.HA.SetClimate("climate.living_room", c.in); err != nil || e.Target == nil || *e.Target != c.want || e.State != "heat" || *e.Current != 20.5 {
			t.Fatalf("demo climate %v: %v %+v", c.in, err, e)
		}
	}
	if _, err := k.HA.SetClimate("light.kitchen", 20); err == nil {
		t.Fatal("a light as a thermostat")
	}
	// the sample history: 48 points (47 half hours and now), the last the state
	hs, err := k.HA.History("sensor.living_room_temperature")
	if err != nil || len(hs.Points) != 48 || hs.Points[47].V != 21.5 || hs.Min >= hs.Max || hs.Min < 18 || hs.Max > 24 {
		t.Fatalf("demo history: %v %+v", err, hs)
	}
	for i := 1; i < len(hs.Points); i++ {
		if hs.Points[i].T <= hs.Points[i-1].T {
			t.Fatalf("history out of order at %d", i)
		}
	}
	if _, err := k.HA.History("light.kitchen"); err == nil {
		t.Fatal("a light's history drawn")
	}
	if c, out := kidsCall(t, h, k.Token, "GET", "/api/ha/history?id=sensor.outside_humidity", ""); c != 200 || len(out["points"].([]any)) != 48 {
		t.Fatalf("history route: %d", c)
	}
	if c, out := kidsCall(t, h, k.Token, "POST", "/api/ha/climate", `{"id":"climate.living_room","target":19}`); c != 200 || out["target"] != 19.0 {
		t.Fatalf("climate route: %d %v", c, out)
	}
	if c, _ := kidsCall(t, h, k.Token, "POST", "/api/ha/climate", `{"id":"climate.living_room"}`); c != 400 {
		t.Fatalf("climate with no target: %d", c)
	}

	// a Home Assistant of its own
	var mu sync.Mutex
	kitchen := "off"
	target := 20.0
	var calls []string
	var setBody string
	ha := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		defer mu.Unlock()
		calls = append(calls, r.Method+" "+r.URL.Path)
		if r.Header.Get("Authorization") != "Bearer good-token" {
			w.WriteHeader(401)
			return
		}
		st := func(id, state string, attrs map[string]any) map[string]any {
			return map[string]any{"entity_id": id, "state": state, "attributes": attrs}
		}
		switch r.URL.Path {
		case "/api/states":
			_ = json.NewEncoder(w).Encode([]map[string]any{
				st("light.kitchen", kitchen, map[string]any{"friendly_name": "Kitchen"}),
				st("sensor.temp", "19.8", map[string]any{"friendly_name": "Hall", "unit_of_measurement": "°C", "device_class": "temperature"}),
				st("lock.door", "locked", map[string]any{}),
			})
		case "/api/services/light/toggle":
			b, _ := io.ReadAll(r.Body)
			if !strings.Contains(string(b), `"entity_id":"light.kitchen"`) {
				w.WriteHeader(400)
				return
			}
			if kitchen == "on" {
				kitchen = "off"
			} else {
				kitchen = "on"
			}
			_, _ = w.Write([]byte("[]"))
		case "/api/states/light.kitchen":
			_ = json.NewEncoder(w).Encode(st("light.kitchen", kitchen, map[string]any{"friendly_name": "Kitchen"}))
		case "/api/states/climate.hall":
			_ = json.NewEncoder(w).Encode(st("climate.hall", "heat", map[string]any{"friendly_name": "Hall heating",
				"temperature": target, "current_temperature": 19.2, "min_temp": 10.0, "max_temp": 25.0, "target_temp_step": 1.0}))
		case "/api/services/climate/set_temperature":
			b, _ := io.ReadAll(r.Body)
			setBody = string(b)
			var in struct{ Temperature float64 }
			_ = json.Unmarshal(b, &in)
			target = in.Temperature
			_, _ = w.Write([]byte("[]"))
		default:
			if strings.HasPrefix(r.URL.Path, "/api/history/period/") {
				// a sensor every ~10 minutes, with an unavailable gap; the
				// first one from before the 24 hours
				if r.URL.Query().Get("filter_entity_id") != "sensor.temp" {
					w.WriteHeader(400)
					return
				}
				now := time.Now().UTC()
				list := []map[string]any{{"state": "18.0", "last_changed": now.Add(-30 * time.Hour).Format(time.RFC3339Nano)}}
				for m := 24*60 - 5; m > 0; m -= 10 {
					s := strconv.FormatFloat(19+float64(m%120)/60, 'f', 1, 64)
					if m > 600 && m < 640 {
						s = "unavailable"
					}
					list = append(list, map[string]any{"state": s, "last_changed": now.Add(-time.Duration(m) * time.Minute).Format(time.RFC3339Nano)})
				}
				_ = json.NewEncoder(w).Encode([][]map[string]any{list})
				return
			}
			w.WriteHeader(404)
		}
	}))
	defer ha.Close()

	if c, out := kidsCall(t, h, k.Token, "POST", "/api/ha/config", `{"url":"ftp://x"}`); c != 400 {
		t.Fatalf("a bad address: %d %v", c, out)
	}
	c, out = kidsCall(t, h, k.Token, "POST", "/api/ha/config", `{"url":"`+ha.URL+`/","token":"bad-token"}`)
	if c != 200 || out["url"] != ha.URL || out["hasToken"] != true || out["demo"] != false {
		t.Fatalf("config: %d %v", c, out)
	}
	if strings.Contains(mustJSON(out), "bad-token") {
		t.Fatal("the token was sent back")
	}
	if c, out := kidsCall(t, h, k.Token, "GET", "/api/ha/states", ""); c != 502 || !strings.Contains(mustJSON(out), "refused the token") {
		t.Fatalf("a wrong token: %d %v", c, out)
	}
	_, _ = kidsCall(t, h, k.Token, "POST", "/api/ha/config", `{"url":"`+ha.URL+`","token":"good-token"}`)
	req := httptest.NewRequest("GET", "/api/ha/states?ids=sensor.temp,light.kitchen,switch.gone", nil)
	req.Header.Set("X-KOS-Token", k.Token)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	var got []haEntity
	_ = json.Unmarshal(rec.Body.Bytes(), &got)
	if rec.Code != 200 || len(got) != 3 || got[0].Name != "Hall" || got[0].Unit != "°C" || got[0].Class != "temperature" ||
		got[1].ID != "light.kitchen" || !got[1].Toggle || got[2].State != "unavailable" {
		t.Fatalf("states: %d %s", rec.Code, rec.Body.String())
	}
	c, out = kidsCall(t, h, k.Token, "POST", "/api/ha/toggle", `{"id":"light.kitchen"}`)
	if c != 200 || out["state"] != "on" {
		t.Fatalf("toggle: %d %v", c, out)
	}
	if c, _ := kidsCall(t, h, k.Token, "POST", "/api/ha/toggle", `{"id":"lock.door"}`); c != 502 {
		t.Fatalf("a lock: %d", c)
	}
	// climate: stepped to its own step (1°) and range (10–25)
	c, out = kidsCall(t, h, k.Token, "POST", "/api/ha/climate", `{"id":"climate.hall","target":21.4}`)
	if c != 200 || out["target"] != 21.0 || out["current"] != 19.2 || out["step"] != 1.0 || out["unit"] != "°" || !strings.Contains(setBody, `"temperature":21`) {
		t.Fatalf("climate: %d %v (%s)", c, out, setBody)
	}
	if _, out := kidsCall(t, h, k.Token, "POST", "/api/ha/climate", `{"id":"climate.hall","target":99}`); out["target"] != 25.0 {
		t.Fatalf("climate max: %v", out)
	}
	// history: one point a half hour, all inside the 24 hours (the state from
	// before them moved to their start), "unavailable" left out, cached
	hs, err = k.HA.History("sensor.temp")
	if err != nil || len(hs.Points) < 47 || len(hs.Points) > 50 || hs.Min < 18 || hs.Max > 21 {
		t.Fatalf("history: %v %d %+v", err, len(hs.Points), hs)
	}
	from := time.Now().Add(-24*time.Hour - time.Minute).UnixMilli()
	for _, p := range hs.Points {
		if p.T < from || p.T > time.Now().UnixMilli() {
			t.Fatalf("a point outside the 24 hours: %+v", p)
		}
	}
	for i := 1; i < len(hs.Points); i++ {
		if hs.Points[i].T/1800000 == hs.Points[i-1].T/1800000 {
			t.Fatalf("two points in one half hour at %d", i)
		}
	}
	mu.Lock()
	n := len(calls)
	mu.Unlock()
	if _, err := k.HA.History("sensor.temp"); err != nil {
		t.Fatal(err)
	}
	mu.Lock()
	if len(calls) != n {
		t.Fatal("the history wasn't cached")
	}
	mu.Unlock()
	// "-" forgets the token
	if _, out := kidsCall(t, h, k.Token, "POST", "/api/ha/config", `{"url":"`+ha.URL+`","token":"-"}`); out["hasToken"] != false {
		t.Fatalf("forget: %v", out)
	}
	if _, err := k.HA.States(nil); err == nil || !strings.Contains(err.Error(), "access token") {
		t.Fatalf("no token: %v", err)
	}

	// the wall keeps the screen on, and lets go
	c, out = kidsCall(t, h, k.Token, "POST", "/api/wall/awake", `{"on":true}`)
	if c != 200 || !strings.Contains(mustJSON(out["awake"]), "wall") {
		t.Fatalf("awake: %d %v", c, out)
	}
	if _, out := kidsCall(t, h, k.Token, "POST", "/api/wall/awake", `{"on":false}`); strings.Contains(mustJSON(out["awake"]), "wall") {
		t.Fatalf("let go: %v", out)
	}

	// the Kids profile: no Wall, no working things at home
	k.Settings.Merge(map[string]any{"kids": map[string]any{"on": true}})
	for _, p := range []string{"/api/ha/toggle", "/api/ha/config", "/api/ha/climate"} {
		if c, _ := kidsCall(t, h, k.Token, "POST", p, `{"id":"light.kitchen","url":"x"}`); c != 403 {
			t.Errorf("kids %s: %d", p, c)
		}
	}
}

func mustJSON(v any) string { b, _ := json.Marshal(v); return string(b) }
