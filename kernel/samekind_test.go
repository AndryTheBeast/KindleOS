package main

import (
	"os"
	"path/filepath"
	"testing"
)

// High contrast was a third theme beside Paper and Ink until 29 Dec 2026; it is the fifth step of
// the contrast now. A kept file, a backup put back, the lab and a Store app may still say so.
func TestOldContrastTheme(t *testing.T) {
	open := func(raw string) *JSONStore {
		p := filepath.Join(t.TempDir(), "config", "settings.json")
		if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(p, []byte(raw), 0o644); err != nil {
			t.Fatal(err)
		}
		s, err := OpenJSONStore(p, 0o644, DefaultSettings())
		if err != nil {
			t.Fatal(err)
		}
		return s
	}
	is := func(s *JSONStore, what, theme string, step float64) {
		t.Helper()
		if s.String("theme") != theme || s.Float("contrast") != step {
			t.Errorf("%s: theme %q, contrast %v, want %q, %v", what, s.String("theme"), s.Float("contrast"), theme, step)
		}
	}
	is(open(`{}`), "nothing kept", "paper", 2)
	is(open(`{"theme":"ink"}`), "Ink as it was", "ink", 2)
	s := open(`{"theme":"contrast","textScale":1.2}`)
	is(s, "the old High contrast", "paper", 5)
	if s.Float("textScale") != 1.2 {
		t.Errorf("the text size went with it: %v", s.Float("textScale"))
	}
	for _, c := range []struct {
		patch map[string]any
		theme string
		step  float64
	}{
		{map[string]any{"theme": "ink"}, "ink", 5}, // each for itself
		{map[string]any{"contrast": 1.0}, "ink", 1},
		{map[string]any{"theme": "contrast"}, "paper", 5},
		{map[string]any{"contrast": 0.0}, "paper", 1}, // within what Settings offers
		{map[string]any{"contrast": 99.0}, "paper", 5},
		{map[string]any{"contrast": "high"}, "paper", 5}, // of another kind: left out
	} {
		if err := s.Merge(c.patch); err != nil {
			t.Fatal(err)
		}
		is(s, "", c.theme, c.step)
	}
}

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
