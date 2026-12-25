package main

import (
	"bytes"
	"testing"
)

// BenchmarkLockRender: one lock screen at the Kindle's size (it took 15 s on
// the Kindle's CPU, 2026-12-18). go test -bench LockRender -cpuprofile cpu.out
func BenchmarkLockRender(b *testing.B) {
	k := newTestKernel(b)
	for i := 0; i < b.N; i++ {
		k.Lock.Render(1072, 1448)
	}
}

func BenchmarkLockPNG(b *testing.B) {
	k := newTestKernel(b)
	img := k.Lock.Render(1072, 1448)
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		var buf bytes.Buffer
		_ = shownPNG.Encode(&buf, img)
	}
}
