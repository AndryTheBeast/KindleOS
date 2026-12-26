package main

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/AndryTheBeast/KindleOS/kernel/reportkey"
)

func TestReportKey(t *testing.T) {
	for _, k := range []string{"github_pat_11ABCDEFG0123456789_abcdefghijklmnopqrstuvwxyz", "x", strings.Repeat("long ", 80) + "end"} {
		s := reportkey.Scramble(k + "\r\n")
		if reportkey.Open(s) != k || strings.Contains(s, "github") {
			t.Errorf("%q → %q → %q", k, s, reportkey.Open(s))
		}
	}
	if reportkey.Scramble(" \n") != "" || reportkey.Open("") != "" || reportkey.Open("!!") != "" || reportkey.File(filepath.Join(t.TempDir(), "none")) != "" {
		t.Error("no key is no key")
	}
}

// Whatever kosd writes to its log, a report holds nothing of it that isn't a
// number or KindleOS's own words: every line of the source is written here with
// a secret in each of its places.
func TestReportLogKeepsSecrets(t *testing.T) {
	const secret = "Sekrit Harbour/My Diary.epub"
	files, _ := filepath.Glob("*.go")
	call := regexp.MustCompile(`log\.Print(?:f|ln)?\("((?:[^"\\]|\\.)*)"`)
	verb := regexp.MustCompile(`%[-+0-9.]*[a-zA-Z]`)
	lines, passed := 0, 0
	for _, f := range files {
		if strings.HasSuffix(f, "_test.go") {
			continue
		}
		b, _ := os.ReadFile(f)
		for _, m := range call.FindAllStringSubmatch(string(b), -1) {
			lines++
			l := verb.ReplaceAllStringFunc(strings.ReplaceAll(m[1], `\n`, "\n"), func(v string) string {
				if strings.HasSuffix(v, "d") {
					return "7"
				}
				return secret
			})
			for _, one := range strings.Split("2026/12/26 05:00:00 "+l, "\n") {
				got := knownLog(one)
				if strings.Contains(got, "Sekrit") || strings.Contains(got, "Diary") || strings.Contains(got, "epub") {
					t.Errorf("%s: %q lets %q out", f, one, got)
				}
				if got != "" {
					passed++
				}
			}
		}
	}
	if lines < 90 || passed < 40 {
		t.Errorf("read %d lines, %d of them may go", lines, passed)
	}
	// the ones that go whole
	for in, want := range map[string]string{
		"2026/12/26 05:00:00 kosd: the page takes 312 MB":                                               "",
		"2026/12/26 05:00:00 lockscreen: drawn in 612 ms (picture 402, waited 0, show 210)":             "",
		"2026/12/26 05:00:00 kosd: KindleOS crashed again (4 times in 10m0s); not starting it again":    "",
		"2026/12/26 05:00:00 locked: online after 3.2 s, everything fetched after 7.9 s":                "",
		"2026/12/26 05:00:00 news: panic: runtime error: index out of range [5] with length 3 (restart": "2026/12/26 05:00:00 news: panic: runtime error: index out of range [5] with length 3",
		"2026/12/26 05:00:00 rates: Get \"https://example.com/my-key\": no such host":                   "2026/12/26 05:00:00 rates: (not sent)",
		"main.(*News).fetch(0x1c12000, {0x2f1b, 0x9})":                                                  "  main.(*News).fetch",
		"\tgithub.com/AndryTheBeast/KindleOS/kernel/news.go:214 +0x1b4":                                 "    kernel/news.go:214",
		"\tgithub.com/AndryTheBeast/KindleOS/kernel/pdf/page.go:77 +0x2":                                "    kernel/pdf/page.go:77",
		"2026/12/26 05:00:00 panic: My Diary":                                                           "-",
		"2026/12/26 05:00:00 kosd: the page takes 312 MB of My Diary":                                   "-",
		"My Diary": "-", "": "-",
	} {
		if want == "" {
			want = in
		}
		if got := knownLog(in); got != strings.TrimPrefix(want, "-") {
			t.Errorf("%q: %q", in, got)
		}
	}
}

func TestReportCompose(t *testing.T) {
	k := newTestKernel(t)
	r := k.Reports
	now := time.Date(2026, 12, 26, 5, 0, 0, 0, time.Local)
	for _, in := range []reportIn{{}, {Kind: "bug"}, {Kind: "bug", Title: "x"}, {Kind: "bug", What: "x"}, {Kind: "spam", Title: "x", What: "y"}, {Kind: "idea", Title: "   ", What: "\n"}} {
		if _, err := r.compose(in, now); err == nil {
			t.Errorf("%+v is no report", in)
		}
	}
	// things of the owner's that must not be in it
	k.Dev.(*SimDevice).st.SSID = "Sekrit net"
	_ = k.Settings.Merge(map[string]any{"owner": "Sekrit Owner", "deviceName": "Sekrit Kindle", "location": map[string]any{"name": "Sekrit Town"}, "theme": "ink", "font": "Sekrit font", "textScale": 1.4})
	_ = k.KV.Put("notes", "items", json.RawMessage(`[{"title":"Sekrit note"}]`))
	_ = os.MkdirAll(filepath.Join(k.Root, "logs"), 0o755)
	_ = os.WriteFile(filepath.Join(k.Root, "logs", "kosd.log"), []byte("2026/12/26 04:00:00 koreader: Sekrit book\n2026/12/26 04:00:01 kosd: the page takes 90 MB\nSekrit\n"), 0o644)
	r.st.Crashes = []crashSeen{{At: now.Add(-40 * 24 * time.Hour).UnixMilli(), What: "long ago"}, {At: now.Add(-time.Hour).UnixMilli(), What: "it crashed"}}
	rep, err := r.compose(reportIn{Kind: "bug", Title: " The  clock\nstops ", What: "It stops.\r\nAt noon.", Steps: "Wait", Often: "Always", Part: "Clock", Crashes: true, Log: true}, now)
	if err != nil {
		t.Fatal(err)
	}
	if rep.Title != "[Bug] The clock stops" || strings.Contains(rep.Body, "Sekrit") || strings.Contains(rep.Body, "\r") || strings.Contains(rep.Body, "long ago") {
		t.Errorf("%s\n%s", rep.Title, rep.Body)
	}
	for _, w := range []string{"It stops.\nAt noon.\n", "**What to do to see it**\n\nWait\n", "**How often:** Always\n", "**Where:** Clock\n", "Text 140%", "font other, theme ink", "Paperwhite 11th gen", "it crashed", "koreader: (not sent)\n2026/12/26 04:00:01 kosd: the page takes 90 MB\n"} {
		if !strings.Contains(rep.Body, w) {
			t.Errorf("%q is missing:\n%s", w, rep.Body)
		}
	}
	// an idea holds no log, whatever was asked; without switches a bug doesn't either
	rep, _ = r.compose(reportIn{Kind: "idea", Title: strings.Repeat("ab ", 100), What: strings.Repeat("é", 9000), Crashes: true, Log: true, Steps: "no"}, now)
	if strings.Contains(rep.Body, "messages") || strings.Contains(rep.Body, "no\n") || len([]rune(rep.Title)) > 130 || len([]rune(rep.Body)) > 5000 {
		t.Errorf("an idea: %d letters, %q", len([]rune(rep.Body)), rep.Title)
	}
	if _, err := json.Marshal(rep); err != nil {
		t.Error(err)
	}
}

// Sending, against a GitHub of the test's own: waits without Wi-Fi, five
// minutes between two, refused, closed, down, and what is kept over a restart.
func TestReportSends(t *testing.T) {
	k := newTestKernel(t)
	var got []map[string]any
	answer, auth := 201, ""
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, q *http.Request) {
		auth = q.Header.Get("Authorization")
		if q.URL.Path != "/repos/"+reportRepo+"/issues" || q.Method != "POST" {
			t.Errorf("%s %s", q.Method, q.URL.Path)
		}
		var in map[string]any
		b, _ := io.ReadAll(q.Body)
		_ = json.Unmarshal(b, &in)
		if answer == 201 {
			got = append(got, in)
		}
		w.WriteHeader(answer)
		_, _ = fmt.Fprintf(w, `{"number":%d,"message":"no"}`, 40+len(got))
	}))
	defer srv.Close()
	k.ext = map[string]string{"github": srv.URL}
	k.Sim = false
	r := k.Reports
	sd := k.Dev.(*SimDevice)
	online := func(on bool) { sd.mu.Lock(); sd.st.Online, sd.st.WifiOn = on, on; sd.mu.Unlock() }
	if ok, why := r.can(); ok || why == "" {
		t.Fatal("no key: it can't")
	}
	r.key = "the-key"
	now := time.Now()
	write := func(title string) string {
		rep, err := r.compose(reportIn{Kind: "feature", Title: title, What: "words"}, now)
		if err != nil {
			t.Fatal(err)
		}
		r.mu.Lock()
		r.st.Waiting = append(r.st.Waiting, rep)
		r.save()
		r.mu.Unlock()
		return rep.ID
	}
	write("One")
	online(false)
	if d := r.step(now); d != time.Minute || len(got) != 0 || len(r.st.Waiting) != 1 {
		t.Fatalf("no Wi-Fi: it waits; %v, %d sent", d, len(got))
	}
	// it waits over a restart as well
	if again := NewReports(k); len(again.st.Waiting) != 1 || again.st.Waiting[0].Title != "[Feature] One" {
		t.Fatalf("%+v", again.st)
	}
	online(true)
	for _, c := range []struct {
		code int
		say  string
	}{{401, "a newer KindleOS"}, {404, "a newer KindleOS"}, {403, "for the moment"}, {500, "GitHub"}} {
		answer = c.code
		if d := r.step(now); d < 2*time.Minute || len(r.st.Waiting) != 1 || !strings.Contains(r.st.Waiting[0].Error, c.say) {
			t.Errorf("%d: %v %+v", c.code, d, r.st.Waiting)
		}
	}
	answer = 201
	if d := r.step(now); d != time.Second || len(got) != 1 || auth != "Bearer the-key" || got[0]["title"] != "[Feature] One" || fmt.Sprint(got[0]["labels"]) != "[enhancement]" {
		t.Fatalf("%v %v %q", d, got, auth)
	}
	if len(r.st.Waiting) != 0 || len(r.st.Sent) != 1 || r.st.Sent[0].N != 41 || r.st.Sent[0].Body != "" {
		t.Fatalf("%+v", r.st)
	}
	write("Two")
	if d := r.step(now.Add(time.Minute)); d < 3*time.Minute || d > 4*time.Minute+time.Second || len(got) != 1 {
		t.Fatalf("one in five minutes: %v, %d sent", d, len(got))
	}
	if r.step(now.Add(6 * time.Minute)); len(got) != 2 {
		t.Fatal("then the next")
	}
	if r.step(now.Add(20*time.Minute)) != time.Hour || len(got) != 2 {
		t.Fatal("nothing waits: nothing goes")
	}
	srv.Close()
	id := write("Three")
	if r.step(now.Add(30 * time.Minute)); len(r.st.Waiting) != 1 || r.st.Waiting[0].Error == "" || strings.Contains(r.st.Waiting[0].Error, "the-key") {
		t.Fatalf("GitHub is away: %+v", r.st.Waiting)
	}
	if r.drop(id) == nil || r.drop(id) != nil {
		t.Fatal("taken back once")
	}
	for i := range 40 {
		r.st.Sent = append(r.st.Sent, Report{N: i})
		r.Crash("x")
	}
	if len(r.st.Crashes) != 40 {
		t.Error(len(r.st.Crashes))
	}
	for range 40 {
		r.Crash("y")
	}
	if len(r.st.Crashes) != 50 {
		t.Error(len(r.st.Crashes))
	}
}

func TestReportRoutesAndNotice(t *testing.T) {
	k := newTestKernel(t)
	srv := httptest.NewServer(k.Routes()).URL
	r := k.Reports
	ask := func(path, body string) (int, map[string]any) {
		m := "POST"
		if body == "" {
			m = "GET"
		}
		q, _ := http.NewRequest(m, srv+path, strings.NewReader(body))
		q.Header.Set("X-KOS-Token", k.Token)
		resp, err := http.DefaultClient.Do(q)
		if err != nil {
			t.Fatal(err)
		}
		defer resp.Body.Close()
		var out map[string]any
		_ = json.NewDecoder(resp.Body).Decode(&out)
		return resp.StatusCode, out
	}
	for _, c := range []struct {
		path, body string
		code       int
	}{{"/api/report", "", 200}, {"/api/report/preview", `{"kind":"idea"}`, 400}, {"/api/report/preview", `nonsense`, 400}, {"/api/report/send", `{"id":"none"}`, 410}, {"/api/report/take", `{"id":"none"}`, 410},
		{"/api/report/other", `{}`, 404}, {"/api/report/send", "", 405}} {
		if code, out := ask(c.path, c.body); code != c.code {
			t.Errorf("%s %s: %d %v", c.path, c.body, code, out)
		}
	}
	for i := range reportMost + 1 {
		code, out := ask("/api/report/preview", `{"kind":"idea","title":"T`+fmt.Sprint(i)+`","what":"W"}`)
		if code != 200 || !strings.Contains(fmt.Sprint(out["body"]), "W\n") {
			t.Fatal(code, out)
		}
		code, out = ask("/api/report/send", `{"id":"`+fmt.Sprint(out["id"])+`"}`)
		if i < reportMost && code != 200 || i == reportMost && code != 409 {
			t.Fatalf("%d: %d %v", i, code, out)
		}
	}
	id := r.st.Waiting[2].ID
	if code, out := ask("/api/report/take", `{"id":"`+id+`"}`); code != 200 || out["title"] != "T2" || len(r.st.Waiting) != reportMost-1 {
		t.Error(code, out)
	}
	for r.step(time.Now()) == time.Second { // the simulator writes them down
	}
	if f, _ := filepath.Glob(filepath.Join(k.Root, "data", "reports", "*.md")); len(f) != reportMost-1 {
		t.Errorf("%d files", len(f))
	}
	now := time.Now()
	if r.notice(now) != nil {
		t.Error("nothing crashed")
	}
	r.Crash("it crashed")
	if n := r.notice(now); n == nil || n.Title != "KindleOS closed by itself" {
		t.Error("a crash is offered")
	}
	if r.notice(now.Add(25*time.Hour)) != nil {
		t.Error("for a day")
	}
	_ = k.Settings.Merge(map[string]any{"reports": map[string]any{"offer": false}})
	if r.notice(now) != nil {
		t.Error("not when it is switched off")
	}
	_ = k.Settings.Merge(map[string]any{"kids": map[string]any{"on": true}})
	for _, p := range []string{"preview", "send", "take"} {
		if code, _ := ask("/api/report/"+p, `{"kind":"idea","title":"T","what":"W"}`); code != 403 {
			t.Errorf("kids %s: %d", p, code)
		}
	}
}
