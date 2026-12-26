package main

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func lookDone(t *testing.T, k *Kernel) []bridgeSeen {
	t.Helper()
	for end := time.Now().Add(20 * time.Second); time.Now().Before(end); time.Sleep(10 * time.Millisecond) {
		if s := k.bridgeLookStatus(); s["looking"] == false {
			return s["found"].([]bridgeSeen)
		}
	}
	t.Fatal("still looking")
	return nil
}

// Of everything that answers on the network only kosbridge is offered, the
// one that shows a code first, with its name cut to what fits.
func TestLookForBridges(t *testing.T) {
	k := newTestKernel(t)
	answer := func(status int, body string) *httptest.Server {
		s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.URL.Path != "/" || r.Method != "GET" || r.Header.Get("X-Bridge-Token") != "" {
				t.Errorf("asked %s %s", r.Method, r.URL)
			}
			w.WriteHeader(status)
			fmt.Fprint(w, body)
		}))
		t.Cleanup(s.Close)
		return s
	}
	ours := answer(200, `{"name":"`+bridgeName+`","open":true,"host":"  study \n pc ","version":"0.2.0"}`)
	shut := answer(200, `{"name":"`+bridgeName+`","paired":true,"version":"0.1.0"}`)
	long := answer(200, `{"name":"`+bridgeName+`","host":"`+strings.Repeat("x", 300)+`"}`)
	others := []string{answer(200, `{"name":"a printer"}`).URL, answer(200, `<html>router</html>`).URL, answer(200, ``).URL,
		answer(500, `{"name":"`+bridgeName+`"}`).URL, answer(200, `{"name":"`+bridgeName+`","host":7}`).URL, answer(200, `[1,2]`).URL,
		"http://127.0.0.1:1", answer(200, `{"host":"`+strings.Repeat("y", 1<<20)+`"}`).URL}
	k.looker.at = func() []string { return append(append([]string{}, others...), shut.URL, long.URL, ours.URL) }
	k.lookForBridges()
	k.lookForBridges() // twice at once: one search
	got := lookDone(t, k)
	if len(got) != 3 || got[0].Address != strings.TrimPrefix(ours.URL, "http://") || got[0].Host != "study pc" || !got[0].Open || got[1].Open || got[2].Open {
		t.Fatalf("found %+v", got)
	}
	for _, b := range got {
		if len([]rune(b.Host)) > 61 {
			t.Errorf("a name of %d letters", len([]rune(b.Host)))
		}
	}
	// the next search begins with nothing
	k.looker.at = func() []string { return nil }
	k.lookForBridges()
	if got := lookDone(t, k); len(got) != 0 {
		t.Fatalf("nobody there, found %+v", got)
	}
}

// Many computers, and one that never answers: a list of a sensible length,
// after a sensible time.
func TestLookForBridgesManyAndSilent(t *testing.T) {
	k := newTestKernel(t)
	many := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprint(w, `{"name":"`+bridgeName+`"}`)
	}))
	defer many.Close()
	hang := make(chan struct{})
	silent := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		select {
		case <-hang:
		case <-r.Context().Done():
		}
	}))
	defer silent.Close()
	defer close(hang)
	k.looker.at = func() []string {
		out := []string{silent.URL}
		for i := 0; i < 300; i++ {
			out = append(out, fmt.Sprintf("%s/%d", many.URL, i))
		}
		return out
	}
	t0 := time.Now()
	k.lookForBridges()
	if got := lookDone(t, k); len(got) != lookKeep {
		t.Errorf("%d computers in the list", len(got))
	}
	if d := time.Since(t0); d < lookPatient || d > 3*lookPatient {
		t.Errorf("took %v", d)
	}
}

func TestBridgePlaces(t *testing.T) {
	k := newTestKernel(t)
	k.Settings.Merge(map[string]any{"claude": map[string]any{"bridge": "http://100.64.1.2:9000"}})
	got := k.bridgePlaces()
	if len(got) == 0 || got[0] != "http://100.64.1.2:9000" {
		t.Fatalf("the last address isn't asked first: %v", got)
	}
	seen := map[string]bool{}
	for _, b := range got {
		if seen[b] {
			t.Errorf("%s twice", b)
		}
		seen[b] = true
	}
}
