package main

import (
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"
)

// What Google's refusals become: one or two sentences without its addresses
// and the internal names of its quotas.
func TestAPIErrorWords(t *testing.T) {
	say := func(code int, body any) string {
		b, _ := json.Marshal(body)
		if s, ok := body.(string); ok {
			b = []byte(s)
		}
		return apiError("Gemini", &http.Response{StatusCode: code, Body: io.NopCloser(strings.NewReader(string(b)))}).Error()
	}
	plain := func(s string) any { return map[string]any{"error": map[string]any{"message": s}} }
	for _, c := range []struct {
		code int
		body any
		want string
	}{
		{429, fixGeminiQuota("gemini-3.1-flash-image", "0", "day", "13h20m18.774037769s"), "Google’s free plan makes no pictures: this key’s limit for gemini-3.1-flash-image is 0. It needs billing turned on in Google AI Studio."},
		{429, fixGeminiQuota("gemini-nano-banana-3", "0", "day", "2h"), "Google’s free plan makes no pictures: this key’s limit for gemini-nano-banana-3 is 0. It needs billing turned on in Google AI Studio."},
		{429, fixGeminiQuota("gemini-4-carbon", "0", "day", "34.07s"), "This key’s plan doesn’t include gemini-4-carbon: its limit there is 0. Choose another model, or turn on billing in Google AI Studio."},
		{429, fixGeminiQuota("gemini-3.8-flash", "10", "minute", "34.07s"), "Gemini: too many questions from this key. Try again in 35 seconds."},
		{429, fixGeminiQuota("gemini-3.8-flash", "10", "minute", "2m10.5s"), "Gemini: too many questions from this key. Try again in 3 minutes."},
		{429, fixGeminiQuota("gemini-3.8-flash", "10", "minute", "1h0m0s"), "Gemini: too many questions from this key. Try again in 61 minutes."},
		{429, plain("Resource has been exhausted (e.g. check quota)."), "Gemini: too many questions from this key for now. Try again in a minute."},
		{400, plain("API key not valid. Please pass a valid API key."), "Gemini: API key not valid. Please pass a valid API key. (HTTP 400)"},
		{503, "<html>no</html>", "Gemini: HTTP 503"},
	} {
		if got := say(c.code, c.body); got != c.want {
			t.Errorf("%d:\n got %s\nwant %s", c.code, got, c.want)
		}
	}
	if got := say(500, plain(strings.Repeat("a long\nstory ", 900))); len(got) > 460 || strings.Contains(got, "\n") {
		t.Errorf("a long one: %d letters", len(got))
	}
	day := say(429, fixGeminiQuota("gemini-3.8-flash", "20", "day", "13h20m18.774037769s"))
	if !strings.HasPrefix(day, "Gemini: this key has used up what it may ask this model in a day. The next day begins in ") {
		t.Error(day)
	}
	for d, want := range map[time.Duration]string{13*time.Hour + 20*time.Minute: "13 hours", 70 * time.Minute: "an hour", 5 * time.Minute: "a few minutes"} {
		if got := inHours(d); got != want {
			t.Errorf("%v: %s", d, got)
		}
	}
}
