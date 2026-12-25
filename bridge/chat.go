package main

import (
	"bufio"
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"os"
	"regexp"
	"strings"
	"sync"
	"time"
)

const (
	partialEvery = 700 * time.Millisecond // E-Ink: don't redraw per word
	taskTimeout  = time.Hour
	maxRunning   = 2
)

var (
	errBusy     = errors.New("busy")
	errFull     = errors.New("two tasks are running already")
	errNoProj   = errors.New("unknown project")
	delegateRe  = regexp.MustCompile(`(?m)^[ \t]*\**DELEGATE[ \t]+([^:\n]+?)[ \t]*:[ \t]*(.+?)\**[ \t]*$`)
	noSessionRe = regexp.MustCompile(`(?i)no conversation found`)
)

// ---------------------------------------------------------------- the chat

// startChat begins answering text in the background. local is false for requests that came
// through a proxy (only those from the user's own network may hand work to projects).
func (h *Hub) startChat(text string, local bool) error {
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.busy {
		return errBusy
	}
	h.busy, h.partial, h.chatErr, h.chatStopped = true, "", "", false
	h.chatTools = nil
	h.addMessage("you", text)
	h.bump()
	go h.runChat(text, local)
	return nil
}

func (h *Hub) runChat(text string, local bool) {
	h.mu.Lock()
	resume := h.chatSession
	h.mu.Unlock()

	res := h.chatOnce(text, local, resume)
	if resume != "" && res.err != "" && noSessionRe.MatchString(res.err+res.stderr) && !res.stopped {
		log.Printf("chat: session %s is gone, starting a new one", resume)
		h.mu.Lock()
		h.chatSession = ""
		h.mu.Unlock()
		res = h.chatOnce(text, local, "")
	}

	reply := strings.TrimSpace(res.text)
	if res.stopped {
		reply = strings.TrimSpace(reply + "\n\n*(stopped)*") // the Kindle's Markdown has *italics* only
	}
	if reply != "" && !res.stopped {
		reply = h.handOver(reply, local)
	}

	h.mu.Lock()
	if res.session != "" {
		h.chatSession = res.session
	}
	if reply != "" || len(h.chatTools) > 0 {
		h.addMessage("claude", reply)
		h.messages[len(h.messages)-1].Tools = h.chatTools
	}
	h.chatTools = nil
	switch {
	case res.err != "" && !res.stopped:
		h.chatErr = clip(oneLine(res.err), 500)
	case reply == "" && !res.stopped:
		h.chatErr = "No answer" + map[bool]string{true: ": " + clip(oneLine(res.stderr), 300)}[strings.TrimSpace(res.stderr) != ""]
	}
	h.busy, h.partial, h.chatCmd = false, "", nil
	h.dirty = true
	h.bump()
	h.mu.Unlock()
	h.save()
}

type chatResult struct {
	text, session, err, stderr string
	stopped                    bool
}

// streamLine is the part of a stream-json line the bridge reads.
type streamLine struct {
	Type      string          `json:"type"`
	Subtype   string          `json:"subtype"`
	SessionID string          `json:"session_id"`
	Result    string          `json:"result"`
	IsError   bool            `json:"is_error"`
	Event     json.RawMessage `json:"event"`
	Message   json.RawMessage `json:"message"`
}

type streamEvent struct {
	Type  string `json:"type"`
	Delta struct {
		Type string `json:"type"`
		Text string `json:"text"`
	} `json:"delta"`
}

type assistantMessage struct {
	Content []struct {
		Type string `json:"type"`
		Text string `json:"text"`
	} `json:"content"`
}

func (h *Hub) chatArgs(local bool, resume, mcpConfig string) []string {
	cfg := h.cfg
	args := []string{"--output-format", "stream-json", "--verbose", "--include-partial-messages",
		"--append-system-prompt", h.chatPrompt(local, mcpConfig != "")}
	allowed := append([]string{}, cfg.ChatTools...)
	if mcpConfig != "" {
		args = append(args, "--mcp-config", mcpConfig)
		allowed = append(allowed, kosAllowed()...)
	}
	if len(allowed) > 0 {
		args = append(append(args, "--allowedTools"), allowed...)
	}
	args = append(append(append(args, "--disallowedTools"), spawnTools...), writeTools...)
	if dirs := cfg.projectDirs(); len(dirs) > 0 { // reading only: Edit/Write/Bash are disallowed
		args = append(append(args, "--add-dir"), dirs...)
	}
	if cfg.ChatModel != "" {
		args = append(args, "--model", cfg.ChatModel)
	}
	if resume != "" {
		args = append(args, "--resume", resume)
	}
	return args
}

func (h *Hub) chatOnce(text string, local bool, resume string) (res chatResult) {
	if err := os.MkdirAll(chatDir(), 0o700); err != nil {
		res.err = err.Error()
		return
	}
	mcpConfig := ""
	if !h.cfg.NoKindleTools {
		p, err := writeMCPConfig()
		if err != nil {
			log.Printf("chat: no KindleOS tools: %v", err)
		} else {
			mcpConfig = p
		}
	}
	cmd, err := claudeCmd(h.cfg, text, h.chatArgs(local, resume, mcpConfig), chatDir())
	if err != nil {
		res.err = err.Error()
		return
	}
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		res.err = err.Error()
		return
	}
	var stderr limitedBuffer
	cmd.Stderr = &stderr
	if err := cmd.Start(); err != nil {
		res.err = "couldn't start claude: " + err.Error()
		return
	}
	h.mu.Lock()
	h.chatCmd = cmd
	h.mu.Unlock()
	log.Printf("chat: claude started (pid %d, resume %q)", cmd.Process.Pid, resume)

	lines := make(chan []byte, 64)
	go func() {
		sc := bufio.NewScanner(stdout)
		sc.Buffer(make([]byte, 64*1024), 16*1024*1024)
		for sc.Scan() {
			lines <- append([]byte(nil), sc.Bytes()...)
		}
		close(lines)
	}()

	var streamed, fromAssistant strings.Builder
	needSep := false
	published := ""
	tick := time.NewTicker(partialEvery)
	defer tick.Stop()
	publish := func() {
		if s := streamed.String(); s != published {
			published = s
			h.mu.Lock()
			h.partial = s
			h.bump()
			h.mu.Unlock()
		}
	}
	lastPublish := time.Time{}
loop:
	for {
		select {
		case b, ok := <-lines:
			if !ok {
				break loop
			}
			var m streamLine
			if json.Unmarshal(b, &m) != nil {
				continue
			}
			switch m.Type {
			case "system":
				if m.SessionID != "" {
					res.session = m.SessionID
				}
			case "stream_event":
				var e streamEvent
				if json.Unmarshal(m.Event, &e) != nil {
					continue
				}
				switch {
				case e.Type == "message_start" && streamed.Len() > 0:
					needSep = true
				case e.Type == "content_block_delta" && e.Delta.Type == "text_delta" && e.Delta.Text != "":
					if needSep {
						streamed.WriteString("\n\n")
						needSep = false
					}
					streamed.WriteString(e.Delta.Text)
					if time.Since(lastPublish) >= partialEvery {
						publish()
						lastPublish = time.Now()
					}
				}
			case "assistant":
				var am assistantMessage
				if json.Unmarshal(m.Message, &am) == nil {
					for _, c := range am.Content {
						if c.Type == "text" && c.Text != "" {
							if fromAssistant.Len() > 0 {
								fromAssistant.WriteString("\n\n")
							}
							fromAssistant.WriteString(c.Text)
						}
					}
				}
			case "result":
				if m.SessionID != "" {
					res.session = m.SessionID
				}
				if m.IsError {
					res.err = m.Result
					if res.err == "" {
						res.err = m.Subtype
					}
				} else if m.Result != "" {
					res.text = m.Result // the final answer, without the "let me look" of earlier turns
				}
			}
		case <-tick.C:
			if time.Since(lastPublish) >= partialEvery {
				publish()
				lastPublish = time.Now()
			}
		}
	}
	werr := cmd.Wait()
	h.mu.Lock()
	res.stopped = h.chatStopped
	h.mu.Unlock()
	res.stderr = stderr.String()
	if res.text == "" {
		res.text = streamed.String()
	}
	if res.text == "" {
		res.text = fromAssistant.String()
	}
	if res.stopped {
		res.text = streamed.String()
	}
	if werr != nil && res.err == "" && res.text == "" && !res.stopped {
		res.err = "claude: " + werr.Error()
		if s := strings.TrimSpace(res.stderr); s != "" {
			res.err += ": " + s
		}
	}
	log.Printf("chat: done (session %s, %d chars, err %q)", res.session, len(res.text), clip(res.err, 120))
	return res
}

// stopChat kills the running chat, if any.
func (h *Hub) stopChat() bool {
	h.mu.Lock()
	cmd := h.chatCmd
	if !h.busy || cmd == nil {
		h.mu.Unlock()
		return false
	}
	h.chatStopped = true
	h.cancelCalls()
	h.mu.Unlock()
	killTree(cmd)
	return true
}

func (h *Hub) newChat() error {
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.busy {
		return errBusy
	}
	h.chatSession, h.messages, h.partial, h.chatErr = "", nil, "", ""
	h.dirty = true
	h.bump()
	return nil
}

// chatPrompt is appended to Claude Code's system prompt for the chat.
func (h *Hub) chatPrompt(local, kindleTools bool) string {
	cfg := h.cfg
	var b strings.Builder
	b.WriteString("The user is talking to you from a Kindle E-Ink screen: narrow, black and white, slow to refresh. " +
		"Answer concisely in plain Markdown (headings, lists, bold, inline code and code blocks are fine). " +
		"No tables wider than about 40 characters, no emoji, no images. " +
		"In this chat you cannot edit files or run commands.")
	if kindleTools {
		fmt.Fprintf(&b, "\nThe kindleos tools reach the user's to-do list, calendar and notes on the Kindle. "+
			"Use them when the user asks about or wants to add to those. make_background draws a picture for the Kindle's lock screen from an SVG you write. "+
			"calculate works out sums and solves equations, plot draws graphs of functions in your reply. "+
			"Every change waits for the user to confirm it on the Kindle; "+
			"if they decline, accept that and don't ask again. Today is %s.", time.Now().Format("Monday 2006-01-02"))
	}
	names := cfg.projectNames()
	if len(names) == 0 {
		b.WriteString("\nNo project folders are configured, so you cannot hand work over to a project.")
		return b.String()
	}
	b.WriteString("\nYou can read (only read) these project folders:")
	for _, n := range names {
		fmt.Fprintf(&b, " %s (%s);", n, expandHome(cfg.Projects[n]))
	}
	if local {
		b.WriteString("\nTo have work done in a project (changing files, running commands or tests), end your reply with " +
			"one line of the form\nDELEGATE <project>: <task>\nwhere <project> is one of: " + strings.Join(names, ", ") +
			", and <task> is a complete, self-contained instruction. Do this only when the user asks for work to be done. " +
			"A separate Claude Code session then does it in that folder, and the user approves its risky steps from the Kindle. " +
			"That line is the only way to hand work over.")
	} else {
		b.WriteString("\nHanding work to projects is not possible on this connection (it does not come from the user's own network).")
	}
	h.mu.Lock()
	var recent []string
	for i := len(h.tasks) - 1; i >= 0 && len(recent) < 5; i-- {
		t := h.tasks[i]
		recent = append(recent, fmt.Sprintf("- %s: %s [%s] %s", t.Project, clip(oneLine(t.Task), 200), t.State, clip(oneLine(t.Result), 400)))
	}
	h.mu.Unlock()
	if len(recent) > 0 {
		b.WriteString("\nWork handed over recently (newest first):\n" + strings.Join(recent, "\n"))
	}
	return b.String()
}

// handOver starts the task of a DELEGATE line in the reply and puts a note in its place.
func (h *Hub) handOver(reply string, local bool) string {
	ms := delegateRe.FindAllStringSubmatchIndex(reply, -1)
	if len(ms) == 0 {
		return reply
	}
	m := ms[len(ms)-1]
	project, task := strings.TrimSpace(reply[m[2]:m[3]]), strings.TrimSpace(reply[m[4]:m[5]])
	project = strings.Trim(project, "`*<>")
	var note string
	switch {
	case !local:
		note = "→ Not handed over: only possible from your own network."
	default:
		t, err := h.delegate(project, task)
		switch {
		case err == nil:
			note = "→ Handed to " + t.Project
		case errors.Is(err, errNoProj):
			note = "→ Not handed over: there is no project called " + project + "."
		default:
			note = "→ Not handed to " + project + ": " + err.Error() + "."
		}
	}
	return strings.TrimSpace(reply[:m[0]] + note + reply[m[1]:])
}

// ---------------------------------------------------------------- handed-over work

func (h *Hub) findProject(name string) (string, string, bool) {
	cfg := h.cfg
	if p, ok := cfg.Projects[name]; ok {
		return name, expandHome(p), true
	}
	for n, p := range cfg.Projects {
		if strings.EqualFold(n, name) {
			return n, expandHome(p), true
		}
	}
	return "", "", false
}

// delegate starts task in a project with its own Claude Code session.
func (h *Hub) delegate(project, task string) (*Task, error) {
	name, folder, ok := h.findProject(project)
	if !ok {
		return nil, errNoProj
	}
	if !isDir(folder) {
		return nil, fmt.Errorf("its folder %s doesn't exist", folder)
	}
	h.mu.Lock()
	if h.runningTasks() >= maxRunning {
		h.mu.Unlock()
		return nil, errFull
	}
	t := &Task{ID: newUUID(), Project: name, Task: task, State: "running", Started: nowMs()}
	h.tasks = append(h.tasks, t)
	if len(h.tasks) > maxTasks {
		h.tasks = append([]*Task(nil), h.tasks[len(h.tasks)-maxTasks:]...)
	}
	h.dirty = true
	h.bump()
	h.mu.Unlock()
	go h.runTask(t, folder)
	return t, nil
}

func (h *Hub) runTask(t *Task, folder string) {
	args := []string{"--session-id", t.ID, "--output-format", "json", "--disallowedTools"}
	args = append(args, spawnTools...)
	if h.cfg.TaskModel != "" {
		args = append(args, "--model", h.cfg.TaskModel)
	}
	state, result := "failed", ""
	cmd, err := claudeCmd(h.cfg, t.Task, args, folder)
	if err == nil {
		var out bytes.Buffer
		var stderr limitedBuffer
		cmd.Stdout, cmd.Stderr = &out, &stderr
		log.Printf("task %s: %s: %s", t.ID, t.Project, clip(oneLine(t.Task), 100))
		if err = cmd.Start(); err == nil {
			timer := time.AfterFunc(taskTimeout, func() { killTree(cmd) })
			werr := cmd.Wait()
			timedOut := !timer.Stop()
			var r streamLine
			switch {
			case timedOut:
				result = "Stopped after an hour."
			case json.Unmarshal(lastJSON(out.Bytes()), &r) == nil && r.Type == "result":
				result = r.Result
				if result == "" {
					result = r.Subtype
				}
				if !r.IsError && werr == nil {
					state = "done"
				}
			default:
				result = strings.TrimSpace(out.String() + "\n" + stderr.String())
				if result == "" && werr != nil {
					result = werr.Error()
				}
			}
		}
	}
	if err != nil {
		result = err.Error()
	}
	h.mu.Lock()
	t.State, t.Result, t.Ended = state, clip(strings.TrimSpace(result), 4000), nowMs()
	h.dirty = true
	h.bump()
	h.mu.Unlock()
	log.Printf("task %s: %s", t.ID, state)
	h.save()
}

// lastJSON returns the last line of out that looks like a JSON object (or all of out).
func lastJSON(out []byte) []byte {
	out = bytes.TrimSpace(out)
	if i := bytes.LastIndex(out, []byte("\n{")); i >= 0 {
		return out[i+1:]
	}
	return out
}

// limitedBuffer keeps the last 64 KB written to it.
type limitedBuffer struct {
	mu  sync.Mutex
	buf []byte
}

func (l *limitedBuffer) Write(p []byte) (int, error) {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.buf = append(l.buf, p...)
	if len(l.buf) > 64*1024 {
		l.buf = l.buf[len(l.buf)-64*1024:]
	}
	return len(p), nil
}

func (l *limitedBuffer) String() string {
	l.mu.Lock()
	defer l.mu.Unlock()
	return string(l.buf)
}

var _ io.Writer = (*limitedBuffer)(nil)
