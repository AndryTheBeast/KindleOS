package main

import (
	"encoding/json"
	"errors"
	"net/http"
	"regexp"
	"slices"
	"sort"
	"strconv"
	"strings"
	"time"
)

// What KindleOS knows of Google's models, for the Gemini app's list and the
// page behind each one's "i": which cost nothing, how much a key may ask, and
// how much this Kindle has asked.
//
// Google's list of models says neither what is free nor what a key's limits
// are. What is free comes from its price page (below, with the day it was
// read). Limits are shown only in AI Studio, but an answer that refuses a
// question names the one that was reached: it is kept, never guessed.
//
//	GET /api/ai/models?provider=gemini  the models that chat, the free ones first
//	GET /api/ai/model?id=               {limits, minute, day, dayTokens, resets, works, prices}
//
// Storage: kv gemini/limits {model: geminiKept}, gemini/used {day, n, tok}.

type geminiModel struct {
	ID     string        `json:"id"`
	Name   string        `json:"name"`
	About  string        `json:"about,omitempty"`
	In     int64         `json:"in,omitempty"`  // the longest question, in tokens
	Out    int64         `json:"out,omitempty"` // the longest answer
	Thinks bool          `json:"thinks,omitempty"`
	Free   string        `json:"free,omitempty"` // "yes", "no", "" where Google's price page doesn't have it
	Live   bool          `json:"live,omitempty"` // it speaks its answer (geminilive.go)
	Goes   string        `json:"goes,omitempty"` // retired: the model that answers in its place
	Limits []geminiLimit `json:"limits,omitempty"`
}

type geminiLimit struct {
	What string `json:"what"` // questions | tokens
	Per  string `json:"per"`  // minute | hour | day
	N    int64  `json:"n"`
	At   int64  `json:"at"`
}

type geminiKept struct {
	Limits []geminiLimit `json:"limits,omitempty"`
	Works  int64         `json:"works,omitempty"` // when it last answered this key
}

type geminiUse struct {
	Day string           `json:"day"`
	N   map[string]int   `json:"n"`
	Tok map[string]int64 `json:"tok"`
}

// Google's price page, read on this day (aistudio.google.com/docs/pricing, the
// Standard tab): "Free of charge" or "Not available" on the free plan. The
// newest first: the order of the list.
const geminiPrices = "2026-12-23"

var geminiPriced = []struct {
	id   string
	free string
}{
	{"gemini-4-hydrogen", "yes"}, {"gemini-helium", "yes"},
	{"gemini-3.8-flash", "yes"}, {"gemini-3.6-flash", "yes"}, {"gemini-3.5-flash-lite", "yes"}, {"gemini-3.1-flash-lite", "yes"},
	{"gemini-3-flash-preview", "yes"}, {"gemini-2.5-flash-lite", "yes"},
	{"gemma-4-*", "yes"}, {"gemini-robotics-er-2-preview", "yes"},
	{"gemini-4-carbon", "no"}, {"gemini-4-neon", "no"}, {"gemini-3.1-pro-preview", "no"},
	// (these read on geminiLivePrices)
	{"gemini-live-1", "yes"}, {"gemini-4-live", "yes"}, {"gemini-3.8-live", "yes"}, {"gemini-3.8-live-extended-thinking", "yes"}, {"gemini-3.1-flash-live-preview", "yes"},
}

// Retired on 1 December 2026; Google sends what is asked of them to these.
var geminiGone = map[string]string{"gemini-2.5-flash": "gemini-3.5-flash-lite", "gemini-2.5-pro": "gemini-3.8-flash"}

const geminiDefault = "gemini-3.8-flash"

// Models that don't chat: pictures, speech, films, music… (live ones do: geminilive.go)
var geminiOther = regexp.MustCompile(`image|banana|tts|transcribe|translate|live|audio|embed|omni|computer|decision|streaming|customtools|genie|lyria|veo|research|aqa`)

func geminiMakesPictures(id string) bool {
	return strings.Contains(id, "image") || strings.Contains(id, "banana")
}

func geminiPlace(id string) int {
	for i, p := range geminiPriced {
		if p.id == id || strings.HasSuffix(p.id, "*") && strings.HasPrefix(id, strings.TrimSuffix(p.id, "*")) {
			return i
		}
	}
	return -1
}

// modernise: the model that was KindleOS's own choice until Google retired it.
func (a *AI) modernise() {
	if geminiGone[a.k.Settings.String("ai.geminiModel")] != "" {
		_ = a.k.Settings.Merge(map[string]any{"ai": map[string]any{"geminiModel": geminiDefault}})
	}
}

// geminiModels is every model of the user's key that answers a question.
func (a *AI) geminiModels() ([]geminiModel, error) {
	key, _ := a.k.Secrets.Get("gemini").(string)
	if key == "" {
		return nil, errors.New("no Gemini API key")
	}
	out, page := []geminiModel{}, ""
	for range 10 { // pages of the list
		hr, _ := http.NewRequest("GET", a.k.endpoint("gemini", "https://generativelanguage.googleapis.com")+"/v1beta/models?pageSize=200"+page, nil)
		hr.Header.Set("x-goog-api-key", key)
		resp, err := a.http.Do(hr)
		if err != nil {
			return nil, errors.New("Couldn’t reach Gemini. Is the Wi-Fi on?")
		}
		if resp.StatusCode != 200 {
			err = apiError("Gemini", resp)
			_ = resp.Body.Close()
			return nil, err
		}
		var raw struct {
			Models []struct {
				Name        string   `json:"name"`
				DisplayName string   `json:"displayName"`
				Description string   `json:"description"`
				In          int64    `json:"inputTokenLimit"`
				Out         int64    `json:"outputTokenLimit"`
				Thinking    bool     `json:"thinking"`
				Methods     []string `json:"supportedGenerationMethods"`
			} `json:"models"`
			Next string `json:"nextPageToken"`
		}
		err = json.NewDecoder(resp.Body).Decode(&raw)
		_ = resp.Body.Close()
		if err != nil {
			return nil, errors.New("Gemini’s list of models couldn’t be read.")
		}
		for _, m := range raw.Models {
			id := strings.TrimPrefix(m.Name, "models/")
			if !strings.HasPrefix(id, "gemini") && !strings.HasPrefix(id, "gemma") {
				continue
			}
			live := geminiLive(id) && slices.Contains(m.Methods, "bidiGenerateContent")
			if !live && !slices.Contains(m.Methods, "generateContent") {
				continue
			}
			g := geminiModel{ID: id, Name: cut(m.DisplayName, 80), About: cut(strings.TrimSpace(m.Description), 400), In: m.In, Out: m.Out, Thinks: m.Thinking, Live: live, Goes: geminiGone[id]}
			if g.Name == "" {
				g.Name = id
			}
			if i := geminiPlace(id); i >= 0 {
				g.Free = geminiPriced[i].free
			} else if geminiMakesPictures(id) {
				g.Free = "no"
			}
			out = append(out, g)
		}
		if raw.Next == "" {
			break
		}
		page = "&pageToken=" + raw.Next
	}
	return out, nil
}

// chatModels is the Gemini app's list: only those that chat, the free ones
// first, then those the price page doesn't have, then those that need billing;
// at the end those that speak.
// A retired one is left out: what answers in its place is in the list.
func (a *AI) chatModels() ([]geminiModel, error) {
	all, err := a.geminiModels()
	if err != nil {
		return nil, err
	}
	a.use.Lock()
	kept := a.kept()
	a.use.Unlock()
	out := []geminiModel{}
	for _, m := range all {
		if geminiOther.MatchString(m.ID) && !m.Live || m.Goes != "" {
			continue
		}
		m.Limits = kept[m.ID].Limits
		out = append(out, m)
	}
	group := map[string]int{"yes": 0, "": 1, "no": 2}
	sort.SliceStable(out, func(i, j int) bool {
		x, y := out[i], out[j]
		if x.Live != y.Live {
			return y.Live
		}
		if group[x.Free] != group[y.Free] {
			return group[x.Free] < group[y.Free]
		}
		if px, py := geminiPlace(x.ID), geminiPlace(y.ID); px != py {
			return px < py
		}
		return x.ID > y.ID
	})
	return out, nil
}

// ---------------------------------------------------------------- how much

func (a *AI) kept() map[string]geminiKept {
	m := map[string]geminiKept{}
	_ = a.k.KV.GetInto("gemini", "limits", &m)
	if m == nil {
		m = map[string]geminiKept{}
	}
	return m
}

func (a *AI) keep(model string, fn func(*geminiKept)) {
	m := a.kept()
	g := m[model]
	fn(&g)
	m[model] = g
	b, _ := json.Marshal(m)
	_ = a.k.KV.Put("gemini", "limits", b)
}

// Google's day begins at midnight in California.
func geminiDay(now time.Time) (day string, next time.Time) {
	if l, err := time.LoadLocation("America/Los_Angeles"); err == nil {
		now = now.In(l)
	}
	return now.Format("2006-01-02"), time.Date(now.Year(), now.Month(), now.Day()+1, 0, 0, 0, 0, now.Location())
}

func (a *AI) used(now time.Time) geminiUse {
	day, _ := geminiDay(now)
	u := geminiUse{}
	if a.k.KV.GetInto("gemini", "used", &u) != nil || u.Day != day {
		u = geminiUse{Day: day}
	}
	if u.N == nil {
		u.N = map[string]int{}
	}
	if u.Tok == nil {
		u.Tok = map[string]int64{}
	}
	return u
}

// asked counts a question sent, or (tokens) what an answered one came to.
func (a *AI) asked(model string, tokens int64) {
	a.use.Lock()
	defer a.use.Unlock()
	now := wall()
	u := a.used(now)
	if tokens == 0 {
		u.N[model]++
		a.times = append(a.times, geminiAsk{model, now})
		for len(a.times) > 0 && now.Sub(a.times[0].at) > time.Minute {
			a.times = a.times[1:]
		}
	} else {
		u.Tok[model] += tokens
		if g := a.kept()[model]; now.UnixMilli()-g.Works > 24*3600*1000 { // once a day is enough
			a.keep(model, func(g *geminiKept) { g.Works = now.UnixMilli() })
		}
	}
	b, _ := json.Marshal(u)
	_ = a.k.KV.Put("gemini", "used", b)
}

type geminiAsk struct {
	model string
	at    time.Time
}

var geminiQuota = regexp.MustCompile(`metric: \S*?/(\S+?), limit: (\d+)(?:, model: ([\w.\-]*\w))?(?:, description: [^\n]*? per (minute|hour|day) limit exceeded)?`)

// learn keeps the limits an answer of refusal (HTTP 429) names.
func (a *AI) learn(model string, body []byte) {
	var e struct {
		Error struct {
			Message string `json:"message"`
			Details []struct {
				Violations []struct {
					Metric string `json:"quotaMetric"`
					ID     string `json:"quotaId"`
					Value  string `json:"quotaValue"`
				} `json:"violations"`
			} `json:"details"`
		} `json:"error"`
	}
	if json.Unmarshal(body, &e) != nil {
		return
	}
	found := []geminiLimit{}
	add := func(metric, per, n string) {
		v, err := strconv.ParseInt(n, 10, 64)
		if err != nil || per == "" {
			return
		}
		what := "questions"
		if strings.Contains(metric, "token") {
			what = "tokens"
		}
		found = append(found, geminiLimit{What: what, Per: per, N: v, At: time.Now().UnixMilli()})
	}
	for _, d := range e.Error.Details {
		for _, v := range d.Violations {
			for _, per := range []string{"Minute", "Hour", "Day"} {
				if strings.Contains(v.ID, "Per"+per) {
					add(v.Metric, strings.ToLower(per), v.Value)
				}
			}
		}
	}
	for _, m := range geminiQuota.FindAllStringSubmatch(e.Error.Message, -1) {
		add(m[1], m[4], m[2])
	}
	if len(found) == 0 {
		return
	}
	a.use.Lock()
	defer a.use.Unlock()
	a.keep(model, func(g *geminiKept) {
		for _, f := range found {
			at := -1
			for i, l := range g.Limits {
				if l.What == f.What && l.Per == f.Per {
					at = i
				}
			}
			if at < 0 {
				g.Limits = append(g.Limits, f)
			} else {
				g.Limits[at] = f
			}
		}
		order := map[string]int{"minute": 0, "hour": 1, "day": 2}
		sort.SliceStable(g.Limits, func(i, j int) bool {
			x, y := g.Limits[i], g.Limits[j]
			if x.What != y.What {
				return x.What < y.What
			}
			return order[x.Per] < order[y.Per]
		})
	})
}

func (a *AI) modelUse(id string) map[string]any {
	a.use.Lock()
	defer a.use.Unlock()
	now := wall()
	u, k := a.used(now), a.kept()
	_, next := geminiDay(now)
	minute := 0
	for _, t := range a.times {
		if t.model == id && now.Sub(t.at) <= time.Minute {
			minute++
		}
	}
	limits, works, prices := k[id].Limits, k[id].Works, geminiPrices
	if geminiLive(id) {
		prices = geminiLivePrices
	}
	if limits == nil {
		limits = []geminiLimit{}
	}
	if id == "" { // has any model made a picture for this key?
		for m, g := range k {
			if geminiMakesPictures(m) {
				works = max(works, g.Works)
			}
		}
	}
	return map[string]any{"id": id, "limits": limits, "works": works, "minute": minute, "day": u.N[id], "dayTokens": u.Tok[id], "resets": next.UnixMilli(), "prices": prices}
}
