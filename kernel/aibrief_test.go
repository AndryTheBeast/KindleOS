package main

import (
	"context"
	"encoding/json"
	"fmt"
	"image"
	"image/png"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func seedForecast(k *Kernel, days ...Day) {
	key := fmt.Sprintf("%.3f,%.3f,%s", k.Settings.Float("location.lat"), k.Settings.Float("location.lon"), k.Settings.String("units"))
	k.Weather.mu.Lock()
	k.Weather.cache[key] = cachedWeather{data: &Forecast{Temp: 11, Text: "Cloudy", Icon: "cloud", IsDay: true, Daily: days, Updated: time.Now().Unix()}, at: time.Now()}
	k.Weather.mu.Unlock()
}

func TestBriefLineIsCheckedAgainstTheFacts(t *testing.T) {
	facts := "Day: Thursday, 17 December\nWeather: partly cloudy, high 15°, low 9°, 40% chance of rain\nFirst event: 09:30 Dentist\nTasks due: 2\n"
	for _, c := range []struct{ answer, want, why string }{
		{"Partly cloudy, up to 15°. Dentist at 09:30; 2 tasks due.", "Partly cloudy, up to 15°. Dentist at 09:30; 2 tasks due.", ""},
		{"  \"A mild day, 9° to 15°, and the dentist at 9:30\"\nWant more?", "A mild day, 9° to 15°, and the dentist at 9:30.", ""}, // (9 is 09; its first line; a full stop)
		{"**A grey day with the dentist in it.**", "A grey day with the dentist in it.", ""},
		{"Sunny and 31°, with the dentist at 09:30.", "", "the number 31 is not among the facts"},
		{"Two tasks, and 3 meetings.", "", "the number 3 is not among the facts"},
		{"Fine.", "", "no line"},
		{"", "", "no line"},
		{strings.Repeat("A day like any other. ", 6), "", "letters"},
	} {
		got, err := briefLineOK(c.answer, facts)
		if got != c.want || (err == nil) != (c.why == "") || err != nil && !strings.Contains(err.Error(), c.why) {
			t.Errorf("%q: %q, %v", c.answer, got, err)
		}
	}
}

func TestBriefInSentences(t *testing.T) {
	k, pc := newPC(t)
	l := k.Lock
	// (a forecast keeps no day that is over: "the 16th" is today, "the 17th" tomorrow)
	t0 := time.Now()
	at := func(d, h, m int) time.Time {
		return time.Date(t0.Year(), t0.Month(), t0.Day()+d-16, h, m, 0, 0, time.Local)
	}
	ymd := func(d int) string { return at(d, 0, 0).Format("2006-01-02") }
	seedForecast(k, Day{Date: ymd(16), Max: 12.4, Min: 7, Text: "Cloudy"}, Day{Date: ymd(17), Max: 15.2, Min: 8.6, Text: "Partly cloudy", Rain: 40})
	putKV(t, k, "calendar", "events", []map[string]any{
		{"title": "Lunch", "date": ymd(17), "time": "13:00"},
		{"title": "Dentist", "date": ymd(17), "time": "09:30"},
		{"title": "Holiday", "date": ymd(17), "allDay": true},
		{"title": "Another day", "date": ymd(18), "time": "08:00"},
	})
	putKV(t, k, "todo", "items", []map[string]any{{"id": "1", "text": "Overdue", "due": ymd(14)}, {"id": "2", "text": "That day", "due": ymd(17)}, {"id": "3", "text": "Later", "due": ymd(19)}})
	// the facts of the day, and nothing else
	facts, until := l.briefFacts(at(17, 0, 0))
	if facts != "Day: "+at(17, 0, 0).Format("Monday, 2 January")+"\nWeather: partly cloudy, high 15°, low 9°, 40% chance of rain\nAll day: Holiday\nFirst event: 09:30 Dentist\nOther events that day: 1\nTasks due: 2\n" || until != "09:30" {
		t.Fatalf("%q until %q", facts, until)
	}
	// off: nothing is asked for, nothing is shown
	ctx := context.Background()
	if line := l.briefLine(at(17, 8, 0), false); line != "" {
		t.Fatal(line)
	}
	k.Settings.Merge(map[string]any{"lockscreen": map[string]any{"brief": true, "briefAI": true}})
	// the evening before: written for tomorrow, checked, kept
	kept, err := k.Door.briefPrepare(ctx, at(16, 20, 0), true)
	if err != nil || kept.Day != ymd(17) || kept.Text != "Partly cloudy, up to 15°. The dentist is at 09:30, and 2 tasks are due." || kept.Until != "09:30" || kept.Model != "Stand-in Small" {
		t.Fatalf("%+v %v", kept, err)
	}
	a := pc.asked[0]
	if a.System != briefSystem || a.last() != "The facts:\n"+strings.TrimSpace(facts) || a.Max != 60 || len(pc.asked) != 1 {
		t.Errorf("what the computer was asked: %+v", a)
	}
	if strings.Contains(a.last(), "Overdue") || strings.Contains(a.last(), "Lunch") || strings.Contains(a.last(), "Another day") {
		t.Error("more than the facts went to the computer")
	}
	// still true: the computer isn't asked again
	if _, err := k.Door.briefPrepare(ctx, at(16, 21, 0), true); err != nil || len(pc.asked) != 1 {
		t.Errorf("asked again for a line that is kept: %d %v", len(pc.asked), err)
	}
	// that evening it isn't on the lock screen; the preview shows what the morning will
	if l.briefLine(at(16, 21, 0), false) != "" || l.briefLine(at(16, 21, 0), true) != kept.Text {
		t.Error("the evening before")
	}
	// the morning: with the computer off and no Wi-Fi, the line is there
	pc.set("away")
	if line := l.briefLine(at(17, 8, 0), false); line != kept.Text {
		t.Errorf("in the morning: %q", line)
	}
	if b := l.briefNow(at(17, 8, 0), false); b == nil || b.Line != kept.Text || b.EvTitle != "Dentist" {
		t.Errorf("the brief: %+v", b)
	}
	// its first event begins: it has had its time
	if l.briefLine(at(17, 9, 30), false) != "" || l.briefLine(at(17, 9, 29), false) == "" {
		t.Error("when the dentist begins")
	}
	// a task is ticked off: the line would lie, the plain one stands there
	putKV(t, k, "todo", "items", []map[string]any{{"id": "1", "text": "Overdue", "due": ymd(14), "done": true}, {"id": "2", "text": "That day", "due": ymd(17)}})
	if line := l.briefLine(at(17, 8, 0), false); line != "" {
		t.Errorf("after a task was ticked off: %q", line)
	}
	if b := l.briefNow(at(17, 8, 0), false); b == nil || b.Line != "" || b.Due != 1 {
		t.Errorf("the plain brief: %+v", b)
	}
	// and with the computer away nothing better can be had: said, and nobody looks for the computer
	if _, err := k.Door.briefPrepare(ctx, at(17, 8, 0), true); err == nil || !strings.Contains(err.Error(), "doesn’t answer") {
		t.Errorf("the computer is away: %v", err)
	}
	// the computer is back: a new line from the new facts (the stand-in still says 2: refused, twice, and the old one stays away)
	pc.set("")
	n := len(pc.asked)
	if _, err := k.Door.briefPrepare(ctx, at(17, 8, 0), true); err == nil || !strings.Contains(err.Error(), "the number 2 is not among the facts") || len(pc.asked) != n+2 {
		t.Errorf("a line with a number of yesterday: %v, asked %d times", err, len(pc.asked)-n)
	}
	// a model that makes numbers up, once: asked again, and the second line is kept
	putKV(t, k, "todo", "items", []map[string]any{{"id": "1", "text": "Overdue", "due": ymd(14)}, {"id": "2", "text": "That day", "due": ymd(17)}})
	seedForecast(k, Day{Date: ymd(17), Max: 14.6, Min: 8.6, Text: "Partly cloudy"}) // (the forecast moved: the kept line no longer fits)
	if l.briefLine(at(17, 8, 0), false) != "" {
		t.Error("the forecast changed and the line stayed")
	}
	pc.mu.Lock()
	pc.how, pc.briefs = "brief-lies-once", 0
	pc.mu.Unlock()
	n = len(pc.asked)
	kept, err = k.Door.briefPrepare(ctx, at(17, 8, 0), false)
	if err != nil || kept.Day != ymd(17) || len(pc.asked) != n+2 || l.briefLine(at(17, 8, 0), false) != kept.Text {
		t.Errorf("asked again once: %+v %v, %d questions", kept, err, len(pc.asked)-n)
	}
	// always made up, or too long: given up after the second try, in words
	for how, why := range map[string]string{"brief-lies": "the number 47 is not among the facts", "brief-long": "letters"} {
		seedForecast(k, Day{Date: ymd(17), Max: 15, Min: float64(len(how)), Text: "Partly cloudy"}) // (other facts, so that it is asked)
		pc.set(how)
		n = len(pc.asked)
		if _, err := k.Door.briefPrepare(ctx, at(17, 8, 0), false); err == nil || !strings.Contains(err.Error(), why) || !strings.Contains(err.Error(), "the plain line is shown instead") || len(pc.asked) != n+2 {
			t.Errorf("%s: %v, %d questions", how, err, len(pc.asked)-n)
		}
		if l.briefLine(at(17, 8, 0), false) != "" {
			t.Errorf("%s: a line is shown", how)
		}
	}
	// nothing to say: no forecast, and both apps locked
	k2 := newTestKernel(t)
	if err := k2.setAppLockPin("2580"); err != nil {
		t.Fatal(err)
	}
	_ = k2.setAppLock([]string{"todo", "calendar"})
	if facts, _ := k2.Lock.briefFacts(at(17, 0, 0)); facts != "" {
		t.Errorf("nothing to say, and yet: %q", facts)
	}
	_ = k2.setAppLock([]string{"calendar"})
	if facts, _ := k2.Lock.briefFacts(at(17, 0, 0)); facts != "Day: "+at(17, 0, 0).Format("Monday, 2 January")+"\nTasks due: 0\n" {
		t.Errorf("the Calendar locked: %q", facts)
	}
	// the page's way to it
	pc.set("")
	seedForecast(k, Day{Date: time.Now().Format("2006-01-02"), Max: 15, Min: 9, Text: "Partly cloudy"}, Day{Date: time.Now().AddDate(0, 0, 1).Format("2006-01-02"), Max: 15, Min: 9, Text: "Partly cloudy"})
	putKV(t, k, "calendar", "events", []map[string]any{{"title": "Dentist", "date": briefDay(time.Now()).Format("2006-01-02"), "time": "09:30"}})
	putKV(t, k, "todo", "items", []map[string]any{{"id": "1", "text": "One", "due": ymd(1)}, {"id": "2", "text": "Two", "due": ymd(2)}})
	mux := newRouteMux()
	k.Door.routes(mux)
	call := func(method string) map[string]any {
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest(method, "/api/ai/brief", nil))
		var out map[string]any
		_ = json.Unmarshal(w.Body.Bytes(), &out)
		return out
	}
	if got := call("POST"); got["text"] != "Partly cloudy, up to 15°. The dentist is at 09:30, and 2 tasks are due." || got["fits"] != true || got["on"] != true || got["error"] != nil {
		t.Errorf("POST: %v", got)
	}
	if got := call("GET"); got["text"] == "" || got["fits"] != true {
		t.Errorf("GET: %v", got)
	}
}

// The line in words stands where the plain line stood, in every style: on one
// line or two around the same middle; too long for two, the plain one.
func TestBriefSentenceIsDrawnInItsPlace(t *testing.T) {
	k := newTestKernel(t)
	l := k.Lock
	k.Settings.Merge(map[string]any{"lockscreen": map[string]any{"brief": true, "briefAI": true}})
	atNoon(t, k)
	putKV(t, k, "calendar", "events", []map[string]any{{"title": "Dentist", "date": k.now().Format("2006-01-02"), "time": "23:58"}})
	keep := func(text string) {
		facts, _ := l.briefFacts(k.now())
		b, _ := json.Marshal(briefKept{Day: k.now().Format("2006-01-02"), Facts: briefHash(facts), Text: text})
		_ = k.KV.Put("ai", "brief", b)
	}
	// the ink of a line: where its picture differs from one with a single dot in the line's place
	ink := func(g, dot *image.Gray) (top, bottom, left, right int) {
		top, left = -1, g.Rect.Dx()
		for y := 0; y < g.Rect.Dy(); y++ {
			for x := 0; x < g.Rect.Dx(); x++ {
				if g.GrayAt(x, y).Y != dot.GrayAt(x, y).Y {
					if top < 0 {
						top = y
					}
					bottom = y
					left, right = min(left, x), max(right, x)
				}
			}
		}
		return
	}
	// one line as it is, one line a little smaller (in the cards), and two lines everywhere
	short, shrunk := "A grey day, and the dentist late.", "Partly cloudy, up to 15°. The dentist is at 23:58, and nothing is due before."
	two := "Partly cloudy, up to 15°. The dentist is at 23:58, and after it there is nothing else in the whole day."
	long := strings.Repeat("A day like any other, with a dentist in it. ", 5)
	for _, style := range []string{"tab", "classic", "minimal", "big", "ink", "word"} {
		k.Settings.Merge(map[string]any{"lockscreen": map[string]any{"style": style}})
		// all of a style's pictures from one minute: the clock's figures are ink too
		pic := map[string]*image.Gray{}
		for try := 0; ; try++ {
			at := k.now().Format("15:04")
			for _, text := range []string{"", long, "·", short, shrunk, two} {
				if text == "" {
					_ = k.KV.Delete("ai", "brief")
				} else {
					keep(text)
				}
				pic[text] = l.render(1072, 1448, true).(*image.Gray)
			}
			if k.now().Format("15:04") == at {
				break
			}
			if try == 5 {
				t.Fatalf("%s: six pictures take longer than a minute", style)
			}
		}
		plain, dot := pic[""], pic["·"]
		same := func(a, b *image.Gray) bool { return string(a.Pix) == string(b.Pix) }
		if !same(plain, pic[long]) {
			t.Errorf("%s: a line too long for two lines was drawn", style)
		}
		// the plain line's own ink: the sentence stands around the same middle
		pt, pb, _, _ := ink(plain, dot)
		for _, text := range []string{short, shrunk, two} {
			g := pic[text]
			if same(plain, g) {
				t.Errorf("%s: %q isn't drawn", style, text)
				continue
			}
			if dir := os.Getenv("KOS_BRIEF_PICS"); dir != "" { // for the eye: go test -run TestBriefSentenceIsDrawn with a folder here
				f, _ := os.Create(filepath.Join(dir, style+"-"+map[string]string{short: "one", shrunk: "shrunk", two: "two"}[text]+".png"))
				_ = png.Encode(f, g.SubImage(image.Rect(0, 1448-420, 1072, 1448)))
				_ = f.Close()
			}
			top, bottom, left, right := ink(g, dot)
			across, down := (left+right-1071)/2, (top+bottom)/2-(pt+pb)/2
			t.Logf("%-8s %-6s ink x %d–%d (%+d px off the middle), y %d–%d (%d high; its middle %+d px from the plain line's, which is y %d–%d)",
				style, map[string]string{short: "one", shrunk: "shrunk", two: "two"}[text], left, right, across, top, bottom, bottom-top+1, down, pt, pb)
			if across < -2 || across > 2 {
				t.Errorf("%s %q: its ink is %d px off the middle (%d to %d)", style, text, across, left, right)
			}
			if down < -5 || down > 5 {
				t.Errorf("%s %q: its ink stands %d px off the plain line's middle", style, text, down)
			}
			if h := bottom - top + 1; text == two && (h < 55 || h > 96) || text == short && h > 50 {
				t.Errorf("%s %q: %d px high (%d to %d)", style, text, h, top, bottom)
			}
		}
	}
}

// atNoon puts the kernel where it is noon now: run at 23:58, a test whose event
// is at 23:58 today found it no longer ahead (28 Dec 2026).
func atNoon(t testing.TB, k *Kernel) {
	t.Helper()
	zone := "Etc/GMT"
	if by := 12 - time.Now().UTC().Hour(); by != 0 {
		zone = fmt.Sprintf("Etc/GMT%+d", -by) // (its signs are the other way round)
	}
	if err := k.Settings.Set("timezone", zone); err != nil || k.now().Hour() != 12 {
		t.Fatalf("%s: %v, it is %s there", zone, err, k.now().Format("15:04"))
	}
}
