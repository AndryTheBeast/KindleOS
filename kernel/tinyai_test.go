package main

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/AndryTheBeast/KindleOS/kernel/tiny"
)

// lab ai: the helper is started once, measures, and nothing stays behind.
func TestTinyMeasure(t *testing.T) {
	k := newTestKernel(t)
	res, err := k.tinyMeasure(map[string]any{"shape": "small", "pieces": float64(4)})
	if err != nil {
		t.Fatal(err, res)
	}
	b, _ := res["bench"].(*tiny.Bench)
	if b == nil || !b.MadeUp || b.Read != 8 || b.Wrote == 0 || b.CPUs < 1 || b.FileMB < 0.5 {
		t.Fatalf("it measured %+v", b)
	}
	if left, _ := os.ReadDir(k.tinyDir()); len(left) != 0 {
		t.Errorf("%d files stay in packs/ai", len(left))
	}
	// a model that lies there is measured and stays
	path := filepath.Join(k.tinyDir(), "talk.ktm")
	if err := tiny.WriteMadeUpLM(path, tiny.Shapes["small"], 3); err != nil {
		t.Fatal(err)
	}
	res, err = k.tinyMeasure(map[string]any{"model": "talk.ktm", "pieces": float64(3)})
	if b, _ := res["bench"].(*tiny.Bench); err != nil || b == nil || b.MadeUp || b.Read != 6 {
		t.Errorf("a model that is there: %+v, %v", b, err)
	}
	if _, err := os.Stat(path); err != nil {
		t.Error("the model that was measured is gone")
	}
	// what it refuses, in words; and a file that is no model ends the helper's answer, not the kernel
	os.WriteFile(filepath.Join(k.tinyDir(), "broken.ktm"), []byte("KTM1 and nothing of use after it"), 0o644)
	for name, c := range map[string]struct {
		args map[string]any
		why  string
	}{
		"a shape nobody knows": {map[string]any{"shape": "huge"}, "shape= is one of small, smollm2-135m"},
		"a file elsewhere":     {map[string]any{"model": "../../config/settings.json"}, "name of a file in packs/ai"},
		"a hidden file":        {map[string]any{"model": ".secret"}, "name of a file in packs/ai"},
		"a file not there":     {map[string]any{"model": "none.ktm"}, "packs/ai has no none.ktm"},
		"a file that is none":  {map[string]any{"model": "broken.ktm"}, "not a speaking model"},
	} {
		if _, err := k.tinyMeasure(c.args); err == nil || !strings.Contains(err.Error(), c.why) {
			t.Errorf("%s: %v", name, err)
		}
	}
}

// tinyKernel: a kernel whose helper is this test program (TestMain), with a
// speaking model of chance in packs/ai.
func tinyKernel(t *testing.T, talk bool) *Kernel {
	t.Helper()
	k := newTestKernel(t)
	k.Tiny.idle = 0
	t.Cleanup(k.Tiny.Stop)
	if talk {
		if err := os.MkdirAll(k.tinyDir(), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := tiny.WriteMadeUpLM(filepath.Join(k.tinyDir(), "talk.ktm"), tiny.Shapes["small"], 5); err != nil {
			t.Fatal(err)
		}
	}
	return k
}

// Understanding is in the kernel itself: no helper, no model to fetch.
func TestTinyUnderstand(t *testing.T) {
	k := tinyKernel(t, false)
	_ = k.Settings.Set("timezone", "Europe/Lisbon")
	for text, want := range map[string]struct{ intent, what string }{
		"remind me to call the dentist tomorrow at 9": {"task", "call the dentist"},
		"set a timer for 12 minutes":                  {"timer", ""},
		"lembra-me de comprar pão amanhã":             {"task", "comprar pão"},
		"what's the weather like in Porto":            {"weather", ""},
	} {
		u, err := k.tinyUnderstand(text)
		if err != nil || u.Intent != want.intent || u.Ask || want.what != "" && u.What != want.what {
			t.Errorf("%q: %+v, %v", text, u, err)
		}
	}
	u, _ := k.tinyUnderstand("remind me to call the dentist tomorrow at 9")
	tomorrow := k.now().AddDate(0, 0, 1).Format("2006-01-02")
	if u.At == nil || u.At.Date != tomorrow || u.At.Time != "09:00" || u.Day == "" {
		t.Errorf("tomorrow at 9 is %+v (%s), and tomorrow is %s", u.At, u.Day, tomorrow)
	}
	if u, _ := k.tinyUnderstand("set a timer for 12 minutes"); u.Secs != 720 {
		t.Errorf("12 minutes are %d seconds", u.Secs)
	}
	if u, _ := k.tinyUnderstand("wake me at 6"); u.Intent != "alarm" || u.At == nil || u.At.Time != "06:00" {
		t.Errorf("an alarm at 6 is %+v", u.At) // (six in the morning: an alarm)
	}
	for text, want := range map[string][2]string{"switch to dark mode": {"theme", "dark"}, "desliga o wifi": {"wifi", "off"}, "set brightness to 40%": {"light", "40%"}} {
		if u, _ := k.tinyUnderstand(text); u.Intent != want[0] || u.Arg != want[1] {
			t.Errorf("%q: %s, set to %q", text, u.Intent, u.Arg)
		}
	}
	// nonsense is not acted on
	if u, _ := k.tinyUnderstand("xq zzvk wpl"); !u.Ask && u.Intent != "chat" && u.Intent != "find" {
		t.Errorf("nonsense is taken for %s, %.0f %% sure", u.Intent, u.Sure*100)
	}
	for _, bad := range []string{"", "   ", strings.Repeat("word ", 100)} {
		if _, err := k.tinyUnderstand(bad); err == nil {
			t.Errorf("%.20q was understood", bad)
		}
	}
	if k.Tiny.running() {
		t.Error("understanding started the helper")
	}
	st := k.Tiny.status()
	if u := st["understand"].(map[string]any); u["ready"] != true || u["kinds"] != 22 {
		t.Errorf("status: %+v", u)
	}
}

// The helper: started when asked, one answer after the other, stopped, gone
// by itself, killed in the middle; the kernel goes on every time.
func TestTinyHelperComesAndGoes(t *testing.T) {
	k := tinyKernel(t, true)
	k.Tiny.idle = 700 * time.Millisecond
	ctx := context.Background()
	ask := func(user string) (string, error) {
		return k.Tiny.say(ctx, "You are a small pet.", []ChatMessage{{Role: "user", Text: user}}, 8, nil, nil)
	}
	if k.Tiny.running() {
		t.Fatal("it runs before anybody asked")
	}
	if _, err := ask("hello there"); err != nil {
		t.Fatal(err)
	}
	if !k.Tiny.running() || k.Tiny.starts != 1 {
		t.Fatalf("after an answer: running %v, started %d times", k.Tiny.running(), k.Tiny.starts)
	}
	// the next question goes to the same one
	var grew []string
	text, err := k.Tiny.say(ctx, "You are a small pet.", []ChatMessage{{Role: "user", Text: "first"}, {Role: "assistant", Text: "yes?"}, {Role: "user", Text: "and now"}}, 8, nil, func(s string) { grew = append(grew, s) })
	if err != nil || k.Tiny.starts != 1 {
		t.Fatalf("the second question: %v, started %d times", err, k.Tiny.starts)
	}
	if strings.Join(grew, "") != text {
		t.Errorf("piece by piece it said %q, in all %q", strings.Join(grew, ""), text)
	}
	// nobody asks: it goes by itself; asked again, a new one comes
	deadline := time.Now().Add(5 * time.Second)
	for k.Tiny.running() && time.Now().Before(deadline) {
		time.Sleep(50 * time.Millisecond)
	}
	if k.Tiny.running() {
		t.Fatal("nobody asked for 5 s (its minute is 0.7 s here), and it stays")
	}
	if _, err := ask("again"); err != nil || k.Tiny.starts != 2 {
		t.Fatalf("after it went: %v, started %d times", err, k.Tiny.starts)
	}
	// killed from outside in the middle of its life: the next question starts another
	k.Tiny.mu.Lock()
	_ = k.Tiny.p.cmd.Process.Kill()
	k.Tiny.mu.Unlock()
	time.Sleep(150 * time.Millisecond)
	if _, err := ask("after the kill"); err != nil || k.Tiny.starts != 3 {
		t.Fatalf("after it was killed: %v, started %d times", err, k.Tiny.starts)
	}
	// stopped before it has answered: no answer, and the helper is still good
	gone, end := context.WithCancel(ctx)
	end()
	if _, err := k.Tiny.say(gone, "You are a small pet.", []ChatMessage{{Role: "user", Text: "never mind"}}, 150, nil, nil); !errors.Is(err, context.Canceled) {
		t.Errorf("a question nobody waits for: %v", err)
	}
	if _, err := ask("and on"); err != nil {
		t.Errorf("after a stopped one: %v", err)
	}
	// nothing asked; no model
	if _, err := k.Tiny.say(ctx, "", []ChatMessage{{Role: "assistant", Text: "hm"}}, 8, nil, nil); err == nil {
		t.Error("nothing was asked, and it answered")
	}
	if err := k.Tiny.remove("talk.ktm"); err != nil {
		t.Fatal(err)
	}
	if k.Tiny.running() {
		t.Error("the model is removed and the helper stays")
	}
	if _, err := ask("anybody?"); err != errTinyNone {
		t.Errorf("without a model: %v", err)
	}
	for _, bad := range []string{"talk.ktm", "../config/settings.json", "settings.json", "", ".part", "talk.ktm.part", "../x.ktm.part"} {
		if err := k.Tiny.remove(bad); err == nil {
			t.Errorf("%q was removed", bad)
		}
	}
}

// A model that is no model: the helper says so, and neither it nor the kernel falls.
func TestTinyBrokenModel(t *testing.T) {
	k := tinyKernel(t, false)
	os.MkdirAll(k.tinyDir(), 0o755)
	os.WriteFile(filepath.Join(k.tinyDir(), "talk.ktm"), []byte("KTM1 and nothing of use after it"), 0o644)
	_, err := k.Tiny.say(context.Background(), "", []ChatMessage{{Role: "user", Text: "hello"}}, 8, nil, nil)
	if err == nil || !strings.Contains(err.Error(), "Not a speaking model") {
		t.Errorf("a broken model: %v", err)
	}
	if !k.Tiny.running() {
		t.Error("a broken model ended the helper")
	}
}

// Through the one door: asked by name, short answers only, the rest refused in words.
func TestTinyThroughTheDoor(t *testing.T) {
	k := tinyKernel(t, false)
	if _, _, err := k.Door.ask(aiAsk{Kind: "chat", Brain: aiKindle, Text: "Hello"}); err != errTinyNone {
		t.Errorf("without a model: %v", err)
	}
	k = tinyKernel(t, true)
	text, err := k.Door.once(context.Background(), aiAsk{Kind: "chat", Brain: aiKindle, Text: "Hello there", Max: 6})
	if err != nil && err.Error() != "It gave no answer." { // (a model of chance may end at once)
		t.Fatalf("a chat: %q, %v", text, err)
	}
	j, brain, err := k.Door.ask(aiAsk{Kind: "sentence", Brain: aiKindle, Text: "Say good morning", Max: 6})
	if err != nil || brain != aiKindle {
		t.Fatalf("a sentence: %v by %s", err, brain)
	}
	for i := 0; i < 200 && !func() bool { j.mu.Lock(); defer j.mu.Unlock(); return j.Done }(); i++ {
		time.Sleep(50 * time.Millisecond)
	}
	j.mu.Lock()
	if !j.Done || j.Brain != aiKindle || j.Model != "talk" {
		t.Errorf("the job: done %v, by %s, model %q, %s", j.Done, j.Brain, j.Model, j.Error)
	}
	j.mu.Unlock()
	for _, kind := range []string{"json", "yesno", "summary"} {
		if _, _, err := k.Door.ask(aiAsk{Kind: kind, Brain: aiKindle, Text: "Hello"}); err == nil || !strings.Contains(err.Error(), "short answers only") {
			t.Errorf("a %s from the Kindle's own: %v", kind, err)
		}
	}
	// the Kindle's own is never a stand-in: with no computer, nobody is asked
	if _, _, err := k.Door.ask(aiAsk{Kind: "chat", Text: "Hello"}); err == nil || !strings.Contains(err.Error(), "No computer") {
		t.Errorf("no brain named, no computer: %v", err)
	}
	// "Only my computer" does not shut out the Kindle itself
	_ = k.Settings.Merge(map[string]any{"ai": map[string]any{"only": true}})
	if !k.Settings.Bool("ai.only", false) {
		t.Fatal("the setting was not taken")
	}
	if _, _, err := k.Door.ask(aiAsk{Kind: "chat", Brain: aiKindle, Text: "Hello", Max: 4}); err != nil {
		t.Errorf("with “Only my computer”: %v", err)
	}
	if w := k.Door.week(); w.Asked[aiKindle][0] == 0 {
		t.Errorf("the Kindle's answers are not counted: %+v", w.Asked)
	}
}

// wordsModel puts the made-up model of meanings into packs/ai (the
// self-test's own: selftest_ai.go).
func wordsModel(t *testing.T, k *Kernel) {
	t.Helper()
	if err := k.Tiny.madeUp("words"); err != nil {
		t.Fatal(err)
	}
}

func TestTinyFindsByMeaning(t *testing.T) {
	k := tinyKernel(t, false)
	ctx := context.Background()
	put := func(app, key, v string) {
		t.Helper()
		if err := k.KV.Put(app, key, json.RawMessage(v)); err != nil {
			t.Fatal(err)
		}
	}
	put("notes", "items", `[{"id":"n1","title":"Dentist","body":"Thursday at nine"},{"id":"n2","title":"","body":"Bakery list: bread and cake"},{"id":"n3","title":"","body":""}]`)
	put("todo", "items", `[{"id":"t1","text":"Buy the train ticket","done":false},{"id":"t2","text":"Pay the dentist","done":true}]`)
	put("calendar", "events", `[{"id":"e1","title":"Lisbon trip","date":"2027-01-03","notes":"from the station at 8"}]`)
	if _, _, err := k.Tiny.find(ctx, "teeth", 5, nil); err != errTinyNoWords {
		t.Fatalf("without a model: %v", err)
	}
	wordsModel(t, k)
	// no word in common, and found
	found, made, err := k.Tiny.find(ctx, "my teeth", 5, nil)
	if err != nil {
		t.Fatal(err)
	}
	if len(found) == 0 || found[0].Kind != "note" || found[0].ID != "n1" || found[0].Title != "Dentist" || found[0].Alike < 0.8 {
		t.Errorf("“my teeth” finds %+v", found)
	}
	// (two notes with words, one open task, one event, and the highlights the
	// test's Kindle has; the empty note and the done task are no things)
	mine := 0
	for _, x := range k.Tiny.things() {
		if x.Kind != "highlight" {
			mine++
		}
		if x.ID == "n3" || x.ID == "t2" {
			t.Errorf("no thing to find: %+v", x)
		}
	}
	if mine != 4 || made != len(k.Tiny.things()) {
		t.Errorf("%d rows were worked out, of %d things (4 of them notes, tasks and events: %d)", made, len(k.Tiny.things()), mine)
	}
	for _, f := range found {
		if f.Kind == "task" && f.ID == "t2" {
			t.Error("a task that is done was found")
		}
		if f.Alike < tinyNearEnough {
			t.Errorf("a find that is not alike: %+v", f)
		}
	}
	// the rows are kept: the second search works nothing out
	found, made, err = k.Tiny.find(ctx, "something to bake", 5, nil)
	if err != nil || made != 0 || len(found) == 0 || found[0].ID != "n2" || found[0].Title != "Bakery list: bread and cake" {
		t.Errorf("“something to bake”: %+v, %d rows made, %v", found, made, err)
	}
	// only tasks; only one find
	found, _, _ = k.Tiny.find(ctx, "station", 5, map[string]bool{"task": true})
	if len(found) != 1 || found[0].ID != "t1" {
		t.Errorf("among the tasks, “station” finds %+v", found)
	}
	if found, _, _ = k.Tiny.find(ctx, "station", 1, nil); len(found) != 1 {
		t.Errorf("one find was asked for: %+v", found)
	}
	// words the model does not know; nothing to look for
	if found, _, err := k.Tiny.find(ctx, "qqq zzvk", 5, nil); err != nil || len(found) != 0 {
		t.Errorf("words nobody knows: %+v, %v", found, err)
	}
	if _, _, err := k.Tiny.find(ctx, "  ", 5, nil); err == nil {
		t.Error("nothing was looked for, and something answered")
	}
	// a note changed, one deleted: one row made, one gone
	put("notes", "items", `[{"id":"n1","title":"Bank","body":"pay the invoice"}]`)
	found, made, _ = k.Tiny.find(ctx, "teeth", 5, nil)
	if made != 1 {
		t.Errorf("after a change %d rows were made", made)
	}
	for _, f := range found {
		if f.ID == "n1" || f.ID == "n2" {
			t.Errorf("a note that says something else now, or is gone, is found: %+v", f)
		}
	}
	var idx tinyIndex
	b, _ := os.ReadFile(k.Tiny.indexFile())
	json.Unmarshal(b, &idx)
	if len(idx.Rows) != len(k.Tiny.things()) || !strings.HasPrefix(idx.Model, "made-up-words.kte:") {
		t.Errorf("kept: %d rows of %s", len(idx.Rows), idx.Model)
	}
	// the helper was started once for all of it; the Kids profile may not search the owner's things
	if k.Tiny.starts != 1 {
		t.Errorf("the helper was started %d times", k.Tiny.starts)
	}
	for path, shut := range map[string]bool{"/api/tiny/find": true, "/api/tiny/remove": true, "/api/tiny/understand": false} {
		if r := httptest.NewRequest("POST", path, nil); kidsBlocked(r) != shut {
			t.Errorf("%s in the Kids profile: shut %v", path, !shut)
		}
	}
	// the model removed: what was kept of it goes too
	if err := k.Tiny.remove("made-up-words.kte"); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(k.Tiny.indexFile()); err == nil {
		t.Error("the rows of a removed model are kept")
	}
}

// A refusal of kosbridge that comes without words is put into words a person
// can act on (an older kosbridge and a newer KindleOS).
func TestBridgeSaid(t *testing.T) {
	if s := bridgeSaid(404); !strings.Contains(s, "update it there") || strings.Contains(s, "404") {
		t.Errorf("an old kosbridge: %q", s)
	}
	if s := bridgeSaid(500); !strings.Contains(s, "couldn’t do that") || !strings.Contains(s, "500") {
		t.Errorf("a kosbridge in trouble: %q", s)
	}
}

// packBridge is a kosbridge with a model staged: it serves it in ranges,
// may fall silent after so many pieces, and may damage a byte.
type packBridge struct {
	mu     sync.Mutex
	file   []byte
	served int  // pieces handed out
	fail   int  // from this piece on (counted from 1; 0: never) it answers 502
	damage bool // one byte is another
	ranges []string
	srv    *httptest.Server
}

func newPackBridge(t *testing.T, file []byte) *packBridge {
	b := &packBridge{file: file}
	b.srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		b.mu.Lock()
		defer b.mu.Unlock()
		if r.Header.Get("X-Bridge-Token") != "tok" {
			w.WriteHeader(401)
			return
		}
		if r.URL.Path != "/lab/pack/file" || b.file == nil {
			w.WriteHeader(404)
			return
		}
		b.served++
		b.ranges = append(b.ranges, r.Header.Get("Range"))
		if b.fail > 0 && b.served >= b.fail {
			w.WriteHeader(502)
			return
		}
		c := b.file
		if b.damage {
			c = append([]byte{}, c...)
			c[len(c)/2] ^= 1
		}
		http.ServeContent(w, r, "", time.Time{}, bytes.NewReader(c))
	}))
	t.Cleanup(b.srv.Close)
	return b
}

// A model comes from the computer into packs/ai and nowhere else: in pieces,
// going on where it stopped, kept only when its checksum is right.
func TestLabFetchesAModel(t *testing.T) {
	old := labRetry
	labRetry = 5 * time.Millisecond
	defer func() { labRetry = old }()
	k := newTestKernel(t)
	file := make([]byte, 5<<20+12345) // three pieces
	for i := range file {
		file[i] = byte(i*7 + i>>9)
	}
	sum := sha256.Sum256(file)
	sha := hex.EncodeToString(sum[:])
	b := newPackBridge(t, file)
	_ = k.Secrets.Set(bridgeSecret, "tok")
	_ = k.Settings.Merge(map[string]any{"claude": map[string]any{"bridge": b.srv.URL}})
	args := func(name string) map[string]any {
		return map[string]any{"name": name, "sha": sha, "size": float64(len(file))}
	}
	dst := filepath.Join(k.tinyDir(), "words.kte")

	// names that would land elsewhere, or are no model, are refused before anything is asked
	for _, bad := range []string{"../../bin/kosd", "..\\x.ktm", "x/y.ktm", ".ktm", "kosd", "words.kte.part", "a b.ktm", "made-up.ktm", ""} {
		if _, err := k.Lab.pack(args(bad)); err == nil {
			t.Errorf("%q was fetched", bad)
		}
	}
	if _, err := k.Lab.pack(map[string]any{"name": "words.kte", "sha": "abc", "size": float64(len(file))}); err == nil {
		t.Error("a model without its checksum was fetched")
	}
	if _, err := k.Lab.pack(map[string]any{"name": "words.kte", "sha": sha, "size": float64(800 << 20)}); err == nil {
		t.Error("800 MB were fetched")
	}
	if b.served != 0 {
		t.Fatalf("the bridge was asked %d times for what was refused", b.served)
	}

	// the Wi-Fi drops after the first piece: the piece is kept, and nothing is under the model's name
	b.fail = 2
	if _, err := k.Lab.pack(args("words.kte")); err == nil || !strings.Contains(err.Error(), "goes on from there") {
		t.Fatalf("a dropped fetch: %v", err)
	}
	if st, err := os.Stat(dst + ".part"); err != nil || st.Size() != packPiece {
		t.Fatalf("after the drop: %v", err)
	}
	if _, err := os.Stat(dst); err == nil {
		t.Fatal("half a model lies under its name")
	}
	if len(k.Tiny.models(".kte")) != 0 {
		t.Error("half a model counts as a model")
	}
	// (it is told of, and can be taken away under its own name)
	if st := k.Tiny.status(); len(st["partial"].([]tinyFile)) != 1 || len(st["words"].([]tinyFile)) != 0 {
		t.Errorf("status with half a model: %+v", st)
	}
	half, _ := os.ReadFile(dst + ".part")
	if err := k.Tiny.remove("words.kte.part"); err != nil {
		t.Errorf("removing half a model: %v", err)
	}
	_ = os.WriteFile(dst+".part", half, 0o644)
	// the second try goes on from there
	b.fail, b.served, b.ranges = 0, 0, nil
	got, err := k.Lab.pack(args("words.kte"))
	if err != nil {
		t.Fatal(err)
	}
	if b.served != 2 || b.ranges[0] != fmt.Sprintf("bytes=%d-%d", packPiece, 2*packPiece-1) {
		t.Errorf("the second try asked for %v", b.ranges)
	}
	if have, _ := os.ReadFile(dst); !bytes.Equal(have, file) {
		t.Fatal("the model on the Kindle is not the one on the computer")
	}
	if _, err := os.Stat(dst + ".part"); err == nil {
		t.Error("the .part file stays")
	}
	if got["name"] != "words.kte" || got["fetchedMB"].(float64) > 3.1 {
		t.Errorf("it says %+v", got)
	}
	// once more: it is here already, nothing is fetched
	b.served = 0
	if got, err := k.Lab.pack(args("words.kte")); err != nil || got["same"] != true || b.served != 0 {
		t.Errorf("a second time: %+v, %v, asked %d times", got, err, b.served)
	}
	// damaged on the way: nothing is kept, and the good one of before stays
	b.damage = true
	if _, err := k.Lab.pack(args("other.kte")); err == nil || !strings.Contains(err.Error(), "damaged") {
		t.Errorf("a damaged model: %v", err)
	}
	if names, _ := os.ReadDir(k.tinyDir()); len(names) != 1 || names[0].Name() != "words.kte" {
		t.Errorf("after a damaged one, packs/ai holds %v", names)
	}
	// nothing staged on the computer
	b.damage, b.file = false, nil
	if _, err := k.Lab.pack(args("third.kte")); err == nil || !strings.Contains(err.Error(), "kosbridge") {
		t.Errorf("nothing staged: %v", err)
	}
	// the lab's own commands: what lies there, and one taken away
	out := k.Lab.Do(labJob{Cmd: "packs"})
	if v, _ := out.Data.(map[string]any); !out.OK || len(v["words"].([]tinyFile)) != 1 {
		t.Errorf("packs: %+v", out)
	}
	if out := k.Lab.Do(labJob{Cmd: "packs", Args: map[string]any{"rm": "words.kte"}}); !out.OK {
		t.Fatal(out.Error)
	}
	if names, _ := os.ReadDir(k.tinyDir()); len(names) != 0 {
		t.Errorf("after rm, packs/ai holds %v", names)
	}
	if out := k.Lab.Do(labJob{Cmd: "packs", Args: map[string]any{"rm": "../config/settings.json"}}); out.OK {
		t.Error("rm reached outside packs/ai")
	}
}

// The models as packs: the list, a download with its checksum, one that
// arrives damaged, one that isn't there, one that is stopped; a list that was
// never published, and a server that doesn't answer.
func TestTinyStore(t *testing.T) {
	k := tinyKernel(t, false)
	in := &tinyStandIn{}
	srv := httptest.NewServer(in)
	defer srv.Close()
	_ = k.Settings.Merge(map[string]any{"ai": map[string]any{"catalog": srv.URL + "/models/models.json"}})
	waitFor := func(what string, ok func() bool) {
		t.Helper()
		for i := 0; i < 400; i++ {
			if ok() {
				return
			}
			time.Sleep(25 * time.Millisecond)
		}
		t.Fatalf("%s: never (jobs %+v)", what, k.Tiny.jobList())
	}
	has := func(name string) bool { _, err := os.Stat(filepath.Join(k.tinyDir(), name)); return err == nil }

	list, err := k.Tiny.offers(true)
	if err != nil || len(list) != 4 {
		t.Fatalf("the list: %d models, %v (a name that leaves the folder and an unknown kind are left out)", len(list), err)
	}
	if list[0].File != "made-up-words.kte" || list[1].File != "made-up-talk.ktm" || list[0].Installed || !strings.HasPrefix(list[0].Download, srv.URL) {
		t.Errorf("the list: %+v", list[:2])
	}
	// one comes, and is checked
	if _, err := k.Tiny.get("made-up-words"); err != nil {
		t.Fatal(err)
	}
	waitFor("the model of meanings", func() bool { return has("made-up-words.kte") && len(k.Tiny.jobList()) == 0 })
	if list, _ = k.Tiny.offers(false); !list[0].Installed || list[1].Installed {
		t.Errorf("after the download: %+v", list[:2])
	}
	if _, err := k.Tiny.get("made-up-words"); err == nil || !strings.Contains(err.Error(), "already") {
		t.Errorf("a second time: %v", err)
	}
	if _, err := k.Tiny.get("no-such"); err == nil {
		t.Error("a model the list doesn't have was begun")
	}
	// damaged on the way: nothing is kept, and it says so
	if _, err := k.Tiny.get("damaged"); err != nil {
		t.Fatal(err)
	}
	waitFor("the damaged one fails", func() bool { j := k.Tiny.jobList(); return len(j) == 1 && j[0].State == "failed" })
	if j := k.Tiny.jobList()[0]; !strings.Contains(j.Error, "damaged on the way") || has("damaged.kte") {
		t.Errorf("damaged: %+v, kept %v", j, has("damaged.kte"))
	}
	// (a failed one doesn't stand in the way of the next)
	if _, err := k.Tiny.get("gone"); err != nil {
		t.Fatal(err)
	}
	waitFor("the one that is gone fails", func() bool {
		for _, j := range k.Tiny.jobList() {
			if j.ID == "gone" && j.State == "failed" {
				return true
			}
		}
		return false
	})
	k.Tiny.stopGet("gone")
	k.Tiny.stopGet("damaged")
	if n := len(k.Tiny.jobList()); n != 0 {
		t.Errorf("%d failed downloads stay after they were put away", n)
	}
	// stopped half-way: nothing of it stays
	in.how.Store("slow")
	if _, err := k.Tiny.get("made-up-talk"); err != nil {
		t.Fatal(err)
	}
	if _, err := k.Tiny.get("damaged"); err == nil || !strings.Contains(err.Error(), "coming already") {
		t.Errorf("a second download beside the first: %v", err)
	}
	waitFor("it moves", func() bool { j := k.Tiny.jobList(); return len(j) == 1 && j[0].Done > 0 && j[0].Done < j[0].Total })
	k.Tiny.stopGet("made-up-talk")
	waitFor("it stops", func() bool { return len(k.Tiny.jobList()) == 0 })
	left, _ := os.ReadDir(k.tinyDir())
	if len(left) != 1 || left[0].Name() != "made-up-words.kte" {
		t.Errorf("after a stop, packs/ai holds %v", left)
	}
	// the whole of it, slowly: the speaking model is there and answers
	in.how.Store("")
	if _, err := k.Tiny.get("made-up-talk"); err != nil {
		t.Fatal(err)
	}
	waitFor("the speaking model", func() bool { return has("made-up-talk.ktm") && len(k.Tiny.jobList()) == 0 })
	if k.Tiny.model(".ktm") == "" {
		t.Error("the downloaded speaking model isn't found")
	}
	// the server doesn't answer: the list that was kept is shown
	in.how.Store("down")
	if list, err := k.Tiny.offers(true); err != nil || len(list) != 4 || !list[1].Installed {
		t.Errorf("without the server: %d, %v", len(list), err)
	}
	// no list was ever published: said as it is
	in.how.Store("none")
	if _, err := k.Tiny.offers(true); err != errNoTinyList {
		t.Errorf("no list: %v", err)
	}
	// through the routes, and not from the Kids profile
	in.how.Store("")
	h := k.Routes()
	if code, m := call(t, h, "GET", "/api/tiny/offers?fresh=1", nil); code != 200 || len(m["models"].([]any)) != 4 {
		t.Errorf("GET offers: %d %v", code, m)
	}
	if code, m := call(t, h, "POST", "/api/tiny/get", map[string]any{"id": "made-up-talk"}); code != 400 || !strings.Contains(fmt.Sprint(m["error"]), "already") {
		t.Errorf("POST get: %d %v", code, m)
	}
	if code, _ := call(t, h, "POST", "/api/tiny/get", map[string]any{"id": "made-up-talk", "stop": true}); code != 200 {
		t.Errorf("POST get stop: %d", code)
	}
	for _, p := range []string{"/api/tiny/get", "/api/tiny/offers", "/api/tiny/remove", "/api/tiny/find"} {
		r := httptest.NewRequest("POST", p, nil)
		if !kidsBlocked(r) {
			t.Errorf("%s is open to the Kids profile", p)
		}
	}
}
