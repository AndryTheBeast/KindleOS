package main

import (
	"encoding/json"
	"os"
	"testing"
	"time"
)

// powerAt points the kernel's battery saver at a fake clock.
func powerAt(t *testing.T) (*Kernel, *SimDevice, *time.Time) {
	t.Helper()
	k := newTestKernel(t)
	now := time.Date(2026, 12, 15, 9, 0, 0, 0, time.UTC)
	k.Power.now = func() time.Time { return now }
	k.Power.lastActive = now
	k.Power.lastSample = time.Time{}
	return k, k.Dev.(*SimDevice), &now
}

func TestSaverTurnsWifiOffWhenIdle(t *testing.T) {
	k, dev, now := powerAt(t)
	_ = k.Settings.Merge(map[string]any{"batterySaver": map[string]any{"enabled": true, "idleMinutes": 10.0}})

	*now = now.Add(9 * time.Minute)
	k.Power.Tick()
	if !dev.Status().WifiOn {
		t.Fatal("Wi-Fi went off before the idle time")
	}
	*now = now.Add(time.Minute)
	k.Power.Tick()
	if dev.Status().WifiOn {
		t.Fatal("Wi-Fi still on after 10 idle minutes")
	}
	if r := k.Power.Report(); r["offBySaver"] != true || r["offAt"] == nil {
		t.Fatalf("report doesn't say the saver turned Wi-Fi off: %v", r)
	}

	// Using the Kindle again turns it back on (restoreWifi defaults to true).
	k.Power.Touch()
	if !dev.Status().WifiOn {
		t.Fatal("Wi-Fi not restored on use")
	}
}

func TestSaverOffByDefaultAndNeverWhileCharging(t *testing.T) {
	k, dev, now := powerAt(t)
	*now = now.Add(time.Hour)
	k.Power.Tick()
	if !dev.Status().WifiOn {
		t.Fatal("saver acted while disabled")
	}

	_ = k.Settings.Merge(map[string]any{"batterySaver": map[string]any{"enabled": true, "idleMinutes": 5.0}})
	dev.mu.Lock()
	dev.st.Charging = true
	dev.mu.Unlock()
	k.Power.Tick()
	if !dev.Status().WifiOn {
		t.Fatal("saver turned Wi-Fi off while charging")
	}
	// on the cable with a full battery it says it isn't charging
	dev.SetCharging(true, true)
	k.Power.Tick()
	if r := k.Power.Report(); !dev.Status().WifiOn || r["charging"] != false || r["plugged"] != true || r["hoursLeft"] != nil {
		t.Fatalf("saver turned Wi-Fi off on the charger, the battery full: %v", r)
	}
	dev.SetCharging(false, false)
	k.Power.Tick()
	if dev.Status().WifiOn {
		t.Fatal("unplugged and idle: the saver didn't act")
	}
}

func TestSaverRespectsManualWifi(t *testing.T) {
	k, dev, now := powerAt(t)
	_ = k.Settings.Merge(map[string]any{"batterySaver": map[string]any{"enabled": true, "idleMinutes": 5.0, "restoreWifi": true}})
	*now = now.Add(6 * time.Minute)
	k.Power.Tick()
	if dev.Status().WifiOn {
		t.Fatal("expected the saver to turn Wi-Fi off")
	}
	// The user turns Wi-Fi off themselves (already off): no auto-restore after that.
	_ = dev.SetWifi(false)
	k.Power.ManualWifi()
	k.Power.Touch()
	if dev.Status().WifiOn {
		t.Fatal("Wi-Fi restored although the user chose it")
	}

	// restoreWifi off: the saver's off stays off.
	_ = dev.SetWifi(true)
	_ = k.Settings.Merge(map[string]any{"batterySaver": map[string]any{"restoreWifi": false}})
	*now = now.Add(6 * time.Minute)
	k.Power.Tick()
	k.Power.Touch()
	if dev.Status().WifiOn {
		t.Fatal("Wi-Fi restored with restoreWifi off")
	}
}

func TestBatteryLogSamplesAndTrims(t *testing.T) {
	k, _, now := powerAt(t)
	k.Power.samples = []BatterySample{{T: now.Add(-50 * time.Hour).Unix(), Pct: 99}}
	k.Power.Tick()
	k.Power.Tick() // same minute: no second sample
	if n := len(k.Power.samples); n != 1 {
		t.Fatalf("want 1 sample after trimming and one tick, got %d", n)
	}
	*now = now.Add(sampleEvery)
	k.Power.Tick()
	if n := len(k.Power.samples); n != 2 {
		t.Fatalf("want 2 samples, got %d", n)
	}
	b, err := os.ReadFile(k.Power.path)
	if err != nil {
		t.Fatal(err)
	}
	var saved []BatterySample
	if json.Unmarshal(b, &saved) != nil || len(saved) != 2 {
		t.Fatalf("battery log on disk: %s", b)
	}
}

func TestDrain(t *testing.T) {
	h := int64(3600)
	s := []BatterySample{
		{T: 0, Pct: 80},
		{T: 600, Pct: 79},
		{T: 1200, Pct: 78},
		{T: 1800, Pct: 85, Chg: true}, // charging: skipped
		{T: 2400, Pct: 90, Chg: true},
		{T: 3000, Pct: 90},
		{T: 3000 + 5*h, Pct: 70}, // a gap (Kindle off): skipped
		{T: 3600 + 5*h, Pct: 69},
	}
	used, rate := drain(s)
	if used != 3 {
		t.Fatalf("used = %d, want 3", used)
	}
	if rate < 5.9 || rate > 6.1 { // 3% over 30 minutes
		t.Fatalf("rate = %.2f %%/h, want 6", rate)
	}
}

func TestSimHistory(t *testing.T) {
	now := time.Date(2026, 12, 15, 9, 0, 0, 0, time.UTC)
	s := simHistory(now, 87)
	if len(s) != 144 {
		t.Fatalf("want 144 samples, got %d", len(s))
	}
	last := s[len(s)-1]
	if last.T != now.Unix() || last.Pct != 87 {
		t.Fatalf("history should end now at 87%%, ends %v", last)
	}
	for i := 1; i < len(s); i++ {
		if s[i].T <= s[i-1].T {
			t.Fatal("history not oldest first")
		}
		if s[i].Pct < 1 || s[i].Pct > 100 {
			t.Fatalf("level out of range: %d", s[i].Pct)
		}
	}
}
