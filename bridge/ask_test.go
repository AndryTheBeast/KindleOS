package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"
)

// The stand-in for Claude Code: this test program itself, started by the
// name "claude-stand-in". What it does is in KOS_STANDIN_CLAUDE.
func TestMain(m *testing.M) {
	if how := os.Getenv("KOS_STANDIN_CLAUDE"); how != "" && strings.HasPrefix(filepath.Base(os.Args[0]), "claude-stand-in") {
		os.Exit(standInClaude(how, os.Args[1:]))
	}
	if strings.HasPrefix(filepath.Base(os.Args[0]), "llama-server") { // ai_test.go
		os.Exit(standInLlama(os.Getenv("KOS_STANDIN_LLAMA"), os.Args[1:]))
	}
	os.Exit(m.Run())
}

func standInClaude(how string, args []string) int {
	if f := os.Getenv("KOS_STANDIN_LOG"); f != "" {
		b, _ := json.Marshal(args)
		l, _ := os.OpenFile(f, os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o600)
		_, _ = l.Write(append(b, '\n'))
		_ = l.Close()
	}
	bit := func(s string) {
		b, _ := json.Marshal(s)
		fmt.Printf(`{"type":"stream_event","event":{"type":"content_block_delta","delta":{"type":"text_delta","text":%s}}}`+"\n", b)
	}
	switch how {
	case "says":
		fmt.Println(`{"type":"system","session_id":"x"}`)
		bit("A luz ")
		bit("é boa.")
		fmt.Println(`{"type":"result","subtype":"success","result":"A luz é boa."}`)
	case "whole":
		fmt.Println(`{"type":"result","subtype":"success","result":"In one piece."}`)
	case "refuses":
		fmt.Println(`{"type":"result","subtype":"error","is_error":true,"result":"Not signed in"}`)
		return 1
	case "nothing":
	case "junk":
		fmt.Println("not json at all")
		fmt.Fprintln(os.Stderr, "it broke")
		return 3
	case "old":
		if slices.Contains(args, "--no-session-persistence") {
			fmt.Fprintln(os.Stderr, "error: unknown option '--no-session-persistence'")
			return 1
		}
		bit("From an older one.")
	case "slow":
		bit("It begins")
		time.Sleep(20 * time.Second)
	case "much":
		for i := 0; i < 400; i++ {
			bit(strings.Repeat("é", 1000))
		}
	}
	return 0
}

func askBridge(t *testing.T, how string) (call func(method, path, body string) (int, map[string]any), log string) {
	t.Setenv("KOSBRIDGE_HOME", t.TempDir())
	t.Setenv("KOS_STANDIN_CLAUDE", how)
	log = filepath.Join(t.TempDir(), "asked.txt")
	t.Setenv("KOS_STANDIN_LOG", log)
	self, err := os.ReadFile(os.Args[0])
	if err != nil {
		t.Fatal(err)
	}
	bin := filepath.Join(t.TempDir(), "claude-stand-in.exe")
	if err := os.WriteFile(bin, self, 0o755); err != nil {
		t.Fatal(err)
	}
	cfg := &Config{Claude: bin, Token: "tok"}
	s := &server{cfg: cfg, hub: newHub(cfg)}
	mux := http.NewServeMux()
	mux.HandleFunc("POST /ask", s.askNew)
	mux.HandleFunc("GET /ask", s.askGet)
	mux.HandleFunc("POST /ask/stop", s.askStop)
	ts := httptest.NewServer(mux)
	t.Cleanup(func() { s.asks.stopAll(); ts.Close() })
	return func(method, path, body string) (int, map[string]any) {
		t.Helper()
		r, _ := http.NewRequest(method, ts.URL+path, bytes.NewReader([]byte(body)))
		r.Header.Set("Content-Type", "application/json")
		resp, err := http.DefaultClient.Do(r)
		if err != nil {
			t.Fatal(err)
		}
		defer resp.Body.Close()
		var out map[string]any
		_ = json.NewDecoder(resp.Body).Decode(&out)
		return resp.StatusCode, out
	}, log
}

func answer(t *testing.T, call func(string, string, string) (int, map[string]any), body string) (text, failed string) {
	t.Helper()
	code, d := call("POST", "/ask", body)
	if code != 202 {
		t.Fatal(code, d)
	}
	id, from := d["id"].(string), 0
	for end := time.Now().Add(15 * time.Second); time.Now().Before(end); time.Sleep(30 * time.Millisecond) {
		code, d = call("GET", fmt.Sprintf("/ask?id=%s&from=%d", id, from), "")
		if code != 200 {
			t.Fatal(code, d)
		}
		text += d["text"].(string)
		from = int(d["length"].(float64))
		if d["done"].(bool) {
			return text, d["error"].(string)
		}
	}
	t.Fatal("no end")
	return
}

func TestAsk(t *testing.T) {
	for _, c := range []struct{ how, text, err string }{
		{"says", "A luz é boa.", ""}, {"whole", "In one piece.", ""}, {"refuses", "", "Not signed in"}, {"nothing", "", "no answer"},
		{"junk", "", "it broke"}, {"old", "From an older one.", ""},
	} {
		t.Run(c.how, func(t *testing.T) {
			call, log := askBridge(t, c.how)
			text, err := answer(t, call, `{"text":"-The light\nis good.","system":"Translate \"it\" into Portuguese"}`)
			if text != c.text || err != c.err {
				t.Errorf("%q %q", text, err)
			}
			b, _ := os.ReadFile(log)
			for _, want := range []string{`"--disallowedTools","*"`, `"--strict-mcp-config"`, `"--system-prompt","Translate`} {
				if !strings.Contains(string(b), want) {
					t.Errorf("not asked with %s: %s", want, b)
				}
			}
			if strings.Contains(string(b), "--mcp-config") || strings.Contains(string(b), "--add-dir") || strings.Contains(string(b), "The light") {
				t.Errorf("too much was given: %s", b) // (a question that begins with - goes in by stdin)
			}
		})
	}
}

func TestAskMuchStopAndTwo(t *testing.T) {
	call, _ := askBridge(t, "much")
	text, err := answer(t, call, `{"text":"x"}`)
	if len(text) < askReply-4000 || len(text) > askReply || err != "" || strings.Trim(text, "é") != "" {
		t.Errorf("%d letters, %q", len(text), err)
	}
	for _, bad := range []string{`{}`, `{"text":"  "}`, `{"text":"` + strings.Repeat("a", askText+1) + `"}`, `nonsense`} {
		if code, d := call("POST", "/ask", bad); code != 400 && code != 413 {
			t.Error(code, d)
		}
	}
	if code, _ := call("GET", "/ask?id=none", ""); code != 404 {
		t.Error(code)
	}
	call, _ = askBridge(t, "slow")
	var ids []string
	for i := 0; i < 2; i++ {
		code, d := call("POST", "/ask", `{"text":"x"}`)
		if code != 202 {
			t.Fatal(code, d)
		}
		ids = append(ids, d["id"].(string))
	}
	if code, d := call("POST", "/ask", `{"text":"x"}`); code != 409 {
		t.Error("a third:", code, d)
	}
	time.Sleep(700 * time.Millisecond)
	for _, id := range ids {
		if code, _ := call("POST", "/ask/stop", `{"id":"`+id+`"}`); code != 200 {
			t.Error(code)
		}
	}
	for end := time.Now().Add(5 * time.Second); ; time.Sleep(50 * time.Millisecond) {
		_, d := call("GET", "/ask?id="+ids[0], "")
		if d["done"] == true && d["error"] == "stopped" {
			break
		}
		if time.Now().After(end) {
			t.Fatal("it goes on:", d)
		}
	}
	if code, _ := call("POST", "/ask/stop", `{"id":"none"}`); code != 200 {
		t.Error(code)
	}
}
