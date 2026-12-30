package main

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func geminiRig(t *testing.T, chat http.HandlerFunc) (*Kernel, http.Handler) {
	t.Helper()
	k := newTestKernel(t)
	h := k.Routes()
	fix := &fixtures{}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/v1beta/models" {
			fix.geminiModels(w, r)
			return
		}
		chat(w, r)
	}))
	t.Cleanup(srv.Close)
	k.ext = map[string]string{"gemini": srv.URL}
	_ = k.Secrets.Merge(map[string]any{"gemini": fixGeminiKey})
	return k, h
}

// a question asked, and what became of it
func geminiSays(t *testing.T, k *Kernel, req ChatRequest) *Job {
	t.Helper()
	req.Provider = "gemini"
	j, err := k.AI.start(req)
	if err != nil {
		t.Fatal(err)
	}
	for range 500 {
		j.mu.Lock()
		done := j.Done
		j.mu.Unlock()
		if done {
			return j
		}
		time.Sleep(5 * time.Millisecond)
	}
	t.Fatal("no answer")
	return nil
}

func streamed(w http.ResponseWriter, parts ...map[string]any) {
	b, _ := json.Marshal(map[string]any{"candidates": []any{map[string]any{"content": map[string]any{"role": "model", "parts": parts}, "finishReason": "STOP"}},
		"usageMetadata": map[string]any{"promptTokenCount": 12, "candidatesTokenCount": 9}})
	_, _ = w.Write([]byte("data: " + string(b) + "\r\n\r\n"))
}

// The list: what chats, the free ones first; what a refusal says of the key's
// limits is kept, and what is asked is counted by Google's day.
func TestGeminiModels(t *testing.T) {
	answer := func(w http.ResponseWriter, r *http.Request) { streamed(w, map[string]any{"text": "Hello"}) }
	k, h := geminiRig(t, func(w http.ResponseWriter, r *http.Request) { answer(w, r) })
	list := func() []geminiModel {
		rec := httptest.NewRecorder()
		r := httptest.NewRequest("GET", "/api/ai/models?provider=gemini", nil)
		r.Header.Set("X-KOS-Token", k.Token)
		h.ServeHTTP(rec, r)
		var l []geminiModel
		if json.Unmarshal(rec.Body.Bytes(), &l) != nil {
			t.Fatal(rec.Code, rec.Body)
		}
		return l
	}
	l, got := list(), ""
	for _, m := range l {
		got += m.ID + ":" + m.Free + " "
	}
	if want := "gemini-3.8-flash:yes gemini-3.5-flash-lite:yes gemma-4-31b-it:yes gemini-4-argon: gemini-4-carbon:no gemini-live-1:yes gemini-4-live:yes gemini-3.1-flash-live-preview:yes "; got != want {
		t.Fatalf("\n got %s\nwant %s", got, want)
	}
	if l[0].In != 1048576 || l[0].Out != 65536 || !strings.HasPrefix(l[0].About, "Stable version") || !l[0].Thinks {
		t.Errorf("%+v", l[0])
	}
	use := func(id string) (u struct {
		Limits      []geminiLimit
		Works       int64
		Minute, Day int
		DayTokens   int64
		Resets      int64
		Prices      string
	}) {
		_, d := kidsCall(t, h, k.Token, "GET", "/api/ai/model?id="+id, "")
		b, _ := json.Marshal(d)
		_ = json.Unmarshal(b, &u)
		return
	}
	if u := use("gemini-3.8-flash"); u.Day != 0 || u.Works != 0 || len(u.Limits) != 0 || u.Prices != geminiPrices || time.Until(time.UnixMilli(u.Resets)) > 25*time.Hour || time.Until(time.UnixMilli(u.Resets)) <= 0 {
		t.Errorf("before: %+v", u)
	}
	hello := ChatRequest{Model: "gemini-3.8-flash", Messages: []ChatMessage{{"user", "Hi"}}}
	if j := geminiSays(t, k, hello); j.Text != "Hello" || j.Error != "" {
		t.Fatal(j.Text, j.Error)
	}
	if u := use("gemini-3.8-flash"); u.Day != 1 || u.Minute != 1 || u.DayTokens != 21 || u.Works == 0 {
		t.Errorf("after one: %+v", u)
	}
	answer = func(w http.ResponseWriter, r *http.Request) {
		fixJSON(w, 429, fixGeminiQuota("gemini-3.8-flash", "20", "day", "9h"))
	}
	if j := geminiSays(t, k, hello); !strings.Contains(j.Error, "in a day") {
		t.Fatal(j.Error)
	}
	answer = func(w http.ResponseWriter, r *http.Request) {
		fixJSON(w, 429, map[string]any{"error": map[string]any{"message": "Enough.", "details": []any{map[string]any{"violations": []any{
			map[string]any{"quotaMetric": "x/generate_content_free_tier_requests", "quotaId": "GenerateRequestsPerMinutePerProjectPerModel-FreeTier", "quotaValue": "5"},
			map[string]any{"quotaMetric": "x/generate_content_free_tier_input_token_count", "quotaId": "InputTokensPerModelPerMinute-FreeTier", "quotaValue": "250000"}}}}}})
	}
	geminiSays(t, k, hello)
	answer = func(w http.ResponseWriter, r *http.Request) {
		fixJSON(w, 429, fixGeminiQuota("gemini-3.8-flash", "10", "minute", "9s"))
	}
	geminiSays(t, k, hello)
	said := ""
	for _, x := range use("gemini-3.8-flash").Limits {
		said += x.What + " " + x.Per + " " + string(rune('0'+min(x.N/10, 9))) + " "
	}
	if said != "questions minute 1 questions day 2 tokens minute 9 " { // 10, 20, 250,000; the 5 gave way to the 10
		t.Error(said)
	}
	if l := list(); len(l[0].Limits) != 3 {
		t.Errorf("the list has them too: %+v", l[0].Limits)
	}
	// a new day begins at midnight in California
	b, _ := json.Marshal(geminiUse{Day: "2020-01-01", N: map[string]int{"gemini-3.8-flash": 9}})
	_ = k.KV.Put("gemini", "used", b)
	if u := use("gemini-3.8-flash"); u.Day != 0 {
		t.Errorf("yesterday’s count: %+v", u)
	}
	day, next := geminiDay(time.Date(2026, 12, 24, 7, 59, 0, 0, time.UTC))
	if day != "2026-12-23" || !next.Equal(time.Date(2026, 12, 24, 8, 0, 0, 0, time.UTC)) {
		t.Error(day, next)
	}
	// rubbish in its place is no trouble
	_ = k.KV.Put("gemini", "used", json.RawMessage(`"no"`))
	_ = k.KV.Put("gemini", "limits", json.RawMessage(`[1]`))
	if u := use("gemini-3.8-flash"); u.Day != 0 || len(u.Limits) != 0 {
		t.Errorf("%+v", u)
	}
}

// A model that takes no instructions, or no search, is asked without them; its
// thoughts are not its answer.
func TestGeminiRefusesPart(t *testing.T) {
	var asked []string
	k, _ := geminiRig(t, func(w http.ResponseWriter, r *http.Request) {
		b, _ := io.ReadAll(r.Body)
		asked = append(asked, string(b))
		no := func(s string) { fixJSON(w, 400, map[string]any{"error": map[string]any{"message": s}}) }
		switch {
		case strings.Contains(string(b), "systemInstruction"):
			no("Developer instruction is not enabled for models/gemma-x")
		case strings.Contains(string(b), "google_search"):
			no("Search as a tool is not enabled for this model")
		case strings.Contains(string(b), "wrong"):
			no("Something else")
		default:
			streamed(w, map[string]any{"text": "Let me think.", "thought": true}, map[string]any{"text": "Yes."})
		}
	})
	j := geminiSays(t, k, ChatRequest{Model: "gemma-x", System: "Be brief.", WebSearch: true, Messages: []ChatMessage{{"user", "Is it?"}}})
	if j.Text != "Yes." || j.Error != "" || len(asked) != 3 || !strings.Contains(asked[2], `"parts":[{"text":"Be brief."},{"text":"Is it?"}]`) {
		t.Fatalf("%q %q %v", j.Text, j.Error, asked)
	}
	asked = nil
	j = geminiSays(t, k, ChatRequest{Model: "gemma-x", System: "Be brief.", WebSearch: true, Messages: []ChatMessage{{"user", "wrong"}}})
	if j.Error != "Gemini: Something else (HTTP 400)" || len(asked) != 3 {
		t.Fatalf("%q after %d", j.Error, len(asked))
	}
}

// The model KindleOS chose before Google retired it gives way to the new one;
// another choice stays.
func TestGeminiRetired(t *testing.T) {
	k := newTestKernel(t)
	for was, want := range map[string]string{"gemini-2.5-flash": geminiDefault, "gemini-2.5-pro": geminiDefault, "gemma-4-31b-it": "gemma-4-31b-it"} {
		_ = k.Settings.Merge(map[string]any{"ai": map[string]any{"geminiModel": was}})
		k.AI.modernise()
		if got := k.Settings.String("ai.geminiModel"); got != want {
			t.Errorf("%s: %s", was, got)
		}
	}
}
