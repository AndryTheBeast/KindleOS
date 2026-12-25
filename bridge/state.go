package main

import (
	"context"
	"encoding/json"
	"log"
	"os"
	"os/exec"
	"sort"
	"sync"
	"time"
)

const (
	maxMessages     = 60
	maxTasks        = 20
	maxSessionsOut  = 20
	endedSessionTTL = time.Hour
	quietSessionTTL = 24 * time.Hour
)

type Msg struct {
	Role  string   `json:"role"` // "you" | "claude"
	Text  string   `json:"text"`
	At    int64    `json:"at"`
	Tools []string `json:"tools,omitempty"` // what the reply did on the Kindle: "Added the task “Milk”"
}

type Session struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	Cwd     string `json:"cwd"`
	State   string `json:"state"` // working | waiting | idle | ended
	Last    string `json:"last"`
	Prompt  string `json:"prompt"`
	Updated int64  `json:"updated"`
	ended   int64
	chat    bool // the bridge's own chat; not listed
}

type Approval struct {
	ID      string `json:"id"`
	Session string `json:"session"`
	Name    string `json:"name"`
	Tool    string `json:"tool"`
	Summary string `json:"summary"`
	Desc    string `json:"desc,omitempty"` // the tool's own description of the step, if it gave one
	At      int64  `json:"at"`
	answer  chan string
}

type Task struct {
	ID      string `json:"id"` // also the Claude Code session id of the work
	Project string `json:"project"`
	Task    string `json:"task"`
	State   string `json:"state"` // running | done | failed
	Result  string `json:"result"`
	Started int64  `json:"started"`
	Ended   int64  `json:"ended"`
}

// Hub is everything the bridge knows. One mutex guards it all; every change calls bump(),
// which wakes the long polls.
type Hub struct {
	mu      sync.Mutex
	v       int64
	changed chan struct{}
	dirty   bool

	cfg  *Config
	host string

	away bool
	busy bool

	chatSession string
	messages    []Msg
	partial     string
	chatErr     string
	chatCmd     *exec.Cmd
	chatStopped bool

	sessions    map[string]*Session
	approvals   []*Approval
	approvalSeq int
	tasks       []*Task
	usage       map[string]int // "2026-12-15" -> tool calls

	calls     []*KosCall // KindleOS tool calls waiting for the Kindle
	callSeq   int
	chatTools []string  // what this answer did on the Kindle so far
	lastPoll  time.Time // the Kindle's last /state request started or ended
	polls     int       // /state requests in progress
}

type persisted struct {
	ChatSession string         `json:"chat_session"`
	Messages    []Msg          `json:"messages"`
	Tasks       []*Task        `json:"tasks"`
	Usage       map[string]int `json:"usage"`
	Away        bool           `json:"away"`
}

func newHub(cfg *Config) *Hub {
	host, _ := os.Hostname()
	h := &Hub{
		// Start from the clock so versions keep growing across restarts of the bridge.
		v:        time.Now().Unix(),
		changed:  make(chan struct{}),
		cfg:      cfg,
		host:     host,
		sessions: map[string]*Session{},
		usage:    map[string]int{},
	}
	h.load()
	return h
}

func (h *Hub) load() {
	b, err := os.ReadFile(statePath())
	if err != nil {
		return
	}
	var p persisted
	if err := json.Unmarshal(b, &p); err != nil {
		log.Printf("state.json unreadable, starting fresh: %v", err)
		return
	}
	h.chatSession = p.ChatSession
	h.messages = p.Messages
	if len(h.messages) > maxMessages {
		h.messages = h.messages[len(h.messages)-maxMessages:]
	}
	h.tasks = p.Tasks
	for _, t := range h.tasks { // a restart ends whatever was running
		if t.State == "running" {
			t.State, t.Result, t.Ended = "failed", "Interrupted: the bridge restarted.", nowMs()
		}
	}
	if p.Usage != nil {
		h.usage = p.Usage
	}
	h.away = p.Away
}

// save writes state.json if anything persistent changed.
func (h *Hub) save() {
	h.mu.Lock()
	if !h.dirty {
		h.mu.Unlock()
		return
	}
	h.dirty = false
	cut := time.Now().AddDate(0, 0, -31).Format("2006-01-02")
	for d := range h.usage {
		if d < cut {
			delete(h.usage, d)
		}
	}
	b, err := json.Marshal(persisted{h.chatSession, h.messages, h.tasks, h.usage, h.away})
	h.mu.Unlock()
	if err == nil {
		err = writeFileAtomic(statePath(), b, 0o600)
	}
	if err != nil {
		log.Printf("saving state: %v", err)
	}
}

func (h *Hub) saver(ctx context.Context) {
	t := time.NewTicker(3 * time.Second)
	defer t.Stop()
	for {
		select {
		case <-t.C:
			h.save()
		case <-ctx.Done():
			return
		}
	}
}

// bump marks a change; call with h.mu held.
func (h *Hub) bump() {
	h.v++
	close(h.changed)
	h.changed = make(chan struct{})
}

// wait returns once the version is past since, after d, or when ctx ends.
func (h *Hub) wait(ctx context.Context, since int64, d time.Duration) {
	if d <= 0 {
		return
	}
	timer := time.NewTimer(d)
	defer timer.Stop()
	for {
		h.mu.Lock()
		// a client ahead of us has a version from before a restart: answer at once
		if h.v != since {
			h.mu.Unlock()
			return
		}
		c := h.changed
		h.mu.Unlock()
		select {
		case <-c:
		case <-timer.C:
			return
		case <-ctx.Done():
			return
		}
	}
}

// seen notes a /state request starting (+1) or ending (-1): the Kindle's Claude app is open
// while one is waiting or one ended moments ago (it asks again right away).
func (h *Hub) seen(d int) {
	h.mu.Lock()
	h.polls += d
	h.lastPoll = time.Now()
	h.mu.Unlock()
}

func (h *Hub) kindleHere() bool { return h.polls > 0 || time.Since(h.lastPoll) < pollGap } // lock held

func (h *Hub) addMessage(role, text string) { // lock held
	h.messages = append(h.messages, Msg{Role: role, Text: text, At: nowMs()})
	if len(h.messages) > maxMessages {
		h.messages = append([]Msg(nil), h.messages[len(h.messages)-maxMessages:]...)
	}
	h.dirty = true
}

func (h *Hub) runningTasks() int { // lock held
	n := 0
	for _, t := range h.tasks {
		if t.State == "running" {
			n++
		}
	}
	return n
}

func (h *Hub) runningTask(sid string) *Task { // lock held
	for _, t := range h.tasks {
		if t.ID == sid && t.State == "running" {
			return t
		}
	}
	return nil
}

func (h *Hub) pruneSessions() { // lock held
	now := time.Now()
	for id, s := range h.sessions {
		if (s.ended > 0 && now.Sub(time.UnixMilli(s.ended)) > endedSessionTTL) ||
			now.Sub(time.UnixMilli(s.Updated)) > quietSessionTTL {
			delete(h.sessions, id)
		}
	}
}

// ---------------------------------------------------------------- GET /state

type chatView struct {
	Session  string `json:"session"`
	Model    string `json:"model"`
	Messages []Msg  `json:"messages"`
	Partial  string `json:"partial"`
	Error    string `json:"error"`
}

type usageDay struct {
	Day   string `json:"day"`
	Calls int    `json:"calls"`
}

type stateView struct {
	V         int64      `json:"v"`
	Host      string     `json:"host"`
	Plan      string     `json:"plan"`
	Away      bool       `json:"away"`
	Busy      bool       `json:"busy"`
	Chat      chatView   `json:"chat"`
	Sessions  []Session  `json:"sessions"`
	Approvals []Approval `json:"approvals"`
	Tasks     []Task     `json:"tasks"`
	Calls     []KosCall  `json:"calls"`
	Projects  []string   `json:"projects"`
	Usage     []usageDay `json:"usage"`
}

func (h *Hub) snapshot() stateView {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.pruneSessions()
	sv := stateView{
		V: h.v, Host: h.host, Plan: "Claude Code", Away: h.away, Busy: h.busy,
		Chat: chatView{
			Session: h.chatSession, Model: h.cfg.ChatModel, Messages: append([]Msg{}, h.messages...),
			Partial: h.partial, Error: h.chatErr,
		},
		Sessions:  []Session{},
		Approvals: []Approval{},
		Tasks:     []Task{},
		Calls:     []KosCall{},
		Projects:  h.cfg.projectNames(),
		Usage:     []usageDay{},
	}
	for _, s := range h.sessions {
		if !s.chat {
			sv.Sessions = append(sv.Sessions, *s)
		}
	}
	sort.Slice(sv.Sessions, func(i, j int) bool { return sv.Sessions[i].Updated > sv.Sessions[j].Updated })
	if len(sv.Sessions) > maxSessionsOut {
		sv.Sessions = sv.Sessions[:maxSessionsOut]
	}
	for _, a := range h.approvals {
		sv.Approvals = append(sv.Approvals, *a)
	}
	for _, c := range h.calls {
		sv.Calls = append(sv.Calls, *c)
	}
	for i := len(h.tasks) - 1; i >= 0; i-- { // newest first
		sv.Tasks = append(sv.Tasks, *h.tasks[i])
	}
	today := time.Now()
	for i := 6; i >= 0; i-- {
		d := today.AddDate(0, 0, -i).Format("2006-01-02")
		sv.Usage = append(sv.Usage, usageDay{Day: d, Calls: h.usage[d]})
	}
	return sv
}
