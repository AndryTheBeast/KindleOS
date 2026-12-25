package main

import "testing"

// A shell's save is announced with the id it was posted with (_from), so that
// shell can skip its own echoes; a save without one is announced as posted.
func TestSettingsEchoFrom(t *testing.T) {
	k := newTestKernel(t)
	h := k.Routes()
	last := func() map[string]any {
		t.Helper()
		k.Events.mu.Lock()
		defer k.Events.mu.Unlock()
		for i := len(k.Events.recent) - 1; i >= 0; i-- {
			if ev := k.Events.recent[i]; ev.Type == "settings" {
				m, _ := ev.Data.(map[string]any)
				return m
			}
		}
		t.Fatal("no settings event")
		return nil
	}
	if c, _ := kidsCall(t, h, k.Token, "POST", "/api/settings?from=s1", `{"homeWidgetIds":[]}`); c != 200 {
		t.Fatalf("save: %d", c)
	}
	ev := last()
	if ev["_from"] != "s1" {
		t.Fatalf("the announcement says who saved it: %v", ev)
	}
	if ids, ok := ev["homeWidgetIds"].([]any); !ok || len(ids) != 0 {
		t.Fatalf("the announcement holds the save: %v", ev)
	}
	if v := k.Settings.Get("_from"); v != nil {
		t.Fatalf("_from was kept as a setting: %v", v)
	}
	if c, _ := kidsCall(t, h, k.Token, "POST", "/api/settings", `{"theme":"ink"}`); c != 200 {
		t.Fatalf("save: %d", c)
	}
	if ev := last(); ev["theme"] != "ink" || ev["_from"] != nil {
		t.Fatalf("a save without from is announced as posted: %v", ev)
	}
}
