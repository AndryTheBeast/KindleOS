package main

import (
	"encoding/json"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestSyncFolder(t *testing.T) {
	t.Setenv("KOSBRIDGE_HOME", t.TempDir())
	vault := t.TempDir()
	write := func(name, body string) {
		p := filepath.Join(vault, filepath.FromSlash(name))
		_ = os.MkdirAll(filepath.Dir(p), 0o755)
		if err := os.WriteFile(p, []byte(body), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	write("Groceries.md", "- milk")
	write("Projects/Kindle.md", "# Kindle")
	write(".obsidian/app.md", "hidden")
	write("photo.png", "png")

	cfg := defaultConfig()
	cfg.Token = "tok"
	s := &server{hub: &Hub{changed: make(chan struct{}), cfg: cfg, sessions: map[string]*Session{}, usage: map[string]int{}}, cfg: cfg}
	h := s.routes()
	call := func(method, path, body string) (int, map[string]any) {
		req := httptest.NewRequest(method, path, strings.NewReader(body))
		req.Header.Set("X-Bridge-Token", "tok")
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		var out map[string]any
		_ = json.Unmarshal(rec.Body.Bytes(), &out)
		return rec.Code, out
	}

	if c, _ := call("GET", "/sync/files", ""); c != 404 {
		t.Fatalf("no folder yet: %d", c)
	}
	if err := cmdSync(vault, false); err != nil {
		t.Fatal(err)
	}
	c, out := call("GET", "/sync/files", "")
	files, _ := out["files"].([]any)
	if c != 200 || len(files) != 2 {
		t.Fatalf("files: %d %v", c, out)
	}
	paths := map[string]string{}
	for _, f := range files {
		m := f.(map[string]any)
		paths[m["path"].(string)] = m["text"].(string)
	}
	if paths["Groceries.md"] != "- milk" || paths["Projects/Kindle.md"] != "# Kindle" {
		t.Fatalf("paths: %v", paths)
	}

	if c, _ := call("POST", "/sync/put", `{"path":"Ideas/New.md","text":"# New"}`); c != 200 {
		t.Fatalf("put: %d", c)
	}
	if b, _ := os.ReadFile(filepath.Join(vault, "Ideas", "New.md")); string(b) != "# New" {
		t.Fatalf("written: %q", b)
	}
	for _, bad := range []string{"../out.md", "/abs.md", "a/../../b.md", ".obsidian/x.md", "notes.txt", `C:\x.md`, ""} {
		b, _ := json.Marshal(map[string]string{"path": bad, "text": "x"})
		if c, _ := call("POST", "/sync/put", string(b)); c != 400 {
			t.Errorf("put %q: %d", bad, c)
		}
	}
	// append: a new file starts with its head; then one blank line between
	if c, out := call("POST", "/sync/append", `{"path":"Highlights/Dune.md","head":"# Dune","text":"> Fear is the mind-killer.\n\n— Dune, location 10"}`); c != 200 || out["made"] != true {
		t.Fatalf("append new: %d %v", c, out)
	}
	if c, out := call("POST", "/sync/append", `{"path":"Highlights/Dune.md","head":"# Dune","text":"> Second.\r\n"}`); c != 200 || out["made"] != false {
		t.Fatalf("append: %d %v", c, out)
	}
	if b, _ := os.ReadFile(filepath.Join(vault, "Highlights", "Dune.md")); string(b) != "# Dune\n\n> Fear is the mind-killer.\n\n— Dune, location 10\n\n> Second.\n" {
		t.Fatalf("appended: %q", b)
	}
	write("Ends.md", "text with no newline")
	_, _ = call("POST", "/sync/append", `{"path":"Ends.md","text":"more"}`)
	if b, _ := os.ReadFile(filepath.Join(vault, "Ends.md")); string(b) != "text with no newline\n\nmore\n" {
		t.Fatalf("after no newline: %q", b)
	}
	for _, bad := range []string{`{"path":"../x.md","text":"a"}`, `{"path":"x.md","text":"  "}`, `{"path":"x.txt","text":"a"}`} {
		if c, _ := call("POST", "/sync/append", bad); c != 400 {
			t.Errorf("append %s: %d", bad, c)
		}
	}
	_ = os.Remove(filepath.Join(vault, "Ends.md"))
	_ = os.RemoveAll(filepath.Join(vault, "Highlights"))
	if c, _ := call("POST", "/sync/delete", `{"path":"Groceries.md"}`); c != 200 {
		t.Fatalf("delete: %d", c)
	}
	if exists(filepath.Join(vault, "Groceries.md")) {
		t.Fatal("still there")
	}
	kept := false
	_ = filepath.Walk(filepath.Join(vault, syncTrash), func(p string, fi os.FileInfo, err error) error {
		if err == nil && fi.Name() == "Groceries.md" {
			kept = true
		}
		return nil
	})
	if !kept {
		t.Fatal("the file wasn't put aside")
	}
	// the put-aside copy isn't listed
	_, out = call("GET", "/sync/files", "")
	if n := len(out["files"].([]any)); n != 2 {
		t.Fatalf("after delete: %d files", n)
	}
	if err := cmdSync("", true); err != nil || syncFolder() != "" {
		t.Fatal("--off")
	}
}
