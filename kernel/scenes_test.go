package main

import (
	"fmt"
	"image/png"
	"os"
	"path/filepath"
	"testing"
	"time"
)

// Every scene, many numbers: it draws, within the drawer's limits, isn't one
// flat gray, and the same number gives the same picture. KOS_SCENES=DIR keeps
// a few to look at.
func TestScenes(t *testing.T) {
	now := time.Date(2026, 12, 26, 5, 0, 0, 0, time.UTC)
	out := os.Getenv("KOS_SCENES")
	for _, sc := range scenes {
		for seed := int64(0); seed < 12; seed++ {
			svg := sceneSVG(sc.ID, seed, now)
			if len(svg) > svgMaxBytes || svg != sceneSVG(sc.ID, seed, now) {
				t.Fatalf("%s %d: %d bytes, or not the same twice", sc.ID, seed, len(svg))
			}
			W, H := 268, 362
			if out != "" && seed < 3 {
				W, H = 536, 724
			}
			at := time.Now()
			g, err := svgRaster([]byte(svg), W, H)
			if err != nil {
				t.Fatalf("%s %d: %v", sc.ID, seed, err)
			}
			lo, hi := uint8(255), uint8(0)
			for _, p := range g.Pix {
				lo, hi = min(lo, p), max(hi, p)
			}
			if hi-lo < 100 {
				t.Errorf("%s %d: grays %d to %d", sc.ID, seed, lo, hi)
			}
			if out != "" && seed < 3 {
				bgDither(g, 16)
				f, _ := os.Create(filepath.Join(out, fmt.Sprintf("%s-%d.png", sc.ID, seed)))
				_ = png.Encode(f, g)
				_ = f.Close()
				t.Log(sc.ID, seed, len(svg)/1024, "KB", time.Since(at).Round(time.Millisecond))
			}
		}
	}
	if sceneSVG("nothing", 1, now) != "" {
		t.Error("a scene there isn't")
	}
	for at, want := range map[string]float64{"2026-12-24": 0.5, "2026-01-18": 0, "2026-01-03": 0.5, "2025-12-20": 0} {
		d, _ := time.Parse("2006-01-02", at)
		if p := moonPhase(d.Add(12 * time.Hour)); min(abs1(p-want), abs1(p-want-1), abs1(p-want+1)) > 0.05 {
			t.Errorf("%s: %.2f", at, p)
		}
	}
}

func abs1(v float64) float64 { return max(v, -v) }
