package main

import (
	"strings"
	"testing"
)

func TestWalletQR(t *testing.T) {
	k := newTestKernel(t)
	h := k.Routes()
	c, out := kidsCall(t, h, k.Token, "POST", "/api/wallet/qr", `{"text":"TICKET-12345"}`)
	if c != 200 {
		t.Fatalf("qr: %d %v", c, out)
	}
	size := int(out["size"].(float64))
	rows := out["rows"].([]any)
	if size != 21 || len(rows) != size || len(rows[0].(string)) != size {
		t.Fatalf("size %d, %d rows", size, len(rows))
	}
	// the finder pattern's top row: seven dark modules
	if !strings.HasPrefix(rows[0].(string), "1111111") {
		t.Fatalf("no finder: %s", rows[0])
	}
	if c, _ := kidsCall(t, h, k.Token, "POST", "/api/wallet/qr", `{"text":""}`); c != 400 {
		t.Fatalf("empty: %d", c)
	}
	if c, _ := kidsCall(t, h, k.Token, "POST", "/api/wallet/qr", `{"text":"`+strings.Repeat("x", 300)+`"}`); c != 400 {
		t.Fatalf("too long: %d", c)
	}
}
