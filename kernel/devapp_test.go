package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"
)

func TestDevAppFromTheBridge(t *testing.T) {
	k := newTestKernel(t)
	h := k.Routes()
	var mu sync.Mutex
	body := "<p>one</p>"
	id := "com.example.hello"
	var logs []string
	br := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		defer mu.Unlock()
		if r.Header.Get("X-Bridge-Token") != "btok" {
			w.WriteHeader(401)
			return
		}
		switch r.URL.Path {
		case "/dev/app":
			hash := "h-" + body
			out := map[string]any{"id": id, "name": "Hello", "hash": hash}
			if r.URL.Query().Get("have") == hash {
				out["same"] = true
			} else {
				out["files"] = map[string][]byte{"manifest.json": []byte(`{"id":"` + id + `","name":"Hello"}`), "index.html": []byte(body)}
			}
			_ = json.NewEncoder(w).Encode(out)
		case "/dev/log":
			var in map[string]string
			_ = json.NewDecoder(r.Body).Decode(&in)
			logs = append(logs, in["level"]+" "+in["text"])
			_, _ = w.Write([]byte(`{"ok":true}`))
		default:
			w.WriteHeader(404)
		}
	}))
	defer br.Close()

	if c, out := kidsCall(t, h, k.Token, "POST", "/api/dev/pull", "{}"); c != 502 || !strings.Contains(mustJSON(out), "Settings › Your computer") {
		t.Fatalf("not paired: %d %v", c, out)
	}
	_ = k.Settings.Merge(map[string]any{"claude": map[string]any{"bridge": br.URL}})
	_ = k.Secrets.Set(bridgeSecret, "btok")

	c, out := kidsCall(t, h, k.Token, "POST", "/api/dev/pull", "{}")
	if c != 200 || out["changed"] != true || out["id"] != id {
		t.Fatalf("pull: %d %v", c, out)
	}
	b, err := os.ReadFile(filepath.Join(k.Root, "apps", id, "index.html"))
	if err != nil || string(b) != "<p>one</p>" {
		t.Fatalf("installed: %q %v", b, err)
	}
	var m Manifest
	mb, _ := os.ReadFile(filepath.Join(k.Root, "apps", id, "manifest.json"))
	_ = json.Unmarshal(mb, &m)
	if m.Source != "dev" {
		t.Errorf("source: %q", m.Source)
	}
	if c, out := kidsCall(t, h, k.Token, "POST", "/api/dev/pull", "{}"); c != 200 || out["changed"] != false {
		t.Fatalf("the same again: %d %v", c, out)
	}
	mu.Lock()
	body = "<p>two</p>"
	mu.Unlock()
	if c, out := kidsCall(t, h, k.Token, "POST", "/api/dev/pull", "{}"); c != 200 || out["changed"] != true {
		t.Fatalf("a save: %d %v", c, out)
	}
	if b, _ := os.ReadFile(filepath.Join(k.Root, "apps", id, "index.html")); string(b) != "<p>two</p>" {
		t.Fatalf("updated: %q", b)
	}
	saw := 0
	k.Events.mu.Lock()
	for _, ev := range k.Events.recent {
		if ev.Type == "dev" {
			saw++
		}
	}
	k.Events.mu.Unlock()
	if saw != 2 {
		t.Errorf("dev events: %d", saw)
	}
	c, st := kidsCall(t, h, k.Token, "GET", "/api/dev", "")
	if c != 200 || st["id"] != id || st["name"] != "Hello" || st["paired"] != true || st["live"] != false || st["error"] != "" {
		t.Fatalf("status: %v", st)
	}

	// the console goes on to the bridge, at most 50 lines a second
	from := time.Now()
	for i := 0; i < 55; i++ {
		kidsCall(t, h, k.Token, "POST", "/api/dev/log", `{"app":"`+id+`","level":"error","text":"boom"}`)
	}
	mu.Lock()
	n := len(logs)
	first := ""
	if n > 0 {
		first = logs[0]
	}
	mu.Unlock()
	// (the kernel counts by the clock's own seconds: where the 55 lie across the end of one, 50 more may go)
	if most := 50 * (1 + int(time.Now().Unix()-from.Unix())); n < 1 || n > most || first != "error boom" {
		t.Errorf("logs: %d %q", n, first)
	}

	// a bad id from the bridge is refused
	mu.Lock()
	id = "../evil"
	mu.Unlock()
	if c, out := kidsCall(t, h, k.Token, "POST", "/api/dev/pull", "{}"); c != 502 || !strings.Contains(mustJSON(out), "id") {
		t.Fatalf("bad id: %d %v", c, out)
	}
	// the Kids profile can't install
	_ = k.Settings.Merge(map[string]any{"kids": map[string]any{"on": true}})
	if c, _ := kidsCall(t, h, k.Token, "POST", "/api/dev/pull", "{}"); c != 403 {
		t.Errorf("kids: %d", c)
	}
}
