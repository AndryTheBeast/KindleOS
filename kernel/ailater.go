package main

// What can wait. A question that nobody sits in front of (the pet's diary of
// the day, a book's notes) is kept on the Kindle until the computer can
// answer it: asked with the computer off or asleep, it waits; when the
// computer is back, it is answered, and the answer is kept until it is read.
//
//	POST   /api/ai/later {key, kind, system, text, shape, max, for}   keep a question (the same key again: in its place)
//	GET    /api/ai/later            what waits: {n, waiting: [{key, for, at}]}
//	GET    /api/ai/later?key=K      {key, waiting, text, error, model, at}
//	DELETE /api/ai/later?key=K      forget it, and its answer
//
// Only the computer's own model answers these: nothing that waits ever goes
// to a cloud. Nothing is asked while the Kindle sleeps (waitLoop).

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"regexp"
	"sort"
	"strings"
	"time"
	"unicode/utf8"
)

const (
	laterMost  = 24                  // questions kept at a time
	laterText  = 24000               // letters of one
	laterTries = 3                   // a question the model can't answer is given up after these
	laterKeep  = 14 * 24 * time.Hour // an answer nobody read goes after two weeks
)

var laterKey = regexp.MustCompile(`^[a-z0-9][a-z0-9._-]{0,63}$`)

type aiLater struct {
	Key   string `json:"key"` // who asks and what for: "pet.diary.2026-12-27"
	Ask   aiAsk  `json:"ask"`
	At    int64  `json:"at"`
	Tries int    `json:"tries,omitempty"`
}

type aiAnswer struct {
	Text  string `json:"text"`
	Error string `json:"error,omitempty"`
	Model string `json:"model,omitempty"`
	At    int64  `json:"at"`
}

func (d *aiDoor) laterList() []aiLater {
	var l []aiLater
	_ = d.k.KV.GetInto("ai", "later", &l)
	return l
}

func (d *aiDoor) laterSave(l []aiLater) error {
	b, _ := json.Marshal(l)
	return d.k.KV.Put("ai", "later", b)
}

func (d *aiDoor) answers() map[string]aiAnswer {
	var a map[string]aiAnswer
	_ = d.k.KV.GetInto("ai", "answers", &a)
	if a == nil {
		a = map[string]aiAnswer{}
	}
	return a
}

func (d *aiDoor) answersSave(a map[string]aiAnswer) {
	old := time.Now().Add(-laterKeep).UnixMilli()
	for k, v := range a {
		if v.At < old {
			delete(a, k)
		}
	}
	b, _ := json.Marshal(a)
	_ = d.k.KV.Put("ai", "answers", b)
}

// later keeps a question for the computer. The same key again takes the
// place of the one that waits, and of its answer.
func (d *aiDoor) later(key string, in aiAsk) error {
	in.Brain, in.Wait, in.Cloud, in.Tools, in.Tool = aiComputer, true, false, false, nil
	n := utf8.RuneCountInString(in.System) + utf8.RuneCountInString(in.Text)
	for _, m := range in.Messages {
		n += utf8.RuneCountInString(m.Text)
	}
	switch {
	case !laterKey.MatchString(key):
		return errors.New("A question that waits needs a name of small letters, digits, dots and dashes.")
	case n == 0:
		return errors.New("Nothing was asked.")
	case n > laterText:
		return errors.New("That is too much to keep for later.")
	}
	switch in.Kind {
	case "":
		in.Kind = "chat"
	case "chat", "sentence", "yesno", "json", "summary", "text":
	default:
		return errors.New("unknown kind " + in.Kind)
	}
	d.laterMu.Lock()
	defer d.laterMu.Unlock()
	list, at := d.laterList(), -1
	for i := range list {
		if list[i].Key == key {
			at = i
		}
	}
	job := aiLater{Key: key, Ask: in, At: time.Now().UnixMilli()}
	switch {
	case at >= 0:
		list[at] = job
	case len(list) >= laterMost:
		return errors.New("Too many questions are waiting for your computer already.")
	default:
		list = append(list, job)
	}
	if err := d.laterSave(list); err != nil {
		return err
	}
	if a := d.answers(); a[key].At != 0 {
		delete(a, key)
		d.answersSave(a)
	}
	d.nudge()
	return nil
}

// laterState: does it still wait, and what was answered.
func (d *aiDoor) laterState(key string) (waiting bool, ans aiAnswer) {
	d.laterMu.Lock()
	defer d.laterMu.Unlock()
	for _, j := range d.laterList() {
		waiting = waiting || j.Key == key
	}
	return waiting, d.answers()[key]
}

func (d *aiDoor) laterDrop(key string) {
	d.laterMu.Lock()
	defer d.laterMu.Unlock()
	list, out := d.laterList(), []aiLater{}
	for _, j := range list {
		if j.Key != key {
			out = append(out, j)
		}
	}
	if len(out) != len(list) {
		_ = d.laterSave(out)
	}
	if a := d.answers(); a[key].At != 0 {
		delete(a, key)
		d.answersSave(a)
	}
}

func (d *aiDoor) laterCount() int {
	d.laterMu.Lock()
	defer d.laterMu.Unlock()
	return len(d.laterList())
}

// laterRun asks the computer what waits, the oldest first. A computer that
// is off, asleep or not set up ends the round: everything goes on waiting,
// and no try is counted. A question the model itself can't answer is tried
// again in later rounds, then given up with what went wrong.
func (d *aiDoor) laterRun(ctx context.Context) (done int, err error) {
	d.laterMu.Lock()
	list := d.laterList()
	d.laterMu.Unlock()
	for _, job := range list {
		if pc := d.computer(ctx, false); !pc.Ready || pc.Away {
			if pc = d.computer(ctx, true); !pc.Ready || pc.Away {
				d.missed.Store(true)
				return done, errPCAway
			}
		}
		in := job.Ask
		in.quiet, in.Wait = true, true
		text, failed := d.once(ctx, in)
		if ctx.Err() != nil {
			return done, ctx.Err()
		}
		if failed != nil {
			if pc := d.computer(ctx, true); !pc.Ready || pc.Away || failed.Error() == errPCAway.Error() {
				d.missed.Store(true)
				return done, errPCAway // (it went away in the middle of things)
			}
		}
		d.laterMu.Lock()
		now, out, found := d.laterList(), []aiLater{}, false
		for _, j := range now {
			switch {
			case j.Key != job.Key:
				out = append(out, j)
			case j.At != job.At: // asked anew meanwhile: that one waits on
				out = append(out, j)
			case failed != nil && j.Tries+1 < laterTries:
				j.Tries++
				out = append(out, j)
			default:
				found = true
			}
		}
		_ = d.laterSave(out)
		if found {
			a := d.answers()
			ans := aiAnswer{Text: strings.TrimSpace(text), Model: d.computer(ctx, false).Model, At: time.Now().UnixMilli()}
			if failed != nil {
				ans.Text, ans.Error = "", failed.Error()
			}
			a[job.Key] = ans
			d.answersSave(a)
			done++
		}
		d.laterMu.Unlock()
	}
	return done, nil
}

// nudge: the loop looks now (a question was kept, or the computer is back).
func (d *aiDoor) nudge() {
	select {
	case d.kick <- struct{}{}:
	default:
	}
}

// reached: the computer answered something. If what waits had found it away,
// its turn is now.
func (d *aiDoor) reached() {
	if d.missed.CompareAndSwap(true, false) {
		d.nudge()
	}
}

// waitLoop does what can wait, while the Kindle is awake: the questions kept
// for later, and the morning line for the next morning (aibrief.go). A look
// every minute costs nothing; the computer is asked for what waits at most
// every two minutes, every ten after it was found away, and at once when it
// is reached again or a new question is kept.
func (d *aiDoor) waitLoop() {
	tick := time.NewTicker(time.Minute)
	defer tick.Stop()
	var tried, briefTried time.Time
	pace := 2 * time.Minute
	for {
		select {
		case <-tick.C:
		case <-d.kick:
			tried = time.Time{}
		}
		l := d.k.Lock
		if l == nil || l.isLocked() || !d.paired() || d.k.kidsOn() {
			continue
		}
		if d.laterCount() > 0 && time.Since(tried) >= pace {
			tried = time.Now()
			ctx, end := context.WithTimeout(context.Background(), 20*time.Minute)
			_, err := d.laterRun(ctx)
			end()
			if pace = 2 * time.Minute; err != nil {
				pace = 10 * time.Minute
			}
		}
		if l.briefWanted() && time.Since(briefTried) >= 30*time.Minute {
			day := briefDay(d.k.now())
			kept := l.briefKeptLine()
			if facts, _ := l.briefFacts(day); facts != "" && (kept.Day != day.Format("2006-01-02") || kept.Facts != briefHash(facts)) {
				briefTried = time.Now()
				ctx, end := context.WithTimeout(context.Background(), 5*time.Minute)
				_, _ = d.briefPrepare(ctx, d.k.now(), true)
				end()
			}
		}
	}
}

func (d *aiDoor) laterRoutes(mux *routeMux) {
	mux.HandleFunc("/api/ai/later", func(w http.ResponseWriter, r *http.Request) {
		if d.k.kidsOn() {
			writeErr(w, 403, errors.New("That isn’t in the Kids profile."))
			return
		}
		key := r.URL.Query().Get("key")
		switch r.Method {
		case http.MethodPost:
			var in struct {
				Key string `json:"key"`
				aiAsk
			}
			if err := readJSON(r, &in); err != nil {
				writeErr(w, 400, err)
				return
			}
			if err := d.later(in.Key, in.aiAsk); err != nil {
				writeErr(w, 400, err)
				return
			}
			writeJSON(w, map[string]any{"ok": true, "n": d.laterCount()})
		case http.MethodDelete:
			d.laterDrop(key)
			writeJSON(w, map[string]any{"ok": true, "n": d.laterCount()})
		default:
			if key != "" {
				waiting, a := d.laterState(key)
				writeJSON(w, map[string]any{"key": key, "waiting": waiting, "text": a.Text, "error": a.Error, "model": a.Model, "at": a.At})
				return
			}
			d.laterMu.Lock()
			list := d.laterList()
			d.laterMu.Unlock()
			sort.SliceStable(list, func(i, j int) bool { return list[i].At < list[j].At })
			out := []map[string]any{}
			for _, j := range list {
				out = append(out, map[string]any{"key": j.Key, "for": j.Ask.For, "at": j.At})
			}
			writeJSON(w, map[string]any{"n": len(out), "waiting": out})
		}
	})
}
