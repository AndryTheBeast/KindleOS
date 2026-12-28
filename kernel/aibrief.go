package main

// The morning brief in sentences (Settings › Lock screen › Morning brief ›
// In sentences): the computer's own model writes a line or two from the
// day's facts, the evening before, and the line is kept on the Kindle. In
// the morning the Kindle needs neither the computer nor Wi-Fi to show it.
//
// It is shown only while it is still true: the day's facts are worked out
// again at the lock screen, and when they are no longer the ones the line
// was written from (an event was added, the forecast changed), or its first
// event has begun, the plain line of lockscreen_brief.go stands there
// instead. Every number in the line must be one of the facts' numbers, or the
// line is asked for once more and then given up: a made-up temperature never
// reaches the lock screen.
//
// Nothing is asked while the Kindle sleeps, and a computer that is off is
// not looked for: the next look is half an hour later (waitLoop, ailater.go).

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

const (
	briefLineMax  = 110 // letters of the line
	briefLineRoom = 2   // lines of the lock screen it may take
)

type briefKept struct {
	Day   string `json:"day"`
	Facts string `json:"facts"` // what it was written from, as a hash
	Text  string `json:"text"`
	Until string `json:"until,omitempty"` // "09:30": once its first event begins, it has had its time
	Model string `json:"model,omitempty"`
	At    int64  `json:"at"`
}

const briefSystem = "You write the morning line for the lock screen of somebody's E-Ink reader: one sentence, or two short ones, 90 letters at most, plain and friendly, " +
	"in English, from the facts alone. Write every number and time exactly as the facts have it. No greeting, no advice, nothing that isn't in the facts, no quotation marks, no emoji."

// briefFacts is what the line may say about a day: its weather as forecast,
// its first event and how many more, the tasks due. Locked apps are left
// out. until: when the first timed event begins. "" facts: nothing to say.
func (l *Lockscreen) briefFacts(day time.Time) (facts, until string) {
	k, date := l.k, day.Format("2006-01-02")
	var b strings.Builder
	if k.Weather != nil {
		if f := k.Weather.Cached(); f != nil {
			for _, d := range f.Daily {
				if d.Date != date {
					continue
				}
				fmt.Fprintf(&b, "Weather: %s, high %s, low %s", strings.ToLower(d.Text), degText(d.Max), degText(d.Min))
				if d.Rain >= 30 {
					fmt.Fprintf(&b, ", %d%% chance of rain", d.Rain)
				}
				b.WriteString("\n")
			}
		}
	}
	h24 := k.Settings.Bool("clock24h", true)
	whole, first, more := "", "", 0
	for _, e := range k.shownEvents() {
		title := strings.Join(strings.Fields(e.Title), " ")
		if !e.occursOn(day) || title == "" {
			continue
		}
		switch {
		case (e.AllDay || e.Time == "") && whole == "":
			whole = title
		case !e.AllDay && e.Time != "" && first == "":
			at := e.Time
			if t, err := time.Parse("15:04", e.Time); err == nil && !h24 {
				at = t.Format("3:04 PM")
			}
			first, until = at+" "+title, e.Time
		default:
			more++
		}
	}
	if whole != "" {
		b.WriteString("All day: " + whole + "\n")
	}
	if first != "" {
		b.WriteString("First event: " + first + "\n")
	}
	if more > 0 {
		fmt.Fprintf(&b, "Other events that day: %d\n", more)
	}
	if whole == "" && first == "" && !k.lockedApp("calendar") {
		b.WriteString("Events: none\n")
	}
	if !k.lockedApp("todo") {
		var tasks []lockTask
		_ = k.KV.GetInto("todo", "items", &tasks)
		due := 0
		for _, t := range tasks {
			if !t.Done && t.Due != "" && t.Due <= date && strings.TrimSpace(t.Text) != "" {
				due++
			}
		}
		fmt.Fprintf(&b, "Tasks due: %d\n", due)
	}
	if b.Len() == 0 {
		return "", ""
	}
	return "Day: " + day.Format("Monday, 2 January") + "\n" + b.String(), until
}

func briefHash(facts string) string {
	h := sha256.Sum256([]byte(facts))
	return hex.EncodeToString(h[:8])
}

var digits = regexp.MustCompile(`\d+`)

// briefLineOK: the model's answer as a line for the lock screen, or why not.
func briefLineOK(answer, facts string) (string, error) {
	s := strings.TrimSpace(answer)
	if i := strings.IndexByte(s, '\n'); i >= 0 { // its first line: what follows is talk
		s = strings.TrimSpace(s[:i])
	}
	s = strings.Join(strings.Fields(strings.Trim(s, "\"“”'*_ ")), " ")
	switch n := utf8.RuneCountInString(s); {
	case n < 12:
		return "", errors.New("no line")
	case n > briefLineMax:
		return "", fmt.Errorf("%d letters", n)
	}
	known := map[int]bool{}
	for _, d := range digits.FindAllString(facts, -1) {
		n, _ := strconv.Atoi(d)
		known[n] = true
	}
	for _, d := range digits.FindAllString(s, -1) {
		if n, _ := strconv.Atoi(d); !known[n] {
			return "", fmt.Errorf("the number %s is not among the facts", d)
		}
	}
	if !strings.ContainsAny(s[len(s)-1:], ".!?") {
		s += "."
	}
	return s, nil
}

func (l *Lockscreen) briefWanted() bool {
	return l.k.Settings.Bool("lockscreen.brief", false) && l.k.Settings.Bool("lockscreen.briefAI", false)
}

func (l *Lockscreen) briefKeptLine() briefKept {
	var kept briefKept
	_ = l.k.KV.GetInto("ai", "brief", &kept)
	return kept
}

// briefLine is the kept line for today, while it is still true ("" otherwise).
// preview: the line that is kept for its day, whichever day that is (Settings
// shows in the evening what the lock screen will say in the morning).
func (l *Lockscreen) briefLine(now time.Time, preview bool) string {
	if !l.briefWanted() {
		return ""
	}
	kept := l.briefKeptLine()
	day, err := time.ParseInLocation("2006-01-02", kept.Day, now.Location())
	if kept.Text == "" || err != nil {
		return ""
	}
	if !preview {
		if kept.Day != now.Format("2006-01-02") || kept.Until != "" && now.Format("15:04") >= kept.Until {
			return ""
		}
	} else if kept.Day < now.Format("2006-01-02") {
		return ""
	}
	if facts, _ := l.briefFacts(day); facts == "" || briefHash(facts) != kept.Facts {
		return ""
	}
	return kept.Text
}

// briefDay is the day the next line is for: today until noon, then tomorrow.
func briefDay(now time.Time) time.Time {
	if now.Hour() >= 12 {
		return now.AddDate(0, 0, 1)
	}
	return now
}

// briefPrepare has the computer write the line for the day it is next shown
// on, unless the one that is kept still fits. quiet: nobody waits for it.
func (d *aiDoor) briefPrepare(ctx context.Context, now time.Time, quiet bool) (briefKept, error) {
	l := d.k.Lock
	d.briefMu.Lock()
	defer d.briefMu.Unlock()
	day := briefDay(now)
	facts, until := l.briefFacts(day)
	if facts == "" {
		return briefKept{}, errors.New("There is nothing to say about that day: no forecast, and the Calendar and To-Do are locked.")
	}
	kept := l.briefKeptLine()
	if kept.Text != "" && kept.Day == day.Format("2006-01-02") && kept.Facts == briefHash(facts) {
		return kept, nil
	}
	var last error
	for try := 0; try < 2; try++ {
		answer, err := d.once(ctx, aiAsk{Kind: "text", For: "brief", Brain: aiComputer, System: briefSystem, Text: "The facts:\n" + facts, Max: 60, Wait: quiet, quiet: quiet})
		if err != nil {
			return briefKept{}, err
		}
		line, err := briefLineOK(answer, facts)
		if err != nil {
			last = err
			continue
		}
		kept = briefKept{Day: day.Format("2006-01-02"), Facts: briefHash(facts), Text: line, Until: until, Model: d.computer(ctx, false).Model, At: time.Now().UnixMilli()}
		b, _ := json.Marshal(kept)
		return kept, d.k.KV.Put("ai", "brief", b)
	}
	return briefKept{}, fmt.Errorf("Its line couldn’t be used (%v): the plain line is shown instead.", last)
}

func (d *aiDoor) briefRoutes(mux *routeMux) {
	// GET: the line that is kept, and whether it still fits its day.
	// POST: write it now (Settings shows what the lock screen will say).
	mux.HandleFunc("/api/ai/brief", func(w http.ResponseWriter, r *http.Request) {
		l := d.k.Lock
		out := func(kept briefKept, err error) {
			day := briefDay(d.k.now())
			facts, _ := l.briefFacts(day)
			res := map[string]any{"day": day.Format("2006-01-02"), "on": l.briefWanted(), "text": "", "fits": false}
			if kept.Text != "" && kept.Day == day.Format("2006-01-02") {
				res["text"], res["model"], res["at"] = kept.Text, kept.Model, kept.At
				res["fits"] = kept.Facts == briefHash(facts)
			}
			if err != nil {
				res["error"] = err.Error()
			}
			writeJSON(w, res)
		}
		if r.Method != http.MethodPost {
			out(l.briefKeptLine(), nil)
			return
		}
		ctx, end := context.WithTimeout(r.Context(), 3*time.Minute)
		defer end()
		out(d.briefPrepare(ctx, d.k.now(), false))
	})
}
