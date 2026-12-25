package main

import (
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"
)

func ratesRig(t *testing.T) (*Kernel, http.Handler, *fixtures) {
	t.Helper()
	k := newTestKernel(t)
	k.Drop.client = &http.Client{Transport: safeTransport(true), Timeout: 5 * time.Second}
	f := &fixtures{k: k}
	mux := http.NewServeMux()
	mux.HandleFunc("/rates/v6/latest/EUR", f.ratesOpen)
	mux.HandleFunc("/ratesecb/stats/eurofxref/eurofxref-daily.xml", f.ratesECB)
	srv := httptest.NewServer(mux)
	t.Cleanup(srv.Close)
	k.ext = map[string]string{"rates": srv.URL + "/rates", "ratesecb": srv.URL + "/ratesecb"}
	return k, k.Routes(), f
}

func TestRates(t *testing.T) {
	k, h, f := ratesRig(t)
	usd := func(out map[string]any) any { m, _ := out["rates"].(map[string]any); return m["USD"] }
	// nothing kept, no connection
	f.ratesNet.Store("down")
	if c, out := call(t, h, "GET", "/api/rates", nil); c != 502 || !strings.Contains(out["error"].(string), "503") {
		t.Fatalf("down: %d %v", c, out)
	}
	// a hotel's page is no list
	f.ratesNet.Store("rubbish")
	if c, out := call(t, h, "GET", "/api/rates", nil); c != 502 || out["error"] != "The answer wasn’t a list of exchange rates. Try again later." {
		t.Fatalf("rubbish: %d %v", c, out)
	}
	if _, err := os.Stat(k.ratesFile()); err == nil {
		t.Fatal("rubbish was kept")
	}
	// the second list
	f.ratesNet.Store("ecb")
	c, out := call(t, h, "GET", "/api/rates", nil)
	if c != 200 || out["source"] != "European Central Bank" || usd(out) != 2.5 || out["date"] != time.Now().UTC().Format("2006-01-02") {
		t.Fatalf("ecb: %d %v", c, out)
	}
	// the kept copy answers without asking again
	f.ratesNet.Store("")
	f.log = nil
	if _, out = call(t, h, "GET", "/api/rates", nil); usd(out) != 2.5 || out["old"] != nil || len(f.Log()) != 0 {
		t.Fatalf("kept: %v, asked %v", out, f.Log())
	}
	// a day later it is old; fresh=1 brings the first list
	age := func(d time.Duration) {
		r := k.ratesKept()
		r.At -= d.Milliseconds()
		b := mustJSON(r)
		if err := os.WriteFile(k.ratesFile(), []byte(b), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	age(24 * time.Hour)
	if _, out = call(t, h, "GET", "/api/rates", nil); out["old"] != true {
		t.Fatalf("a day later: %v", out)
	}
	if _, out = call(t, h, "GET", "/api/rates?fresh=1", nil); usd(out) != 1.25 || out["source"] != "exchangerate-api.com" || out["old"] != nil {
		t.Fatalf("fresh: %v", out)
	}
	// no connection: an error, and the copy stays
	age(24 * time.Hour)
	f.ratesNet.Store("down")
	if c, _ := call(t, h, "GET", "/api/rates?fresh=1", nil); c != 502 {
		t.Fatalf("fresh offline: %d", c)
	}
	if c, out := call(t, h, "GET", "/api/rates", nil); c != 200 || usd(out) != 1.25 {
		t.Fatalf("copy offline: %d %v", c, out)
	}
	// a clock set back a year: old, not from the future for ever
	age(-365 * 24 * time.Hour)
	if r := k.ratesKept(); r == nil || !r.Old {
		t.Fatalf("clock back: %v", r)
	}
	// a broken copy is no copy
	for _, bad := range []string{"", "{", `{"base":"EUR","rates":{"EUR":1,"USD":-3}}`, `{"base":"EUR","rates":null}`} {
		_ = os.WriteFile(k.ratesFile(), []byte(bad), 0o644)
		if r := k.ratesKept(); r != nil {
			t.Fatalf("%q was taken for a copy", bad)
		}
	}
	if c, _ := call(t, h, "POST", "/api/rates", nil); c != 405 {
		t.Fatalf("POST: %d", c)
	}
}

// Back online: an old copy is replaced by itself, a fresh one is left alone,
// and nobody who never used Currency asks for rates.
func TestRatesBackOnline(t *testing.T) {
	k, h, f := ratesRig(t)
	asked := func() int { return len(f.Log()) }
	usd := func() float64 {
		if r := k.ratesKept(); r != nil {
			return r.Rates["USD"]
		}
		return 0
	}
	f.ratesNet.Store("")
	k.ratesSeen(true)
	time.Sleep(100 * time.Millisecond)
	if asked() != 0 {
		t.Fatal("asked with no copy kept")
	}
	f.ratesNet.Store("ecb") // 2.5
	call(t, h, "GET", "/api/rates", nil)
	n := asked()
	k.ratesSeen(false)
	k.ratesSeen(true)
	time.Sleep(100 * time.Millisecond)
	if asked() != n {
		t.Fatal("a fresh copy was asked for again")
	}
	r := k.ratesKept()
	r.At -= (30 * time.Hour).Milliseconds()
	_ = os.WriteFile(k.ratesFile(), []byte(mustJSON(r)), 0o644)
	f.ratesNet.Store("")
	k.ratesSeen(true) // still online, and the last look was a moment ago
	k.ratesSeen(false)
	time.Sleep(100 * time.Millisecond)
	if usd() != 2.5 {
		t.Fatal("asked while offline")
	}
	k.ratesSeen(true)
	for i := 0; i < 50 && usd() != 1.25; i++ {
		time.Sleep(20 * time.Millisecond)
	}
	if usd() != 1.25 || k.ratesKept().Old {
		t.Fatalf("back online: USD %v", usd())
	}
}
