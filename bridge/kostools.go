package main

// KindleOS tools: the chat's Claude can read and add the user's tasks, events and notes on the
// Kindle, and draw a background for its lock screen. The data lives on the Kindle, which the bridge can't reach (the Kindle calls us), so a
// tool call is relayed: Claude Code runs `kosbridge mcp` (an MCP server on stdio), which posts the
// call to the running bridge (/kos/call, from this computer only). The bridge holds it and lists it
// in /state; the Kindle's Claude app picks it up, answers a read at once and shows a confirm
// dialog for a change, then posts the outcome to /kos/answer.

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

const (
	mcpServerName = "kindleos"
	readWait      = 30 * time.Second
	writeWait     = 5 * time.Minute  // the user may be reading the dialog
	pollGap       = 10 * time.Second // the app polls again within 0.15 s, or 8 s after an error
)

type kosTool struct {
	Name   string         `json:"name"`
	Desc   string         `json:"description"`
	Schema map[string]any `json:"inputSchema"`
	write  bool
	doing  string // shown on the Kindle while the call waits: "Reading your tasks"
}

func obj(req []string, props map[string]any) map[string]any {
	o := map[string]any{"type": "object", "properties": props, "additionalProperties": false}
	if len(req) > 0 {
		o["required"] = req
	}
	return o
}

func prop(typ, desc string) map[string]any { return map[string]any{"type": typ, "description": desc} }

var kosTools = []kosTool{
	{Name: "list_tasks", doing: "Reading your tasks",
		Desc:   "List the user's to-do items on their Kindle (KindleOS To-Do): text, due date, list, priority, id. Open items only unless show_done is true.",
		Schema: obj(nil, map[string]any{"show_done": prop("boolean", "Also list completed items.")})},
	{Name: "add_task", write: true, doing: "Asking you to add a task",
		Desc: "Add a to-do item. The user confirms it on the Kindle first; the result says whether they did.",
		Schema: obj([]string{"text"}, map[string]any{
			"text":     prop("string", "The task, short, like the user would write it."),
			"due":      prop("string", "Due date, YYYY-MM-DD. Leave out for none."),
			"list":     prop("string", "List name, e.g. Personal or Work (default Personal). A new name makes a new list."),
			"priority": map[string]any{"type": "integer", "minimum": 0, "maximum": 2, "description": "0 normal, 1 high, 2 urgent."},
			"notes":    prop("string", "Longer details, optional."),
			"repeat": map[string]any{"type": "string", "description": "Make it repeat: daily, weekdays, weekly, biweekly (every two weeks), monthly, yearly, or after:N (N days after it's done, 1 to 365). Ticking it off adds the next one. Counts from due (today if left out).",
				"pattern": "^(daily|weekdays|weekly|biweekly|monthly|yearly|after:[0-9]{1,3})$"},
		})},
	{Name: "complete_task", write: true, doing: "Asking you to tick off a task",
		Desc:   "Mark a to-do item as done, by the id list_tasks gave. The user confirms it on the Kindle first.",
		Schema: obj([]string{"id"}, map[string]any{"id": prop("string", "The item's id from list_tasks.")})},
	{Name: "list_events", doing: "Reading your calendar",
		Desc: "List calendar events (the user's own and subscribed calendars) day by day, repeats expanded.",
		Schema: obj(nil, map[string]any{
			"from": prop("string", "First day, YYYY-MM-DD (default today)."),
			"days": map[string]any{"type": "integer", "minimum": 1, "maximum": 60, "description": "How many days (default 7)."},
		})},
	{Name: "add_event", write: true, doing: "Asking you to add an event",
		Desc: "Add an event to the user's KindleOS calendar. The user confirms it on the Kindle first. Times are the Kindle's local time.",
		Schema: obj([]string{"title", "date"}, map[string]any{
			"title":    prop("string", "What it is."),
			"date":     prop("string", "Day, YYYY-MM-DD."),
			"time":     prop("string", "Start, HH:MM 24-hour. Leave out for an all-day event."),
			"end":      prop("string", "End, HH:MM 24-hour (default an hour after the start)."),
			"repeat":   map[string]any{"type": "string", "enum": []string{"none", "daily", "weekly", "monthly", "yearly"}},
			"location": prop("string", "Where, optional."),
			"notes":    prop("string", "Details, optional."),
		})},
	{Name: "list_notes", doing: "Looking through your notes",
		Desc:   "List the user's notes (KindleOS Notes), newest first: id, title, first line. With query, only notes whose title or text contains it.",
		Schema: obj(nil, map[string]any{"query": prop("string", "Words to look for, optional.")})},
	{Name: "read_note", doing: "Reading a note",
		Desc:   "Read one note in full, by id or by exact title. Notes are Markdown; [[Title]] links to another note.",
		Schema: obj(nil, map[string]any{"id": prop("string", "The note's id."), "title": prop("string", "Or its title.")})},
	{Name: "add_note", write: true, doing: "Asking you to add a note",
		Desc: "Create a note (Markdown; [[Title]] links to another note, '- [ ] ' lines are a checklist). The user confirms it on the Kindle first.",
		Schema: obj([]string{"title", "body"}, map[string]any{
			"title": prop("string", "The note's title."),
			"body":  prop("string", "The text, Markdown."),
		})},
	{Name: "append_to_note", write: true, doing: "Asking you to add to a note",
		Desc: "Add text to the end of an existing note, by id. The user confirms it on the Kindle first.",
		Schema: obj([]string{"id", "text"}, map[string]any{
			"id":   prop("string", "The note's id from list_notes."),
			"text": prop("string", "Markdown to add as a new paragraph."),
		})},
	{Name: "make_background", write: true, doing: "Drawing a background for you to look at",
		Desc: "Draw a background picture for the Kindle's lock screen and show it to the user, who keeps it, makes it the lock screen, or declines; the result says which. " +
			"You draw it as an SVG, which the Kindle turns into a picture for its E-Ink screen: 16 grays, 1072 by 1448 pixels, portrait. " +
			"Use viewBox=\"0 0 1072 1448\" and fill the whole frame (the drawing is scaled to cover the screen and cropped at the centre). " +
			"Only shapes are drawn: rect, circle, ellipse, line, polyline, polygon and path (all path commands), with fill, stroke, stroke-width, opacity, fill-opacity, stroke-opacity and transform, and g groups. " +
			"Colours become grays; use black, white and a few grays such as #333, #777, #bbb. Not drawn at all: text, images, gradients, patterns, filters, masks, clip paths, <use>, <style> and scripts. " +
			"Bold shapes, clear contrast and lines at least 3 units wide look best. Use it when the user asks for a background, a wallpaper or a lock screen picture.",
		Schema: obj([]string{"svg", "name"}, map[string]any{
			"svg":  prop("string", "The whole SVG document, from <svg …> to </svg>, at most 300000 characters."),
			"name": prop("string", "A short name for the picture, like \"Mountains at dusk\" (60 characters at most)."),
		})},
	{Name: "calculate", doing: "Working it out",
		Desc: "Work out a sum exactly, or solve an equation with its steps, on the Kindle's own calculator. A sum: \"sqrt(2)*3\", \"5!/3!\", \"52 nCr 5\". " +
			"An equation in x, y or z: \"x^2 - 3x + 2 = 0\"; two or three straight-line ones together: \"x + y = 5; x - y = 1\". Units: \"10 km in miles\". A percent added or taken away is a part of what stands before it: 200 + 10% is 220.",
		Schema: obj([]string{"expression"}, map[string]any{
			"expression": prop("string", "The sum or the equation."),
			"degrees":    prop("boolean", "Angles in degrees (default radians). Only for sums."),
		})},
	{Name: "plot", doing: "Drawing a graph",
		Desc: "Check one to four functions of x for a graph on the Kindle. The answer gives the block to put in your reply (a fenced code block marked graph), " +
			"which the Kindle draws there, and the graph's points: where it crosses 0, its highest and lowest points, where curves meet.",
		Schema: obj([]string{"functions"}, map[string]any{
			"functions": map[string]any{"type": "array", "minItems": 1, "maxItems": 4, "items": prop("string", "A function of x, such as sin(x)/x or x^2 - 3."), "description": "The functions."},
			"from":      prop("number", "Show x from here (with to). Leave both out to let the Kindle choose."),
			"to":        prop("number", "Show x up to here."),
		})},
}

func findKosTool(name string) *kosTool {
	name = strings.TrimPrefix(name, "mcp__"+mcpServerName+"__")
	for i := range kosTools {
		if kosTools[i].Name == name {
			return &kosTools[i]
		}
	}
	return nil
}

// kosAllowed are the chat's --allowedTools entries for these tools.
func kosAllowed() []string {
	out := make([]string, len(kosTools))
	for i, t := range kosTools {
		out[i] = "mcp__" + mcpServerName + "__" + t.Name
	}
	return out
}

// ---------------------------------------------------------------- the relay (inside the bridge)

// KosCall is a tool call waiting for the Kindle.
type KosCall struct {
	ID    string         `json:"id"`
	Tool  string         `json:"tool"`
	Args  map[string]any `json:"args"`
	Write bool           `json:"write"`
	Doing string         `json:"doing"`
	At    int64          `json:"at"`
	reply chan kosAnswer
}

type kosAnswer struct {
	OK   bool   `json:"ok"`
	Text string `json:"text"`
	Done string `json:"done"` // one line for the chat's record: "Added the task “Milk”"
}

// kosCall hands a call to the Kindle and waits for its answer.
func (h *Hub) kosCall(ctx context.Context, name string, args map[string]any) kosAnswer {
	t := findKosTool(name)
	if t == nil {
		return kosAnswer{Text: "Unknown tool " + name + "."}
	}
	if args == nil {
		args = map[string]any{}
	}
	h.mu.Lock()
	if !h.kindleHere() {
		h.mu.Unlock()
		return kosAnswer{Text: "The Kindle isn't connected right now (its Claude app is closed or asleep), so this can't be done. Tell the user."}
	}
	h.callSeq++
	c := &KosCall{ID: fmt.Sprintf("k%d-%d", time.Now().Unix()%100000, h.callSeq), Tool: t.Name, Args: args,
		Write: t.write, Doing: t.doing, At: nowMs(), reply: make(chan kosAnswer, 1)}
	h.calls = append(h.calls, c)
	h.bump()
	h.mu.Unlock()
	log.Printf("kindle tool %s: %s", c.ID, t.Name)

	wait := readWait
	if t.write {
		wait = writeWait
	}
	timer := time.NewTimer(wait)
	defer timer.Stop()
	var a kosAnswer
	select {
	case a = <-c.reply:
	case <-timer.C:
		if t.write {
			a.Text = "The user didn't answer the confirmation on the Kindle in time, so nothing was changed."
		} else {
			a.Text = "The Kindle didn't answer in time."
		}
	case <-ctx.Done():
		a.Text = "Cancelled."
	}
	h.mu.Lock()
	h.dropCall(c)
	if a.Done != "" {
		h.chatTools = append(h.chatTools, clip(oneLine(a.Done), 120))
	}
	h.bump()
	h.mu.Unlock()
	log.Printf("kindle tool %s: ok=%v", c.ID, a.OK)
	return a
}

func (h *Hub) dropCall(c *KosCall) { // lock held
	for i, x := range h.calls {
		if x == c {
			h.calls = append(h.calls[:i:i], h.calls[i+1:]...)
			return
		}
	}
}

// kosAnswerCall delivers the Kindle's answer. It reports whether the call was still waiting.
func (h *Hub) kosAnswerCall(id string, a kosAnswer) bool {
	h.mu.Lock()
	defer h.mu.Unlock()
	for _, c := range h.calls {
		if c.ID == id {
			select {
			case c.reply <- a:
			default:
				return false // answered twice
			}
			return true
		}
	}
	return false
}

// cancelCalls ends every waiting call (the chat was stopped).
func (h *Hub) cancelCalls() { // lock held
	for _, c := range h.calls {
		select {
		case c.reply <- kosAnswer{Text: "Cancelled: the user stopped the answer."}:
		default:
		}
	}
}

// ---------------------------------------------------------------- HTTP

func (s *server) kosCallHTTP(w http.ResponseWriter, r *http.Request) {
	if !isLoopback(r) || proxied(r) || !tokenOK(r.Header.Get("X-Bridge-Token"), s.cfg.HookToken) {
		fail(w, http.StatusForbidden, "only from this computer")
		return
	}
	var req struct {
		Tool string         `json:"tool"`
		Args map[string]any `json:"args"`
	}
	if !readJSON(w, r, &req) {
		return
	}
	writeJSON(w, 200, s.hub.kosCall(r.Context(), req.Tool, req.Args))
}

func (s *server) kosAnswerHTTP(w http.ResponseWriter, r *http.Request) {
	var req struct {
		ID string `json:"id"`
		kosAnswer
	}
	if !readJSON(w, r, &req) {
		return
	}
	req.Text = clip(req.Text, 60000)
	if !s.hub.kosAnswerCall(req.ID, req.kosAnswer) {
		fail(w, http.StatusNotFound, "no such call (answered, timed out or cancelled)")
		return
	}
	writeJSON(w, 200, map[string]bool{"ok": true})
}

// ---------------------------------------------------------------- the chat's MCP config

// writeMCPConfig writes the --mcp-config file that makes Claude Code start `kosbridge mcp`.
func writeMCPConfig() (string, error) {
	exe, err := os.Executable()
	if err != nil {
		return "", err
	}
	if p, err := filepath.EvalSymlinks(exe); err == nil {
		exe = p
	}
	b, _ := json.MarshalIndent(map[string]any{"mcpServers": map[string]any{
		mcpServerName: map[string]any{"type": "stdio", "command": exe, "args": []string{"mcp"},
			"env": map[string]string{"KOSBRIDGE_HOME": dataDir()}},
	}}, "", "  ")
	p := filepath.Join(chatDir(), "kindleos-mcp.json")
	return p, writeFileAtomic(p, b, 0o600)
}

// ---------------------------------------------------------------- kosbridge mcp (stdio)

type rpcMsg struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id,omitempty"`
	Method  string          `json:"method,omitempty"`
	Params  json.RawMessage `json:"params,omitempty"`
}

type kosCaller func(tool string, args map[string]any) kosAnswer

// serveMCP answers MCP requests (newline-delimited JSON-RPC) from in until it closes.
func serveMCP(in io.Reader, out io.Writer, call kosCaller) error {
	sc := bufio.NewScanner(in)
	sc.Buffer(make([]byte, 64*1024), 8<<20)
	enc := json.NewEncoder(out)
	var mu sync.Mutex
	var wg sync.WaitGroup
	defer wg.Wait()
	reply := func(id json.RawMessage, result any, rpcErr map[string]any) {
		m := map[string]any{"jsonrpc": "2.0", "id": id}
		if rpcErr != nil {
			m["error"] = rpcErr
		} else {
			m["result"] = result
		}
		mu.Lock()
		_ = enc.Encode(m)
		mu.Unlock()
	}
	for sc.Scan() {
		line := bytes.TrimSpace(sc.Bytes())
		if len(line) == 0 {
			continue
		}
		var m rpcMsg
		if err := json.Unmarshal(line, &m); err != nil {
			reply(json.RawMessage("null"), nil, map[string]any{"code": -32700, "message": "parse error"})
			continue
		}
		if len(m.ID) == 0 { // a notification (initialized, cancelled): nothing to answer
			continue
		}
		switch m.Method {
		case "initialize":
			var p struct {
				ProtocolVersion string `json:"protocolVersion"`
			}
			_ = json.Unmarshal(m.Params, &p)
			if p.ProtocolVersion == "" {
				p.ProtocolVersion = "2025-06-18"
			}
			reply(m.ID, map[string]any{
				"protocolVersion": p.ProtocolVersion,
				"capabilities":    map[string]any{"tools": map[string]any{}},
				"serverInfo":      map[string]any{"name": mcpServerName, "version": Version},
				"instructions": "These tools reach the user's Kindle running KindleOS: their to-do list, calendar and notes. " +
					"Reads are answered at once. Every change waits for the user to confirm it on the Kindle; if they decline, say so and don't retry.",
			}, nil)
		case "ping":
			reply(m.ID, map[string]any{}, nil)
		case "tools/list":
			reply(m.ID, map[string]any{"tools": kosTools}, nil)
		case "tools/call":
			var p struct {
				Name      string         `json:"name"`
				Arguments map[string]any `json:"arguments"`
			}
			if err := json.Unmarshal(m.Params, &p); err != nil || findKosTool(p.Name) == nil {
				reply(m.ID, nil, map[string]any{"code": -32602, "message": "unknown tool"})
				continue
			}
			// in the background: a change can wait minutes for the user, and calls may overlap
			wg.Add(1)
			go func(id json.RawMessage) {
				defer wg.Done()
				a := call(p.Name, p.Arguments)
				text := a.Text
				if text == "" {
					text = map[bool]string{true: "Done.", false: "It didn't work."}[a.OK]
				}
				reply(id, map[string]any{"content": []map[string]any{{"type": "text", "text": text}}, "isError": !a.OK}, nil)
			}(m.ID)
		default:
			reply(m.ID, nil, map[string]any{"code": -32601, "message": "method not found: " + m.Method})
		}
	}
	return sc.Err()
}

// cmdMCP is `kosbridge mcp`: the MCP server Claude Code starts for the chat.
func cmdMCP() error {
	cfg, err := loadConfig(false)
	if err != nil {
		return err
	}
	client := &http.Client{Timeout: writeWait + 30*time.Second}
	call := func(tool string, args map[string]any) kosAnswer {
		body, _ := json.Marshal(map[string]any{"tool": tool, "args": args})
		req, _ := http.NewRequest("POST", localURL(cfg, "/kos/call"), bytes.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("X-Bridge-Token", cfg.HookToken)
		resp, err := client.Do(req)
		if err != nil {
			return kosAnswer{Text: "The KindleOS bridge isn't running on this computer."}
		}
		defer resp.Body.Close()
		var a kosAnswer
		if resp.StatusCode != 200 || json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&a) != nil {
			return kosAnswer{Text: fmt.Sprintf("The bridge refused the call (HTTP %d).", resp.StatusCode)}
		}
		return a
	}
	err = serveMCP(os.Stdin, os.Stdout, call)
	if errors.Is(err, io.EOF) {
		return nil
	}
	return err
}
