package main

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"strings"
	"time"
)

// Claude Code hook events the bridge installs, with the timeout (seconds) Claude Code should give
// each. PermissionRequest may be held for config.hold seconds while the Kindle decides.
func hookEvents(hold int) []struct {
	Name    string
	Timeout int
} {
	return []struct {
		Name    string
		Timeout int
	}{
		{"SessionStart", 5}, {"UserPromptSubmit", 5}, {"PreToolUse", 5}, {"Notification", 5},
		{"Stop", 5}, {"SessionEnd", 2}, {"PermissionRequest", hold + 30},
	}
}

// toolSummary is a human-readable line for a tool call: the command, file path, URL...
func toolSummary(in map[string]any) string {
	for _, k := range []string{"command", "file_path", "notebook_path", "url", "query", "pattern", "path", "description", "prompt"} {
		if v := str(in[k]); v != "" {
			return clip(oneLine(v), 300)
		}
	}
	if len(in) == 0 {
		return ""
	}
	b, _ := json.Marshal(in)
	return clip(string(b), 200)
}

// stepLine is the short "last step" of a session: "Edit main.go", "Bash: go test".
func stepLine(tool string, in map[string]any) string {
	if fp := str(in["file_path"]); fp != "" {
		return clip(tool+" "+baseName(fp), 80)
	}
	if fp := str(in["notebook_path"]); fp != "" {
		return clip(tool+" "+baseName(fp), 80)
	}
	if s := toolSummary(in); s != "" {
		return clip(tool+": "+s, 80)
	}
	return clip(tool, 80)
}

// session finds or creates the session a hook is about; lock held.
func (h *Hub) session(ev map[string]any) *Session {
	sid := str(ev["session_id"])
	if sid == "" {
		sid = "unknown"
	}
	s := h.sessions[sid]
	if s == nil {
		cwd := str(ev["cwd"])
		s = &Session{ID: sid, Cwd: cwd, Name: baseName(cwd), State: "idle"}
		if s.Name == "" {
			s.Name = clip(sid, 8)
		}
		if samePath(cwd, chatDir()) {
			s.chat, s.Name = true, "Kindle chat"
		}
		for _, t := range h.tasks {
			if t.ID == sid {
				s.Name = t.Project
			}
		}
		h.sessions[sid] = s
	}
	if cwd := str(ev["cwd"]); cwd != "" && s.Cwd == "" {
		s.Cwd = cwd
	}
	s.Updated = nowMs()
	return s
}

// handleHook takes one hook call from Claude Code and returns the JSON to answer with.
func (h *Hub) handleHook(ctx context.Context, ev map[string]any) any {
	name := str(ev["hook_event_name"])
	if name == "PermissionRequest" {
		return h.permission(ctx, ev)
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	s := h.session(ev)
	in, _ := ev["tool_input"].(map[string]any)
	switch name {
	case "SessionStart":
		s.State, s.Last, s.ended = "idle", "Started", 0
	case "UserPromptSubmit":
		s.State, s.Last = "working", "Thinking"
		s.Prompt = clip(oneLine(str(ev["prompt"])), 200)
	case "PreToolUse":
		s.State, s.Last = "working", stepLine(str(ev["tool_name"]), in)
		h.usage[time.Now().Format("2006-01-02")]++
		h.dirty = true
	case "Notification":
		msg := str(ev["message"])
		nt := str(ev["notification_type"])
		switch {
		case nt == "permission_prompt" || (nt == "" && strings.Contains(strings.ToLower(msg), "permission")):
			s.State, s.Last = "waiting", clip(oneLine(msg), 80)
		case nt == "idle_prompt" || strings.Contains(strings.ToLower(msg), "waiting for your input"):
			s.State, s.Last = "idle", "Waiting for you"
		}
	case "Stop":
		s.State, s.Last = "idle", "Finished"
		if m := str(ev["last_assistant_message"]); m != "" {
			s.Last = clip(oneLine(m), 80)
		}
	case "SessionEnd":
		s.State, s.Last, s.ended = "ended", "Ended", nowMs()
	}
	h.bump()
	return struct{}{}
}

// permission handles a PermissionRequest. Away from the desk (or for work handed over from the
// Kindle, which runs headless) it waits for the Kindle's answer; otherwise it answers {} at once so
// Claude Code asks on the computer's screen as usual.
func (h *Hub) permission(ctx context.Context, ev map[string]any) any {
	tool := str(ev["tool_name"])
	in, _ := ev["tool_input"].(map[string]any)
	summary := toolSummary(in)
	desc := ""
	if d := str(in["description"]); d != summary {
		desc = clip(d, 160)
	}

	h.mu.Lock()
	s := h.session(ev)
	s.State, s.Last = "waiting", clip("Asks: "+stepLine(tool, in), 80)
	sid := s.ID
	if !h.away && h.runningTask(sid) == nil {
		h.bump()
		h.mu.Unlock()
		return struct{}{}
	}
	h.approvalSeq++
	a := &Approval{
		ID: fmt.Sprintf("a%d-%d", time.Now().Unix()%100000, h.approvalSeq), Session: sid, Name: s.Name,
		Tool: tool, Summary: summary, Desc: desc, At: nowMs(), answer: make(chan string, 1),
	}
	h.approvals = append(h.approvals, a)
	h.bump()
	h.mu.Unlock()
	log.Printf("approval %s held: %s %s (%s)", a.ID, tool, clip(summary, 80), a.Name)

	deadline := time.NewTimer(time.Duration(h.cfg.Hold) * time.Second)
	defer deadline.Stop()
	decision := ""
wait:
	for {
		h.mu.Lock()
		still := h.away || h.runningTask(sid) != nil
		c := h.changed
		h.mu.Unlock()
		if !still {
			select {
			case decision = <-a.answer:
			default:
			}
			break wait
		}
		select {
		case decision = <-a.answer:
			break wait
		case <-c:
		case <-deadline.C:
			break wait
		case <-ctx.Done():
			break wait
		}
	}

	h.mu.Lock()
	for i, x := range h.approvals {
		if x == a {
			h.approvals = append(h.approvals[:i:i], h.approvals[i+1:]...)
			break
		}
	}
	if decision != "" {
		s.State, s.Last = "working", clip(map[string]string{"allow": "Allowed: ", "deny": "Denied: "}[decision]+tool, 80)
	}
	h.bump()
	h.mu.Unlock()
	log.Printf("approval %s: %q", a.ID, decision)

	switch decision {
	case "allow":
		return map[string]any{"hookSpecificOutput": map[string]any{
			"hookEventName": "PermissionRequest", "decision": map[string]any{"behavior": "allow"}}}
	case "deny":
		return map[string]any{"hookSpecificOutput": map[string]any{
			"hookEventName": "PermissionRequest",
			"decision":      map[string]any{"behavior": "deny", "message": "Denied from the Kindle."}}}
	}
	return struct{}{} // no answer: Claude Code asks on the screen
}

// approve resolves a held permission request. It reports whether the request was still waiting.
func (h *Hub) approve(id, decision string) bool {
	h.mu.Lock()
	defer h.mu.Unlock()
	for i, a := range h.approvals {
		if a.ID == id {
			h.approvals = append(h.approvals[:i:i], h.approvals[i+1:]...)
			a.answer <- decision
			h.bump()
			return true
		}
	}
	return false
}

func (h *Hub) setAway(on bool) {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.away = on
	h.dirty = true
	h.bump()
}
