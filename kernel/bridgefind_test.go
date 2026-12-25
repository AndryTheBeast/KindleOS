package main

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

// standIn answers /hello as a bridge holding token would.
func standIn(token string) *httptest.Server {
	return httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/hello" {
			http.NotFound(w, r)
			return
		}
		writeJSON(w, map[string]any{"proof": bridgeProof(token, r.URL.Query().Get("nonce"))})
	}))
}

// TestFindBridgeAmong: of the computers on the network, only the bridge that
// holds the Kindle's token is taken: not one with another token, not one
// that answers something else, not one that answers the same proof to every
// nonce (a replay).
func TestFindBridgeAmong(t *testing.T) {
	other := standIn("someone else's token")
	defer other.Close()
	notBridge := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, map[string]any{"name": "a printer"})
	}))
	defer notBridge.Close()
	replay := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, map[string]any{"proof": bridgeProof("tok", "a nonce seen before")})
	}))
	defer replay.Close()
	ours := standIn("tok")
	defer ours.Close()

	none := "http://127.0.0.1:1" // nobody there
	got := findBridgeAmong(context.Background(), []string{none, other.URL, notBridge.URL, replay.URL, ours.URL}, "tok")
	if got != ours.URL {
		t.Fatalf("found %q, want %q", got, ours.URL)
	}
	if got := findBridgeAmong(context.Background(), []string{none, other.URL, notBridge.URL, replay.URL}, "tok"); got != "" {
		t.Fatalf("found %q among impostors", got)
	}
}

// TestFindBridgeMoves: the kernel's search takes the new address into the
// settings, and asks only after enough failures over enough time.
func TestFindBridgeMoves(t *testing.T) {
	k := newTestKernel(t)
	ours := standIn("tok")
	defer ours.Close()
	_ = k.Secrets.Set(bridgeSecret, "tok")
	k.Settings.Merge(map[string]any{"claude": map[string]any{"bridge": "http://192.0.2.1:8018"}})
	was := bridgeCandidates
	bridgeCandidates = func(oldHost, port string) []string {
		if oldHost != "192.0.2.1" || port != "8018" {
			t.Errorf("asked for %s:%s", oldHost, port)
		}
		return []string{"http://127.0.0.1:1", ours.URL}
	}
	defer func() { bridgeCandidates = was }()
	if !k.findBridge() || k.bridgeURL() != ours.URL {
		t.Fatalf("the bridge is %q, want %q", k.bridgeURL(), ours.URL)
	}

	f := &k.finder
	for i := 0; i < findAfterFails; i++ {
		k.bridgeFailed()
	}
	f.mu.Lock()
	early := f.last
	f.mu.Unlock()
	if !early.IsZero() {
		t.Fatal("searched before the bridge was quiet for long")
	}
	f.mu.Lock()
	f.first = time.Now().Add(-findAfterQuiet - time.Second)
	f.mu.Unlock()
	k.bridgeFailed()
	f.mu.Lock()
	due := !f.last.IsZero()
	f.mu.Unlock()
	if !due {
		t.Fatal("no search after enough failures")
	}
	k.bridgeOK()
	f.mu.Lock()
	n := f.fails
	f.mu.Unlock()
	if n != 0 {
		t.Fatal("an answer didn't reset the count")
	}
}
