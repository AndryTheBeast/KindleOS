package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
	"time"
)

// testDir is a folder that is gone after the test. t.TempDir calls a test
// failed when a service still writes there as it is cleared ("The directory is
// not empty", now and then on Windows): this waits for it.
func testDir(t testing.TB) string {
	t.Helper()
	d, err := os.MkdirTemp("", "kindleos-gotest-")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		for i := 0; i < 50 && os.RemoveAll(d) != nil; i++ {
			time.Sleep(100 * time.Millisecond)
		}
	})
	return d
}

func newTestKernel(t testing.TB) *Kernel {
	t.Helper()
	root := testDir(t)
	for _, d := range []string{"config", "data", "ui"} {
		if err := os.MkdirAll(filepath.Join(root, d), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	k, err := NewKernel(root, true)
	if err != nil {
		t.Fatal(err)
	}
	if k.Pet != nil {
		// No day is a feast day for a test's pet: what a test of something else sees is
		// the same on New Year's Day and on the pet's hundredth day. The feast days are
		// tested by name (petcollect_test.go), with k.Pet.plain = false.
		k.Pet.plain = true
	}
	return k
}

func TestBackupRoundTrip(t *testing.T) {
	k := newTestKernel(t)
	_ = k.Settings.Merge(map[string]any{"owner": "Ann", "theme": "ink"})
	_ = k.KV.Put("notes", "items", json.RawMessage(`[{"id":"n1","text":"keep me"}]`))
	_ = k.KV.Put("todo", "items", json.RawMessage(`[{"id":"t1"}]`))
	_ = k.Secrets.Set("gemini", "secret-key-value")

	info, err := k.writeBackup("manual")
	if err != nil {
		t.Fatal(err)
	}
	if info.Apps != 2 || info.Items != 2 {
		t.Fatalf("backup counted %d apps / %d items, want 2 / 2", info.Apps, info.Items)
	}
	raw, _ := os.ReadFile(filepath.Join(k.backupDir(), info.Name))
	if json.Valid(raw) == false {
		t.Fatal("backup is not valid JSON")
	}
	if string(raw) != "" && contains(string(raw), "secret-key-value") {
		t.Fatal("backup leaked a secret")
	}

	// change things, then restore
	_ = k.Settings.Merge(map[string]any{"owner": "Bob"})
	_ = k.KV.Put("notes", "items", json.RawMessage(`[]`))
	_ = k.KV.Put("notes", "extra", json.RawMessage(`1`))
	_ = k.KV.Put("journal", "entries", json.RawMessage(`[1]`))
	if err := k.restore(info.Name); err != nil {
		t.Fatal(err)
	}
	if got := k.Settings.String("owner"); got != "Ann" {
		t.Fatalf("owner after restore = %q, want Ann", got)
	}
	v, _ := k.KV.Get("notes", "items")
	if !contains(string(v), "keep me") {
		t.Fatalf("notes after restore = %s", v)
	}
	if v, _ := k.KV.Get("notes", "extra"); string(v) != "null" {
		t.Fatalf("a key the backup didn't have survived the restore: %s", v)
	}
	if v, _ := k.KV.Get("journal", "entries"); string(v) != "[1]" {
		t.Fatalf("an app the backup didn't mention was touched: %s", v)
	}
	// the state before the restore was kept
	kinds := map[string]int{}
	for _, b := range k.listBackups() {
		kinds[b.Kind]++
	}
	if kinds["manual"] != 1 || kinds["before-restore"] != 1 {
		t.Fatalf("backups after restore: %v", kinds)
	}
}

func TestAutoBackupsArePruned(t *testing.T) {
	k := newTestKernel(t)
	if err := os.MkdirAll(k.backupDir(), 0o755); err != nil {
		t.Fatal(err)
	}
	for i := 0; i < autoBackupKeep+3; i++ {
		b, _ := k.snapshot("auto")
		b.Created = int64(1000 + i)
		raw, _ := json.Marshal(b)
		name := filepath.Join(k.backupDir(), "kindleos-auto-"+string(rune('a'+i))+".json")
		_ = os.WriteFile(name, raw, 0o644)
	}
	if _, err := k.writeBackup("manual"); err != nil {
		t.Fatal(err)
	}
	k.pruneBackups("auto", autoBackupKeep)
	n := 0
	for _, b := range k.listBackups() {
		if b.Kind == "auto" {
			n++
		}
	}
	if n != autoBackupKeep {
		t.Fatalf("kept %d auto backups, want %d", n, autoBackupKeep)
	}
	if len(k.listBackups()) != autoBackupKeep+1 {
		t.Fatal("pruning removed a manual backup")
	}
}

func TestBackupNamesCantEscape(t *testing.T) {
	for _, n := range []string{"../config/settings.json", "a/b.json", "x.txt", ".json", "..json"} {
		if validBackupName(n) {
			t.Errorf("%q accepted", n)
		}
	}
}

func contains(s, sub string) bool {
	return len(sub) == 0 || len(s) >= len(sub) && (s == sub || indexOf(s, sub) >= 0)
}

func indexOf(s, sub string) int {
	for i := 0; i+len(sub) <= len(s); i++ {
		if s[i:i+len(sub)] == sub {
			return i
		}
	}
	return -1
}

// Two backups in the same second keep two files.
func TestBackupSameSecond(t *testing.T) {
	k, err := NewKernel(t.TempDir(), true)
	if err != nil {
		t.Fatal(err)
	}
	a, err := k.writeBackup("manual")
	if err != nil {
		t.Fatal(err)
	}
	b, err := k.writeBackup("manual")
	if err != nil {
		t.Fatal(err)
	}
	if a.Name == b.Name || !validBackupName(b.Name) {
		t.Fatalf("names %q and %q", a.Name, b.Name)
	}
	if n := len(k.listBackups()); n != 2 {
		t.Fatalf("%d backups listed, want 2", n)
	}
}
