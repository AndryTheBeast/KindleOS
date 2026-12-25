package main

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"sync"
	"testing"
)

// Many concurrent merges must leave the file equal to memory.
func TestJSONStoreConcurrentSaves(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "config") // (without it the Kindle is on USB: folderAway)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	s, err := OpenJSONStore(filepath.Join(dir, "s.json"), 0o644, map[string]any{})
	if err != nil {
		t.Fatal(err)
	}
	var wg sync.WaitGroup
	for i := 0; i < 200; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			_ = s.Merge(map[string]any{fmt.Sprintf("k%d", i): i})
		}(i)
	}
	wg.Wait()
	b, _ := os.ReadFile(filepath.Join(dir, "s.json"))
	var disk map[string]any
	if err := json.Unmarshal(b, &disk); err != nil {
		t.Fatal(err)
	}
	if len(disk) != 200 {
		t.Fatalf("disk has %d keys, want 200", len(disk))
	}
}

// A damaged file must not stop the kernel from starting.
func TestJSONStoreRecoversFromCorruptFile(t *testing.T) {
	dir := t.TempDir()
	p := filepath.Join(dir, "s.json")
	_ = os.WriteFile(p, []byte(`{"a": 1}garbage`), 0o644)
	s, err := OpenJSONStore(p, 0o644, map[string]any{"theme": "paper"})
	if err != nil {
		t.Fatalf("open failed: %v", err)
	}
	if s.String("theme") != "paper" {
		t.Fatalf("defaults not used")
	}
	if _, err := os.Stat(p + ".corrupt"); err != nil {
		t.Fatalf("damaged file not kept: %v", err)
	}
}

func TestWakeEvery(t *testing.T) {
	cases := []struct {
		set   int
		smart bool
		st    Status
		want  int
	}{
		{5, false, Status{Charging: true}, 5},
		{0, false, Status{}, 1},
		{5, true, Status{Charging: true, Plugged: true, Battery: 50}, 1},
		{5, true, Status{Plugged: true, Battery: 100}, 1}, // full, the cable still in
		{1, true, Status{Battery: 15}, 15},
		{30, true, Status{Battery: 15}, 30},
		{5, true, Status{Battery: 80}, 5},
		{5, true, Status{Battery: 0}, 5}, // unknown battery: leave the setting alone
	}
	for _, c := range cases {
		if got := wakeEvery(c.set, c.smart, c.st); got != c.want {
			t.Errorf("wakeEvery(%d, %v, %+v) = %d, want %d", c.set, c.smart, c.st, got, c.want)
		}
	}
}

func TestSettingsFloatReadsDefaults(t *testing.T) {
	k := newTestKernel(t)
	if v := k.Settings.Float("notify.lead"); v != 15 {
		t.Fatalf("notify.lead default read as %v", v)
	}
	if v := k.Settings.Float("batterySaver.idleMinutes"); v != 15 {
		t.Fatalf("idleMinutes default read as %v", v)
	}
}
