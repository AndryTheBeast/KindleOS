package main

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"testing"
)

// TestHello: a Kindle looking for its bridge gets HMAC-SHA256(token,
// "kosbridge hello " + nonce), a new one for each nonce, and never the token;
// a missing or short nonce is refused.
func TestHello(t *testing.T) {
	_, ts, _ := labServer(t)
	get := func(nonce string) (int, map[string]any) {
		resp, err := http.Get(ts.URL + "/hello?nonce=" + nonce)
		if err != nil {
			t.Fatal(err)
		}
		defer resp.Body.Close()
		var out map[string]any
		_ = json.NewDecoder(resp.Body).Decode(&out)
		return resp.StatusCode, out
	}
	want := func(nonce string) string {
		m := hmac.New(sha256.New, []byte("tok"))
		m.Write([]byte("kosbridge hello " + nonce))
		return hex.EncodeToString(m.Sum(nil))
	}
	n1, n2 := "0123456789abcdef0123", "fedcba9876543210fedc"
	st, a := get(n1)
	if st != 200 || a["proof"] != want(n1) {
		t.Fatalf("nonce 1: %d %v", st, a)
	}
	_, b := get(n2)
	if b["proof"] != want(n2) || b["proof"] == a["proof"] {
		t.Fatalf("nonce 2: %v", b)
	}
	for _, v := range a {
		if s, ok := v.(string); ok && s == "tok" {
			t.Fatal("the token itself was sent")
		}
	}
	if st, _ := get("short"); st != 400 {
		t.Fatalf("a short nonce: %d", st)
	}
	if st, _ := get(""); st != 400 {
		t.Fatalf("no nonce: %d", st)
	}
}
