package main

// A bell, made here and not fetched: two soft strokes, a fifth apart, each ringing out. For whoever
// listens through headphones or a speaker (bluetooth.go). It is written once, into cache/.

import (
	"bytes"
	"encoding/binary"
	"math"
	"os"
	"path/filepath"
)

const bellRate = 44100

// bellWave is the sound itself: 16 bits, two channels.
func bellWave() []byte {
	n := bellRate * 17 / 10
	pcm := make([]float64, n)
	stroke := func(at, hz float64) {
		// (a bell's partials: the higher ones quieter, and gone sooner)
		for _, p := range [][3]float64{{1, 0.55, 1.6}, {2.0, 0.25, 2.6}, {2.76, 0.12, 4.2}, {5.4, 0.05, 7.5}} {
			for i := int(at * bellRate); i < n; i++ {
				t := float64(i)/bellRate - at
				pcm[i] += p[1] * math.Exp(-p[2]*t*2) * math.Min(1, t/0.004) * math.Sin(2*math.Pi*hz*p[0]*t)
			}
		}
	}
	stroke(0.05, 587.33)
	stroke(0.45, 880)
	most := 0.0
	for _, v := range pcm {
		most = math.Max(most, math.Abs(v))
	}
	var b bytes.Buffer
	le := func(v any) { _ = binary.Write(&b, binary.LittleEndian, v) }
	size := uint32(n * 4)
	b.WriteString("RIFF")
	le(36 + size)
	b.WriteString("WAVEfmt ")
	le(uint32(16))
	le([]uint16{1, 2})
	le([]uint32{bellRate, bellRate * 4})
	le([]uint16{4, 16})
	b.WriteString("data")
	le(size)
	for i, v := range pcm {
		fade := math.Min(1, float64(n-i)/(bellRate/20)) // (no click at its end)
		s := int16(v / most * 0.6 * fade * 32767)
		le([]int16{s, s})
	}
	return b.Bytes()
}

func (k *Kernel) bell() (string, error) {
	p := filepath.Join(k.Root, "cache", "bell.wav")
	if st, err := os.Stat(p); err == nil && st.Size() > 1000 {
		return p, nil
	}
	if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
		return "", err
	}
	return p, writeFileAtomic(p, bellWave(), 0o644)
}
