package main

// Gemini's live models. They are made for talking: they hear and speak over a
// line that stays open. They take a written question too, and beside the sound
// of their answer they send its words. KindleOS writes, throws the sound away
// as it comes, and shows the words.
//
// A line for each question, closed when the answer is whole. What was said
// before goes along in the instructions: one of these models takes no turns of
// its own from before, and so all of them get it the same way.
//
// The key goes in the head of the request, as with the other models: the
// address, which programs like to write into their logs, doesn't have it
// (tried on 30 Dec 2026 with a key that was made up: Google reads it there).

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"
	"regexp"
	"strings"
	"time"
)

const (
	geminiLivePath   = "/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent"
	geminiLivePrices = "2026-12-30" // Google's price page, read for these on this day
	liveHow          = "Your answer is spoken aloud, and what you say is written down for the person, who reads it on a small screen. So whatever was said above about formatting, speak in plain whole sentences: no lists, headings, tables or code, and say formulas in words. Begin with the answer itself, not with a greeting or the question. Speak the language of the question. Be brief unless more is asked for."
)

// (variables for the tests)
var (
	liveFirst = 75 * time.Second        // for the first word: it may think or search first
	liveNext  = 40 * time.Second        // between two pieces
	liveLast  = 2500 * time.Millisecond // for the last words, after it has said that it is done
)

var geminiLiveNot = regexp.MustCompile(`translate|transcribe|duplex|tts|audio`)

func geminiLive(id string) bool {
	return strings.HasPrefix(id, "gemini") && strings.Contains(id, "live") && !geminiLiveNot.MatchString(id)
}

// geminiWriter is the model for all that isn't the chat (Ask, Translate,
// summaries, drawings): the chosen one, or KindleOS's own where that one speaks.
func (a *AI) geminiWriter() string {
	if m := a.k.Settings.String("ai.geminiModel"); !geminiLive(m) {
		return m
	}
	return geminiDefault
}

type liveHeard struct {
	Setup  *struct{} `json:"setupComplete"`
	Server *struct {
		Words struct {
			Text string `json:"text"`
		} `json:"outputTranscription"`
		Said   bool   `json:"generationComplete"`
		Turn   bool   `json:"turnComplete"`
		Status string `json:"interactionStatus"`
	} `json:"serverContent"`
	Usage struct {
		In  int64 `json:"promptTokenCount"`
		Out int64 `json:"responseTokenCount"`
	} `json:"usageMetadata"`
	Error *struct {
		Message string `json:"message"`
	} `json:"error"`
}

func (a *AI) runLive(ctx context.Context, key string, req ChatRequest, j *Job) {
	a.asked(req.Model, 0)
	err := a.liveTurn(ctx, key, req, req.WebSearch, j)
	if c := wsEnded(err); c != nil && req.WebSearch && j.empty() {
		if low := strings.ToLower(c.why); strings.Contains(low, "search") || strings.Contains(low, "tool") { // not with this model
			err = a.liveTurn(ctx, key, req, false, j)
		}
	}
	j.mu.Lock()
	all, text := j.InTok+j.OutTok, j.Text
	j.mu.Unlock()
	if ctx.Err() != nil { // stopped by hand, or after ten minutes: what is there stays
		j.finish("", ctx.Err())
		return
	}
	if err != nil {
		err = a.liveWords(req.Model, err, text != "")
		if key != "" { // (it can't be in there; and if it ever were)
			err = errors.New(strings.ReplaceAll(err.Error(), key, "…"))
		}
	} else {
		a.asked(req.Model, max(all, 1))
	}
	log.Printf("ai: live: %d letters, %d KB came, failed: %v", len(text), j.Came>>10, err != nil)
	j.finish("STOP", err)
}

func (j *Job) empty() bool { j.mu.Lock(); defer j.mu.Unlock(); return j.Text == "" }

// liveTurn: one line, one question, its answer into the job.
func (a *AI) liveTurn(ctx context.Context, key string, req ChatRequest, search bool, j *Job) error {
	base := a.k.endpoint("gemini", "https://generativelanguage.googleapis.com")
	l, resp, err := wsOpen(ctx, a.http.Transport, base+geminiLivePath, http.Header{"X-Goog-Api-Key": {key}})
	if err != nil {
		return netWords(err)
	}
	if resp != nil {
		defer resp.Body.Close()
		b, _ := io.ReadAll(io.LimitReader(resp.Body, 64<<10))
		if isPage(b) && resp.StatusCode < 400 {
			return errSignIn
		}
		resp.Body = io.NopCloser(bytes.NewReader(b))
		return a.refused(req.Model, resp)
	}
	defer l.close()
	setup := map[string]any{
		"model":                    "models/" + req.Model,
		"generationConfig":         map[string]any{"responseModalities": []string{"AUDIO"}},
		"outputAudioTranscription": map[string]any{},
		"systemInstruction":        map[string]any{"parts": []any{map[string]string{"text": liveSystem(req)}}},
	}
	if search {
		setup["tools"] = []any{map[string]any{"googleSearch": map[string]any{}}}
	}
	if err := l.say(map[string]any{"setup": setup}); err != nil {
		return netWords(err)
	}
	asked, said, busy := false, false, false
	patience := liveFirst
	for {
		b, err := l.next(patience)
		j.mu.Lock()
		j.Came += l.came
		j.mu.Unlock()
		l.came = 0
		if err != nil {
			c := wsEnded(err)
			if said && !j.empty() && (errors.Is(err, errTooSlow) || c == nil || c.code <= 1001) {
				return nil // it had said that it was done
			}
			switch {
			case c != nil:
				return c
			case errors.Is(err, errTooSlow), errors.Is(err, errTooBig), errors.Is(err, errOdd):
				return err
			case !j.empty():
				return errCutOff
			}
			return netWords(err)
		}
		var m liveHeard
		if json.Unmarshal(b, &m) != nil {
			return errOdd
		}
		if m.Error != nil {
			return &wsClosed{1011, m.Error.Message}
		}
		if m.Setup != nil && !asked {
			asked = true
			if err := l.say(map[string]any{"realtimeInput": map[string]string{"text": req.Messages[len(req.Messages)-1].Text}}); err != nil {
				return netWords(err)
			}
		}
		if m.Usage.In+m.Usage.Out > 0 {
			j.mu.Lock()
			j.InTok, j.OutTok = max(j.InTok, m.Usage.In), max(j.OutTok, m.Usage.Out)
			j.mu.Unlock()
		}
		s := m.Server
		if s == nil {
			continue
		}
		if t := s.Words.Text; t != "" {
			if j.empty() {
				t = strings.TrimLeft(t, " \n")
			}
			j.append(t)
		}
		if s.Status != "" {
			busy = s.Status == "IN_PROGRESS"
		}
		said = said || s.Said || s.Turn
		switch {
		case s.Status == "IDLE", s.Turn && !busy:
			if j.empty() {
				return errLiveMute
			}
			return nil
		case said && !busy:
			patience = liveLast
		case !j.empty():
			patience = liveNext
		}
	}
}

func (l *wsLine) say(v any) error {
	b, err := json.Marshal(v)
	if err != nil {
		return err
	}
	return l.send(wsText, b)
}

func liveSystem(req ChatRequest) string {
	s := strings.TrimSpace(req.System)
	if before := req.Messages[:len(req.Messages)-1]; len(before) > 0 {
		s += "\n\nWhat was said in this conversation so far:"
		for _, m := range before {
			who := "The person"
			if m.Role == "assistant" {
				who = "You"
			}
			s += "\n" + who + ": " + strings.TrimSpace(m.Text)
		}
		s += "\n(The next thing that the person says goes on from there.)"
	}
	return strings.TrimSpace(s + "\n\n" + liveHow)
}

var (
	errLiveMute  = errors.New("It spoke, and sent no words of it. Try again, or choose another model.")
	errLiveLimit = errors.New("Gemini: this key has reached a limit of this model, the minute’s or the day’s. Try again in a minute, or choose another model.")
)

// liveWords: why the line was closed, in words for the person (Google cuts its
// own after 123 letters).
func (a *AI) liveWords(model string, err error, some bool) error {
	c := wsEnded(err)
	if c == nil {
		return err
	}
	low := strings.ToLower(c.why)
	switch {
	case strings.Contains(low, "quota") || strings.Contains(low, "rate limit") || strings.Contains(low, "exhausted"):
		b, _ := json.Marshal(map[string]any{"error": map[string]any{"message": c.why}})
		a.learn(model, b)
		if quotaNone.MatchString(c.why) {
			return errors.New(quotaWords("Gemini", c.why, ""))
		}
		return errLiveLimit
	case strings.Contains(low, "api key"):
		return errors.New("Gemini: API key not valid. Look at it in Gemini › Settings.")
	case strings.Contains(low, "not found") || strings.Contains(low, "not supported for"):
		return errors.New("Gemini: your key doesn’t have this model (any more). Choose another in Gemini › Settings.")
	case some: // too long for one line, or a line that Google closed
		return errors.New("Google closed the line before the answer was at its end. Ask it to go on.")
	case c.why != "":
		return errors.New("Gemini: " + cut(strings.Join(strings.Fields(c.why), " "), 300))
	}
	return errCutOff
}
