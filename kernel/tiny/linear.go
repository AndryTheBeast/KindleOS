package tiny

import (
	"encoding/binary"
	"errors"
	"math"
	"math/rand"
)

// Linear is a small model of the simplest kind: every feature of a text
// (a word, two words in a row, a piece of a word) is hashed to one of 2^Bits
// places, each label has one weight for each place, and the label with the
// largest sum wins. Eight bits a weight: a few hundred KB say what a request
// is about. Trained here, on the computer (Train), run on the Kindle.
type Linear struct {
	Labels []string
	Bits   uint
	W      []int8    // len(Labels) << Bits
	Scale  []float32 // one for each label: what a weight of 1 is worth
	Bias   []float32
}

func (m *Linear) place(h uint32) (int, float32) {
	sign := float32(1)
	if h>>31 != 0 { // (half of the features count the other way: two that meet in one place don't always add up)
		sign = -1
	}
	return int(h & (1<<m.Bits - 1)), sign
}

// Scores gives each label's sum for these features.
func (m *Linear) Scores(feats []uint32, out []float32) []float32 {
	n := len(m.Labels)
	if cap(out) < n {
		out = make([]float32, n)
	}
	out = out[:n]
	size := 1 << m.Bits
	norm := float32(1 / math.Sqrt(float64(max(1, len(feats)))))
	for l := 0; l < n; l++ {
		w := m.W[l*size : (l+1)*size]
		var s int32
		for _, h := range feats {
			if h>>31 != 0 {
				s -= int32(w[h&uint32(size-1)])
			} else {
				s += int32(w[h&uint32(size-1)])
			}
		}
		out[l] = float32(s)*m.Scale[l]*norm + m.Bias[l]
	}
	return out
}

// Best gives the winning label, how sure the model is of it (0 to 1), and the
// one that came second.
func (m *Linear) Best(feats []uint32) (best int, sure float32, second int) {
	s := m.Scores(feats, nil)
	p := softmax(s)
	best, second = 0, -1
	for i := range p {
		if p[i] > p[best] {
			best = i
		}
	}
	for i := range p {
		if i != best && (second < 0 || p[i] > p[second]) {
			second = i
		}
	}
	return best, p[best], second
}

func softmax(s []float32) []float32 {
	p := make([]float32, len(s))
	top := s[0]
	for _, v := range s {
		if v > top {
			top = v
		}
	}
	var sum float64
	for i, v := range s {
		e := math.Exp(float64(v - top))
		p[i] = float32(e)
		sum += e
	}
	for i := range p {
		p[i] = float32(float64(p[i]) / sum)
	}
	return p
}

// Sample is one example to learn from: its features and its label.
type Sample struct {
	Feats []uint32
	Label int
}

// Train makes a Linear from examples: plain stochastic gradient descent on
// the softmax, the weights averaged over the last passes, then cut to eight
// bits. The same seed gives the same model, bit for bit.
func Train(samples []Sample, labels []string, bits uint, passes int, seed int64) *Linear {
	n, size := len(labels), 1<<bits
	w := make([]float32, n*size)
	avg := make([]float32, n*size)
	bias := make([]float32, n)
	rng := rand.New(rand.NewSource(seed))
	order := rng.Perm(len(samples))
	s := make([]float32, n)
	steps, kept := 0, 0
	total := passes * len(samples)
	for pass := 0; pass < passes; pass++ {
		rng.Shuffle(len(order), func(i, j int) { order[i], order[j] = order[j], order[i] })
		for _, at := range order {
			ex := samples[at]
			rate := float32(0.5) * (1 - 0.9*float32(steps)/float32(total))
			steps++
			norm := float32(1 / math.Sqrt(float64(max(1, len(ex.Feats)))))
			for l := 0; l < n; l++ {
				row := w[l*size : (l+1)*size]
				var sum float32
				for _, h := range ex.Feats {
					if h>>31 != 0 {
						sum -= row[h&uint32(size-1)]
					} else {
						sum += row[h&uint32(size-1)]
					}
				}
				s[l] = sum*norm + bias[l]
			}
			p := softmax(s)
			for l := 0; l < n; l++ {
				g := p[l]
				if l == ex.Label {
					g -= 1
				}
				if g > -1e-4 && g < 1e-4 {
					continue
				}
				row := w[l*size : (l+1)*size]
				step := rate * g * norm
				for _, h := range ex.Feats {
					if h>>31 != 0 {
						row[h&uint32(size-1)] += step
					} else {
						row[h&uint32(size-1)] -= step
					}
				}
				bias[l] -= rate * g * 0.1
			}
		}
		if pass >= passes/2 { // the average of the later passes is steadier than the last one
			for i, v := range w {
				avg[i] += v
			}
			kept++
		}
	}
	m := &Linear{Labels: labels, Bits: bits, W: make([]int8, n*size), Scale: make([]float32, n), Bias: bias}
	for l := 0; l < n; l++ {
		row := avg[l*size : (l+1)*size]
		var top float32
		for i := range row {
			row[i] /= float32(kept)
			if a := float32(math.Abs(float64(row[i]))); a > top {
				top = a
			}
		}
		if top == 0 {
			top = 1
		}
		m.Scale[l] = top / 127
		for i, v := range row {
			m.W[l*size+i] = int8(math.Round(float64(v / m.Scale[l])))
		}
	}
	return m
}

var errTwoRuns = errors.New("tiny: the two models are not of one training run")

// A model's file: "KTL1", the fingerprint of what it was trained on (8
// bytes), the bits, the labels, then each label's scale and bias and its
// weights. Little-endian; the file lies gzipped in models/.
const linearMagic = "KTL1"

// Bytes writes a model down.
func (m *Linear) Bytes(print uint64) []byte {
	b := []byte(linearMagic)
	b = binary.LittleEndian.AppendUint64(b, print)
	b = append(b, byte(m.Bits), byte(len(m.Labels)))
	for _, l := range m.Labels {
		b = append(b, byte(len(l)))
		b = append(b, l...)
	}
	for i := range m.Labels {
		b = binary.LittleEndian.AppendUint32(b, math.Float32bits(m.Scale[i]))
		b = binary.LittleEndian.AppendUint32(b, math.Float32bits(m.Bias[i]))
	}
	for _, w := range m.W {
		b = append(b, byte(w))
	}
	return b
}

// ReadLinear reads a model and the fingerprint of its training.
func ReadLinear(b []byte) (*Linear, uint64, error) {
	bad := errors.New("tiny: not a model file")
	if len(b) < 14 || string(b[:4]) != linearMagic {
		return nil, 0, bad
	}
	print := binary.LittleEndian.Uint64(b[4:])
	m := &Linear{Bits: uint(b[12])}
	n := int(b[13])
	b = b[14:]
	if m.Bits < 4 || m.Bits > 22 || n == 0 {
		return nil, 0, bad
	}
	for i := 0; i < n; i++ {
		if len(b) < 1 || len(b) < 1+int(b[0]) {
			return nil, 0, bad
		}
		m.Labels = append(m.Labels, string(b[1:1+int(b[0])]))
		b = b[1+int(b[0]):]
	}
	if len(b) != n*8+n<<m.Bits {
		return nil, 0, bad
	}
	for i := 0; i < n; i++ {
		m.Scale = append(m.Scale, math.Float32frombits(binary.LittleEndian.Uint32(b[i*8:])))
		m.Bias = append(m.Bias, math.Float32frombits(binary.LittleEndian.Uint32(b[i*8+4:])))
	}
	b = b[n*8:]
	m.W = make([]int8, len(b))
	for i, v := range b {
		m.W[i] = int8(v)
	}
	return m, print, nil
}
