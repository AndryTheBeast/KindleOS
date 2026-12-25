package main

import (
	"strings"
	"testing"
)

func TestWifiShare(t *testing.T) {
	if got := wifiQRText(`My;Net,"x":\`, "WPA", `p;a:ss,w"d\`, true); got != `WIFI:T:WPA;S:My\;Net\,\"x\"\:\\;P:p\;a\:ss\,w\"d\\;H:true;;` {
		t.Fatalf("escaped: %q", got)
	}
	if got := wifiQRText("Cafe", "nopass", "ignored", false); got != "WIFI:T:nopass;S:Cafe;;" {
		t.Fatalf("open network: %s", got)
	}
	k := newTestKernel(t)
	h := k.Routes()
	call := func(m, p, b string) (int, map[string]any) { return kidsCall(t, h, k.Token, m, p, b) }

	if c, out := call("GET", "/api/wifi/share", ""); c != 200 || out["saved"] != false || out["security"] != "WPA" {
		t.Fatalf("nothing yet: %d %v", c, out)
	}
	if c, _ := call("POST", "/api/wifi/qr", "{}"); c != 409 {
		t.Fatalf("a QR code with nothing kept: %d", c)
	}
	for body, want := range map[string]string{
		`{"ssid":"","security":"WPA","password":"longenough"}`:           "1 to 32",
		`{"ssid":"Home","security":"WPA2","password":"longenough"}`:      "WPA, WEP or None",
		`{"ssid":"Home","security":"WPA","password":""}`:                 "Type the network’s password",
		`{"ssid":"Home","security":"WPA","password":"short"}`:            "8 to 63",
		`{"ssid":"` + strings.Repeat("n", 33) + `","security":"nopass"}`: "1 to 32",
	} {
		if c, out := call("POST", "/api/wifi/share", body); c != 400 || !strings.Contains(mustJSON(out), want) {
			t.Errorf("%s: %d %v", body, c, out)
		}
	}
	if c, out := call("POST", "/api/wifi/share", `{"ssid":" Home ","security":"WPA","password":"correct horse"}`); c != 200 {
		t.Fatalf("save: %d %v", c, out)
	}
	c, out := call("GET", "/api/wifi/share", "")
	if c != 200 || out["saved"] != true || out["ssid"] != "Home" || strings.Contains(mustJSON(out), "correct horse") {
		t.Fatalf("kept: %d %v", c, out)
	}
	if _, set := call("GET", "/api/settings", ""); strings.Contains(mustJSON(set), "correct horse") {
		t.Fatal("the password is in the settings")
	}
	want := func(text string) string {
		q, err := EncodeQR(text)
		if err != nil {
			t.Fatal(err)
		}
		return strings.Join(qrRows(q), "")
	}
	rows := func() string {
		c, out := call("POST", "/api/wifi/qr", "{}")
		if c != 200 || out["ssid"] != "Home" || strings.Contains(mustJSON(out), "correct horse") {
			t.Fatalf("qr: %d %v", c, out)
		}
		var b strings.Builder
		for _, r := range out["rows"].([]any) {
			b.WriteString(r.(string))
		}
		return b.String()
	}
	if rows() != want("WIFI:T:WPA;S:Home;P:correct horse;;") {
		t.Fatal("the QR code isn't the network's")
	}
	// a blank password keeps the kept one (same network); hidden goes in
	if c, _ := call("POST", "/api/wifi/share", `{"ssid":"Home","security":"WPA","password":"","hidden":true}`); c != 200 {
		t.Fatal("keep the password")
	}
	if rows() != want("WIFI:T:WPA;S:Home;P:correct horse;H:true;;") {
		t.Fatal("hidden, with the kept password")
	}
	// another network needs its own password
	if c, _ := call("POST", "/api/wifi/share", `{"ssid":"Office","security":"WPA","password":""}`); c != 400 {
		t.Fatal("another network took the old password")
	}
	// the general QR route (Notes)
	if c, out := call("POST", "/api/qr", `{"text":"https://example.com"}`); c != 200 || out["size"].(float64) < 21 {
		t.Fatalf("/api/qr: %d %v", c, out)
	}
	if c, out := call("POST", "/api/qr", `{"text":"`+strings.Repeat("x", 300)+`"}`); c != 400 || !strings.Contains(mustJSON(out), "too long") {
		t.Fatalf("/api/qr too long: %d %v", c, out)
	}
	// Kids: nothing of it
	_ = k.Settings.Merge(map[string]any{"kids": map[string]any{"on": true}})
	for _, p := range []string{"/api/wifi/share", "/api/wifi/qr"} {
		if c, _ := call("POST", p, "{}"); c != 403 {
			t.Errorf("kids %s: %d", p, c)
		}
	}
	_ = k.Settings.Merge(map[string]any{"kids": map[string]any{"on": false}})
	// forget
	if c, _ := call("POST", "/api/wifi/share", `{"forget":true}`); c != 200 {
		t.Fatal("forget")
	}
	if _, out := call("GET", "/api/wifi/share", ""); out["saved"] != false || out["ssid"] != "" || k.Secrets.Get(wifiSecret) != nil {
		t.Fatalf("after forget: %v", out)
	}
}
