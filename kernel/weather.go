package main

import (
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strconv"
	"sync"
	"time"
)

// Weather uses Open-Meteo: free, no API key, no sign-up.

type Weather struct {
	k      *Kernel
	mu     sync.Mutex
	cache  map[string]cachedWeather
	client *http.Client

	asking sync.Mutex // one question at a time: whoever waits takes the answer
	failed struct {
		key string
		at  time.Time
		err error
	}
}

type cachedWeather struct {
	at   time.Time
	data *Forecast
}

type Forecast struct {
	Place   string  `json:"place"`
	Units   string  `json:"units"`
	Temp    float64 `json:"temp"`
	Feels   float64 `json:"feels"`
	Code    int     `json:"code"`
	Text    string  `json:"text"`
	Icon    string  `json:"icon"`
	Wind    float64 `json:"wind"`
	Humid   float64 `json:"humidity"`
	IsDay   bool    `json:"isDay"`
	Hourly  []Hour  `json:"hourly"`
	Daily   []Day   `json:"daily"`
	Updated int64   `json:"updated"`
	Offset  *int    `json:"offset,omitempty"` // the place's clock: seconds ahead of UTC
}

type Hour struct {
	Time string  `json:"time"`
	Temp float64 `json:"temp"`
	Code int     `json:"code"`
	Rain int     `json:"rain"`
	// for a day's own page (weather.js). nil: a forecast kept by an older
	// KindleOS, or an hour the service has nothing for; that isn't 0.
	Feels *float64 `json:"feels,omitempty"`
	Humid *float64 `json:"hum,omitempty"`
	Wind  *float64 `json:"wind,omitempty"`
	Gust  *float64 `json:"gust,omitempty"`
	From  *float64 `json:"from,omitempty"` // where the wind blows from, in degrees
	Wet   *float64 `json:"wet,omitempty"`  // rain and snow: mm, or inches
}

type Day struct {
	Date    string  `json:"date"`
	Max     float64 `json:"max"`
	Min     float64 `json:"min"`
	Code    int     `json:"code"`
	Text    string  `json:"text"`
	Icon    string  `json:"icon"`
	Rain    int     `json:"rain"`
	Sunrise string  `json:"sunrise"`
	Sunset  string  `json:"sunset"`
}

// there is the time by the place's own clock, which its hours are written in.
func (f *Forecast) there(now time.Time) time.Time {
	if f.Offset != nil {
		return now.In(time.FixedZone("", *f.Offset))
	}
	return now
}

// next is the n hours to come, by the place's own clock. (With a city in
// another zone than the Kindle's the lock screen's hours began two late.)
func (f *Forecast) next(now time.Time, n int) (out []Hour) {
	now = f.there(now)
	for _, h := range f.Hourly {
		t, err := time.ParseInLocation("2006-01-02T15:04", h.Time, now.Location())
		if err == nil && t.After(now) && len(out) < n {
			out = append(out, h)
		}
	}
	return out
}

// At is what the forecast says about this hour, however long ago it came: the
// hours and days that have passed go, and from an hour on what was measured
// then gives way to what was forecast for now. nil: it says nothing about now
// any more. (Before, yesterday's rain, high and low stood on the lock screen as
// today's; 24 December 2026. ui/js/forecast.js does the same for the pages.)
func (f *Forecast) At(now time.Time) *Forecast {
	now = f.there(now)
	t := now.Format("2006-01-02T15:04")
	g := *f
	g.Daily, g.Hourly = nil, nil
	for _, d := range f.Daily {
		if d.Date >= t[:10] {
			g.Daily = append(g.Daily, d)
		}
	}
	for _, h := range f.Hourly {
		if len(h.Time) >= 13 && h.Time[:13] >= t[:13] {
			g.Hourly = append(g.Hourly, h)
		}
	}
	if len(f.Daily) > 0 && len(g.Daily) == 0 {
		return nil
	}
	if f.Updated == 0 || now.Unix()-f.Updated < 3600 {
		return &g
	}
	if len(g.Hourly) == 0 || g.Hourly[0].Time[:13] != t[:13] {
		return nil
	}
	g.Temp, g.Code, g.IsDay = g.Hourly[0].Temp, g.Hourly[0].Code, !f.dark(t)
	g.Text, g.Icon = wmo(g.Code)
	if h := g.Hourly[0]; h.Feels != nil && h.Wind != nil && h.Humid != nil {
		g.Feels, g.Wind, g.Humid = *h.Feels, *h.Wind, *h.Humid
	}
	return &g
}

// dark: is it night at t ("2006-01-02T15:04", the place's own time)? By that
// day's sunrise and sunset; without them, from 19 to 7.
func (f *Forecast) dark(t string) bool {
	if len(t) < 16 {
		return false
	}
	for _, d := range f.Daily {
		if d.Date == t[:10] && d.Sunrise != "" && d.Sunset != "" {
			return t < d.Sunrise || t >= d.Sunset
		}
	}
	return t[11:13] < "07" || t[11:13] >= "19"
}

func NewWeather(k *Kernel) *Weather {
	return &Weather{k: k, cache: map[string]cachedWeather{}, client: &http.Client{Timeout: 20 * time.Second}}
}

// WMO weather codes → text + icon name used by the UI icon set.
func wmo(code int) (string, string) {
	switch {
	case code == 0:
		return "Clear", "sun"
	case code <= 2:
		return "Partly cloudy", "cloud-sun"
	case code == 3:
		return "Overcast", "cloud"
	case code == 45 || code == 48:
		return "Fog", "fog"
	case code >= 51 && code <= 57:
		return "Drizzle", "drizzle"
	case code >= 61 && code <= 67, code >= 80 && code <= 82:
		return "Rain", "rain"
	case code >= 71 && code <= 77, code == 85 || code == 86:
		return "Snow", "snow"
	case code >= 95:
		return "Thunderstorm", "storm"
	}
	return "—", "cloud"
}

// Current returns the forecast for the configured location (or lat/lon).
func (w *Weather) Get(lat, lon float64, place string) (*Forecast, error) {
	if lat == 0 && lon == 0 {
		return nil, errors.New("no city chosen yet: choose yours in Settings › Weather & location")
	}
	units := w.k.Settings.String("units")
	key := fmt.Sprintf("%.3f,%.3f,%s", lat, lon, units)
	kept := func() *Forecast {
		w.mu.Lock()
		defer w.mu.Unlock()
		if c, ok := w.cache[key]; ok && ageOf(c.at) < 30*time.Minute {
			return c.data
		}
		return nil
	}
	if f := kept(); f != nil {
		return f, nil
	}
	came := time.Now()
	w.asking.Lock()
	defer w.asking.Unlock()
	if f := kept(); f != nil { // it came while this one waited
		return f, nil
	}
	if w.failed.key == key && w.failed.at.After(came) {
		return nil, w.failed.err
	}
	f, err := w.ask(lat, lon, place, units, key)
	if err != nil {
		w.failed.key, w.failed.at, w.failed.err = key, time.Now(), err
	}
	return f, err
}

func (w *Weather) ask(lat, lon float64, place, units, key string) (*Forecast, error) {
	q := url.Values{}
	q.Set("latitude", strconv.FormatFloat(lat, 'f', 4, 64))
	q.Set("longitude", strconv.FormatFloat(lon, 'f', 4, 64))
	q.Set("current", "temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,is_day")
	q.Set("hourly", "temperature_2m,weather_code,precipitation_probability,apparent_temperature,relative_humidity_2m,wind_speed_10m,wind_gusts_10m,wind_direction_10m,precipitation")
	q.Set("daily", "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset")
	q.Set("timezone", "auto")
	q.Set("forecast_days", "7") // every hour of them: it may be read without Wi-Fi
	if units == "imperial" {
		q.Set("temperature_unit", "fahrenheit")
		q.Set("wind_speed_unit", "mph")
		q.Set("precipitation_unit", "inch")
	}
	resp, err := w.client.Get(w.k.endpoint("meteo", "https://api.open-meteo.com") + "/v1/forecast?" + q.Encode())
	if err != nil {
		return nil, netWords(err)
	}
	defer resp.Body.Close()
	if resp.StatusCode == 429 {
		return nil, errors.New("The weather service is busy. Try again in a few minutes.")
	}
	if resp.StatusCode != 200 {
		return nil, fmt.Errorf("The weather service answered %d. Try again later.", resp.StatusCode)
	}
	var raw struct {
		Offset  *int `json:"utc_offset_seconds"`
		Current struct {
			Temp  float64 `json:"temperature_2m"`
			Feels float64 `json:"apparent_temperature"`
			Hum   float64 `json:"relative_humidity_2m"`
			Code  int     `json:"weather_code"`
			Wind  float64 `json:"wind_speed_10m"`
			IsDay int     `json:"is_day"`
		} `json:"current"`
		Hourly struct {
			Time []string  `json:"time"`
			Temp []float64 `json:"temperature_2m"`
			Code []int     `json:"weather_code"`
			Rain []int     `json:"precipitation_probability"`

			Feels []*float64 `json:"apparent_temperature"`
			Humid []*float64 `json:"relative_humidity_2m"`
			Wind  []*float64 `json:"wind_speed_10m"`
			Gust  []*float64 `json:"wind_gusts_10m"`
			From  []*float64 `json:"wind_direction_10m"`
			Wet   []*float64 `json:"precipitation"`
		} `json:"hourly"`
		Daily struct {
			Time    []string  `json:"time"`
			Code    []int     `json:"weather_code"`
			Max     []float64 `json:"temperature_2m_max"`
			Min     []float64 `json:"temperature_2m_min"`
			Rain    []int     `json:"precipitation_probability_max"`
			Sunrise []string  `json:"sunrise"`
			Sunset  []string  `json:"sunset"`
		} `json:"daily"`
	}
	if err := jsonAnswer(resp, 4<<20, &raw); err != nil {
		return nil, err
	}
	if len(raw.Daily.Time) == 0 { // or it would be 0° and clear, for half an hour
		return nil, errOdd
	}
	f := &Forecast{Place: place, Units: units, Temp: raw.Current.Temp, Feels: raw.Current.Feels,
		Code: raw.Current.Code, Wind: raw.Current.Wind, Humid: raw.Current.Hum, IsDay: raw.Current.IsDay == 1,
		Updated: time.Now().Unix(), Offset: raw.Offset}
	f.Text, f.Icon = wmo(f.Code)
	for i := range raw.Hourly.Time {
		h := Hour{Time: raw.Hourly.Time[i]}
		if i < len(raw.Hourly.Temp) {
			h.Temp = raw.Hourly.Temp[i]
		}
		if i < len(raw.Hourly.Code) {
			h.Code = raw.Hourly.Code[i]
		}
		if i < len(raw.Hourly.Rain) {
			h.Rain = raw.Hourly.Rain[i]
		}
		of := func(l []*float64) *float64 {
			if i < len(l) {
				return l[i]
			}
			return nil
		}
		h.Feels, h.Humid, h.Wind = of(raw.Hourly.Feels), of(raw.Hourly.Humid), of(raw.Hourly.Wind)
		h.Gust, h.From, h.Wet = of(raw.Hourly.Gust), of(raw.Hourly.From), of(raw.Hourly.Wet)
		f.Hourly = append(f.Hourly, h)
	}
	d := raw.Daily
	for i := range d.Time {
		day := Day{Date: d.Time[i]}
		if i < len(d.Code) {
			day.Code = d.Code[i]
		}
		if i < len(d.Max) {
			day.Max = d.Max[i]
		}
		if i < len(d.Min) {
			day.Min = d.Min[i]
		}
		if i < len(d.Rain) {
			day.Rain = d.Rain[i]
		}
		if i < len(d.Sunrise) {
			day.Sunrise = d.Sunrise[i]
		}
		if i < len(d.Sunset) {
			day.Sunset = d.Sunset[i]
		}
		day.Text, day.Icon = wmo(day.Code)
		f.Daily = append(f.Daily, day)
	}
	w.mu.Lock()
	w.cache[key] = cachedWeather{at: wall(), data: f}
	w.mu.Unlock()
	return f, nil
}

// Home returns the forecast for the location saved in settings.
func (w *Weather) Home() (*Forecast, error) {
	return w.Get(w.k.Settings.Float("location.lat"), w.k.Settings.Float("location.lon"), w.k.Settings.String("location.name"))
}

// Renew asks for the home forecast unless the one kept is quite new (Get is
// content with one of half an hour). No city chosen: nothing to do.
func (w *Weather) Renew() error {
	lat, lon := w.k.Settings.Float("location.lat"), w.k.Settings.Float("location.lon")
	if lat == 0 && lon == 0 {
		return nil
	}
	key := fmt.Sprintf("%.3f,%.3f,%s", lat, lon, w.k.Settings.String("units"))
	w.mu.Lock()
	if c, ok := w.cache[key]; ok && ageOf(c.at) >= 10*time.Minute {
		c.at = time.Time{}
		w.cache[key] = c
	}
	w.mu.Unlock()
	_, err := w.Home()
	return err
}

// Cached returns the last home forecast without touching the network.
func (w *Weather) Cached() *Forecast {
	units := w.k.Settings.String("units")
	key := fmt.Sprintf("%.3f,%.3f,%s", w.k.Settings.Float("location.lat"), w.k.Settings.Float("location.lon"), units)
	w.mu.Lock()
	c, ok := w.cache[key]
	w.mu.Unlock()
	if !ok {
		// Started without Wi-Fi: what the pages kept of the last forecast.
		if c.data = w.saved(units); c.data == nil {
			return nil
		}
		c.at = time.Unix(c.data.Updated, 0)
		w.mu.Lock()
		if have, came := w.cache[key]; came {
			c = have
		} else {
			w.cache[key] = c
		}
		w.mu.Unlock()
	}
	now := wall()
	if loc := w.k.Location(); loc != nil {
		now = now.In(loc)
	}
	return c.data.At(now)
}

// saved is the last forecast the pages kept (kv weather/last, ui/js/forecast.js),
// if it is your city's, in the units asked for.
func (w *Weather) saved(units string) *Forecast {
	var f *Forecast
	if w.k.KV == nil {
		return nil
	}
	_ = w.k.KV.GetInto("weather", "last", &f)
	if f == nil || f.Updated == 0 || len(f.Daily) == 0 || f.Place != w.k.Settings.String("location.name") {
		return nil
	}
	was, want := f.Units == "imperial", units == "imperial"
	f.Units = units
	if was == want {
		return f
	}
	deg := func(v *float64) {
		if want {
			*v = *v*9/5 + 32
		} else {
			*v = (*v - 32) * 5 / 9
		}
	}
	times := func(v *float64, metric float64) {
		if v != nil && want {
			*v /= metric
		} else if v != nil {
			*v *= metric
		}
	}
	deg(&f.Temp)
	deg(&f.Feels)
	times(&f.Wind, 1.609344)
	for i := range f.Hourly {
		h := &f.Hourly[i]
		deg(&h.Temp)
		if h.Feels != nil {
			deg(h.Feels)
		}
		times(h.Wind, 1.609344)
		times(h.Gust, 1.609344)
		times(h.Wet, 25.4)
	}
	for i := range f.Daily {
		deg(&f.Daily[i].Max)
		deg(&f.Daily[i].Min)
	}
	return f
}

func (w *Weather) Routes(mux *routeMux) {
	mux.HandleFunc("/api/weather", func(rw http.ResponseWriter, r *http.Request) {
		q := r.URL.Query()
		var f *Forecast
		var err error
		if q.Get("lat") != "" {
			lat, _ := strconv.ParseFloat(q.Get("lat"), 64)
			lon, _ := strconv.ParseFloat(q.Get("lon"), 64)
			f, err = w.Get(lat, lon, q.Get("name"))
		} else {
			f, err = w.Home()
		}
		if err != nil {
			writeErr(rw, 502, err)
			return
		}
		writeJSON(rw, f)
	})
	// City search for Settings › Weather and the Weather app.
	mux.HandleFunc("/api/geocode", func(rw http.ResponseWriter, r *http.Request) {
		name := r.URL.Query().Get("q")
		if name == "" {
			writeErr(rw, 400, errors.New("q is required"))
			return
		}
		out, err := w.Geocode(name)
		if err != nil {
			writeErr(rw, 502, err)
			return
		}
		writeJSON(rw, out)
	})
}

// Geocode finds places by name: [{name, label, lat, lon, timezone}].
func (w *Weather) Geocode(name string) ([]map[string]any, error) {
	resp, err := w.client.Get(w.k.endpoint("geocode", "https://geocoding-api.open-meteo.com") + "/v1/search?count=8&language=en&format=json&name=" + url.QueryEscape(name))
	if err != nil {
		return nil, netWords(err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		return nil, fmt.Errorf("The search for places answered %d. Try again later.", resp.StatusCode)
	}
	{
		var raw struct {
			Results []struct {
				Name    string  `json:"name"`
				Country string  `json:"country"`
				Admin1  string  `json:"admin1"`
				Lat     float64 `json:"latitude"`
				Lon     float64 `json:"longitude"`
				TZ      string  `json:"timezone"`
			} `json:"results"`
		}
		if err := jsonAnswer(resp, 1<<20, &raw); err != nil {
			return nil, err
		}
		out := []map[string]any{}
		for _, p := range raw.Results {
			label := p.Name
			if p.Admin1 != "" && p.Admin1 != p.Name {
				label += ", " + p.Admin1
			}
			if p.Country != "" {
				label += ", " + p.Country
			}
			out = append(out, map[string]any{"name": p.Name, "label": label, "lat": p.Lat, "lon": p.Lon, "timezone": p.TZ})
		}
		return out, nil
	}
}
