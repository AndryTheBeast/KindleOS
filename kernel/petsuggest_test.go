package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// Its quiet suggestions: by rules from the owner's own things, one a day at
// most, each only once, a kind can be switched off; none from an egg, asleep,
// kept to its room, behind the App lock, or of an app whoever holds the Kindle
// may not open; what was shown does not grow for ever, and goes with the pet.
func TestPetTips(t *testing.T) {
	k := newTestKernel(t)
	type M = map[string]any
	_ = k.Settings.Merge(M{"appLock": M{"apps": []any{}}, "autoBackup": true})
	put := func(app, key string, v any) {
		t.Helper()
		raw, _ := json.Marshal(v)
		if err := k.KV.Put(app, key, raw); err != nil {
			t.Fatal(err)
		}
	}
	if tip := k.Pet.tip(true); tip != nil {
		t.Fatalf("nobody lives here, and there is a suggestion: %+v", tip)
	}
	// an egg knows nothing yet
	petDo(t, k, petAsk{What: "choose", Kind: "fox", Name: "Pip"})
	put("todo", "items", []M{{"id": "old", "text": "Pay the rent", "done": false, "due": "2020-01-01"}})
	if tip := k.Pet.tip(true); tip != nil {
		t.Fatalf("an egg makes a suggestion: %+v", tip)
	}
	petDo(t, k, petAsk{What: "goodbye", Sure: true})
	hatched(t, k, "fox", "Pip")
	petAt(k, "10:00")
	awake := func() {
		petSet(t, k, func(s *petState) {
			s.Food, s.Rest, s.Clean, s.Fun, s.Close = 90, 90, 90, 90, 90
			s.Bed, s.Tucked, s.Nap = 0, false, false
			s.Seen, s.Touched = k.Pet.now().UnixMilli(), k.Pet.now().UnixMilli()
		})
	}
	awake()
	pnow := func() time.Time { return k.Pet.now() }
	d := func(n int) string { return pnow().AddDate(0, 0, n).Format(petDay) }
	day := func(n int) string { return petTipDay(pnow().AddDate(0, 0, n)) }
	kinds := func() string {
		var out []string
		for _, c := range k.Pet.tipsNow(pnow()) {
			out = append(out, c.Kind)
		}
		return strings.Join(out, ",")
	}
	none := func(why string) {
		t.Helper()
		if tip := k.Pet.tip(false); tip != nil {
			t.Fatalf("%s, and there is a suggestion: %+v", why, tip)
		}
	}
	next := func() { // the next morning, well and awake
		petAt(k, "10:00")
		awake()
	}

	// nothing to say: an empty Kindle
	put("todo", "items", []M{})
	if got := kinds(); got != "" {
		t.Fatalf("with nothing on the Kindle it would say: %s", got)
	}
	none("nothing on the Kindle")

	// --- each kind by its rule
	// a task: past its day by three days or more, the oldest; not one without a day, done, or of two days
	put("todo", "items", []M{
		{"id": "a", "text": "Two days", "done": false, "due": d(-2)},
		{"id": "b", "text": "No day", "done": false},
		{"id": "c", "text": "Done long ago", "done": true, "due": d(-30)},
		{"id": "e", "text": "Not a day", "done": false, "due": "soon"}})
	if got := kinds(); got != "" {
		t.Fatalf("no task has waited three days, and it would say: %s", got)
	}
	put("todo", "items", []M{
		{"id": "a", "text": "Three days", "done": false, "due": d(-3)},
		{"id": 7, "text": "Pay the rent", "done": false, "due": d(-9)},
		{"id": "c", "text": "Done long ago", "done": true, "due": d(-30)}})
	c := k.Pet.tipsNow(pnow())
	if len(c) != 2 || c[1].ID != "overdue:a" || c[0].ID != "overdue:7" || c[0].Line != "“Pay the rent” has waited since "+day(-9)+". Shall we look at it?" ||
		c[0].Title != "Pay the rent" || c[0].Sub != "To-Do · due "+day(-9) || c[0].App != "todo" || c[0].Params["id"] != float64(7) || c[0].Icon != "todo" {
		t.Fatalf("a task that has waited: %+v", c)
	}
	// a habit: six days running and not yet today; five, seven, or kept today are none
	run := func(from, to int, today bool) M {
		lg := M{}
		for i := from; i <= to; i++ {
			lg[d(-i)] = true
		}
		if today {
			lg[d(0)] = true
		}
		return lg
	}
	put("todo", "items", []M{})
	put("habits", "items", []M{
		{"id": "h5", "name": "Five", "log": run(1, 5, false)},
		{"id": "h7", "name": "Seven", "log": run(1, 7, false)},
		{"id": "h6t", "name": "Six and today", "log": run(1, 6, true)},
		{"id": "h6n", "name": "Six by number", "log": M{d(-1): 1, d(-2): 2, d(-3): 1, d(-4): 1, d(-5): 1, d(-6): 3, d(-7): 0}},
		{"id": "h6", "name": "Six", "log": run(1, 6, false)}})
	c = k.Pet.tipsNow(pnow())
	if len(c) != 1 || c[0].ID != "habit:h6n:"+d(0) || c[0].Line != "Six days of “Six by number” in a row. Today makes it a week." || c[0].Sub != "Habits · 6 days in a row" || c[0].App != "habits" {
		t.Fatalf("a habit a day short of a week: %+v", c)
	}
	put("habits", "items", []M{})
	// the book in hand: three days to sixty, between its first and last pages; never one of the simulator's samples
	read := func(days int) int64 { return pnow().AddDate(0, 0, -days).Add(-time.Hour).UnixMilli() }
	book := ReadingBook{Path: "documents/Emma.epub", Title: "Emma", Percent: 41.6, LastRead: read(5), Source: "kindleos"}
	bt := petBookTip(book, pnow())
	if bt == nil || bt.ID != "book:documents/Emma.epub:"+d(-5) || bt.Line != "“Emma” is waiting at 42 %. A page or two?" || bt.Sub != "Library · 42 % read · opened last 5 days ago" ||
		bt.App != "library" || bt.Params["only"] != true || bt.Params["open"].(map[string]any)["path"] != "documents/Emma.epub" {
		t.Fatalf("a book left lying: %+v", bt)
	}
	for why, b := range map[string]ReadingBook{
		"read two days ago":    {Path: "p", Title: "T", Percent: 40, LastRead: read(2), Source: "kindle"},
		"put down months ago":  {Path: "p", Title: "T", Percent: 40, LastRead: read(61), Source: "kindle"},
		"never opened":         {Path: "p", Title: "T", Percent: 40, Source: "kindle"},
		"hardly begun":         {Path: "p", Title: "T", Percent: 0.4, LastRead: read(5), Source: "kindle"},
		"at its last pages":    {Path: "p", Title: "T", Percent: 98.2, LastRead: read(5), Source: "kindle"},
		"without a title":      {Path: "p", Title: " ", Percent: 40, LastRead: read(5), Source: "kindle"},
		"one of the simulator": {Path: "p", Title: "T", Percent: 40, LastRead: read(5), Source: "sample"},
	} {
		if got := petBookTip(b, pnow()); got != nil {
			t.Errorf("a book %s is named: %+v", why, got)
		}
	}
	// the journal: a page six days ago is none, seven is one, never written is none, a page of the future does not count
	put("journal", "entries", M{d(-6): M{"text": "x"}})
	if got := kinds(); got != "" {
		t.Fatalf("a page six days ago, and it would say: %s", got)
	}
	put("journal", "entries", M{d(-7): M{"text": "x"}, d(-20): M{"text": "y"}, d(3): M{"text": "z"}, "prefs": M{}})
	c = k.Pet.tipsNow(pnow())
	if len(c) != 1 || c[0].ID != "journal:"+d(-7) || c[0].Line != "Your journal’s last page is from "+day(-7)+". A line about today?" || c[0].Title != "Write today’s page" || c[0].App != "journal" {
		t.Fatalf("a journal a week without a page: %+v", c)
	}
	put("journal", "entries", M{d(-80): M{"text": "x"}})
	if got := kinds(); got != "" {
		t.Fatalf("a journal given up months ago, and it would say: %s", got)
	}
	put("journal", "entries", M{})
	// backups: with the daily one on, nothing; off and none yet; off and a fresh one; off and an old one
	_ = k.Settings.Merge(M{"autoBackup": false})
	c = k.Pet.tipsNow(pnow())
	if len(c) != 1 || c[0].Kind != "backup" || c[0].Line != "Daily backups are off, and nothing is backed up yet." || c[0].App != "settings" || c[0].Params["section"] != "backup" || c[0].Title != "Backup & restore" || c[0].ID != "backup:"+pnow().Format("2006-01") {
		t.Fatalf("no backup yet: %+v", c)
	}
	_ = os.MkdirAll(k.backupDir(), 0o755)
	file := filepath.Join(k.backupDir(), "manual-1.json")
	if !validBackupName("manual-1.json") {
		t.Fatal("the test's backup has a name that is none")
	}
	_ = os.WriteFile(file, []byte("{}"), 0o644)
	if got := kinds(); got != "" {
		t.Fatalf("a backup of today, and it would say: %s", got)
	}
	old := time.Now().AddDate(0, 0, -20)
	_ = os.Chtimes(file, old, old)
	c = k.Pet.tipsNow(pnow())
	if len(c) != 1 || c[0].Line != "Daily backups are off, and the last one is from "+petTipDay(old)+"." {
		t.Fatalf("an old backup: %+v", c)
	}
	_ = k.Settings.Merge(M{"autoBackup": true})
	if got := kinds(); got != "" {
		t.Fatalf("the daily backup is on, and it would say: %s", got)
	}
	// an early day tomorrow: said from three in the afternoon, not with an alarm that rings before it
	put("calendar", "events", []M{
		{"id": "e1", "title": "Dentist", "date": d(1), "time": "08:00", "end": "08:30", "repeat": "none"},
		{"id": "e2", "title": "Swim", "date": d(1), "time": "07:15", "end": "08:00", "repeat": "none"},
		{"id": "e3", "title": "Lunch", "date": d(1), "time": "12:30", "repeat": "none"},
		{"id": "e4", "title": "Holiday", "date": d(1), "time": "", "allDay": true, "repeat": "none"}})
	if got := kinds(); got != "" {
		t.Fatalf("at ten in the morning it speaks of tomorrow: %s", got)
	}
	petAt(k, "15:00")
	awake()
	c = k.Pet.tipsNow(pnow())
	if len(c) != 1 || c[0].ID != "alarm:"+d(1) || c[0].Line != "Tomorrow starts early: Swim at 07:15, and no alarm is set for the morning." ||
		c[0].Title != "Set an alarm" || c[0].Sub != "Clock · none rings before 07:15" || c[0].App != "clock" || c[0].Params["tab"] != "alarm" {
		t.Fatalf("an early day without an alarm: %+v", c)
	}
	_ = k.Settings.Merge(M{"clock24h": false})
	if c = k.Pet.tipsNow(pnow()); len(c) != 1 || c[0].Line != "Tomorrow starts early: Swim at 7:15 AM, and no alarm is set for the morning." || c[0].Sub != "Clock · none rings before 7:15 AM" {
		t.Fatalf("by a twelve-hour clock: %+v", c)
	}
	_ = k.Settings.Merge(M{"clock24h": true})
	all := []int{0, 1, 2, 3, 4, 5, 6}
	for _, al := range []struct {
		def  M
		want string
	}{
		{M{"id": "a", "time": "06:30", "days": all, "on": true}, ""},                                           // rings before it
		{M{"id": "a", "time": "07:15", "days": all, "on": true}, ""},                                           // rings with it
		{M{"id": "a", "time": "06:30", "days": all, "on": false}, "alarm"},                                     // is off
		{M{"id": "a", "time": "07:30", "days": all, "on": true}, "alarm"},                                      // rings after it
		{M{"id": "a", "time": "23:00", "days": all, "on": true}, "alarm"},                                      // rings tonight, and tomorrow only at night
		{M{"id": "a", "time": "06:30", "days": []int{int(pnow().Weekday())}, "on": true}, "alarm"},             // on today's weekday only
		{M{"id": "a", "time": "06:30", "days": []int{int(pnow().AddDate(0, 0, 1).Weekday())}, "on": true}, ""}, // on tomorrow's
		{M{"id": "a", "time": "06:30", "days": []int{}, "on": true}, ""},                                       // once: the next half past six
	} {
		put("clock", "alarms", []M{al.def})
		if got := kinds(); got != al.want {
			t.Errorf("with the alarm %v it would say %q, not %q", al.def, got, al.want)
		}
	}
	put("clock", "alarms", []M{})

	// --- one a day, each once, in the kinds' order
	put("todo", "items", []M{{"id": "t1", "text": "Pay the rent", "done": false, "due": d(-9)}, {"id": "t2", "text": "Call the plumber", "done": false, "due": d(-5)}})
	put("journal", "entries", M{d(-8): M{"text": "x"}})
	if got := kinds(); got != "alarm,overdue,overdue,journal" {
		t.Fatalf("what it could say: %s", got)
	}
	// a look keeps nothing
	if tip := k.Pet.tip(false); tip == nil || tip.Kind != "alarm" {
		t.Fatalf("the day's one: %+v", tip)
	}
	if raw, _ := k.KV.Get("pet", "tips"); len(raw) != 0 && string(raw) != "null" {
		t.Fatalf("a look has kept something: %s", raw)
	}
	first := k.Pet.tip(true)
	if first == nil || first.Kind != "alarm" {
		t.Fatalf("shown: %+v", first)
	}
	// the same again all day, also after its reason is gone and back; no other takes its place
	if again := k.Pet.tip(true); again == nil || again.ID != first.ID {
		t.Fatalf("the same day, asked again: %+v", again)
	}
	put("clock", "alarms", []M{{"id": "a", "time": "06:30", "days": all, "on": true}})
	none("its reason is gone, and the day has had its one")
	put("clock", "alarms", []M{})
	if again := k.Pet.tip(true); again == nil || again.ID != first.ID {
		t.Fatalf("its reason is back the same day: %+v", again)
	}
	// taken: none more today (a wrong id changes nothing)
	k.Pet.tipDone("overdue:t1")
	if again := k.Pet.tip(true); again == nil || again.ID != first.ID {
		t.Fatalf("after a wrong id was put away: %+v", again)
	}
	k.Pet.tipDone(first.ID)
	none("the day's one was taken")
	// the next day: the next in order, never the same again; the task that has waited longest first
	next()
	petAt(k, "16:00")
	awake()
	put("calendar", "events", []M{{"id": "e2", "title": "Swim", "date": d(1), "time": "07:15", "repeat": "daily"}})
	second := k.Pet.tip(true)
	if second == nil || second.Kind != "alarm" || second.ID == first.ID {
		t.Fatalf("the second day (another early day is another suggestion): %+v", second)
	}
	put("calendar", "events", []M{})
	none("the day's one no longer holds")
	next()
	third := k.Pet.tip(true)
	if third == nil || third.ID != "overdue:t1" {
		t.Fatalf("the third day: %+v", third)
	}
	// not the same kind two days running where another has something to say: the journal, then the other task
	next()
	fourth := k.Pet.tip(true)
	if fourth == nil || fourth.Kind != "journal" {
		t.Fatalf("the fourth day (another kind than yesterday's): %+v", fourth)
	}
	next()
	fifth := k.Pet.tip(true)
	if fifth == nil || fifth.ID != "overdue:t2" {
		t.Fatalf("the fifth day (the other task; the first is never named again): %+v", fifth)
	}
	next()
	none("everything was said once")

	// --- a kind switched off; all of them switched off
	put("todo", "items", []M{{"id": "t9", "text": "Water the fern", "done": false, "due": d(-4)}})
	put("habits", "items", []M{{"id": "h6", "name": "Read", "log": run(1, 6, false)}})
	_ = k.Settings.Merge(M{"pet": M{"suggestKinds": M{"overdue": false}}})
	if tip := k.Pet.tip(false); tip == nil || tip.Kind != "habit" {
		t.Fatalf("with tasks switched off: %+v", tip)
	}
	_ = k.Settings.Merge(M{"pet": M{"suggestKinds": M{"overdue": true}, "suggest": false}})
	none("its suggestions are switched off")
	_ = k.Settings.Merge(M{"pet": M{"suggest": true}})
	// --- when it says nothing: asleep, kept to its room, behind the App lock, the test clock's switch
	petSet(t, k, func(s *petState) { s.Bed, s.Tucked = k.Pet.now().UnixMilli(), true })
	none("it is asleep")
	awake()
	_ = k.Settings.Merge(M{"pet": M{"quiet": true}})
	none("it is kept to its room")
	_ = k.Settings.Merge(M{"pet": M{"quiet": false}, "appLock": M{"apps": []any{"pet"}}})
	_ = k.Secrets.Set(appLockPinSecret, "salt$hash")
	none("it is behind the App lock")
	// nothing of a locked app: To-Do locked, the habit is the one
	_ = k.Settings.Merge(M{"appLock": M{"apps": []any{"todo"}}})
	if tip := k.Pet.tip(false); tip == nil || tip.Kind != "habit" {
		t.Fatalf("with To-Do locked: %+v", tip)
	}
	_ = k.Settings.Merge(M{"appLock": M{"apps": []any{"todo", "habits"}}})
	none("both apps are locked")
	_ = k.Settings.Merge(M{"appLock": M{"apps": []any{}}})
	// a child's Kindle: only what opens one of the child's own apps
	_ = k.Settings.Merge(M{"kids": M{"on": true, "apps": []any{"pet", "habits"}}})
	if tip := k.Pet.tip(false); tip == nil || tip.Kind != "habit" {
		t.Fatalf("in the Kids profile with Habits: %+v", tip)
	}
	_ = k.Settings.Merge(M{"kids": M{"on": true, "apps": []any{"pet"}}, "autoBackup": false})
	none("a child's Kindle without those apps (and Settings is never a child's)")
	_ = k.Settings.Merge(M{"kids": M{"on": false}, "autoBackup": true})
	off := false
	k.Pet.tipsMode(&off, false)
	none("the test clock put them aside")
	k.Pet.tipsMode(nil, true)
	if tip := k.Pet.tip(false); tip == nil {
		t.Fatal("after the test clock's reset it has nothing to say")
	}

	// --- what was shown does not grow for ever
	var kept petTipsKept
	_ = k.KV.GetInto("pet", "tips", &kept)
	for i := 0; i < 500; i++ {
		kept.Shown["old:"+time.Unix(int64(i)*86400, 0).UTC().Format(petDay)] = time.Unix(int64(i)*86400, 0).UTC().Format(petDay)
	}
	kept.Day = ""
	put("pet", "tips", kept)
	if tip := k.Pet.tip(true); tip == nil {
		t.Fatal("nothing shown")
	}
	kept = petTipsKept{} // (read into a new one: into the old, its 500 would stay)
	_ = k.KV.GetInto("pet", "tips", &kept)
	if len(kept.Shown) != petTipsKeep {
		t.Fatalf("%d are remembered, %d at most are to be", len(kept.Shown), petTipsKeep)
	}
	for _, id := range []string{first.ID, third.ID, fourth.ID, fifth.ID} {
		if _, ok := kept.Shown[id]; !ok {
			t.Errorf("the newest are forgotten before the oldest: %s is gone", id)
		}
	}
	// --- the routes
	srv := httptest.NewServer(k.Routes())
	defer srv.Close()
	call := func(method, path, body string) (int, M) {
		t.Helper()
		req, _ := http.NewRequest(method, srv.URL+path, strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer resp.Body.Close()
		out := M{}
		_ = json.NewDecoder(resp.Body).Decode(&out)
		return resp.StatusCode, out
	}
	if code, out := call("GET", "/api/pet/tip", ""); code != 200 || out["tip"] == nil {
		t.Errorf("GET /api/pet/tip: %d %v", code, out)
	}
	code, out := call("POST", "/api/pet/tip", `{"what":"show"}`)
	tip, _ := out["tip"].(M)
	if code != 200 || tip == nil || tip["line"] == "" || tip["title"] == "" || tip["app"] == "" {
		t.Fatalf("POST show: %d %v", code, out)
	}
	if code, _ := call("POST", "/api/pet/tip", `{"what":"dance"}`); code != 400 {
		t.Errorf("an unknown thing to do: %d", code)
	}
	if code, _ := call("DELETE", "/api/pet/tip", ""); code != 405 {
		t.Errorf("DELETE: %d", code)
	}
	if code, _ := call("POST", "/api/pet/tip", `{"what":"done","id":"`+tip["id"].(string)+`"}`); code != 200 {
		t.Errorf("POST done: %d", code)
	}
	if code, out := call("GET", "/api/pet/tip", ""); code != 200 || out["tip"] != nil {
		t.Errorf("after done: %d %v", code, out)
	}
	// --- it leaves, and what it had said leaves with it
	petDo(t, k, petAsk{What: "goodbye", Sure: true})
	if raw, _ := k.KV.Get("pet", "tips"); len(raw) != 0 && string(raw) != "null" {
		t.Errorf("it has left, and what it had said is still kept: %s", raw)
	}
	// every kind has its place, with an app and an icon
	for _, kind := range petTipKinds {
		if pl, ok := petTipPlaces[kind]; !ok || pl.App == "" || pl.Icon == "" {
			t.Errorf("the kind %q has no place: %+v", kind, pl)
		}
	}
	if len(petTipPlaces) != len(petTipKinds) {
		t.Errorf("%d places for %d kinds", len(petTipPlaces), len(petTipKinds))
	}
	if code, out := call("GET", "/api/pet/tip?places=1", ""); code != 200 || len(out["places"].(M)) != len(petTipKinds) || len(out["kinds"].([]any)) != len(petTipKinds) {
		t.Errorf("GET ?places=1: %d %v", code, out)
	}
	// every kind has its default in the settings, so Settings › Companion finds a switch for each
	for _, kind := range petTipKinds {
		if v, ok := k.Settings.Path("pet.suggestKinds." + kind).(bool); !ok || !v {
			t.Errorf("the kind %q has no default that is on", kind)
		}
	}
}
