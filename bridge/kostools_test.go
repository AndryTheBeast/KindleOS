package main

import (
	"bytes"
	"context"
	"encoding/json"
	"strings"
	"sync"
	"testing"
	"time"
)

func mcpRun(t *testing.T, in string, call kosCaller) []map[string]any {
	t.Helper()
	var out bytes.Buffer
	if err := serveMCP(strings.NewReader(in), &out, call); err != nil {
		t.Fatal(err)
	}
	var res []map[string]any
	for _, l := range strings.Split(strings.TrimSpace(out.String()), "\n") {
		var m map[string]any
		if err := json.Unmarshal([]byte(l), &m); err != nil {
			t.Fatalf("bad line %q: %v", l, err)
		}
		res = append(res, m)
	}
	return res
}

func TestMCPHandshakeAndList(t *testing.T) {
	in := `{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26"}}
{"jsonrpc":"2.0","method":"notifications/initialized"}
{"jsonrpc":"2.0","id":2,"method":"tools/list"}
{"jsonrpc":"2.0","id":3,"method":"nope"}
`
	res := mcpRun(t, in, nil)
	if len(res) != 3 {
		t.Fatalf("want 3 answers (the notification gets none), got %d", len(res))
	}
	init := res[0]["result"].(map[string]any)
	if init["protocolVersion"] != "2025-03-26" {
		t.Errorf("protocol version not echoed: %v", init["protocolVersion"])
	}
	tools := res[1]["result"].(map[string]any)["tools"].([]any)
	if len(tools) != len(kosTools) {
		t.Fatalf("listed %d tools, want %d", len(tools), len(kosTools))
	}
	first := tools[0].(map[string]any)
	if first["name"] != "list_tasks" || first["inputSchema"].(map[string]any)["type"] != "object" {
		t.Errorf("bad tool entry %v", first)
	}
	if res[2]["error"].(map[string]any)["code"].(float64) != -32601 {
		t.Errorf("unknown method: %v", res[2])
	}
}

func TestMCPCall(t *testing.T) {
	var got string
	var mu sync.Mutex
	call := func(tool string, args map[string]any) kosAnswer {
		mu.Lock()
		got = tool + ":" + str(args["text"])
		mu.Unlock()
		return kosAnswer{OK: tool == "add_task", Text: "fine"}
	}
	in := `{"jsonrpc":"2.0","id":7,"method":"tools/call","params":{"name":"add_task","arguments":{"text":"Milk"}}}
{"jsonrpc":"2.0","id":8,"method":"tools/call","params":{"name":"list_notes","arguments":{}}}
{"jsonrpc":"2.0","id":9,"method":"tools/call","params":{"name":"rm_rf","arguments":{}}}
`
	res := mcpRun(t, in, call)
	byID := map[float64]map[string]any{}
	for _, r := range res {
		byID[r["id"].(float64)] = r
	}
	res = []map[string]any{byID[7], byID[8], byID[9]}
	_ = got
	r0 := res[0]["result"].(map[string]any)
	if r0["isError"] != false || r0["content"].([]any)[0].(map[string]any)["text"] != "fine" {
		t.Errorf("call result %v", r0)
	}
	if res[1]["result"].(map[string]any)["isError"] != true {
		t.Errorf("a failed call must be isError")
	}
	if res[2]["error"] == nil {
		t.Errorf("an unknown tool must be an error")
	}
}

func testHub() *Hub {
	return &Hub{changed: make(chan struct{}), cfg: defaultConfig(), sessions: map[string]*Session{}, usage: map[string]int{}}
}

func TestRelayNeedsThePollingKindle(t *testing.T) {
	h := testHub()
	a := h.kosCall(context.Background(), "list_tasks", nil)
	if a.OK || !strings.Contains(a.Text, "isn't connected") {
		t.Fatalf("no Kindle polling: %+v", a)
	}
	h.seen(+1)
	h.seen(-1)
	h.lastPoll = time.Now().Add(-pollGap - time.Second) // its last poll ended a while ago: the app closed
	if a := h.kosCall(context.Background(), "list_tasks", nil); !strings.Contains(a.Text, "isn't connected") {
		t.Fatalf("closed app: %+v", a)
	}
	if len(h.calls) != 0 {
		t.Fatal("a call was left waiting")
	}
}

func TestRelayAnswered(t *testing.T) {
	h := testHub()
	h.seen(+1)
	done := make(chan kosAnswer)
	go func() {
		done <- h.kosCall(context.Background(), "mcp__kindleos__add_task", map[string]any{"text": "Milk"})
	}()
	var id string
	for i := 0; i < 200 && id == ""; i++ {
		sv := h.snapshot()
		if len(sv.Calls) == 1 {
			id = sv.Calls[0].ID
			if sv.Calls[0].Tool != "add_task" || !sv.Calls[0].Write || sv.Calls[0].Doing == "" {
				t.Errorf("listed call %+v", sv.Calls[0])
			}
		}
		time.Sleep(5 * time.Millisecond)
	}
	if id == "" {
		t.Fatal("the call never showed in /state")
	}
	if !h.kosAnswerCall(id, kosAnswer{OK: true, Text: "Added.", Done: "Added the task “Milk”"}) {
		t.Fatal("answer refused")
	}
	a := <-done
	if !a.OK || a.Text != "Added." {
		t.Fatalf("answer %+v", a)
	}
	if h.kosAnswerCall(id, kosAnswer{}) {
		t.Error("a second answer must be refused")
	}
	if len(h.calls) != 0 || len(h.chatTools) != 1 {
		t.Errorf("calls %d, record %v", len(h.calls), h.chatTools)
	}
}

func TestRelayCancelled(t *testing.T) {
	h := testHub()
	h.seen(+1)
	done := make(chan kosAnswer)
	go func() { done <- h.kosCall(context.Background(), "add_note", map[string]any{"title": "x", "body": "y"}) }()
	for i := 0; i < 200; i++ {
		h.mu.Lock()
		n := len(h.calls)
		if n == 1 {
			h.cancelCalls()
		}
		h.mu.Unlock()
		if n == 1 {
			break
		}
		time.Sleep(5 * time.Millisecond)
	}
	a := <-done
	if a.OK || !strings.Contains(a.Text, "stopped") {
		t.Fatalf("cancelled call %+v", a)
	}
}

func TestChatArgsCarryTheTools(t *testing.T) {
	h := testHub()
	args := strings.Join(h.chatArgs(true, "", "/x/kindleos-mcp.json"), " ")
	for _, want := range []string{"--mcp-config /x/kindleos-mcp.json", "mcp__kindleos__add_event", "WebSearch", "kindleos tools"} {
		if !strings.Contains(args, want) {
			t.Errorf("chat args lack %q", want)
		}
	}
	if strings.Contains(strings.Join(h.chatArgs(true, "", ""), " "), "mcp__kindleos") {
		t.Error("tools allowed without the MCP config")
	}
}
