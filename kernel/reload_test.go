package main

import (
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// An update asks the open shell to load itself again, and says whether the
// new one came.
func TestReloadInPlace(t *testing.T) {
	a, b, c := reloadPoll, reloadLoad, reloadStep
	reloadPoll, reloadLoad, reloadStep = 400*time.Millisecond, 400*time.Millisecond, 5*time.Millisecond
	defer func() { reloadPoll, reloadLoad, reloadStep = a, b, c }()
	k := newTestKernel(t)
	k.Token = strings.Repeat("k", 32)
	_ = os.MkdirAll(filepath.Join(k.Root, "config"), 0o755)
	if err := os.WriteFile(filepath.Join(k.Root, "config", "token"), []byte(k.Token+"\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(k.Routes())
	defer srv.Close()
	addr := strings.TrimPrefix(srv.URL, "http://")
	ask := func(stamp string) error { return askKernel(k.Root, addr, "reload", stamp) }

	if err := ask("17"); err == nil || !strings.Contains(err.Error(), "isn’t open") {
		t.Fatal(err)
	}
	k.shellPolled()
	if err := ask("17"); err == nil || !strings.Contains(err.Error(), "say hello") {
		t.Fatal(err)
	}
	// a shell that does as it is told: its hello has the stamp it was given
	go func() {
		for i := 0; i < 200; i++ {
			k.Events.mu.Lock()
			for _, e := range k.Events.recent {
				if e.Type == "reload" && e.Data == "18" {
					k.reload.said("18")
				}
			}
			k.Events.mu.Unlock()
			time.Sleep(5 * time.Millisecond)
		}
	}()
	k.shellPolled()
	if err := ask("18"); err != nil {
		t.Fatal(err)
	}
	for _, bad := range []string{"", "a b", "../x", strings.Repeat("1", 41)} {
		if err := ask(bad); err == nil || !strings.Contains(err.Error(), "400") {
			t.Fatalf("%q: %v", bad, err)
		}
	}
	if askKernel(k.Root, addr, "restart", "1") == nil {
		t.Fatal("asked for something else")
	}
	k.Token = "another"
	if err := ask("18"); err == nil || !strings.Contains(err.Error(), "40") {
		t.Fatal("without the key: ", err)
	}
	if askKernel(k.Root, "127.0.0.1:1", "reload", "18") == nil {
		t.Fatal("no kosd and no word")
	}
}

// The numbers of the events go on growing when kosd starts again.
func TestEventsGoOnAfterARestart(t *testing.T) {
	a := NewEventBus()
	a.Publish("x", 1)
	time.Sleep(5 * time.Millisecond)
	if b := NewEventBus(); b.next <= a.next {
		t.Fatalf("%d after %d", b.next, a.next)
	}
}
