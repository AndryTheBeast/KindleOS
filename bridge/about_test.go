package main

import (
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// TestAbout: what Settings › Your computer on the Kindle shows of this
// computer. Only with the token; of the Markdown folder only the name, never
// where it lies; Claude switched off and Claude not there are two things.
func TestAbout(t *testing.T) {
	s, ts, cfg := labServer(t)
	s.hub.host = "study"
	get := func(tok string) (int, string, map[string]any) {
		req, _ := http.NewRequest("GET", ts.URL+"/about", nil)
		req.Header.Set("X-Bridge-Token", tok)
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer resp.Body.Close()
		var raw json.RawMessage
		_ = json.NewDecoder(resp.Body).Decode(&raw)
		var out map[string]any
		_ = json.Unmarshal(raw, &out)
		return resp.StatusCode, string(raw), out
	}
	for _, tok := range []string{"", "another"} {
		if st, raw, _ := get(tok); st != 401 && st != 403 || strings.Contains(raw, "study") {
			t.Errorf("token %q: %d %s", tok, st, raw)
		}
	}
	cfg.Claude = filepath.Join(t.TempDir(), "claude-that-is-not-there")
	st, raw, d := get("tok")
	c, _ := d["claude"].(map[string]any)
	if st != 200 || d["host"] != "study" || d["version"] != Version || d["folder"] != "" || c["on"] != true {
		t.Fatal(st, raw)
	}
	cfg.ClaudeOff = true
	folder := filepath.Join(t.TempDir(), "All my notes")
	if err := os.Mkdir(folder, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := cmdSync(folder, false); err != nil {
		t.Fatal(err)
	}
	_, raw, d = get("tok")
	c, _ = d["claude"].(map[string]any)
	if d["folder"] != "All my notes" || c["on"] != false || strings.Contains(raw, "Temp") || strings.Count(raw, "All my notes") != 1 {
		t.Error(raw)
	}
	// the folder is gone: its name isn't an address any more, and nothing breaks
	if err := os.Remove(folder); err != nil {
		t.Fatal(err)
	}
	if st, raw, _ = get("tok"); st != 200 {
		t.Error(st, raw)
	}
}
