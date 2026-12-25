package main

import (
	"strings"
	"testing"
	"time"
)

func TestStandbyAndAwake(t *testing.T) {
	k := newTestKernel(t)
	h := k.Routes()
	get := func() map[string]any {
		_, out := kidsCall(t, h, k.Token, "GET", "/api/standby", "")
		return out
	}
	awake := func() string {
		var s []string
		for _, v := range get()["awake"].([]any) {
			s = append(s, v.(string))
		}
		return strings.Join(s, ",")
	}
	// off by default: charging changes nothing
	if c, _ := kidsCall(t, h, k.Token, "POST", "/api/sim/charging", `{"on":true}`); c != 200 {
		t.Fatalf("plug in: %d", c)
	}
	if out := get(); out["charging"] != true || out["on"] != false || awake() != "" {
		t.Fatalf("standby off: %v", out)
	}
	_ = k.Settings.Merge(map[string]any{"standby": map[string]any{"on": true}})
	if out := get(); out["on"] != true || awake() != "standby" || !k.awake.on {
		t.Fatalf("standby on, charging: %v", out)
	}
	// full: nothing charges any more, the cable is still in
	kidsCall(t, h, k.Token, "POST", "/api/sim/charging", `{"on":true,"full":true}`)
	if out := get(); out["charging"] != false || out["plugged"] != true || out["on"] != true || awake() != "standby" {
		t.Fatalf("standby on, the battery full: %v", out)
	}
	// an alarm holds it too; the charger out lets go of standby only
	k.Awake("alarm", true)
	kidsCall(t, h, k.Token, "POST", "/api/sim/charging", `{"on":false}`)
	if a := awake(); a != "alarm" || !k.awake.on {
		t.Fatalf("after unplugging: %q", a)
	}
	k.Awake("alarm", false)
	if a := awake(); a != "" || k.awake.on {
		t.Fatalf("nobody: %q %v", a, k.awake.on)
	}
}

// A running self-test holds the Kindle awake; a stopped or silent one lets go.
func TestSelftestHoldsAwake(t *testing.T) {
	k := newTestKernel(t)
	h := k.Routes()
	held := func() bool {
		for _, w := range k.awakeBy() {
			if w == "selftest" {
				return true
			}
		}
		return false
	}
	if k.selftestAwake() || held() {
		t.Fatal("awake with no run")
	}
	if c, out := kidsCall(t, h, k.Token, "POST", "/api/selftest/start", `{}`); c != 200 {
		t.Fatalf("start: %d %v", c, out)
	}
	defer k.stopSandbox()
	if !held() || !k.awake.on {
		t.Fatal("a run started and the Kindle may sleep")
	}
	// nothing asked of the sandbox for longer than selftestBusy: the run died
	k.sandbox().last.Store(time.Now().Add(-selftestBusy - time.Minute).Unix())
	if k.selftestAwake() || held() {
		t.Fatal("a dead run still holds the Kindle awake")
	}
	k.sandbox().last.Store(time.Now().Unix())
	if !k.selftestAwake() {
		t.Fatal("a run that goes on doesn't hold it again")
	}
	if c, _ := kidsCall(t, h, k.Token, "POST", "/api/selftest/stop", `{}`); c != 200 {
		t.Fatalf("stop: %d", c)
	}
	if held() || k.awake.on {
		t.Fatal("stopped, and still awake")
	}
}
