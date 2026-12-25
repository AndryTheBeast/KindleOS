package main

import (
	"os"
	"path/filepath"
	"testing"
)

// A settings file somebody changed by hand, or another version wrote: what is
// of another kind is left out, numbers come back into their limits, and the
// rest is as it was.
func TestSettingsOfAnotherKind(t *testing.T) {
	p := filepath.Join(t.TempDir(), "config", "settings.json")
	if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
		t.Fatal(err)
	}
	raw := `{"textScale": 99, "homeColumns": "four", "theme": 7, "dock": "notes", "keyboard": [1], "lockscreen": {"style": 5, "footer": "Hello"}, "own": {"x": 1}, "appLock": null}`
	if err := os.WriteFile(p, []byte(raw), 0o644); err != nil {
		t.Fatal(err)
	}
	def := map[string]any{"textScale": 1.0, "homeColumns": 4, "theme": "paper", "dock": []string{"notes"},
		"keyboard": map[string]any{"on": true}, "lockscreen": map[string]any{"style": "quote", "footer": ""}, "appLock": map[string]any{"apps": []string{}}}
	s, err := OpenJSONStore(p, 0o644, def)
	if err != nil {
		t.Fatal(err)
	}
	for path, want := range map[string]any{"textScale": 1.4, "theme": "paper", "keyboard.on": true, "lockscreen.style": "quote", "lockscreen.footer": "Hello", "own.x": 1.0} {
		if got := s.Path(path); got != want {
			t.Errorf("%s: %v (%T), want %v", path, got, got, want)
		}
	}
	if n, ok := s.Path("homeColumns").(float64); ok && n != 4 {
		t.Errorf("homeColumns: %v", n)
	}
	if kindOf(s.Path("dock")) != "list" {
		t.Errorf("dock: %v", s.Path("dock"))
	}
	// and what is sent later
	if err := s.Merge(map[string]any{"textScale": 0.1, "theme": false, "homeColumns": 5.0}); err != nil {
		t.Fatal(err)
	}
	if s.Path("textScale") != 0.8 || s.Path("theme") != "paper" || s.Path("homeColumns") != 5.0 {
		t.Errorf("merged: %v %v %v", s.Path("textScale"), s.Path("theme"), s.Path("homeColumns"))
	}
}
