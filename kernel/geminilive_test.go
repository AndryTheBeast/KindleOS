package main

import (
	"bytes"
	"log"
	"net/http"
	"os"
	"runtime"
	"strings"
	"testing"
	"time"
)

func liveRig(t *testing.T) (*Kernel, *fixtures) {
	t.Helper()
	fix := &fixtures{}
	k, _ := geminiRig(t, func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == geminiLivePath {
			fix.geminiLine(w, r)
			return
		}
		streamed(w, map[string]any{"text": "In writing."})
	})
	return k, fix
}

func liveSays(t *testing.T, k *Kernel, model string, search bool, said ...string) *Job {
	t.Helper()
	msgs := []ChatMessage{}
	for i, s := range said {
		msgs = append(msgs, ChatMessage{Role: []string{"user", "assistant"}[i%2], Text: s})
	}
	return geminiSays(t, k, ChatRequest{Model: model, System: "Answer kindly.", Messages: msgs, WebSearch: search})
}

func lastLive(f *fixtures) map[string]any {
	f.mu.Lock()
	defer f.mu.Unlock()
	for i := len(f.log) - 1; i >= 0; i-- {
		if f.log[i]["kind"] == "geminiLive" {
			return f.log[i]
		}
	}
	return map[string]any{}
}

// An answer that is spoken arrives as its words; what was said before goes
// along; the sound is counted and thrown away.
func TestLive(t *testing.T) {
	k, fix := liveRig(t)
	for _, m := range []string{"gemini-live-1", "gemini-4-live", "gemini-3.8-live", "gemini-3.1-flash-live-preview"} {
		j := liveSays(t, k, m, false, "Hello")
		if j.Error != "" || j.Text != "Hello from the live self-test. This answer was spoken, and you read its words." {
			t.Errorf("%s: %q %q", m, j.Text, j.Error)
		}
		if j.InTok != 31 || j.OutTok != 88 || j.Came < 90<<10 || j.Came > 110<<10 {
			t.Errorf("%s: %d in, %d out, %d bytes", m, j.InTok, j.OutTok, j.Came)
		}
		in := lastLive(fix)
		if s, _ := in["system"].(string); in["model"] != m || in["text"] != "Hello" || !strings.HasPrefix(s, "Answer kindly.") || !strings.HasSuffix(s, liveHow) || strings.Contains(s, "so far") {
			t.Errorf("%s was asked: %v", m, in)
		}
	}
	if j := liveSays(t, k, "gemini-live-1", false, "My cat is called Fig", "A good name.", "What did I say?"); j.Text != "You said: My cat is called Fig" {
		t.Errorf("before: %q %q", j.Text, j.Error)
	}
	// search: asked for, and again without it where the model has none
	if j := liveSays(t, k, "gemini-4-live", true, "Hello"); j.Error != "" || lastLive(fix)["search"] != true {
		t.Errorf("search: %q %v", j.Error, lastLive(fix))
	}
	if j := liveSays(t, k, "gemini-3.1-flash-live-preview", true, "Hello"); j.Error != "" || !strings.HasPrefix(j.Text, "Hello from") || lastLive(fix)["search"] != false {
		t.Errorf("no search there: %q %q", j.Text, j.Error)
	}
	u := k.AI.modelUse("gemini-4-live")
	if u["day"] != 2 || u["dayTokens"] != int64(238) || u["prices"] != geminiLivePrices {
		t.Errorf("counted: %v", u)
	}
	// what isn't the chat is written, not spoken
	_ = k.Settings.Merge(map[string]any{"ai": map[string]any{"geminiModel": "gemini-4-live"}})
	if j := liveSays(t, k, "", false, "Hello"); j.Text != "In writing." || j.Model != geminiDefault {
		t.Errorf("Ask: %q by %s", j.Text, j.Model)
	}
}

// What goes wrong, and that the key is in no word of it and in no log.
func TestLiveFails(t *testing.T) {
	k, fix := liveRig(t)
	a, b, c := liveFirst, liveNext, liveLast
	liveFirst, liveNext, liveLast = 2*time.Second, 300*time.Millisecond, 200*time.Millisecond
	var out bytes.Buffer
	log.SetOutput(&out)
	defer func() { liveFirst, liveNext, liveLast = a, b, c; log.SetOutput(os.Stderr) }()
	for q, want := range map[string][2]string{
		"Now drop the line":           {"Hello from the live self-test. ", errCutOff.Error()},
		"say nothing more after that": {"Hello from the live self-test. ", errTooSlow.Error()},
		"It is too long for one line": {"Hello from the live self-test. ", "Google closed the line before the answer was at its end. Ask it to go on."},
		"That was enough for today":   {"", errLiveLimit.Error()},
		"Has it gone away?":           {"", "Gemini: your key doesn’t have this model (any more). Choose another in Gemini › Settings."},
		"mute, please":                {"", errLiveMute.Error()},
	} {
		if j := liveSays(t, k, "gemini-4-live", false, q); j.Text != want[0] || j.Error != want[1] {
			t.Errorf("%s: %q, %q", q, j.Text, j.Error)
		}
	}
	_ = k.Secrets.Merge(map[string]any{"gemini": "AIzaWrongKey"})
	if j := liveSays(t, k, "gemini-4-live", false, "Hello"); j.Error != "Gemini: API key not valid. Look at it in Gemini › Settings." {
		t.Errorf("wrong key: %q", j.Error)
	}
	if at := lastLive(fix)["address"]; at != geminiLivePath {
		t.Errorf("the address: %v", at)
	}
	k.ext["gemini"] = "http://127.0.0.1:1"
	if j := liveSays(t, k, "gemini-4-live", false, "Hello"); j.Error != errNotThere.Error() {
		t.Errorf("nobody there: %q", j.Error)
	}
	if s := out.String(); strings.Contains(s, "AIzaWrongKey") || strings.Contains(s, fixGeminiKey) {
		t.Errorf("the key is in the log:\n%s", s)
	}
}

// Stop ends the line at once, and what was there stays.
func TestLiveStop(t *testing.T) {
	k, _ := liveRig(t)
	j, err := k.AI.start(ChatRequest{Provider: "gemini", Model: "gemini-live-1", Messages: []ChatMessage{{Role: "user", Text: "take your time"}}})
	if err != nil {
		t.Fatal(err)
	}
	for j.empty() {
		time.Sleep(10 * time.Millisecond)
	}
	j.cancel()
	at := time.Now()
	for done := false; !done; {
		j.mu.Lock()
		done = j.Done
		j.mu.Unlock()
		if time.Since(at) > time.Second {
			t.Fatal("it goes on")
		}
		time.Sleep(5 * time.Millisecond)
	}
	if j.Text != "Hello from the " {
		t.Errorf("%q", j.Text)
	}
}

// Thirty long answers, 160 MB of sound: nothing of it stays.
func TestLiveMemory(t *testing.T) {
	k, _ := liveRig(t)
	log.SetOutput(&bytes.Buffer{})
	defer log.SetOutput(os.Stderr)
	heap := func() int64 {
		runtime.GC()
		runtime.GC()
		var m runtime.MemStats
		runtime.ReadMemStats(&m)
		return int64(m.HeapAlloc)
	}
	one := func() {
		if j := liveSays(t, k, "gemini-live-1", false, "Tell me a long story"); j.Error != "" || strings.Count(j.Text, "Sentence") != 40 {
			t.Fatalf("%q %d", j.Error, len(j.Text))
		}
	}
	for range 3 {
		one()
	}
	was, lines := heap(), runtime.NumGoroutine()
	came := int64(0)
	for range 30 {
		one()
		came += 40 * 96 << 10
	}
	time.Sleep(100 * time.Millisecond)
	now := heap()
	t.Logf("%d MB came; the heap: %d KB before, %d KB after; %d and %d goroutines", came>>20, was>>10, now>>10, lines, runtime.NumGoroutine())
	if now-was > 600<<10 || runtime.NumGoroutine() > lines+4 {
		t.Error("something stays")
	}
}

func TestLiveNames(t *testing.T) {
	for id, want := range map[string]bool{"gemini-live-1": true, "gemini-4-live": true, "gemini-3.8-live-extended-thinking": true, "gemini-3.1-flash-live-preview": true,
		"gemini-4-live-translate": false, "gemini-transcribe-live-1": false, "gemini-live-duplex-1": false, "gemini-2.5-flash-native-audio-preview-12-2025": false, "gemini-3.8-flash": false} {
		if geminiLive(id) != want {
			t.Error(id)
		}
	}
}
