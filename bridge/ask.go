package main

import (
	"bufio"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"
	"os"
	"os/exec"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

// One question, one answer: the marked words the Kindle wants translated or
// explained. Apart from the chat: Claude gets no tools at all, sees none of
// your files, and nothing of it is kept on this computer.
//
//	POST /ask {text, system}    → {id}
//	GET  /ask?id=&from=         → {text (from letter `from` on), length, done, error}
//	POST /ask/stop {id}

const (
	askMost  = 2 // at the same time
	askTime  = 3 * time.Minute
	askText  = 40000 // bytes of a question
	askReply = 200000
)

type ask struct {
	id   string
	mu   sync.Mutex
	text strings.Builder
	err  string
	done bool
	stop bool
	cmd  *exec.Cmd
	at   time.Time
}

type asks struct {
	mu  sync.Mutex
	seq int
	all map[string]*ask
}

var errAskFull = errors.New("busy: two questions are being answered")

func (a *asks) start(cfg *Config, text, system string) (*ask, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	open := 0
	for id, q := range a.all {
		q.mu.Lock()
		if !q.done {
			open++
		} else if time.Since(q.at) > 10*time.Minute {
			delete(a.all, id)
		}
		q.mu.Unlock()
	}
	if open >= askMost {
		return nil, errAskFull
	}
	if a.all == nil {
		a.all = map[string]*ask{}
	}
	a.seq++
	q := &ask{id: strconv.Itoa(a.seq) + "-" + randomToken(6), at: time.Now()}
	a.all[q.id] = q
	go q.run(cfg, text, system)
	return q, nil
}

func (a *asks) get(id string) *ask {
	a.mu.Lock()
	defer a.mu.Unlock()
	return a.all[id]
}

// stopAll ends what is being answered (the bridge closes).
func (a *asks) stopAll() {
	a.mu.Lock()
	defer a.mu.Unlock()
	for _, q := range a.all {
		q.halt()
	}
}

func (q *ask) halt() {
	q.mu.Lock()
	cmd := q.cmd
	if q.done {
		cmd = nil
	}
	q.stop = true
	q.mu.Unlock()
	if cmd != nil {
		killTree(cmd)
	}
}

func askArgs(cfg *Config, system string, plain bool) []string {
	args := []string{"--output-format", "stream-json", "--verbose", "--include-partial-messages", "--disallowedTools", "*", "--strict-mcp-config"}
	if !plain {
		args = append(args, "--no-session-persistence")
	}
	if system != "" {
		args = append(args, "--system-prompt", system)
	}
	if cfg.ChatModel != "" {
		args = append(args, "--model", cfg.ChatModel)
	}
	return args
}

func (q *ask) run(cfg *Config, text, system string) {
	from := time.Now()
	err := q.once(cfg, text, askArgs(cfg, system, false))
	if err != nil && strings.Contains(err.Error(), "unknown option") { // an older Claude Code
		err = q.once(cfg, text, askArgs(cfg, system, true))
	}
	q.mu.Lock()
	defer q.mu.Unlock()
	switch {
	case q.stop:
		q.err = "stopped"
	case err != nil:
		q.err = clip(oneLine(err.Error()), 500)
	case strings.TrimSpace(q.text.String()) == "":
		q.err = "no answer"
	}
	q.done, q.cmd, q.at = true, nil, time.Now()
	log.Printf("ask %s: %d letters in %.1f s, err %q", q.id, q.text.Len(), time.Since(from).Seconds(), clip(q.err, 120)) // (never what was asked)
}

func (q *ask) once(cfg *Config, text string, args []string) error {
	if err := os.MkdirAll(chatDir(), 0o700); err != nil {
		return err
	}
	cmd, err := claudeCmd(cfg, text, args, chatDir())
	if err != nil {
		return err
	}
	out, err := cmd.StdoutPipe()
	if err != nil {
		return err
	}
	var stderr limitedBuffer
	cmd.Stderr = &stderr
	q.mu.Lock()
	if q.stop {
		q.mu.Unlock()
		return errors.New("stopped")
	}
	if err := cmd.Start(); err != nil {
		q.mu.Unlock()
		return errors.New("couldn't start claude: " + err.Error())
	}
	q.cmd = cmd
	q.mu.Unlock()
	var late atomic.Bool
	timer := time.AfterFunc(askTime, func() { late.Store(true); killTree(cmd) })
	said, failed := q.read(out)
	werr := cmd.Wait()
	timer.Stop()
	switch {
	case late.Load():
		return errors.New("no answer within three minutes")
	case failed != "":
		return errors.New(failed)
	case werr != nil && !said:
		if s := strings.TrimSpace(stderr.String()); s != "" {
			return errors.New(s)
		}
		return errors.New("claude: " + werr.Error())
	}
	return nil
}

// read takes the answer from the stream as it is written.
func (q *ask) read(out io.Reader) (said bool, failed string) {
	sc := bufio.NewScanner(out)
	sc.Buffer(make([]byte, 64*1024), 16*1024*1024)
	add := func(s string) {
		q.mu.Lock()
		if q.text.Len()+len(s) <= askReply {
			q.text.WriteString(s)
		}
		q.mu.Unlock()
		said = true
	}
	for sc.Scan() {
		var m streamLine
		if json.Unmarshal(sc.Bytes(), &m) != nil {
			continue
		}
		switch m.Type {
		case "stream_event":
			var e streamEvent
			if json.Unmarshal(m.Event, &e) == nil && e.Type == "content_block_delta" && e.Delta.Type == "text_delta" && e.Delta.Text != "" {
				add(e.Delta.Text)
			}
		case "result":
			if m.IsError {
				if failed = m.Result; failed == "" {
					failed = m.Subtype
				}
			} else if !said && m.Result != "" { // (it came in one piece)
				add(m.Result)
			}
		}
	}
	_, _ = io.Copy(io.Discard, out)
	return said, failed
}

func (s *server) askNew(w http.ResponseWriter, r *http.Request) {
	var req struct{ Text, System string }
	if !readJSON(w, r, &req) {
		return
	}
	if s.claudeOff(w) {
		return
	}
	if strings.TrimSpace(req.Text) == "" || len(req.Text)+len(req.System) > askText {
		fail(w, http.StatusBadRequest, "nothing to ask, or too much")
		return
	}
	q, err := s.asks.start(s.cfg, req.Text, req.System)
	if err != nil {
		fail(w, http.StatusConflict, err.Error())
		return
	}
	writeJSON(w, http.StatusAccepted, map[string]string{"id": q.id})
}

func (s *server) askGet(w http.ResponseWriter, r *http.Request) {
	q := s.asks.get(r.URL.Query().Get("id"))
	if q == nil {
		fail(w, http.StatusNotFound, "no such question")
		return
	}
	q.mu.Lock()
	defer q.mu.Unlock()
	t := q.text.String()
	from, _ := strconv.Atoi(r.URL.Query().Get("from"))
	if from < 0 || from > len(t) {
		from = 0
	}
	to := len(t)
	if !q.done { // never half a letter
		for i := 0; i < 4 && to > from && t[to-1]&0xc0 == 0x80; i++ {
			to--
		}
		if to > from && t[to-1] >= 0x80 {
			to--
		}
	}
	writeJSON(w, 200, map[string]any{"text": t[from:to], "length": to, "done": q.done, "error": q.err})
}

func (s *server) askStop(w http.ResponseWriter, r *http.Request) {
	var req struct{ ID string }
	if !readJSON(w, r, &req) {
		return
	}
	if q := s.asks.get(req.ID); q != nil {
		q.halt()
	}
	writeJSON(w, 200, map[string]bool{"ok": true})
}
