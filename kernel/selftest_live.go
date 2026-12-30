package main

// The stand-in for Gemini's live models (geminilive.go), on the self-test's
// fixtures: the same line, the same messages, and what can go wrong with it.
// The question decides: "a long story", "drop the line", "say nothing more",
// "too long for one line", "enough for today", "gone away", "take your time",
// "mute", "what did I say"; the key and the search as Google has them.

import (
	"bufio"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"time"
)

func (f *fixtures) geminiLine(w http.ResponseWriter, r *http.Request) {
	hj, ok := w.(http.Hijacker)
	if !ok || !strings.EqualFold(r.Header.Get("Upgrade"), "websocket") {
		w.WriteHeader(http.StatusUpgradeRequired)
		return
	}
	c, rw, err := hj.Hijack()
	if err != nil {
		return
	}
	defer c.Close()
	_, _ = fmt.Fprintf(c, "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: %s\r\n\r\n", wsAccept(r.Header.Get("Sec-WebSocket-Key")))
	end := func(code int, why string) {
		_ = wsWrite(c, wsClose, append([]byte{byte(code >> 8), byte(code)}, cut(why, 120)...), false)
		_ = c.SetReadDeadline(time.Now().Add(time.Second))
		_, _, _, _ = wsRead(rw.Reader, nil)
	}
	send := func(v any) error {
		b, _ := json.Marshal(v)
		_ = c.SetWriteDeadline(time.Now().Add(10 * time.Second))
		return wsWrite(c, wsBin, b, false) // (Google sends its words in binary frames)
	}
	var setup struct {
		Setup struct {
			Model  string           `json:"model"`
			Tools  []map[string]any `json:"tools"`
			System struct {
				Parts []struct {
					Text string `json:"text"`
				} `json:"parts"`
			} `json:"systemInstruction"`
			Words  *struct{} `json:"outputAudioTranscription"`
			Config struct {
				As []string `json:"responseModalities"`
			} `json:"generationConfig"`
		} `json:"setup"`
	}
	if !fixHears(rw.Reader, &setup) {
		return
	}
	system := ""
	for _, p := range setup.Setup.System.Parts {
		system += p.Text
	}
	model := strings.TrimPrefix(setup.Setup.Model, "models/")
	in := map[string]any{"model": model, "system": system, "search": len(setup.Setup.Tools) > 0, "address": r.URL.String()}
	switch {
	case r.Header.Get("x-goog-api-key") != fixGeminiKey:
		f.note("geminiLive", in)
		end(1007, "API key not valid. Please pass a valid API key.")
		return
	case setup.Setup.Words == nil || len(setup.Setup.Config.As) != 1 || setup.Setup.Config.As[0] != "AUDIO":
		end(1007, "Request contains an invalid argument.")
		return
	case !geminiLive(model):
		end(1008, "models/"+model+" is not found for API version v1beta, or is not supported for bidiGenerateContent.")
		return
	case len(setup.Setup.Tools) > 0 && strings.Contains(model, "preview"):
		f.note("geminiLive", in)
		end(1007, "Search as tool is not enabled for this model.")
		return
	}
	_ = send(map[string]any{"setupComplete": map[string]any{}})
	var q struct {
		In struct {
			Text string `json:"text"`
		} `json:"realtimeInput"`
	}
	if !fixHears(rw.Reader, &q) {
		return
	}
	in["text"] = q.In.Text
	f.note("geminiLive", in)

	// (a question that failed goes along with the next one: the last of them counts)
	low, size, pause := strings.ToLower(q.In.Text[strings.LastIndex(q.In.Text, "\n")+1:]), 24<<10, 60*time.Millisecond
	words := []string{"Hello from the ", "live self-test. ", "This answer was spoken, ", "and you read its words."}
	switch {
	case strings.Contains(low, "enough for today"):
		end(1011, "You exceeded your current quota, please check your plan and billing details. For more information on this error, head to: https://")
		return
	case strings.Contains(low, "gone away"):
		end(1008, "models/"+model+" is not found for API version v1beta, or is not supported for bidiGenerateContent.")
		return
	case strings.Contains(low, "a long story"):
		words = nil
		for i := range 40 {
			words = append(words, fmt.Sprintf("Sentence %d of the story is about a lamp by the sea. ", i+1))
		}
		size, pause = 96<<10, 3*time.Millisecond
	case strings.Contains(low, "take your time"):
		pause = 1500 * time.Millisecond
	case strings.Contains(low, "what did i say"):
		words = []string{"You said: ", "nothing before."}
		if _, was, ok := strings.Cut(system, "\nThe person: "); ok {
			was, _, _ = strings.Cut(was, "\n")
			words[1] = was
		}
	}
	busy := func(on bool) string { return map[bool]string{true: "IN_PROGRESS", false: "IDLE"}[on] }
	newer := model == "gemini-live-1" || model == "gemini-4-live"
	sound := base64.StdEncoding.EncodeToString(make([]byte, size*3/4))
	for i, t := range words {
		s := map[string]any{"modelTurn": map[string]any{"parts": []any{map[string]any{"inlineData": map[string]any{"mimeType": "audio/pcm;rate=24000", "data": sound}}}}}
		if !strings.Contains(low, "mute") {
			s["outputTranscription"] = map[string]any{"text": t}
		}
		if newer {
			s["interactionStatus"] = busy(true)
		}
		if send(map[string]any{"serverContent": s}) != nil {
			return
		}
		if i == 1 {
			switch {
			case strings.Contains(low, "drop the line"):
				return
			case strings.Contains(low, "say nothing more"): // the line stays open, and nothing comes
				_ = c.SetReadDeadline(time.Now().Add(3 * time.Minute))
				_, _, _, _ = wsRead(rw.Reader, nil)
				return
			case strings.Contains(low, "too long for one line"):
				end(1008, "Session closed due to client inactivity.")
				return
			}
			_ = wsWrite(c, wsPing, []byte("still there?"), false)
		}
		time.Sleep(pause)
	}
	_ = send(map[string]any{"serverContent": map[string]any{"generationComplete": true}})
	last := map[string]any{"turnComplete": true}
	if newer {
		last["interactionStatus"] = busy(false)
	}
	_ = send(map[string]any{"serverContent": last, "usageMetadata": map[string]any{"promptTokenCount": 31, "responseTokenCount": 88, "totalTokenCount": 119}})
	_ = c.SetReadDeadline(time.Now().Add(5 * time.Second))
	_, _, _, _ = wsRead(rw.Reader, nil) // until it is closed from there
}

func fixHears(br *bufio.Reader, v any) bool {
	for {
		_, op, b, err := wsRead(br, nil)
		if err != nil || op == wsClose {
			return false
		}
		if op == wsText {
			return json.Unmarshal(b, v) == nil
		}
	}
}
