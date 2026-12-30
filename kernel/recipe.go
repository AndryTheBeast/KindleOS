package main

// Cooking: recipes read from a web page, and the screen kept on while you cook.
//
// Most recipe sites describe the recipe for search engines as schema.org
// Recipe data in a <script type="application/ld+json"> block: the name, the
// yield, recipeIngredient and recipeInstructions (text, HowToStep or
// HowToSection). ExtractRecipe reads that, so a link sent through Receive
// (drop.go) or typed in Cooking (POST /api/cook/fetch) becomes a recipe in kv
// cook/recipes. Pages without it are articles, as before.

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"html"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
)

type Recipe struct {
	ID          string   `json:"id"`
	Title       string   `json:"title"`
	Serves      int      `json:"serves,omitempty"` // 0: not said
	Minutes     int      `json:"minutes,omitempty"`
	Ingredients []string `json:"ingredients"`
	Steps       []string `json:"steps"`
	Source      string   `json:"source,omitempty"`
	Site        string   `json:"site,omitempty"`
	Added       int64    `json:"added"`
}

var (
	ldScript = regexp.MustCompile(`(?is)<script[^>]+type\s*=\s*["']application/ld\+json["'][^>]*>(.*?)</script>`)
	ldTag    = regexp.MustCompile(`<[^>]*>`)
	isoDur   = regexp.MustCompile(`^P(?:\d+D)?T?(?:(\d+)H)?(?:(\d+)M)?`)
	firstNum = regexp.MustCompile(`\d+`)
)

var errNoRecipe = errors.New("no recipe on that page")

// ExtractRecipe finds a schema.org Recipe in a page's JSON-LD.
func ExtractRecipe(page []byte, from *url.URL) (*Recipe, error) {
	for _, m := range ldScript.FindAllSubmatch(page, -1) {
		var v any
		if json.Unmarshal(bytes.TrimSpace(m[1]), &v) != nil {
			continue
		}
		if node := findRecipe(v, 0); node != nil {
			r := recipeFrom(node)
			if r.Title == "" || len(r.Steps) == 0 || len(r.Ingredients) == 0 {
				continue
			}
			if from != nil {
				r.Source = from.String()
				r.Site = strings.TrimPrefix(from.Hostname(), "www.")
			}
			return r, nil
		}
	}
	return nil, errNoRecipe
}

// findRecipe walks objects, lists and @graph for a node of @type Recipe.
func findRecipe(v any, depth int) map[string]any {
	if depth > 6 {
		return nil
	}
	switch x := v.(type) {
	case []any:
		for _, e := range x {
			if r := findRecipe(e, depth+1); r != nil {
				return r
			}
		}
	case map[string]any:
		if isType(x["@type"], "Recipe") {
			return x
		}
		for _, k := range []string{"@graph", "mainEntity", "mainEntityOfPage"} {
			if r := findRecipe(x[k], depth+1); r != nil {
				return r
			}
		}
	}
	return nil
}

func isType(t any, want string) bool {
	switch x := t.(type) {
	case string:
		return strings.EqualFold(x, want)
	case []any:
		for _, e := range x {
			if s, ok := e.(string); ok && strings.EqualFold(s, want) {
				return true
			}
		}
	}
	return false
}

// clean turns HTML-ish text into one plain line.
func clean(s string) string {
	s = ldTag.ReplaceAllString(s, " ")
	s = html.UnescapeString(html.UnescapeString(s)) // some sites escape twice
	return strings.Join(strings.Fields(s), " ")
}

func recipeFrom(n map[string]any) *Recipe {
	r := &Recipe{Ingredients: []string{}, Steps: []string{}}
	if s, ok := n["name"].(string); ok {
		r.Title = clean(s)
	}
	r.Serves = yieldOf(n["recipeYield"])
	for _, k := range []string{"totalTime", "cookTime"} {
		if s, ok := n[k].(string); ok {
			if m := isoDur.FindStringSubmatch(s); m != nil {
				hh, _ := strconv.Atoi(m[1])
				mm, _ := strconv.Atoi(m[2])
				if r.Minutes = hh*60 + mm; r.Minutes > 0 {
					break
				}
			}
		}
	}
	if l, ok := n["recipeIngredient"].([]any); ok {
		for _, e := range l {
			if s, ok := e.(string); ok {
				if s = clean(s); s != "" {
					r.Ingredients = append(r.Ingredients, s)
				}
			}
		}
	}
	r.Steps = stepsOf(n["recipeInstructions"], "", 0)
	return r
}

func yieldOf(v any) int {
	switch x := v.(type) {
	case float64:
		return int(x)
	case string:
		if m := firstNum.FindString(x); m != "" {
			n, _ := strconv.Atoi(m)
			return n
		}
	case []any:
		for _, e := range x {
			if n := yieldOf(e); n > 0 {
				return n
			}
		}
	}
	return 0
}

// stepsOf flattens recipeInstructions; a section's name goes before its
// first step ("For the sauce: …").
func stepsOf(v any, section string, depth int) []string {
	out := []string{}
	if depth > 4 {
		return out
	}
	add := func(s string) {
		if s = clean(s); s == "" {
			return
		}
		if section != "" {
			s = section + ": " + s
			section = ""
		}
		out = append(out, s)
	}
	switch x := v.(type) {
	case string:
		// one block of text: its lines (or sentences, when it is one line)
		t := strings.ReplaceAll(html.UnescapeString(x), "<br", "\n<br")
		t = strings.NewReplacer("</p>", "\n", "</li>", "\n").Replace(t)
		lines := strings.Split(t, "\n")
		if len(lines) == 1 && len(lines[0]) > 300 {
			// one long paragraph: a step a sentence
			lines = strings.SplitAfter(lines[0], ". ")
		}
		for _, l := range lines {
			add(l)
		}
	case []any:
		for _, e := range x {
			out = append(out, stepsOf(e, section, depth+1)...)
			section = ""
		}
	case map[string]any:
		if isType(x["@type"], "HowToSection") {
			name, _ := x["name"].(string)
			return append(out, stepsOf(x["itemListElement"], clean(name), depth+1)...)
		}
		if s, ok := x["text"].(string); ok {
			add(s)
		} else if s, ok := x["name"].(string); ok {
			add(s)
		}
	}
	return out
}

// saveRecipe puts a recipe first in kv cook/recipes.
func (k *Kernel) saveRecipe(r *Recipe) error {
	var list []json.RawMessage
	was, err := k.KV.Get("cook", "recipes")
	if err == nil {
		err = json.Unmarshal(was, &list)
	}
	if err != nil {
		return err // (not read is not empty: the new one would have stood there alone)
	}
	if r.ID == "" {
		r.ID = strconv.FormatInt(time.Now().UnixNano(), 36)
	}
	r.Added = time.Now().UnixMilli()
	b, err := json.Marshal(r)
	if err != nil {
		return err
	}
	list = append([]json.RawMessage{b}, list...)
	if len(list) > 300 {
		list = list[:300]
	}
	raw, _ := json.Marshal(list)
	if _, err := k.KV.PutItems("cook", "recipes", was, raw); err != nil {
		return err
	}
	k.Events.Publish("kv", map[string]any{"app": "cook", "key": "recipes", "by": "kernel"})
	return nil
}

// ---- keeping the screen on while cooking

type cookAwake struct {
	mu    sync.Mutex
	timer *time.Timer
}

// cookHold keeps the Kindle awake for Cooking, at most 3 hours (a page that
// never said it was done can't keep it on for ever).
func (k *Kernel) cookHold(on bool) {
	k.cook.mu.Lock()
	defer k.cook.mu.Unlock()
	if k.cook.timer != nil {
		k.cook.timer.Stop()
		k.cook.timer = nil
	}
	k.Awake("cooking", on)
	if on {
		k.cook.timer = time.AfterFunc(3*time.Hour, func() { k.Awake("cooking", false) })
	}
}

func (k *Kernel) cookRoutes(mux *routeMux) {
	// POST {url}: fetch a recipe page and keep its recipe.
	mux.HandleFunc("/api/cook/fetch", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("POST only"))
			return
		}
		var in struct{ URL string }
		if err := readJSON(r, &in); err != nil {
			writeErr(w, 400, err)
			return
		}
		raw := strings.TrimSpace(in.URL)
		if raw != "" && !strings.Contains(raw, "://") {
			raw = "https://" + raw
		}
		u, err := url.Parse(raw)
		if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" {
			writeErr(w, 400, errors.New("That isn’t a web address."))
			return
		}
		req, _ := http.NewRequest(http.MethodGet, u.String(), nil)
		req.Header.Set("User-Agent", "Mozilla/5.0 (KindleOS "+Version+"; reader)")
		resp, err := k.Drop.client.Do(req)
		if isLocalErr(err) {
			writeErr(w, 400, errors.New("That address is on this Kindle or a local link; it can’t be fetched."))
			return
		}
		if err != nil {
			writeErr(w, 502, fmt.Errorf("Couldn’t reach %s. Is the Kindle online?", u.Hostname()))
			return
		}
		defer resp.Body.Close()
		if resp.StatusCode >= 400 {
			writeErr(w, 502, saidNo{u.Hostname(), resp.StatusCode})
			return
		}
		page, err := readAnswer(resp, 4<<20)
		if err != nil {
			writeErr(w, 502, err)
			return
		}
		rec, err := ExtractRecipe(page, resp.Request.URL)
		if err != nil {
			writeErr(w, 422, errors.New("No recipe found on that page. Paste it as text instead."))
			return
		}
		if err := k.saveRecipe(rec); err != nil {
			writeErr(w, 500, err)
			return
		}
		writeJSON(w, rec)
	})
	// POST {on}: keep the screen on while a recipe is open.
	mux.HandleFunc("/api/cook/awake", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("POST only"))
			return
		}
		var in struct{ On bool }
		if err := readJSON(r, &in); err != nil {
			writeErr(w, 400, err)
			return
		}
		k.cookHold(in.On)
		writeJSON(w, map[string]any{"on": in.On, "awake": k.awakeBy()})
	})
}
