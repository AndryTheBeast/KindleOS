package main

import (
	"image"
	"image/png"
	"os"
	"path/filepath"
	"testing"
)

// Pictures for the eye, not a check: the lock screen with the figure beside
// its clock at seven hours, and the ten heads that look over an edge.
func TestPetLifePictures(t *testing.T) {
	dir := os.Getenv("PET_PICS")
	if dir == "" {
		t.Skip("PET_PICS=<folder> writes them")
	}
	put := func(name string, g image.Image) {
		f, err := os.Create(filepath.Join(dir, name))
		if err != nil {
			t.Fatal(err)
		}
		_ = png.Encode(f, g)
		_ = f.Close()
	}
	for _, kd := range petKinds {
		raw := petHead(144, petLook{Kind: kd.ID, Age: "grown"}, "")
		var h int
		for i := 0; i < len(raw)-8; i++ {
			if raw[i:i+8] == `height="` {
				for _, c := range raw[i+8:] {
					if c < '0' || c > '9' {
						break
					}
					h = h*10 + int(c-'0')
				}
				break
			}
		}
		g, err := svgRasterTones([]byte(raw), 144, h)
		if err != nil {
			t.Fatal(kd.ID, err)
		}
		put("head-"+kd.ID+".png", g)
	}
	k, _ := newPC(t)
	hatched(t, k, "cat", "Mia")
	for _, st := range []string{"tab", "big", "ink", "minimal", "classic"} {
		for _, h24 := range []bool{true, false} {
			_ = k.Settings.Set("clock24h", h24)
			_ = k.Settings.Merge(map[string]any{"lockscreen": map[string]any{"style": st, "enabled": true}})
			if g := k.Lock.Render(1072, 1448); g != nil {
				n := st + "-24.png"
				if !h24 {
					n = st + "-12.png"
				}
				put("lock-"+n, g)
			}
		}
	}
	// and at seven hours of its day, the clock's own time standing still
	_ = k.Settings.Merge(map[string]any{"clock24h": true, "lockscreen": map[string]any{"style": "tab"}})
	for _, at := range []string{"06:30", "08:15", "10:00", "12:20", "14:10", "19:05", "21:10", "23:30"} {
		_, _ = k.Pet.clock(0, at, false)
		put("hour-"+at[:2]+".png", k.Lock.Render(1072, 1448))
	}
}
