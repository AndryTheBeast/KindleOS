package main

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
)

// AI runs chat requests for the Claude and Gemini apps.
//
// Replies stream into a "job" that the UI polls (/api/ai/jobs/<id>?from=N).
// Polling instead of a live stream lets the E-Ink UI batch new text into one
// partial refresh every second or so, rather than repainting per token.

type ChatMessage struct {
	Role string `json:"role"` // "user" | "assistant"
	Text string `json:"text"`
}

type ChatRequest struct {
	Provider  string        `json:"provider"` // "gemini" (Claude goes through the bridge: claudebridge.go)
	Model     string        `json:"model"`
	System    string        `json:"system"`
	Messages  []ChatMessage `json:"messages"`
	WebSearch bool          `json:"webSearch"`
	Effort    string        `json:"effort"` // claude: low | medium | high
}

type Job struct {
	ID     string `json:"id"`
	Text   string `json:"text"`
	Done   bool   `json:"done"`
	Error  string `json:"error,omitempty"`
	Stop   string `json:"stop,omitempty"`
	Model  string `json:"model,omitempty"`
	InTok  int64  `json:"inputTokens,omitempty"`
	OutTok int64  `json:"outputTokens,omitempty"`
	Came   int64  `json:"came,omitempty"` // a live model: what came over the line, its sound with it (geminilive.go)
	// through the one door (aidoor.go):
	Brain   string      `json:"brain,omitempty"` // who answers
	Stage   string      `json:"stage,omitempty"` // what happens before the first word: waiting, loading, answering, "part 2 of 5"
	Ahead   int         `json:"ahead,omitempty"` // questions before this one
	Tool    *aiToolCall `json:"tool,omitempty"`  // the page is asked to run this, and to ask again with what it gave
	Web     *aiWebDone  `json:"web,omitempty"`   // what was looked up on the web for this answer (aiweb.go)
	Offer   *aiWebOffer `json:"offer,omitempty"` // the page asks "Shall I look on the web?" with these words
	Keep    *aiKeep     `json:"keep,omitempty"`  // the page asks "Shall I remember that?" (aiknows.go)
	From    string      `json:"from,omitempty"`  // what the Kindle itself looked in: "Weather" (ainear.go)
	started time.Time
	cancel  context.CancelFunc
	mu      sync.Mutex
}

func (j *Job) append(s string) { j.mu.Lock(); j.Text += s; j.mu.Unlock() }
func (j *Job) stage(s string, ahead int) {
	if j != nil {
		j.mu.Lock()
		j.Stage, j.Ahead = s, ahead
		j.mu.Unlock()
	}
}
func (j *Job) at(stage string) bool {
	j.mu.Lock()
	defer j.mu.Unlock()
	return j.Stage == stage
}
func (j *Job) finish(stop string, err error) {
	j.mu.Lock()
	j.Done = true
	j.Stop = stop
	if err != nil {
		j.Error = err.Error()
	}
	j.mu.Unlock()
}

// wait returns when the answer is whole; part: a second or more has gone by
// and it has grown past from; after 20 s in any case.
func (j *Job) wait(ctx context.Context, from int, part bool) { j.waitFor(ctx, from, part, "", false) }

// waitFor: also when what it does has changed (known: the page says which
// stage it has shown, as "stage/ahead"; the page says so at once then).
func (j *Job) waitFor(ctx context.Context, from int, part bool, stage string, known bool) {
	for begin := time.Now(); time.Since(begin) < 20*time.Second; {
		j.mu.Lock()
		done := j.Done || part && len(j.Text) > from && time.Since(begin) > time.Second || known && j.Stage+"/"+strconv.Itoa(j.Ahead) != stage
		j.mu.Unlock()
		if done {
			return
		}
		select {
		case <-ctx.Done():
			return
		case <-time.After(80 * time.Millisecond):
		}
	}
}

type AI struct {
	k    *Kernel
	mu   sync.Mutex
	jobs map[string]*Job
	seq  int
	http *http.Client

	use   sync.Mutex // what was asked and what is known of the limits (gemini.go)
	times []geminiAsk
}

func NewAI(k *Kernel) *AI {
	// ten minutes for a long answer, two for its first word (a model that
	// thinks first): a server that says nothing isn't waited for any longer
	tr := http.DefaultTransport.(*http.Transport).Clone()
	tr.ResponseHeaderTimeout = 2 * time.Minute
	return &AI{k: k, jobs: map[string]*Job{}, http: &http.Client{Timeout: 10 * time.Minute, Transport: tr}}
}

// newJob makes a job that can be followed at /api/ai/jobs/<id>, and ends after d at the latest.
func (a *AI) newJob(d time.Duration) (context.Context, *Job) {
	ctx, cancel := context.WithTimeout(context.Background(), d)
	a.mu.Lock()
	defer a.mu.Unlock()
	a.seq++
	j := &Job{ID: strconv.Itoa(a.seq) + "-" + strconv.FormatInt(time.Now().Unix(), 36), started: time.Now(), cancel: cancel}
	a.jobs[j.ID] = j
	for id, old := range a.jobs { // forget jobs older than an hour
		if time.Since(old.started) > time.Hour {
			delete(a.jobs, id)
		}
	}
	return ctx, j
}

func (a *AI) start(req ChatRequest) (*Job, error) {
	if len(req.Messages) == 0 {
		return nil, errors.New("no messages")
	}
	// "Only my computer": nothing is sent to a cloud, whoever asks (aidoor.go)
	if name := aiNames[req.Provider]; name != "" && req.Provider != aiComputer && a.k.Settings.Bool("ai.only", false) {
		return nil, fmt.Errorf("“Only my computer” is on in Settings › AI assistants: nothing is sent to %s.", name)
	}
	ctx, j := a.newJob(10 * time.Minute)
	cancel := j.cancel

	switch req.Provider {
	case "gemini":
		key, _ := a.k.Secrets.Get("gemini").(string)
		if key == "" {
			cancel()
			return nil, errors.New("add your Gemini API key in Gemini › Settings")
		}
		if req.Model == "" {
			req.Model = a.geminiWriter()
		}
		j.Model = req.Model
		go func() { defer cancel(); a.runGemini(ctx, key, req, j) }()
	case "claude": // one question (ask.go, scenes.go), never the chat page: that goes through the bridge (claudebridge.go)
		if !a.k.bridgePaired() {
			cancel()
			return nil, errNoPC
		}
		go func() { defer cancel(); a.runClaude(ctx, req, j) }()
	default:
		cancel()
		return nil, fmt.Errorf("unknown provider %q", req.Provider)
	}
	return j, nil
}

// ---------------------------------------------------------------- Gemini

func (a *AI) runGemini(ctx context.Context, key string, req ChatRequest, j *Job) {
	if geminiLive(req.Model) {
		a.runLive(ctx, key, req, j)
		return
	}
	type part struct {
		Text    string `json:"text"`
		Thought bool   `json:"thought,omitempty"` // what a model thinks before it answers isn't the answer
	}
	type content struct {
		Role  string `json:"role,omitempty"`
		Parts []part `json:"parts"`
	}
	// ask sends the question. Some models refuse instructions of their own or
	// a search: then the instructions stand before the first message, and the
	// question goes without the search.
	ask := func(system, search bool) (*http.Response, error) {
		body, contents := map[string]any{}, []content{}
		for _, m := range req.Messages {
			role := "user"
			if m.Role == "assistant" {
				role = "model"
			}
			contents = append(contents, content{Role: role, Parts: []part{{Text: m.Text}}})
		}
		if req.System != "" && system {
			body["systemInstruction"] = content{Parts: []part{{Text: req.System}}}
		} else if req.System != "" {
			contents[0].Parts = append([]part{{Text: req.System}}, contents[0].Parts...)
		}
		body["contents"] = contents
		if search {
			body["tools"] = []any{map[string]any{"google_search": map[string]any{}}}
		}
		b, _ := json.Marshal(body)
		u := a.k.endpoint("gemini", "https://generativelanguage.googleapis.com") + "/v1beta/models/" + url.PathEscape(req.Model) + ":streamGenerateContent?alt=sse"
		hr, _ := http.NewRequestWithContext(ctx, "POST", u, bytes.NewReader(b))
		hr.Header.Set("Content-Type", "application/json")
		hr.Header.Set("x-goog-api-key", key)
		return a.http.Do(hr)
	}
	a.asked(req.Model, 0)
	system, search := true, req.WebSearch
	resp, err := ask(system, search)
	for err == nil && resp.StatusCode == 400 && (system && req.System != "" || search) {
		said, _ := io.ReadAll(io.LimitReader(resp.Body, 64<<10))
		_ = resp.Body.Close()
		low := strings.ToLower(string(said))
		switch {
		case system && req.System != "" && strings.Contains(low, "instruction"):
			system = false
		case search && (strings.Contains(low, "search") || strings.Contains(low, "tool")):
			search = false
		default: // something else is wrong: that is what is said
			resp.Body = io.NopCloser(bytes.NewReader(said))
			j.finish("", apiError("Gemini", resp))
			return
		}
		resp, err = ask(system, search)
	}
	if err != nil {
		if ctx.Err() == nil { // (stopped by hand: said as it was)
			err = netWords(err)
		}
		j.finish("", err)
		return
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		j.finish("", a.refused(req.Model, resp))
		return
	}
	sc := bufio.NewScanner(resp.Body)
	sc.Buffer(make([]byte, 1<<20), 8<<20)
	stop, heard := "", false
	for sc.Scan() {
		line := sc.Text()
		if !strings.HasPrefix(line, "data:") {
			if !heard && isPage([]byte(line)) {
				j.finish("", errSignIn)
				return
			}
			continue
		}
		var chunk struct {
			Candidates []struct {
				Content      content `json:"content"`
				FinishReason string  `json:"finishReason"`
			} `json:"candidates"`
			Usage struct {
				In  int64 `json:"promptTokenCount"`
				Out int64 `json:"candidatesTokenCount"`
			} `json:"usageMetadata"`
		}
		if json.Unmarshal([]byte(strings.TrimSpace(line[5:])), &chunk) != nil {
			continue
		}
		heard = heard || len(chunk.Candidates) > 0 || chunk.Usage.In > 0
		for _, c := range chunk.Candidates {
			for _, p := range c.Content.Parts {
				if !p.Thought {
					j.append(p.Text)
				}
			}
			if c.FinishReason != "" {
				stop = c.FinishReason
			}
		}
		j.mu.Lock()
		j.InTok, j.OutTok = chunk.Usage.In, chunk.Usage.Out
		j.mu.Unlock()
	}
	j.mu.Lock()
	all := j.InTok + j.OutTok
	j.mu.Unlock()
	err = sc.Err()
	switch {
	case err != nil && ctx.Err() == nil:
		err = errCutOff
	case err == nil && !heard:
		err = errOdd // an empty answer without a word
	}
	if err == nil {
		a.asked(req.Model, max(all, 1))
	}
	j.finish(stop, err)
}

// refused is apiError, and what the answer says of the key's limits is kept.
func (a *AI) refused(model string, resp *http.Response) error {
	b, _ := io.ReadAll(io.LimitReader(resp.Body, 64<<10))
	resp.Body = io.NopCloser(bytes.NewReader(b))
	if resp.StatusCode == http.StatusTooManyRequests {
		a.learn(model, b)
	}
	return apiError("Gemini", resp)
}

func apiError(who string, resp *http.Response) error {
	b, _ := io.ReadAll(io.LimitReader(resp.Body, 64<<10))
	var e struct {
		Error struct {
			Message string `json:"message"`
		} `json:"error"`
	}
	if json.Unmarshal(b, &e) == nil && e.Error.Message != "" {
		if resp.StatusCode == http.StatusTooManyRequests {
			return errors.New(quotaWords(who, e.Error.Message, string(b)))
		}
		return fmt.Errorf("%s: %s (HTTP %d)", who, cut(strings.Join(strings.Fields(e.Error.Message), " "), 400), resp.StatusCode)
	}
	return fmt.Errorf("%s: HTTP %d", who, resp.StatusCode)
}

var (
	quotaNone  = regexp.MustCompile(`limit: 0\b`)
	quotaModel = regexp.MustCompile(`model: ([\w.\-]*\w)`)
	quotaWait  = regexp.MustCompile(`(?i)retry in (?:(\d+)h)?(?:(\d+)m)?(?:(\d+)(?:\.\d+)?s)?`)
)

// quotaWords says in a sentence or two what Google says in twenty lines (every
// quota by its internal name, with addresses): a limit of 0 means the key's
// plan doesn't have this model at all, which is so for every model that makes
// pictures on the free plan; anything else is a matter of waiting.
func quotaWords(who, msg, body string) string {
	if quotaNone.MatchString(msg) {
		model := "this model"
		if m := quotaModel.FindStringSubmatch(msg); m != nil {
			model = m[1]
		}
		if geminiMakesPictures(model) {
			return "Google’s free plan makes no pictures: this key’s limit for " + model + " is 0. It needs billing turned on in Google AI Studio."
		}
		return "This key’s plan doesn’t include " + model + ": its limit there is 0. Choose another model, or turn on billing in Google AI Studio."
	}
	if strings.Contains(body, "PerDay") || strings.Contains(msg, "per day limit") {
		_, next := geminiDay(time.Now())
		return who + ": this key has used up what it may ask this model in a day. The next day begins in " + inHours(time.Until(next)) + "."
	}
	if m := quotaWait.FindStringSubmatch(msg); m != nil {
		h, _ := strconv.Atoi(m[1])
		mi, _ := strconv.Atoi(m[2])
		s, _ := strconv.Atoi(m[3])
		if all := h*3600 + mi*60 + s + 1; all > 90 {
			return fmt.Sprintf("%s: too many questions from this key. Try again in %d minutes.", who, (all+59)/60)
		} else if all > 1 {
			return fmt.Sprintf("%s: too many questions from this key. Try again in %d seconds.", who, all)
		}
	}
	return who + ": too many questions from this key for now. Try again in a minute."
}

func inHours(d time.Duration) string {
	if h := int((d + 30*time.Minute).Hours()); h > 1 {
		return strconv.Itoa(h) + " hours"
	} else if h == 1 {
		return "an hour"
	}
	return "a few minutes"
}

// ---------------------------------------------------------------- routes

func (a *AI) Routes(mux *routeMux) {
	mux.HandleFunc("/api/ai/chat", func(w http.ResponseWriter, r *http.Request) {
		var req ChatRequest
		if err := readJSON(r, &req); err != nil {
			writeErr(w, 400, err)
			return
		}
		if req.Provider != "gemini" { // (Claude's chat goes through the bridge; its single questions through ask.go)
			writeErr(w, 400, fmt.Errorf("unknown provider %q", req.Provider))
			return
		}
		j, err := a.start(req)
		if err != nil {
			writeErr(w, 400, err)
			return
		}
		writeJSON(w, map[string]string{"id": j.ID, "model": j.Model})
	})
	// GET /api/ai/jobs/<id>?from=N → text from byte N onward; DELETE cancels.
	// wait=1: once the answer is whole (or after 20 s); wait=part: once there is more of it.
	mux.HandleFunc("/api/ai/jobs/", func(w http.ResponseWriter, r *http.Request) {
		id := strings.TrimPrefix(r.URL.Path, "/api/ai/jobs/")
		a.mu.Lock()
		j := a.jobs[id]
		a.mu.Unlock()
		if j == nil {
			writeErr(w, 404, errors.New("no such job"))
			return
		}
		if r.Method == http.MethodDelete {
			j.cancel()
			writeJSON(w, map[string]bool{"ok": true})
			return
		}
		from, _ := strconv.Atoi(r.URL.Query().Get("from"))
		if wait := r.URL.Query().Get("wait"); wait != "" {
			_, known := r.URL.Query()["stage"]
			j.waitFor(r.Context(), from, wait == "part", r.URL.Query().Get("stage"), known)
		}
		j.mu.Lock()
		defer j.mu.Unlock()
		if from < 0 || from > len(j.Text) {
			from = 0
		}
		writeJSON(w, map[string]any{"id": j.ID, "text": j.Text[from:], "length": len(j.Text), "done": j.Done,
			"error": j.Error, "stop": j.Stop, "model": j.Model, "inputTokens": j.InTok, "outputTokens": j.OutTok, "came": j.Came,
			"brain": j.Brain, "stage": j.Stage, "ahead": j.Ahead, "tool": j.Tool,
			"web": j.Web, "offer": j.Offer, "keep": j.Keep, "from": j.From})
	})
	mux.HandleFunc("/api/ai/models", func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Query().Get("provider") {
		case "gemini":
			// (what makes pictures is for backgrounds: backgrounds.go)
			ms, err := a.chatModels()
			if err != nil {
				writeErr(w, 502, err)
				return
			}
			writeJSON(w, ms)
		default:
			writeErr(w, 400, errors.New("unknown provider"))
		}
	})
	mux.HandleFunc("/api/ai/model", func(w http.ResponseWriter, r *http.Request) { writeJSON(w, a.modelUse(r.URL.Query().Get("id"))) })
}
