package main

import (
	"fmt"
	"image"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"
)

// lifePet is talkPet's fox with nothing around it: no weather, a good battery.
func lifePet(t *testing.T) *Kernel {
	t.Helper()
	k := talkPet(t)
	_ = k.Pet.pin("none", false, false)
	_ = k.Pet.pinPower("fine", false)
	petContent(t, k)
	return k
}

// petNewsNow looks for news at this moment, whenever it looked last.
func petNewsNow(k *Kernel) *petLife {
	k.Pet.mu.Lock()
	defer k.Pet.mu.Unlock()
	k.Pet.looked, k.Pet.lookedDay = time.Time{}, ""
	return k.Pet.lifeLook(k.Pet.load(), k.Pet.now())
}

func petLineNow(k *Kernel) string {
	k.Pet.mu.Lock()
	defer k.Pet.mu.Unlock()
	return k.Pet.lifeLine(k.Pet.load(), k.Pet.now())
}

func petOneOf(s string, l []string, book string, n int) bool {
	for i := range l {
		if s == petFill(l, i, book, n) {
			return true
		}
	}
	return false
}

func newsIDs(l *petLife) string {
	out := []string{}
	for _, n := range l.News {
		out = append(out, n.ID)
	}
	return strings.Join(out, ",")
}

// ------------------------------------------------------------ the day's news

func TestPetLifeNews(t *testing.T) {
	k := lifePet(t)
	day := func(back int) string { return k.Pet.now().AddDate(0, 0, -back).Format(petDay) }
	log := func(n int) map[string]any {
		l := map[string]any{}
		for i := 0; i < n; i++ {
			l[day(i)] = true
		}
		return l
	}
	app := func(id, name string) {
		dir := filepath.Join(k.Root, "apps", id)
		_ = os.MkdirAll(dir, 0o755)
		_ = os.WriteFile(filepath.Join(dir, "manifest.json"), []byte(mustJSON(map[string]any{"id": id, "name": name, "version": "1.0.0", "entry": "index.html"})), 0o644)
		_ = os.WriteFile(filepath.Join(dir, "index.html"), []byte("<p>hi"), 0o644)
	}
	app("org.test.old", "Old App")
	putKV(t, k, "habits", "items", []map[string]any{{"id": "h1", "name": "Walk", "log": log(9)}, {"id": "h2", "name": "Tea", "log": log(40)}})
	// what was there before it looked for the first time is no news
	if l := petNewsNow(k); len(l.News) != 0 || !l.Begun {
		t.Fatalf("on the first look: %+v", l)
	}
	if s := petLineNow(k); s != "" {
		t.Errorf("nothing is new, and it says %q", s)
	}
	raw, _ := k.KV.Get("pet", "life")
	st, _ := os.Stat(kvFileOf(k, "pet"))
	for i := 0; i < 30; i++ {
		petAdd(k, time.Minute)
		petNewsNow(k)
	}
	if again, _ := k.KV.Get("pet", "life"); string(again) != string(raw) {
		t.Errorf("nothing is new, and it writes: %s", again)
	}
	if st != nil {
		if now, _ := os.Stat(kvFileOf(k, "pet")); now != nil && !now.ModTime().Equal(st.ModTime()) {
			t.Error("nothing is new, and its file was written")
		}
	}
	// a new app
	app("org.test.new", "Teapot")
	if l := petNewsNow(k); newsIDs(l) != "app:org.test.new" || !petOneOf(l.News[0].Text, petNewsApp, "Teapot", 0) {
		t.Errorf("a new app: %+v", l.News)
	}
	// the tenth time of a habit, the day it was ticked
	putKV(t, k, "habits", "items", []map[string]any{{"id": "h1", "name": "Walk", "log": log(10)}, {"id": "h2", "name": "Tea", "log": log(40)}})
	if l := petNewsNow(k); newsIDs(l) != "app:org.test.new,habit:h1" || !petOneOf(l.News[1].Text, petNewsTen, "Walk", 10) {
		t.Errorf("the tenth walk: %+v", l.News)
	}
	// a book read to its end, the sky
	petSet(t, k, func(s *petState) {
		s.Read = &petReading{Books: []petReadBook{{Title: "The Long Walk", At: k.Pet.now().UnixMilli()}}}
	})
	if l := petNewsNow(k); !strings.HasSuffix(newsIDs(l), ",done:The Long Walk") || !petOneOf(l.News[2].Text, petNewsDone, "The Long Walk", 0) || petLineNow(k) != l.News[2].Text {
		t.Errorf("a book is done: %+v; it says %q", l.News, petLineNow(k))
	}
	for sky, lines := range petNewsSky {
		_ = k.Pet.pin(sky, false, false)
		if l := petNewsNow(k); !strings.HasSuffix(newsIDs(l), ",sky:"+sky) || !petOneOf(l.News[len(l.News)-1].Text, lines, "", 0) {
			t.Errorf("%s: %+v", sky, l.News)
		}
	}
	// each once, also when it goes and comes, and never more than a day holds
	for i := 0; i < 5; i++ {
		_ = k.Pet.pin("none", false, false)
		petNewsNow(k)
		_ = k.Pet.pin("rain", false, false)
		petNewsNow(k)
	}
	l := petNewsNow(k)
	if strings.Count(newsIDs(l), "sky:rain") != 1 || len(l.News) > petLifeMost {
		t.Errorf("rain after rain: %s", newsIDs(l))
	}
	for _, n := range l.News {
		if err := petSpeaksWell(n.Text); err != nil {
			t.Errorf("%s: %q: %v", n.ID, n.Text, err)
		}
	}
	// it is said for a few hours, and tomorrow is another day
	_ = k.Pet.pin("none", false, false)
	petGo(k, "21:30")
	if s := petLineNow(k); s != "" {
		t.Errorf("six hours later it still says %q", s)
	}
	petNext(k, 1, "09:00")
	if l := petNewsNow(k); len(l.News) != 0 {
		t.Errorf("the next day: %+v", l.News)
	}
	// a low battery comes before all of it
	_ = k.Pet.pinPower("low", false)
	if s := petLineNow(k); !petOneOf(s, petNewsLow, "", 0) {
		t.Errorf("the battery is low: %q", s)
	}
	_ = k.Pet.pinPower("fine", false)
	// what may not be looked at is no news
	_ = k.Settings.Merge(map[string]any{"pet": map[string]any{"sees": map[string]any{"habits": false}}})
	putKV(t, k, "habits", "items", []map[string]any{{"id": "h1", "name": "Walk", "log": log(30)}})
	if l := petNewsNow(k); len(l.News) != 0 {
		t.Errorf("the habits are not its business: %+v", l.News)
	}
	// nor is anything, in the Kids profile
	_ = k.Settings.Merge(map[string]any{"kids": map[string]any{"on": true, "apps": []any{"pet"}}})
	_ = k.Pet.pin("snow", true, false)
	if l := petNewsNow(k); len(l.News) != 0 {
		t.Errorf("for a child: %+v", l.News)
	}
}

func kvFileOf(k *Kernel, app string) string {
	f, _ := k.KV.file(app, "life")
	return f
}

// The morning after a hard day it was told of, whose birthday it is, what is
// on today: that comes first, the whole day long.
func TestPetLifeKnowsTheDay(t *testing.T) {
	k := lifePet(t)
	petNewsNow(k)
	petTell(t, k, "I'm so sad today")
	petNext(k, 1, "05:30")
	if l := petNewsNow(k); strings.Contains(newsIDs(l), "hard") {
		t.Errorf("in the middle of the night: %+v", l.News)
	}
	petGo(k, "09:00")
	petContent(t, k)
	l := petNewsNow(k)
	if newsIDs(l) != "hard" || !petOneOf(l.News[0].Text, petNewsHard, "", 0) || petLineNow(k) != l.News[0].Text {
		t.Errorf("the morning after: %+v", l.News)
	}
	petNext(k, 1, "09:00")
	petContent(t, k)
	if l = petNewsNow(k); len(l.News) != 0 {
		t.Errorf("two days after: %+v", l.News)
	}
	x := petTell(t, k, "My sister's birthday is on 6 January")
	if _, err := k.Pet.talkDo(petTalkIn{Keep: x.ID, Yes: true}); err != nil {
		t.Fatal(err)
	}
	x = petTell(t, k, "I have an exam tomorrow at 15:00")
	if _, err := k.Pet.talkDo(petTalkIn{Keep: x.ID, Yes: true}); err != nil {
		t.Fatal(err)
	}
	petNext(k, 1, "09:00")
	petContent(t, k)
	petNewsNow(k)
	if s := petLineNow(k); !strings.Contains(s, "sister’s birthday today") {
		t.Errorf("on 6 January it says %q", s)
	}
	if v := petTalkOf(t, k, ""); !strings.Contains(v.Lines[0].Text, "sister’s birthday today") {
		t.Errorf("and in the talk %q", v.Lines[0].Text)
	}
	petGo(k, "20:00")
	petContent(t, k)
	if s := petLineNow(k); !strings.Contains(s, "birthday") {
		t.Errorf("in the evening it has forgotten the day: %q", s)
	}
}

// ------------------------------------------------------------ its notes in the Journal

func TestPetLifeNotes(t *testing.T) {
	k := lifePet(t)
	note := func(day string) string {
		k.Pet.mu.Lock()
		k.Pet.looked, k.Pet.lookedDay = time.Time{}, ""
		k.Pet.mu.Unlock()
		out, err := k.Pet.noteOf(day)
		if err != nil {
			t.Fatal(err)
		}
		if out["note"] == nil {
			return ""
		}
		if out["name"] != "Pip" {
			t.Errorf("whose note is it: %v", out)
		}
		return out["note"].(string)
	}
	today := func() string { return k.Pet.now().Format(petDay) }
	if s := note(today()); s != "" {
		t.Fatalf("a day like any other: %q", s)
	}
	petTell(t, k, "I'm so sad today")
	hard := today()
	if s := note(hard); !petOneOf(s, petNoteHard, "", 0) {
		t.Errorf("a hard day: %q", s)
	}
	// one a day: a book that ends the same day leaves none beside it
	petSet(t, k, func(s *petState) {
		s.Read = &petReading{Books: []petReadBook{{Title: "The Long Walk", At: k.Pet.now().UnixMilli()}}}
	})
	if s := note(hard); !petOneOf(s, petNoteHard, "", 0) {
		t.Errorf("a book ended on it: %q", s)
	}
	petNext(k, 1, "16:00")
	petSet(t, k, func(s *petState) {
		s.Read.Books = append(s.Read.Books, petReadBook{Title: "Another One", At: k.Pet.now().UnixMilli()})
	})
	done := today()
	if s := note(done); !petOneOf(s, petNoteDone, "Another One", 0) {
		t.Errorf("the day a book ended: %q", s)
	}
	// a line that was marked: one, and none for some days after
	mark := func(id, text string) {
		books := map[string]any{"documents/walden.epub": map[string]any{"title": "Walden", "author": "Thoreau", "l": []map[string]any{{"id": id, "p": 1, "u": 1, "n": len(text), "text": text, "pct": 3, "at": k.Pet.now().UnixMilli()}}}}
		putKV(t, k, "library", "highs", books)
	}
	petNext(k, 1, "16:00")
	mark("a", "short")
	if s := note(today()); s != "" {
		t.Errorf("two words marked: %q", s)
	}
	mark("b", "I went to the woods because I wished to live deliberately,")
	marked := today()
	if s := note(marked); !petOneOf(s, petNoteMark, "I went to the woods because I wished to live deliberately", 0) || petSpeaksWell(s) != nil {
		t.Errorf("a line was marked: %q", s)
	}
	petNext(k, 2, "16:00")
	mark("c", "Rather than love, than money, than fame, give me truth.")
	if s := note(today()); s != "" {
		t.Errorf("two days after a note about a line, another: %q", s)
	}
	petNext(k, petNoteRest, "16:00")
	mark("d", "Rather than love, than money, than fame, give me truth.")
	if s := note(today()); !strings.Contains(s, "give me truth") {
		t.Errorf("a week on: %q", s)
	}
	// the days before keep theirs; thrown away, one is gone for good
	if note(hard) == "" || note(done) == "" || note(marked) == "" {
		t.Errorf("the notes of the days before: %q, %q, %q", note(hard), note(done), note(marked))
	}
	if err := k.Pet.noteDrop(today()); err != nil {
		t.Fatal(err)
	}
	if s := note(today()); s != "" {
		t.Errorf("thrown away, and back: %q", s)
	}
	if raw, _ := k.KV.Get("pet", "life"); strings.Contains(string(raw), "give me truth") {
		t.Error("thrown away, and its words are still kept")
	}
	if err := k.Pet.noteDrop(today()); petCode(err) != 404 {
		t.Errorf("thrown away twice: %v", err)
	}
	// its switch, Quiet, the Kids profile: none is shown
	for name, m := range map[string]map[string]any{"switched off": {"pet": map[string]any{"notes": false}}, "Quiet": {"pet": map[string]any{"quiet": true}}, "Kids": {"kids": map[string]any{"on": true, "apps": []any{"pet", "journal"}}}} {
		_ = k.Settings.Merge(m)
		if s := note(hard); s != "" {
			t.Errorf("%s: %q", name, s)
		}
		if name == "Kids" {
			if err := k.Pet.noteDrop(hard); petCode(err) != 403 {
				t.Errorf("a child throws one away: %v", err)
			}
		}
		_ = k.Settings.Merge(map[string]any{"pet": map[string]any{"notes": true, "quiet": false}, "kids": map[string]any{"on": false}})
	}
	// it never writes among its owner's own words
	if raw, _ := k.KV.Get("journal", "entries"); len(raw) > 4 {
		t.Errorf("the journal itself: %s", raw)
	}
}

// ------------------------------------------------------------ beside the clock

// A whole day of its company: a picture and a line at every half hour, asleep
// at night and never by day, in the kitchen for its meals, and out where it
// was sent.
func TestPetLifeCompany(t *testing.T) {
	k := newTestKernel(t)
	if _, err := k.Pet.company(300, 300); petCode(err) != 409 {
		t.Errorf("nobody: %v", err)
	}
	k = lifePet(t)
	petGo(k, "2027-01-04 00:10")
	petSet(t, k, func(s *petState) { s.Seen, s.Touched = 0, 0 })
	was, pics, places := "", 0, map[string]bool{}
	for i := 0; i < 48; i++ {
		petContent(t, k)
		v, err := k.Pet.company(600, 500)
		if err != nil {
			t.Fatal(err)
		}
		hm := k.Pet.now().Format("15:04")
		line, pic := fmt.Sprint(v["line"]), fmt.Sprint(v["picture"])
		if err := petSpeaksWell(line); err != nil || !strings.HasPrefix(pic, "<svg") || !strings.Contains(pic, `width="600"`) {
			t.Errorf("%s: %q, %v; the picture %.60s", hm, line, err, pic)
		}
		if n := v["next"].(int64); n <= 0 || n > 30*60*1000+1 {
			t.Errorf("%s: it changes in %d ms", hm, n)
		}
		h := k.Pet.now().Hour()
		// (at nine it is sleepy, and falls asleep when nobody comes for a while)
		if asleep := v["asleep"] == true; h != 21 && asleep != (h > 21 || h < 7) {
			t.Errorf("%s: asleep %v", hm, asleep)
		}
		if h == 12 && k.Pet.now().Minute() < 30 && !petOneOf(line, []string{strings.Replace(petBeside["eat"][0], "%s", "Pip", 1), strings.Replace(petBeside["eat"][1], "%s", "Pip", 1)}, "", 0) {
			t.Errorf("%s, its soup: %q", hm, line)
		}
		if pic != was {
			pics++
		}
		was = pic
		p, _ := petHour(k.Pet.now(), "")
		places[p] = true
		petAdd(k, 30*time.Minute)
	}
	if pics < 8 || len(places) < 4 {
		t.Errorf("%d pictures in a day, in %d places", pics, len(places))
	}
	if v, err := k.Pet.company(0, 0); err != nil || v["picture"] != nil || v["line"] == "" {
		t.Errorf("without a size: %v, %v", v, err)
	}
	// rain keeps it in
	if p, _ := petHour(time.Date(2027, 1, 4, 14, 0, 0, 0, time.Local), "rain"); p == "garden" {
		t.Error("out in the rain")
	}
	// ill it is ill, whatever the hour
	petGo(k, k.Pet.now().Format(petDay)+" 12:10")
	petContent(t, k)
	petSet(t, k, func(s *petState) {
		s.Sick, s.Found, s.Well, s.Missed, s.Back, s.Glad = "cold", true, k.Pet.now().Add(9*time.Hour).UnixMilli(), 0, 0, 0
	})
	if v, _ := k.Pet.company(300, 300); !strings.Contains(fmt.Sprint(v["line"]), "cold") {
		t.Errorf("with a cold at noon: %v", v["line"])
	}
}

// ------------------------------------------------------------ over an edge, and on the lock screen

func TestPetLifePeeks(t *testing.T) {
	// each of the ten: its head fills the strip from side to side and stands on
	// its lower edge, with both its eyes above it
	for _, kd := range petKinds {
		for _, age := range []string{"child", "grown"} {
			raw := petHead(144, petLook{Kind: kd.ID, Age: age}, "over the edge")
			var w, h int
			if _, err := fmt.Sscanf(raw[strings.Index(raw, `width="`):], `width="%d" height="%d"`, &w, &h); err != nil || w != 144 || h < 40 || h > 200 {
				t.Fatalf("%s: %d x %d, %v", kd.ID, w, h, err)
			}
			g, err := svgRasterTones([]byte(raw), w, h)
			if err != nil {
				t.Fatal(kd.ID, err)
			}
			b := petInkOn(g)
			if b.Min.X > 5 || b.Max.X < w-5 || b.Max.Y < h-1 || b.Min.Y > h/6 {
				t.Errorf("%s, %s: its ink is %v of %d x %d", kd.ID, age, b, w, h)
			}
		}
	}
	if petHead(144, petLook{Kind: "dragon"}, "") != "" && petHeadPart["dragon"] != 0 {
		t.Error("a head of nobody")
	}
	k := newTestKernel(t)
	if v := k.Pet.peeks(144); len(v) != 0 {
		t.Errorf("nobody looks over the edge: %v", v)
	}
	k = lifePet(t)
	there := func(what string, want bool) {
		t.Helper()
		if v := k.Pet.peeks(144); (len(v) > 0) != want {
			t.Errorf("%s: there %v", what, len(v) > 0)
		}
	}
	there("in the afternoon", true)
	_ = k.Settings.Merge(map[string]any{"pet": map[string]any{"quiet": true}})
	there("on Quiet", false)
	_ = k.Settings.Merge(map[string]any{"pet": map[string]any{"quiet": false}})
	petSet(t, k, func(s *petState) {
		s.Sick, s.Well, s.Missed, s.Back, s.Glad = "cold", k.Pet.now().Add(time.Hour).UnixMilli(), 0, 0, 0
	})
	there("ill", false)
	petContent(t, k)
	there("well again", true)
	petGo(k, "23:30")
	petSet(t, k, func(s *petState) { s.Seen = k.Pet.now().Add(-5 * time.Hour).UnixMilli(); s.Touched = s.Seen })
	there("asleep", false)
}

func TestPetLifeByTheClock(t *testing.T) {
	k := lifePet(t)
	real := time.Now()
	at := func(hm string) (petLook, bool, bool) {
		petGo(k, k.Pet.now().Format(petDay)+" "+hm)
		petContent(t, k)
		return k.Lock.petByClock(time.Now())
	}
	left := map[bool]int{}
	for _, c := range [][2]string{{"07:30", "glad"}, {"08:40", "glad"}, {"10:00", "calm"}, {"12:20", "eating"}, {"13:00", "calm"}, {"14:10", "playing"}, {"15:10", "calm"}, {"16:10", "playing"}, {"18:00", "calm"}, {"19:05", "eating"}} {
		look, side, ok := at(c[0])
		if !ok || look.Mood != c[1] || look.Wish != "" || look.Kind != "fox" {
			t.Errorf("at %s: %v, %+v", c[0], ok, look)
		}
		left[side]++
	}
	if left[true] < 3 || left[false] < 3 {
		t.Errorf("it stands on one side only: %v", left)
	}
	petGo(k, "23:40")
	petSet(t, k, func(s *petState) { s.Seen = k.Pet.now().Add(-5 * time.Hour).UnixMilli(); s.Touched = s.Seen })
	if look, _, ok := k.Lock.petByClock(time.Now()); !ok || look.Mood != "asleep" {
		t.Errorf("at night: %v, %+v", ok, look)
	}
	petGo(k, k.Pet.now().AddDate(0, 0, 1).Format(petDay)+" 13:00")
	petContent(t, k)
	// what keeps it away
	for name, m := range map[string]map[string]any{
		"its switch":          {"pet": map[string]any{"clock": false}},
		"Quiet":               {"pet": map[string]any{"quiet": true}},
		"its card below":      {"lockscreen": map[string]any{"widget": "pet"}},
		"the Kids profile":    {"kids": map[string]any{"on": true, "apps": []any{"pet"}}},
		"behind the App lock": {"appLock": map[string]any{"apps": []any{"pet"}}},
	} {
		if name == "behind the App lock" {
			if err := k.setAppLockPin("1357"); err != nil {
				t.Fatal(err)
			}
			_ = k.setAppLock([]string{"pet"})
		}
		_ = k.Settings.Merge(m)
		if _, _, ok := k.Lock.petByClock(time.Now()); ok {
			t.Errorf("%s doesn't keep it away", name)
		}
		_ = k.Settings.Merge(map[string]any{"pet": map[string]any{"clock": true, "quiet": false}, "lockscreen": map[string]any{"widget": "none"}, "kids": map[string]any{"on": false}, "appLock": map[string]any{"apps": []any{}}})
		if _, _, ok := k.Lock.petByClock(time.Now()); !ok {
			t.Fatalf("after %s it stays away", name)
		}
	}
	// drawn: beside the clock, on its line, clear of the digits at their widest and
	// of the margin, on every face but Minimal, with 24 hours and with 12
	const W, H = 1072, 1448
	for _, st := range []string{"tab", "big", "ink", "minimal", "classic"} {
		for _, h24 := range []bool{true, false} {
			_ = k.Settings.Merge(map[string]any{"clock24h": h24, "lockscreen": map[string]any{"style": st, "enabled": true, "widget": "none", "showTasks": false, "showEvents": false, "quoteHighlights": false, "brief": false}, "pet": map[string]any{"clock": false}})
			none, ok := k.Lock.Render(W, H).(*image.Gray)
			if !ok {
				t.Fatal("no lock screen")
			}
			_ = k.Settings.Merge(map[string]any{"pet": map[string]any{"clock": true}})
			with := k.Lock.Render(W, H).(*image.Gray)
			d := differs(none, with, 0)
			if time.Now().Minute() != real.Minute() && !d.Empty() && d.Dx() > 300 { // (the minute turned between the two)
				real = time.Now()
				_ = k.Settings.Merge(map[string]any{"pet": map[string]any{"clock": false}})
				none = k.Lock.Render(W, H).(*image.Gray)
				_ = k.Settings.Merge(map[string]any{"pet": map[string]any{"clock": true}})
				with = k.Lock.Render(W, H).(*image.Gray)
				d = differs(none, with, 0)
			}
			name := st + ", 24 hours " + strconv.FormatBool(h24)
			if st == "minimal" {
				if !d.Empty() {
					t.Errorf("%s: it stands there: %v", name, d)
				}
				continue
			}
			if d.Empty() {
				continue // (no room beside those digits)
			}
			if d.Dx() > 180 || d.Dy() > 260 || d.Min.X < 40 || d.Max.X > W-40 {
				t.Errorf("%s: it takes %v", name, d)
			}
			// (what was there before it: nothing but paper)
			base := none.GrayAt(d.Min.X, d.Min.Y).Y
			for y := d.Min.Y; y < d.Max.Y; y++ {
				for x := d.Min.X - 12; x < d.Max.X+12; x++ {
					if none.GrayAt(x, y).Y != base {
						t.Fatalf("%s: over something at %d, %d", name, x, y)
					}
				}
			}
		}
	}
}

// ------------------------------------------------------------ in a book, and our story

func TestPetLifeMinds(t *testing.T) {
	k := lifePet(t)
	srv := httptest.NewServer(k.Routes())
	defer srv.Close()
	say := func(path, name string, end bool) string {
		t.Helper()
		code, m := petCall(t, srv.URL, "POST", "/api/pet/minds", map[string]any{"path": path, "name": name, "end": end})
		if code != 200 {
			t.Fatalf("%s: %d %v", name, code, m)
		}
		return fmt.Sprint(m["text"])
	}
	// one opinion of somebody for a whole book, in other words each time
	ops := map[int]bool{}
	for _, name := range []string{"Marlow", "Ana", "Tomé", "Old Ben", "Lis"} {
		first, again, end := say("a.epub", name, false), say("a.epub", name, false), say("a.epub", name, true)
		is := -1
		for i, m := range petMinds {
			if first == strings.Replace(m[0], "%s", name, 1) && again == strings.Replace(m[1], "%s", name, 1) && end == strings.Replace(m[2], "%s", name, 1) {
				is = i
			}
		}
		if is < 0 {
			t.Errorf("%s: %q, then %q, at last %q", name, first, again, end)
		}
		ops[is] = true
	}
	if len(ops) != 5 {
		t.Errorf("it thinks the same of two of five: %v", ops)
	}
	for _, name := range []string{"F1", "F2", "F3"} {
		say("a.epub", name, false)
	}
	if s := say("a.epub", "Ninth", false); s != "" {
		t.Errorf("a ninth of one book: %q", s)
	}
	if s := say("b.epub", "Marlow", false); s == "" || strings.Contains(s, "again") {
		t.Errorf("somebody of that name in another book: %q", s)
	}
	_, m := petCall(t, srv.URL, "GET", "/api/pet/minds?path="+url.QueryEscape("a.epub"), nil)
	if l, _ := m["minds"].([]any); len(l) != petMindsNames {
		t.Errorf("%d of the book are kept", len(l))
	}
	for i := 0; i < petMindsBooks+3; i++ {
		say("book"+strconv.Itoa(i), "Marlow", false)
	}
	if l := k.Pet.mindsLoad(); len(l) != petMindsBooks || l[0].Path == "a.epub" {
		t.Errorf("%d books kept, the first %s", len(l), l[0].Path)
	}
	for _, bad := range []map[string]any{{"path": "", "name": "Marlow"}, {"path": "a", "name": "x"}, {"path": "a", "name": "<b>Marlow"}, {"path": "a", "name": strings.Repeat("n", 25)}, {"path": "a", "name": "100%"}} {
		if code, _ := petCall(t, srv.URL, "POST", "/api/pet/minds", bad); code != 400 {
			t.Errorf("%v: %d", bad, code)
		}
	}
	// asked about somebody in the book in hand, it says what it thinks
	petSet(t, k, func(s *petState) {
		s.Read = &petReading{Book: &petBookNow{Path: "book5", Title: "A Story", At: k.Pet.now().UnixMilli()}}
	})
	if a := petTell(t, k, "what do you think about Marlow?"); !strings.Contains(a.Text, "Marlow") || a.Wait {
		t.Errorf("of somebody in our book: %+v", a)
	}
}

func TestPetLifeStory(t *testing.T) {
	k := lifePet(t)
	type story struct {
		Days    int
		Entries []petStoryLine
		Numbers []struct{ Label, Value string }
		Week    bool
		Then    int
		Now     int
	}
	tell := func() story {
		t.Helper()
		out, err := k.Pet.story()
		if err != nil {
			t.Fatal(err)
		}
		var v story
		if err := jsonInto(out, &v); err != nil {
			t.Fatal(err)
		}
		return v
	}
	v := tell()
	if len(v.Entries) < 2 || v.Entries[0].Text != "An egg came to live on this Kindle." || !strings.HasPrefix(v.Entries[1].Text, "Pip hatched.") || v.Days != 3 || v.Week {
		t.Fatalf("the first days: %+v", v)
	}
	x := petTell(t, k, "I love liquorice")
	_, _ = k.Pet.talkDo(petTalkIn{Keep: x.ID, Yes: true})
	petGo(k, "2028-02-20 12:00")
	petContent(t, k)
	petSet(t, k, func(s *petState) {
		s.Strokes = 77
		s.Read = &petReading{Pages: 900}
		for i := 0; i < 5; i++ {
			s.Read.Books = append(s.Read.Books, petReadBook{Title: "Book " + strconv.Itoa(i+1), At: k.Pet.now().AddDate(0, 0, i-90).UnixMilli()})
		}
	})
	v = tell()
	all := ""
	for i, e := range v.Entries {
		if err := petSpeaksWell(strings.ReplaceAll(e.Text, "'", "’")); err != nil {
			t.Errorf("%q: %v", e.Text, err)
		}
		if i > 0 && e.Day < v.Entries[i-1].Day {
			t.Errorf("%s stands after %s", e.Day, v.Entries[i-1].Day)
		}
		all += e.Day + " " + e.Text + "\n"
	}
	for _, want := range []string{"100 days together.", "1 year together.", "We had our first talk.", "I love liquorice", "We finished our first book: “Book 1”.", "Our 5th book: “Book 5”.", "was grown up."} {
		if strings.Count(all, want) != 1 {
			t.Errorf("%q stands there %d times:\n%s", want, strings.Count(all, want), all)
		}
	}
	nums := map[string]string{}
	for _, n := range v.Numbers {
		nums[n.Label] = n.Value
	}
	if !v.Week || v.Then != 1 || v.Now < 1 || nums["Talks"] != "1" || nums["Books finished"] != "5" || nums["Pages read"] != "900" || nums["Cuddles"] == "" || nums["Games played"] != "" {
		t.Errorf("in numbers: %+v, then %d, now %d", nums, v.Then, v.Now)
	}
	// struck out, it is gone from the story too
	if _, err := k.Pet.knowsDo(petKnowsIn{Strike: "told"}); err != nil {
		t.Fatal(err)
	}
	for _, e := range tell().Entries {
		if strings.Contains(e.Text, "liquorice") {
			t.Errorf("struck out, and in the story: %q", e.Text)
		}
	}
}

// ------------------------------------------------------------ what it picks up

// Its night follows its owner's reading, and what they play most is what it
// wishes for; struck out or not to be looked at, neither.
func TestPetLifePicksUp(t *testing.T) {
	k := lifePet(t)
	bed := func(reads []int) int {
		petSet(t, k, func(s *petState) { s.ReadsAt = reads })
		from, _ := k.Pet.bedtime(k.Pet.now())
		return from / 60
	}
	for _, c := range []struct {
		reads []int
		want  int
	}{{nil, 21}, {[]int{0, 0, 40, 0}, 21}, {[]int{100, 20, 10, 0}, 21}, {[]int{10, 10, 90, 5}, 22}, {[]int{10, 10, 90, 60}, 23}} {
		if got := bed(c.reads); got != c.want {
			t.Errorf("read at %v: to bed at %d, wanted %d", c.reads, got, c.want)
		}
	}
	_ = k.Settings.Merge(map[string]any{"pet": map[string]any{"sees": map[string]any{"reading": false}}})
	if got := bed([]int{10, 10, 90, 60}); got != 21 {
		t.Errorf("it may not look at the reading: to bed at %d", got)
	}
	_ = k.Settings.Merge(map[string]any{"pet": map[string]any{"sees": map[string]any{"reading": true}}})
	if _, err := k.Pet.knowsDo(petKnowsIn{Strike: "reads"}); err != nil {
		t.Fatal(err)
	}
	if from, _ := k.Pet.bedtime(k.Pet.now()); from != 21*60 {
		t.Errorf("struck out: to bed at %d", from/60)
	}
	s := &petState{Games: map[string]*petScore{"pairs": {Played: 2}, "ball": {Played: 1}}}
	if g := s.ownGame(); g != "" {
		t.Errorf("after two rounds: %q", g)
	}
	s.Games["pairs"].Played = 5
	if g := s.ownGame(); g != petDiaryGame("pairs") || g == "" {
		t.Errorf("after five: %q", g)
	}
}

// What to read next: more by who wrote the last, then who its owner said they
// like, then whom they read most, then the newest; and nothing by somebody
// they don't like.
func TestPetSuggestsWhoYouLike(t *testing.T) {
	shelf := []FileEntry{
		{Name: "n.epub", Path: "n", Title: "Newest", Author: "Nora New"},
		{Name: "l.epub", Path: "l", Title: "The Left Hand", Author: "Ursula Le Guin"},
		{Name: "h.epub", Path: "h", Title: "Horrid", Author: "Hugo Horrid"},
		{Name: "a.epub", Path: "a", Title: "Second", Author: "Ann Author"},
		{Name: "s.epub", Path: "s", Title: "Short name", Author: "Jo Li"},
	}
	told := []toldThing{{Text: "I love Le Guin."}, {Text: "I can't stand Hugo Horrid."}, {Text: "I like li of all things."}}
	likes, not := petAuthorsOf(told, shelf)
	if len(likes) != 1 || likes[0].Name != "Ursula Le Guin" || likes[0].Why != "You told me you like Ursula Le Guin" || !not["Hugo Horrid"] || len(not) != 1 {
		t.Fatalf("liked: %+v, not: %v", likes, not)
	}
	first := append([]petAuthor{{"Ann Author", "More by Ann Author"}}, likes...)
	var got []string
	for i := 0; i < 4; i++ {
		n := petSuggestFor(shelf, map[string]bool{}, first, not, i)
		got = append(got, n.Title+": "+n.Why)
	}
	if s := strings.Join(got, "; "); s != "Second: More by Ann Author; The Left Hand: You told me you like Ursula Le Guin; Newest: The newest on your shelf; Short name: Waiting on your shelf" {
		t.Error(s)
	}
	if n := petSuggestFor(shelf[2:3], nil, nil, not, 0); n != nil {
		t.Errorf("only somebody they can't stand: %+v", n)
	}
}

// What it counts about its owner, each from its own app and behind its own
// switch.
func TestPetCounts(t *testing.T) {
	k := lifePet(t)
	now := k.Pet.now()
	on := func(wd time.Weekday, n int) []string {
		var l []string
		for d := now.AddDate(0, 0, -1); len(l) < n; d = d.AddDate(0, 0, -1) {
			if d.Weekday() == wd {
				l = append(l, d.Format(petDay))
			}
		}
		return l
	}
	log := map[string]any{}
	for i := 0; i < 14; i++ {
		log[now.AddDate(0, 0, -i).Format(petDay)] = true
	}
	putKV(t, k, "habits", "items", []map[string]any{{"id": "h", "name": "Evening walk", "log": log}})
	var foc, todo, evs []map[string]any
	for _, d := range on(time.Tuesday, 5) {
		foc = append(foc, map[string]any{"date": d, "minutes": 60})
	}
	for _, d := range on(time.Friday, 6) {
		todo = append(todo, map[string]any{"title": "x", "done": true, "doneAt": d}, map[string]any{"title": "y", "done": true, "doneAt": d})
	}
	for _, d := range on(time.Wednesday, 5) {
		for i := 0; i < 3; i++ {
			evs = append(evs, map[string]any{"id": d + strconv.Itoa(i), "title": "Meeting", "date": d, "time": fmt.Sprintf("%02d:00", 9+i), "end": fmt.Sprintf("%02d:30", 9+i)})
		}
	}
	putKV(t, k, "focus", "log", foc)
	putKV(t, k, "todo", "items", todo)
	putKV(t, k, "calendar", "events", evs)
	k.Pet.rep = func() (ReadingReport, readingLog) {
		return ReadingReport{Books: []ReadingBook{{Path: "1", Title: "A", Author: "Ann Author"}, {Path: "2", Title: "B", Author: "Ann Author"}, {Path: "3", Title: "C", Author: "Bo"}}, Finished: []ReadingBook{{Path: "4", Title: "D", Author: "Ann Author"}}}, readingLog{}
	}
	want := map[string]string{
		"author": "You read more by Ann Author than by anybody else.", "habit": "“Evening walk” is the habit you keep best: 14 of the last 30 days.",
		"focus": "You focus most on Tuesdays.", "done": "Friday is the day you get most things done.", "busy": "Wednesday is your fullest day.",
	}
	v := knowsOf(t, k)
	for id, text := range want {
		if v.fact(id) != text {
			t.Errorf("%s: %q", id, v.fact(id))
		}
		_ = k.Settings.Merge(map[string]any{"pet": map[string]any{"sees": map[string]any{petFactSees[id]: false}}})
		if s := knowsOf(t, k).fact(id); s != "" {
			t.Errorf("%s: not to be looked at, and it says %q", id, s)
		}
		_ = k.Settings.Merge(map[string]any{"pet": map[string]any{"sees": map[string]any{petFactSees[id]: true}}})
		if _, err := k.Pet.knowsDo(petKnowsIn{Strike: id}); err != nil {
			t.Fatal(err)
		}
		if w := knowsOf(t, k); w.fact(id) != "" || !w.gone(id) {
			t.Errorf("%s struck out: %q", id, w.fact(id))
		}
	}
}
