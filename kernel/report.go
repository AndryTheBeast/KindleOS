package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"

	"github.com/AndryTheBeast/KindleOS/kernel/reportkey"
)

// Reports: a bug, an idea or a feature, written on the Kindle and sent to
// KindleOS's developer (ui/js/report.js, Settings › Support). Each becomes an
// issue in a private repository of its own, as Songate's reports do.
//
//	GET  /api/report          {can, why, next, waiting, sent, crash}
//	POST /api/report/preview  what was filled in → {id, title, body}: the very
//	                          text that would go, and nothing is sent
//	POST /api/report/send     {id} → sends that text, or keeps it till it can go
//	POST /api/report/take     {id} → takes a waiting one back, to change or drop
//
// The key stays here and never reaches the page. At most one report goes every
// five minutes; without Wi-Fi it waits. The simulator and the self-test write
// each report into data/reports instead. What KindleOS adds by itself is facts()
// below; nothing else, and no name of a book, a note, a task, a file, a place
// or a network. Of the log only lines known to hold none go along (knownLog).

const (
	reportRepo  = "AndryTheBeast/KindleOS-reports"
	reportPace  = 5 * time.Minute
	reportMost  = 5 // waiting at once
	reportCrash = 30 * 24 * time.Hour
)

var reportKey = "" // set by the build, scrambled (kernel/reportkey)

type Report struct {
	ID    string   `json:"id"`
	Kind  string   `json:"kind"` // bug | idea | feature
	Title string   `json:"title"`
	Body  string   `json:"body"`
	At    int64    `json:"at"`              // when it was written, ms
	Error string   `json:"error,omitempty"` // why it hasn't gone yet
	N     int      `json:"n,omitempty"`     // its number, once sent
	In    reportIn `json:"in"`              // what was filled in, to change it
}

// reportIn is the form.
type reportIn struct {
	Kind    string `json:"kind"`
	Title   string `json:"title"`
	What    string `json:"what"`
	Steps   string `json:"steps"`
	Often   string `json:"often"`
	Part    string `json:"part"`
	Crashes bool   `json:"crashes"`
	Log     bool   `json:"log"`
}

type crashSeen struct {
	At   int64  `json:"at"`
	What string `json:"what"`
}

type reportState struct {
	Waiting []Report    `json:"waiting"`
	Sent    []Report    `json:"sent"` // the last 20, without their text
	Last    int64       `json:"last"` // when one went, ms
	Crashes []crashSeen `json:"crashes"`
}

type Reports struct {
	k      *Kernel
	key    string
	client *http.Client
	mu     sync.Mutex
	st     reportState
	shown  map[string]Report // previews, by id
	tries  int
	poke   chan struct{}
}

func NewReports(k *Kernel) *Reports {
	r := &Reports{k: k, key: reportkey.Open(reportKey), client: &http.Client{Timeout: 40 * time.Second}, shown: map[string]Report{}, poke: make(chan struct{}, 1)}
	if b, err := os.ReadFile(r.path()); err == nil {
		_ = json.Unmarshal(b, &r.st)
	}
	return r
}

func (r *Reports) path() string { return filepath.Join(r.k.Root, "config", "reports.json") }

func (r *Reports) save() {
	b, _ := json.Marshal(r.st)
	if err := writeFileAtomic(r.path(), b, 0o600); err != nil {
		log.Printf("reports: %v", err)
	}
}

// Crash keeps when KindleOS ended by itself, for a report about it.
func (r *Reports) Crash(what string) {
	r.mu.Lock()
	r.st.Crashes = append(r.st.Crashes, crashSeen{At: time.Now().UnixMilli(), What: what})
	if n := len(r.st.Crashes); n > 50 {
		r.st.Crashes = r.st.Crashes[n-50:]
	}
	r.save()
	r.mu.Unlock()
}

// notice offers to report the last crash, for a day, if the owner wants that.
func (r *Reports) notice(now time.Time) *notice {
	r.mu.Lock()
	defer r.mu.Unlock()
	n := len(r.st.Crashes)
	if n == 0 || !r.k.Settings.Bool("reports.offer", true) || now.Sub(time.UnixMilli(r.st.Crashes[n-1].At)) > 24*time.Hour {
		return nil
	}
	c := r.st.Crashes[n-1]
	return &notice{ID: fmt.Sprintf("crash:%d", c.At), Kind: "report", Title: "KindleOS closed by itself", Body: "Tap to tell its developer", At: c.At,
		App: "settings", Params: map[string]any{"section": "report", "kind": "bug", "crash": true, "only": true}}
}

// ---------------------------------------------------------------- the text

var reportKinds = map[string][2]string{"bug": {"Bug", "bug"}, "idea": {"Idea", "enhancement"}, "feature": {"Feature", "enhancement"}}

func cutTo(s string, n int) string {
	s = strings.TrimSpace(strings.ReplaceAll(s, "\r", ""))
	if q := []rune(s); len(q) > n {
		return strings.TrimSpace(string(q[:n])) + "…"
	}
	return s
}

func (r *Reports) compose(in reportIn, now time.Time) (Report, error) {
	k, ok := reportKinds[in.Kind]
	if !ok {
		return Report{}, errors.New("a report is a bug, an idea or a feature")
	}
	in.Title, in.What, in.Steps = strings.Join(strings.Fields(cutTo(in.Title, 120)), " "), cutTo(in.What, 4000), cutTo(in.Steps, 4000)
	in.Part, in.Often = strings.Join(strings.Fields(cutTo(in.Part, 60)), " "), cutTo(in.Often, 40)
	if in.Title == "" {
		return Report{}, errors.New("give it a title first")
	}
	if in.What == "" {
		return Report{}, errors.New("say a little more about it first")
	}
	var b strings.Builder
	b.WriteString(in.What + "\n")
	if in.Kind == "bug" {
		if in.Steps != "" {
			b.WriteString("\n**What to do to see it**\n\n" + in.Steps + "\n")
		}
		if in.Often != "" {
			b.WriteString("\n**How often:** " + in.Often + "\n")
		}
	}
	if in.Part != "" {
		b.WriteString("\n**Where:** " + in.Part + "\n")
	}
	b.WriteString("\n**This KindleOS**\n\n" + r.facts())
	if in.Kind == "bug" && in.Crashes {
		b.WriteString("\n**Closed by itself in the last 30 days**\n\n" + r.crashes(now))
	}
	if in.Kind == "bug" && in.Log {
		b.WriteString("\n**KindleOS’s last messages**\n\n```\n" + r.messages(40) + "```\n")
	}
	return Report{ID: newToken()[:12], Kind: in.Kind, Title: "[" + k[0] + "] " + in.Title, Body: b.String(), At: now.UnixMilli(), In: in}, nil
}

// facts is all KindleOS adds to a report by itself.
func (r *Reports) facts() string {
	k, s := r.k, r.k.Settings
	st := k.Dev.Status()
	yes := func(on bool) string {
		if on {
			return "on"
		}
		return "off"
	}
	build := Version
	if b := k.build(); b != "" {
		build += " (" + b + ")"
	}
	out := "- KindleOS " + build + "\n- " + st.Model + ", firmware " + st.Firmware + "\n"
	if m, ok := memFacts()["MemAvailable"].(int); ok {
		out += fmt.Sprintf("- Free memory now: %d MB\n", m)
	}
	out += fmt.Sprintf("- Text %d%%, bigger tap targets %s, font %s, theme %s\n", int(s.Float("textScale")*100+0.5), yes(s.Bool("bigTargets", false)), known(s.String("font")), known(s.String("theme")))
	out += "- Scrolling: " + map[bool]string{true: "page by page", false: "follows the finger"}[s.String("scrollMode") == "pages"] + "\n"
	boot, _ := k.bootState()["on"].(bool)
	out += "- Free memory " + yes(s.Bool("freeMemory", false)) + ", start with the Kindle " + yes(boot) + "\n"
	return out
}

// known lets a setting's own word pass and nothing else.
func known(s string) string {
	if regexp.MustCompile(`^[a-z]{1,12}$`).MatchString(s) {
		return s
	}
	return "other"
}

func (r *Reports) crashes(now time.Time) string {
	r.mu.Lock()
	defer r.mu.Unlock()
	out := ""
	for _, c := range r.st.Crashes {
		if at := time.UnixMilli(c.At); now.Sub(at) < reportCrash {
			out += "- " + at.Format("2006-01-02 15:04") + ": " + c.What + "\n"
		}
	}
	if out == "" {
		return "Never.\n"
	}
	return out
}

// messages is the last n lines of kosd's log that are known to hold nothing
// of the owner's.
func (r *Reports) messages(n int) string {
	t, err := tailFile(filepath.Join(r.k.Root, "logs", "kosd.log"), 3000)
	if err != nil {
		return "(no messages)\n"
	}
	var out []string
	for _, l := range strings.Split(t, "\n") {
		if l = knownLog(l); l != "" {
			out = append(out, l)
		}
	}
	if len(out) > n {
		out = out[len(out)-n:]
	}
	if len(out) == 0 {
		return "(none that may be sent)\n"
	}
	return strings.Join(out, "\n") + "\n"
}

// The lines of kosd's log a report may hold: # is a number, ~ a time such as
// 1m30s. Every other line stays on the Kindle, also one that a later version
// adds and nobody thought of here.
var logLines = strings.Split(`kosd: the Kindle's browser crashed under KindleOS; starting it again
kosd: the Kindle's browser crashed under KOReader; it starts again when KOReader closes
kosd: the Kindle's browser was ended by an update; its script opens KindleOS
kosd: KindleOS crashed again (# times in ~); not starting it again
kosd: KindleOS hasn't asked for anything in ~: its browser hangs; ending it (the crash watch starts it again)
kosd: ended the hung browser (#)
kosd: ended the page's browser (#)
kosd: the page's browser has ended; starting it again
kosd: the page's browser (#) doesn't end when asked
kosd: the page takes # MB
kosd: the page takes # MB: asking it to begin anew
kosd: the page takes # MB and doesn't answer: ending its browser (the crash watch opens KindleOS again)
battery saver: idle for ~, turning Wi-Fi off
full screen: no statusbar job on this firmware; the Kindle's bar stays
koreader: opening
lipc-daemon: ended a copy of it frozen for # minutes
lipc-daemon: its copies keep freezing; only restarting the Kindle helps
lipc-daemon: no frozen copy left (ended #)
locked: joined the Wi-Fi, way #
locked: no Wi-Fi after # s
locked: online after # s, everything fetched after # s
lockscreen: drawn in # ms (picture #, waited #, show #)
lockscreen: shown again after the lock
lockscreen: shown just as it unlocked: the shell repaints
lockscreen: the Kindle was already locked when kosd started
lockscreen: unlocked while drawing (# ms): not shown
popups: on again
stock: KindleOS hasn't answered for ~
stock: the framework is ready after # s
stock: the framework runs, but didn't say it's ready in ~
update: the list's signature is wrong: nothing taken from it`, "\n")

// Lines that begin so say that something went wrong, and then whatever the
// Kindle or a server answered: only the beginning goes.
var logStarts = []string{"auto backup: ", "backup push: ", "battery log: ", "battery saver: wifi off: ", "battery saver: wifi on: ", "claude: ", "dict: ", "full screen: ",
	"koreader: ", "locked: the forecast: ", "locked: waking the Wi-Fi service: ", "lockscreen: ", "lock picture: ", "popups: ", "power: ", "rates: ", "rtc: ", "screen: ", "stock: ", "store: ", "update: ", "wikipack: "}

var (
	logStamp  = regexp.MustCompile(`^\d{4}/\d\d/\d\d \d\d:\d\d:\d\d `)
	logKnown  = logPatterns()
	logPanic  = regexp.MustCompile(`^([a-zA-Z -]{2,30}: )?panic: runtime error: (index out of range \[-?\d+\]( with length \d+)?|slice bounds out of range \[[\d:]*\]( with (capacity|length) \d+)?|invalid memory address or nil pointer dereference|integer divide by zero)`)
	logFrame  = regexp.MustCompile(`^(main|runtime|sync|time|net/http|github\.com/AndryTheBeast/KindleOS/kernel(/\w+)*)\.[\w.()*]+\(`)
	logSource = regexp.MustCompile(`^\t(?:\S*/)?(kernel(?:/\w+)*/\w+\.go:\d+)`)
)

func logPatterns() []*regexp.Regexp {
	var out []*regexp.Regexp
	for _, l := range logLines {
		p := regexp.QuoteMeta(l)
		p = strings.ReplaceAll(strings.ReplaceAll(p, "#", `-?\d+(\.\d+)?`), "~", `[0-9.]+(ms|µs|[hms])([0-9.hms]*)`)
		out = append(out, regexp.MustCompile("^"+p+"$"))
	}
	return out
}

// knownLog is a line of the log as a report may hold it; "" leaves it out.
func knownLog(line string) string {
	at := logStamp.FindString(line)
	l := strings.TrimPrefix(line, at)
	if at == "" { // the lines under a panic: which function, which line of ours
		if m := logFrame.FindString(l); m != "" {
			return "  " + strings.TrimSuffix(m, "(")
		}
		if m := logSource.FindStringSubmatch(l); m != nil {
			return "    " + m[1]
		}
		return ""
	}
	if m := logPanic.FindString(l); m != "" {
		return at + m
	}
	for _, p := range logKnown {
		if p.MatchString(l) {
			return line
		}
	}
	for _, s := range logStarts {
		if strings.HasPrefix(l, s) {
			return at + s + "(not sent)"
		}
	}
	return ""
}

// ---------------------------------------------------------------- sending

func (r *Reports) can() (bool, string) {
	if r.k.Sim || r.key != "" {
		return true, ""
	}
	return false, "This copy of KindleOS was built without the key that sends reports."
}

// next is when one may go, after the last.
func (r *Reports) next() time.Time { return time.UnixMilli(r.st.Last).Add(reportPace) }

// Run sends what waits: at once when it can go, else when the Wi-Fi is back
// and the pause is over.
func (r *Reports) Run() { r.RunCtx(context.Background()) }

func (r *Reports) RunCtx(ctx context.Context) {
	for {
		wait := time.Hour
		r.mu.Lock()
		n := len(r.st.Waiting)
		r.mu.Unlock()
		if n > 0 {
			wait = r.step(time.Now())
		}
		select {
		case <-ctx.Done():
			return
		case <-r.poke:
		case <-time.After(wait):
		}
	}
}

// step sends one waiting report if it can, and says when to look again.
func (r *Reports) step(now time.Time) time.Duration {
	r.mu.Lock()
	if len(r.st.Waiting) == 0 {
		r.mu.Unlock()
		return time.Hour
	}
	rep, next := r.st.Waiting[0], r.next()
	r.mu.Unlock()
	if ok, _ := r.can(); !ok {
		return time.Hour
	}
	if !r.k.Sim {
		if now.Before(next) {
			return next.Sub(now)
		}
		if !r.k.Dev.Status().Online {
			r.say(rep.ID, "")
			return time.Minute
		}
	}
	n, err := r.send(rep, now)
	r.mu.Lock()
	defer r.mu.Unlock()
	if err != nil {
		r.tries = min(r.tries+1, 6)
		r.fail(rep.ID, err.Error())
		return time.Minute << r.tries // 2, 4, 8 … 64 minutes
	}
	r.tries = 0
	r.drop(rep.ID)
	r.st.Last = now.UnixMilli()
	rep.N, rep.Body, rep.Error, rep.In = n, "", "", reportIn{}
	rep.At = now.UnixMilli()
	r.st.Sent = append([]Report{rep}, r.st.Sent...)
	if len(r.st.Sent) > 20 {
		r.st.Sent = r.st.Sent[:20]
	}
	r.save()
	r.k.Events.Publish("report", map[string]any{"id": rep.ID, "n": n})
	return time.Second
}

func (r *Reports) say(id, why string) { r.mu.Lock(); r.fail(id, why); r.mu.Unlock() }

// fail notes why it still waits (with the lock held).
func (r *Reports) fail(id, why string) {
	for i := range r.st.Waiting {
		if w := &r.st.Waiting[i]; w.ID == id && w.Error != why {
			w.Error = why
			r.save()
			r.k.Events.Publish("report", map[string]any{"id": id})
		}
	}
}

// drop takes one out of the waiting (with the lock held); nil: it isn't there.
func (r *Reports) drop(id string) *Report {
	for i, w := range r.st.Waiting {
		if w.ID == id {
			r.st.Waiting = append(append([]Report{}, r.st.Waiting[:i]...), r.st.Waiting[i+1:]...)
			return &w
		}
	}
	return nil
}

func (r *Reports) send(rep Report, now time.Time) (int, error) {
	if r.k.Sim {
		dir := filepath.Join(r.k.Root, "data", "reports")
		_ = os.MkdirAll(dir, 0o755)
		old, _ := filepath.Glob(filepath.Join(dir, "*.md"))
		n := len(old) + 1
		return n, writeFileAtomic(filepath.Join(dir, fmt.Sprintf("%03d.md", n)), []byte("# "+rep.Title+"\n\n"+rep.Body), 0o644)
	}
	return r.issue(rep)
}

// issue makes the report an issue of the reports' repository.
func (r *Reports) issue(rep Report) (int, error) {
	raw, _ := json.Marshal(map[string]any{"title": rep.Title, "body": rep.Body, "labels": []string{reportKinds[rep.Kind][1]}})
	req, err := http.NewRequest("POST", r.k.endpoint("github", githubAPI)+"/repos/"+reportRepo+"/issues", bytes.NewReader(raw))
	if err != nil {
		return 0, err
	}
	req.Header.Set("Authorization", "Bearer "+r.key)
	req.Header.Set("Accept", "application/vnd.github+json")
	req.Header.Set("X-GitHub-Api-Version", "2022-11-28")
	resp, err := r.client.Do(req)
	if err != nil {
		return 0, netErr(err)
	}
	defer resp.Body.Close()
	b, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	switch {
	case resp.StatusCode == 201:
		var out struct{ Number int }
		_ = json.Unmarshal(b, &out)
		return out.Number, nil
	case resp.StatusCode == 401 || resp.StatusCode == 404 || resp.StatusCode == 410:
		return 0, errors.New("this version’s way to send reports is closed: a newer KindleOS may have another")
	case resp.StatusCode == 403 || resp.StatusCode == 429:
		return 0, errors.New("GitHub takes no more reports for the moment")
	}
	return 0, saidNo{"GitHub", resp.StatusCode}
}

// ---------------------------------------------------------------- routes

func (r *Reports) routes(mux *routeMux) {
	mux.HandleFunc("/api/report", func(w http.ResponseWriter, q *http.Request) {
		ok, why := r.can()
		r.mu.Lock()
		out := map[string]any{"can": ok, "why": why, "sim": r.k.Sim, "next": r.next().UnixMilli(), "waiting": append([]Report{}, r.st.Waiting...), "sent": append([]Report{}, r.st.Sent...),
			"crashes": len(r.st.Crashes)}
		r.mu.Unlock()
		writeJSON(w, out)
	})
	mux.HandleFunc("/api/report/", func(w http.ResponseWriter, q *http.Request) {
		if q.Method != http.MethodPost {
			writeErr(w, 405, errors.New("POST it"))
			return
		}
		var in struct {
			ID string `json:"id"`
			reportIn
		}
		if err := json.NewDecoder(io.LimitReader(q.Body, 64<<10)).Decode(&in); err != nil {
			writeErr(w, 400, errors.New("that can’t be read as a report"))
			return
		}
		switch strings.TrimPrefix(q.URL.Path, "/api/report/") {
		case "preview":
			rep, err := r.compose(in.reportIn, r.k.now())
			if err != nil {
				writeErr(w, 400, err)
				return
			}
			r.mu.Lock()
			if len(r.shown) > 20 {
				r.shown = map[string]Report{}
			}
			r.shown[rep.ID] = rep
			r.mu.Unlock()
			writeJSON(w, rep)
		case "send":
			if ok, why := r.can(); !ok {
				writeErr(w, 409, errors.New(why))
				return
			}
			r.mu.Lock()
			rep, there := r.shown[in.ID]
			full := len(r.st.Waiting) >= reportMost
			if there && !full {
				delete(r.shown, in.ID)
				r.st.Waiting = append(r.st.Waiting, rep)
				r.save()
			}
			r.mu.Unlock()
			if !there {
				writeErr(w, 410, errors.New("that report isn’t kept any more: look at it again first"))
				return
			}
			if full {
				writeErr(w, 409, fmt.Errorf("%d reports wait already: they go when the Wi-Fi is there", reportMost))
				return
			}
			select {
			case r.poke <- struct{}{}:
			default:
			}
			writeJSON(w, map[string]any{"ok": true})
		case "take":
			r.mu.Lock()
			was := r.drop(in.ID)
			if was != nil {
				r.save()
			}
			r.mu.Unlock()
			if was == nil {
				writeErr(w, 410, errors.New("it isn’t waiting any more"))
				return
			}
			writeJSON(w, was.In)
		default:
			writeErr(w, 404, errors.New("no such thing"))
		}
	})
}
