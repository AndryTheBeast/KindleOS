package tiny

import (
	"bufio"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"hash/fnv"
	"io"
	"math"
	"math/rand"
	"os"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"
	"unicode/utf8"
	"unsafe"
)

// Speaking: a very small language model of the Llama kind (layers of
// attention with rotary positions and grouped keys, RMS norms, a SwiGLU
// middle, the list of words shared between in and out), in plain Go. Its
// weights are bytes, one scale for each row, and stay in the file: the
// Kindle's kernel pages in what a sentence touches and may drop it again.
// What was said so far is kept (keys and values), so that each new piece
// costs one pass.
//
// The file (.ktm) is made on the computer (PackLM): little-endian,
//
//	"KTM1" | u32 n | n bytes of JSON (LMConfig) | u32 n | the tokeniser |
//	the words' table, then for each layer: norm, q, k, v, o, norm, gate, up,
//	down; then the last norm. A table is its rows' scales (float32) and then
//	its weights (int8); a norm is float32.
const lmMagic = "KTM1"

// LMConfig is the shape of a speaking model.
type LMConfig struct {
	Name    string  `json:"name"`
	Layers  int     `json:"layers"`
	Dim     int     `json:"dim"`
	Heads   int     `json:"heads"`
	KVHeads int     `json:"kvHeads"`
	Hidden  int     `json:"hidden"`
	Vocab   int     `json:"vocab"`
	Ctx     int     `json:"ctx"` // pieces it may hold at once
	Eps     float32 `json:"eps"`
	Theta   float64 `json:"theta"`
	Start   int     `json:"start"` // <|im_start|>
	End     int     `json:"end"`   // <|im_end|>
	EOT     int     `json:"eot"`   // <|endoftext|>
}

func (c LMConfig) check() error {
	if c.Layers < 1 || c.Layers > 64 || c.Dim < 8 || c.Dim > 4096 || c.Heads < 1 || c.KVHeads < 1 || c.Dim%c.Heads != 0 || c.Heads%c.KVHeads != 0 ||
		(c.Dim/c.Heads)%2 != 0 || c.Hidden < 8 || c.Hidden > 16384 || c.Vocab < 4 || c.Vocab > 1<<20 || c.Ctx < 8 || c.Ctx > 8192 || c.Eps <= 0 || c.Theta <= 1 ||
		c.Start < 0 || c.Start >= c.Vocab || c.End < 0 || c.End >= c.Vocab || c.EOT < 0 || c.EOT >= c.Vocab {
		return errors.New("tiny: the speaking model's shape makes no sense")
	}
	return nil
}

// Size is how many bytes of weights a model of this shape has.
func (c LMConfig) Size() int64 {
	kv := c.KVHeads * (c.Dim / c.Heads)
	table := func(rows, cols int) int64 { return int64(rows)*4 + int64(rows)*int64(cols) }
	layer := int64(c.Dim)*4*2 + table(c.Dim, c.Dim)*2 + table(kv, c.Dim)*2 + table(c.Hidden, c.Dim)*2 + table(c.Dim, c.Hidden)
	return table(c.Vocab, c.Dim) + int64(c.Layers)*layer + int64(c.Dim)*4
}

// qmat is a table of weights: y[r] = scale[r] × Σ w[r][c] × x[c].
type qmat struct {
	rows, cols int
	scale      []float32
	w          []int8
}

type lmLayer struct {
	norm1, norm2               []float32
	q, k, v, o, gate, up, down qmat
}

// LM is an open speaking model, with what was said to it so far.
type LM struct {
	Cfg    LMConfig
	Tok    *BPE
	emb    qmat
	layers []lmLayer
	norm   []float32
	data   []byte
	unmap  func()
	cpus   int
	team   *team // shares the rows of a table between the processors (nil: one processor)
	// Timed switches a stopwatch on: Parts then says where the time went
	Timed bool
	Parts struct{ Tables, Looking, Between, Scores int64 } // nanoseconds

	// what was said so far
	pos    int
	toks   []int       // its pieces
	kc, vc [][]float32 // for each layer: the keys and the values of every piece
	last   []float32   // the last piece, after the layers

	// to work in
	x, h, att, g, u, d []float32
	qv, kv, vv         []float32
	xq                 []int16
	scores             [][]float32 // a row of scores for each processor
	cos, sin           [][]float32
	logits             []float32
}

// Progress counts what the engine got done (a piece read or written, a part
// of a model brought into memory): whoever watches it sees whether it moves.
var Progress atomic.Int64

// OpenLM opens a speaking model. Its weights are not read: they are mapped,
// and come into memory as they are used.
func OpenLM(path string) (*LM, error) {
	data, unmap, err := mapFile(path)
	if err != nil {
		return nil, err
	}
	// Gone through once, in order. The first piece uses every table: left to
	// itself it fetches them from the flash page by page as it stumbles over
	// them, which on the Kindle took a minute and a half when its memory was
	// full of other things (26 Dec 2026). In order the flash gives all of it
	// in seconds; from memory, where it mostly is, in a fraction of one.
	warmMap(data)
	m, err := NewLM(data)
	if err != nil {
		unmap()
		return nil, err
	}
	m.unmap = unmap
	return m, nil
}

// NewLM reads a speaking model from its bytes (which it keeps).
func NewLM(data []byte) (*LM, error) {
	bad := func(why string) (*LM, error) { return nil, errors.New("tiny: not a speaking model: " + why) }
	if len(data) < 12 || string(data[:4]) != lmMagic {
		return bad("it does not begin as one")
	}
	n := int(binary.LittleEndian.Uint32(data[4:]))
	if n < 2 || n > 1<<16 || len(data) < 8+n+4 {
		return bad("too short")
	}
	m := &LM{data: data, cpus: runtime.NumCPU()}
	if n, _ := strconv.Atoi(os.Getenv("KOS_AI_CPUS")); n > 0 && n < m.cpus { // (for measuring what a processor more gives)
		m.cpus = n
	}
	if err := json.Unmarshal(data[8:8+n], &m.Cfg); err != nil {
		return bad("its shape can't be read")
	}
	if err := m.Cfg.check(); err != nil {
		return nil, err
	}
	rest := data[8+n:]
	tn := int(binary.LittleEndian.Uint32(rest))
	if tn < 4 || len(rest) < 4+tn {
		return bad("too short")
	}
	tok, err := ReadBPE(rest[4 : 4+tn])
	if err != nil {
		return nil, err
	}
	if len(tok.Tokens) != m.Cfg.Vocab {
		return bad("its tokeniser has other pieces than its table")
	}
	m.Tok = tok
	rest = rest[4+tn:]
	if int64(len(rest)) != m.Cfg.Size() {
		return bad(fmt.Sprintf("its weights are %d bytes, and its shape needs %d", len(rest), m.Cfg.Size()))
	}
	floats := func(n int) []float32 {
		out := make([]float32, n)
		for i := range out {
			out[i] = math.Float32frombits(binary.LittleEndian.Uint32(rest[i*4:]))
		}
		rest = rest[n*4:]
		return out
	}
	table := func(rows, cols int) qmat {
		t := qmat{rows: rows, cols: cols, scale: floats(rows)}
		t.w = unsafe.Slice((*int8)(unsafe.Pointer(&rest[0])), rows*cols)
		rest = rest[rows*cols:]
		return t
	}
	c := m.Cfg
	kv := c.KVHeads * (c.Dim / c.Heads)
	m.emb = table(c.Vocab, c.Dim)
	m.layers = make([]lmLayer, c.Layers)
	for i := range m.layers {
		l := &m.layers[i]
		l.norm1 = floats(c.Dim)
		l.q, l.k, l.v, l.o = table(c.Dim, c.Dim), table(kv, c.Dim), table(kv, c.Dim), table(c.Dim, c.Dim)
		l.norm2 = floats(c.Dim)
		l.gate, l.up, l.down = table(c.Hidden, c.Dim), table(c.Hidden, c.Dim), table(c.Dim, c.Hidden)
	}
	m.norm = floats(c.Dim)
	m.kc, m.vc = make([][]float32, c.Layers), make([][]float32, c.Layers)
	m.x, m.h, m.att, m.d, m.last = make([]float32, c.Dim), make([]float32, c.Dim), make([]float32, c.Dim), make([]float32, c.Dim), make([]float32, c.Dim)
	m.g, m.u = make([]float32, c.Hidden), make([]float32, c.Hidden)
	m.qv, m.kv, m.vv = make([]float32, c.Dim), make([]float32, kv), make([]float32, kv)
	m.xq = make([]int16, max(c.Dim, c.Hidden))
	m.logits = make([]float32, c.Vocab)
	if m.cpus > 1 {
		m.team = newTeam(m.cpus - 1)
	}
	return m, nil
}

// Close lets the file go.
func (m *LM) Close() {
	if m.team != nil {
		m.team.close()
		m.team = nil
	}
	if m.unmap != nil {
		m.unmap()
		m.unmap = nil
	}
}

// Reset forgets what was said so far.
func (m *LM) Reset() {
	m.pos, m.toks = 0, m.toks[:0]
	for i := range m.kc {
		m.kc[i], m.vc[i] = m.kc[i][:0], m.vc[i][:0]
	}
}

// Pos is how many pieces it holds.
func (m *LM) Pos() int { return m.pos }

// Keep cuts what was said back to its first n pieces: a beginning that is
// always the same (who it is, how it speaks) is worked out once.
func (m *LM) Keep(n int) {
	if n < 0 || n >= m.pos {
		return
	}
	kv := m.Cfg.KVHeads * (m.Cfg.Dim / m.Cfg.Heads)
	m.pos, m.toks = n, m.toks[:n]
	for i := range m.kc {
		m.kc[i], m.vc[i] = m.kc[i][:n*kv], m.vc[i][:n*kv]
	}
}

// quant makes a row of fractions whole numbers of 14 bits, and says what one
// of them is worth: so that a table's row is summed in whole numbers.
func quant(x []float32, out []int16) float32 {
	var top, sum float32
	for _, v := range x {
		sum += v
		if v < 0 {
			v = -v
		}
		if v > top {
			top = v
		}
	}
	if top == 0 || sum != sum || top > 1e30 { // nothing, or what is no number (a broken model): nothing
		for i := range x {
			out[i] = 0
		}
		return 0
	}
	k := 8191 / top
	for i, v := range x {
		if v >= 0 {
			out[i] = int16(v*k + 0.5)
		} else {
			out[i] = int16(v*k - 0.5)
		}
	}
	return top / 8191
}

// dot sums a row of weights with whole numbers. Nearly all of an answer's
// time is spent here: on the Kindle's processor sixteen at a time, by hand
// (dot_arm.s), where that gives the very same sums; else four at a time.
func dot(w []int8, x []int16) int32 {
	n := len(x)
	w = w[:n]
	if fastDot && n >= 16 {
		k := n &^ 15
		s := dotNEON(&w[0], &x[0], k)
		for i := k; i < n; i++ {
			s += int32(w[i]) * int32(x[i])
		}
		return s
	}
	return dotPlain(w, x)
}

func dotPlain(w []int8, x []int16) int32 {
	n := len(x)
	w = w[:n]
	var s0, s1, s2, s3 int32
	i := 0
	for ; i+8 <= n; i += 8 {
		s0 += int32(w[i])*int32(x[i]) + int32(w[i+4])*int32(x[i+4])
		s1 += int32(w[i+1])*int32(x[i+1]) + int32(w[i+5])*int32(x[i+5])
		s2 += int32(w[i+2])*int32(x[i+2]) + int32(w[i+6])*int32(x[i+6])
		s3 += int32(w[i+3])*int32(x[i+3]) + int32(w[i+7])*int32(x[i+7])
	}
	for ; i < n; i++ {
		s0 += int32(w[i]) * int32(x[i])
	}
	return s0 + s1 + s2 + s3
}

// fastDot: the hand-written sum is used. Only the helper asks for it
// (TryFastDot, when it starts): there it is first tried against the plain
// one, on numbers of every kind and many lengths, and used only if every
// sum is the same to the last bit. The kernel itself never runs it.
var (
	fastDot  bool
	fastOnce sync.Once
)

// TryFastDot switches the hand-written sum on where the processor has it
// and it agrees with the plain one, and says whether it is in use.
func TryFastDot() bool {
	fastOnce.Do(func() { fastDot = dotAgrees() })
	return fastDot
}

// DotTrial tries the hand-written sum and times both, for a row of 576.
func DotTrial() string {
	neon := hasNEON()
	if !neon {
		return `{"neon":false,"agrees":false}`
	}
	agrees := dotAgrees()
	w, x := make([]int8, 576), make([]int16, 576)
	for i := range w {
		w[i], x[i] = int8(i*37), int16(i*911%8191)
	}
	time1 := func(f func() int32) (int64, int32) {
		var s int32
		start := time.Now()
		for i := 0; i < 20000; i++ {
			s += f()
		}
		return time.Since(start).Nanoseconds() / 20000, s
	}
	plainNs, a := time1(func() int32 { return dotPlain(w, x) })
	fastNs, b := time1(func() int32 { return dotNEON(&w[0], &x[0], 576) })
	// and over more than the processor keeps at hand (32 MB), on one core
	// and on two: what the memory gives, and what the second core adds
	const rows = 55552 // × 576 = 32 MB
	big := make([]int8, rows*576)
	for i := range big {
		big[i] = int8(i * 31)
	}
	sweep := func(lo, hi int) (s int32) {
		for r := lo; r < hi; r++ {
			s += dotNEON(&big[r*576], &x[0], 576)
		}
		return s
	}
	t0 := time.Now()
	one := sweep(0, rows)
	oneMs := time.Since(t0).Milliseconds()
	t0 = time.Now()
	var wg sync.WaitGroup
	var h1, h2 int32
	wg.Add(2)
	go func() { defer wg.Done(); h1 = sweep(0, rows/2) }()
	go func() { defer wg.Done(); h2 = sweep(rows/2, rows) }()
	wg.Wait()
	twoMs := time.Since(t0).Milliseconds()
	return fmt.Sprintf(`{"neon":true,"agrees":%v,"same":%v,"plainNs":%d,"fastNs":%d,"sweep32MB":{"oneCoreMs":%d,"twoCoresMs":%d,"same":%v},"cpus":%d,"maxprocs":%d}`,
		agrees, a == b, plainNs, fastNs, oneMs, twoMs, one == h1+h2, runtime.NumCPU(), runtime.GOMAXPROCS(0))
}

func dotAgrees() bool {
	if !hasNEON() {
		return false
	}
	seed := uint32(2463534242)
	next := func() uint32 { seed ^= seed << 13; seed ^= seed >> 17; seed ^= seed << 5; return seed }
	w, x := make([]int8, 1552), make([]int16, 1552)
	for round := 0; round < 6; round++ {
		for i := range w {
			switch round {
			case 0: // the largest there can be, all of one sign
				w[i], x[i] = 127, 8191
			case 1:
				w[i], x[i] = -127, 8191
			case 2:
				w[i], x[i] = -128, -8192
			default:
				w[i], x[i] = int8(next()), int16(int32(next()%16383)-8191)
			}
		}
		for _, n := range []int{16, 32, 48, 64, 160, 576, 1536, 1552} {
			for _, off := range []int{0, 1, 3} { // (rows begin anywhere in the file)
				if off+n > len(w) {
					continue
				}
				if dotNEON(&w[off], &x[off/2], n) != dotPlain(w[off:off+n], x[off/2:off/2+n]) {
					return false
				}
			}
		}
	}
	return true
}

// apply works a table on whole numbers worth sx each: y = T × x. The rows are
// shared between the processors.
func (m *LM) apply(t *qmat, xq []int16, sx float32, y []float32) {
	if m.Timed {
		defer func(t0 time.Time) { m.Parts.Tables += time.Since(t0).Nanoseconds() }(time.Now())
	}
	xq = xq[:t.cols]
	rows := func(lo, hi int) {
		for r := lo; r < hi; r++ {
			y[r] = float32(dot(t.w[r*t.cols:(r+1)*t.cols], xq)) * t.scale[r] * sx
		}
	}
	n := m.cpus
	if m.team == nil || t.rows*t.cols < 1<<15 {
		rows(0, t.rows)
		return
	}
	m.team.run(func(part int) { rows(t.rows*part/n, t.rows*(part+1)/n) })
}

// fexp is e to the x, right to about one part in ten million: a model's
// weights are rounded far more coarsely than that. (math.Exp reckons with
// twice the figures, which the Kindle's processor does slowly: it was a
// tenth of an answer's time.)
func fexp(x float32) float32 {
	if x < -87 || x != x { // (what is no number gives nothing)
		return 0
	}
	if x > 88 {
		return math.MaxFloat32
	}
	// e^x = 2^k × e^r, with r no further from 0 than half of ln 2
	k := x * 1.44269504088896341
	if k < 0 {
		k -= 0.5
	} else {
		k += 0.5
	}
	n := int32(k)
	f := float32(n)
	r := x - f*0.693359375 + f*2.12194440e-4
	p := float32(1.9875691500e-4)
	p = p*r + 1.3981999507e-3
	p = p*r + 8.3334519073e-3
	p = p*r + 4.1665795894e-2
	p = p*r + 1.6666665459e-1
	p = p*r + 5.0000001201e-1
	return (p*r*r + r + 1) * math.Float32frombits(uint32(n+127)<<23)
}

func rmsnorm(x, w, out []float32, eps float32) {
	var sq float64
	for _, v := range x {
		sq += float64(v) * float64(v)
	}
	k := float32(1 / math.Sqrt(sq/float64(len(x))+float64(eps)))
	for i, v := range x {
		out[i] = v * k * w[i]
	}
}

// turn gives a head's numbers their place in the row of pieces (rotary
// positions: the first half of a head is paired with the second).
func (m *LM) turn(v []float32, pos, heads int) {
	hd := m.Cfg.Dim / m.Cfg.Heads
	half := hd / 2
	for len(m.cos) <= pos {
		p := float64(len(m.cos))
		c, s := make([]float32, half), make([]float32, half)
		for j := 0; j < half; j++ {
			a := p * math.Pow(m.Cfg.Theta, -2*float64(j)/float64(hd))
			c[j], s[j] = float32(math.Cos(a)), float32(math.Sin(a))
		}
		m.cos, m.sin = append(m.cos, c), append(m.sin, s)
	}
	c, s := m.cos[pos], m.sin[pos]
	for h := 0; h < heads; h++ {
		a := v[h*hd : (h+1)*hd]
		for j := 0; j < half; j++ {
			x1, x2 := a[j], a[j+half]
			a[j], a[j+half] = x1*c[j]-x2*s[j], x2*c[j]+x1*s[j]
		}
	}
}

// ErrFull says that the model holds as many pieces as it can.
var ErrFull = errors.New("tiny: that is more than the speaking model can hold at once")

// Feed says pieces to the model, one after the other.
func (m *LM) Feed(tokens []int) error {
	c := m.Cfg
	hd := c.Dim / c.Heads
	kvd := c.KVHeads * hd
	group := c.Heads / c.KVHeads
	inv := float32(1 / math.Sqrt(float64(hd)))
	for _, tok := range tokens {
		Progress.Add(1)
		if tok < 0 || tok >= c.Vocab {
			return fmt.Errorf("tiny: the model has no piece %d", tok)
		}
		if m.pos >= c.Ctx {
			return ErrFull
		}
		row := m.emb.w[tok*c.Dim : (tok+1)*c.Dim]
		es := m.emb.scale[tok]
		for i, w := range row {
			m.x[i] = float32(w) * es
		}
		for li := range m.layers {
			l := &m.layers[li]
			// ---- attention
			rmsnorm(m.x, l.norm1, m.h, c.Eps)
			sx := quant(m.h, m.xq)
			m.apply(&l.q, m.xq, sx, m.qv)
			m.apply(&l.k, m.xq, sx, m.kv)
			m.apply(&l.v, m.xq, sx, m.vv)
			m.turn(m.qv, m.pos, c.Heads)
			m.turn(m.kv, m.pos, c.KVHeads)
			m.kc[li] = append(m.kc[li], m.kv...)
			m.vc[li] = append(m.vc[li], m.vv...)
			keys, vals := m.kc[li], m.vc[li]
			n := m.pos + 1
			var look time.Time
			if m.Timed {
				look = time.Now()
			}
			// every head looks back by itself: the heads are shared between
			// the processors, each with a row of scores of its own
			parts := 1
			if m.team != nil && n >= 8 {
				parts = m.cpus
			}
			for len(m.scores) < parts {
				m.scores = append(m.scores, nil)
			}
			for p := 0; p < parts; p++ {
				if cap(m.scores[p]) < n {
					m.scores[p] = make([]float32, n, n+64)
				}
			}
			heads := func(part int) {
				sc := m.scores[part][:n]
				for h := c.Heads * part / parts; h < c.Heads*(part+1)/parts; h++ {
					q := m.qv[h*hd : (h+1)*hd]
					at := (h / group) * hd
					top := float32(-math.MaxFloat32)
					for t := 0; t < n; t++ {
						k := keys[t*kvd+at : t*kvd+at+hd]
						// (four sums side by side: one sum waits for itself at every step)
						var s0, s1, s2, s3 float32
						j := 0
						for ; j+4 <= hd; j += 4 {
							s0 += q[j] * k[j]
							s1 += q[j+1] * k[j+1]
							s2 += q[j+2] * k[j+2]
							s3 += q[j+3] * k[j+3]
						}
						for ; j < hd; j++ {
							s0 += q[j] * k[j]
						}
						s := (s0 + s1 + s2 + s3) * inv
						sc[t] = s
						if s > top {
							top = s
						}
					}
					var sum float32
					for t := range sc {
						sc[t] = fexp(sc[t] - top)
						sum += sc[t]
					}
					out := m.att[h*hd : (h+1)*hd]
					for j := range out {
						out[j] = 0
					}
					for t := 0; t < n; t++ {
						p := sc[t] / sum
						if p < 1e-9 {
							continue
						}
						v := vals[t*kvd+at : t*kvd+at+hd]
						for j := range out {
							out[j] += p * v[j]
						}
					}
				}
			}
			if parts > 1 {
				m.team.run(heads)
			} else {
				heads(0)
			}
			if m.Timed {
				m.Parts.Looking += time.Since(look).Nanoseconds()
			}
			sx = quant(m.att, m.xq)
			m.apply(&l.o, m.xq, sx, m.d)
			for i := range m.x {
				m.x[i] += m.d[i]
			}
			// ---- the middle
			rmsnorm(m.x, l.norm2, m.h, c.Eps)
			sx = quant(m.h, m.xq)
			m.apply(&l.gate, m.xq, sx, m.g)
			m.apply(&l.up, m.xq, sx, m.u)
			for i, g := range m.g {
				m.g[i] = g / (1 + fexp(-g)) * m.u[i] // SiLU(gate) × up
			}
			sx = quant(m.g, m.xq)
			m.apply(&l.down, m.xq, sx, m.d)
			for i := range m.x {
				m.x[i] += m.d[i]
			}
		}
		copy(m.last, m.x)
		m.pos++
		m.toks = append(m.toks, tok)
	}
	return nil
}

// Logits gives, for every piece the model has, how well it would follow.
// (One pass over the words' table: as dear as a quarter of the layers.)
func (m *LM) Logits() []float32 {
	if m.Timed {
		defer func(t0 time.Time, before int64) {
			d := time.Since(t0).Nanoseconds()
			m.Parts.Scores += d
			m.Parts.Tables = before // (counted as scores, not as tables)
		}(time.Now(), m.Parts.Tables)
	}
	rmsnorm(m.last, m.norm, m.h, m.Cfg.Eps)
	sx := quant(m.h, m.xq)
	m.apply(&m.emb, m.xq, sx, m.logits)
	return m.logits
}

// Sampling is how the next piece is chosen.
type Sampling struct {
	Temp   float32 // 0: always the likeliest
	TopK   int     // only among the k likeliest (0: 40)
	Repeat float32 // above 1: what was said lately is less likely again (0: 1.1)
	Seed   int64
	Max    int // pieces at most (0: 48)
	// Stop ends the answer when it returns true (asked after every piece)
	Stop func() bool
}

// Reply is what the model wrote, and how it came about.
type Reply struct {
	Text    string  `json:"text"`
	Kept    int     `json:"kept"`    // pieces of the question it still held (a beginning said before)
	In      int     `json:"in"`      // pieces read
	Out     int     `json:"out"`     // pieces written
	ReadMs  int64   `json:"readMs"`  // reading what was asked
	WriteMs int64   `json:"writeMs"` // writing the reply
	PerSec  float64 `json:"perSec"`  // pieces written a second
	Ended   string  `json:"ended"`   // "end", "max", "stopped", "full"
}

// Chat gives the pieces of a question in the model's own form of a talk,
// and how many of them are the beginning that says who it is.
func (m *LM) Chat(system, user string) (pieces []int, first int) {
	var t []int
	turn := func(who, text string) {
		t = append(t, m.Cfg.Start)
		t = append(t, m.Tok.Encode(who+"\n"+text)...)
		t = append(t, m.Cfg.End)
		t = append(t, m.Tok.Encode("\n")...)
	}
	if system != "" {
		turn("system", system)
		first = len(t)
	}
	turn("user", user)
	t = append(t, m.Cfg.Start)
	return append(t, m.Tok.Encode("assistant\n")...), first
}

// ---- a beginning kept on disk

const stateMagic = "KTS1"

// mark tells one model from another: its shape and its first weights.
func (m *LM) mark() uint64 {
	c, _ := json.Marshal(m.Cfg)
	h := fnv.New64a()
	h.Write(c)
	h.Write(unsafe.Slice((*byte)(unsafe.Pointer(&m.emb.w[0])), min(len(m.emb.w), 4096)))
	binary.Write(h, binary.LittleEndian, int64(len(m.data)))
	return h.Sum64()
}

// Snapshot writes down the first n pieces it holds, as they were worked
// out: read again later (Restore), they need not be worked out a second time.
// On the Kindle a beginning of forty pieces is a quarter of a minute.
func (m *LM) Snapshot(w io.Writer, n int) error {
	if n < 1 || n > m.pos {
		return errors.New("tiny: it does not hold that many pieces")
	}
	kv := m.Cfg.KVHeads * (m.Cfg.Dim / m.Cfg.Heads)
	head := append([]byte(stateMagic), binary.LittleEndian.AppendUint64(nil, m.mark())...)
	head = binary.LittleEndian.AppendUint32(head, uint32(n))
	for _, t := range m.toks[:n] {
		head = binary.LittleEndian.AppendUint32(head, uint32(t))
	}
	if _, err := w.Write(head); err != nil {
		return err
	}
	buf := make([]byte, n*kv*4)
	for i := range m.kc {
		for _, src := range [][]float32{m.kc[i][:n*kv], m.vc[i][:n*kv]} {
			for j, v := range src {
				binary.LittleEndian.PutUint32(buf[j*4:], math.Float32bits(v))
			}
			if _, err := w.Write(buf); err != nil {
				return err
			}
		}
	}
	return nil
}

// Restore takes up a beginning written by Snapshot, in place of what it
// holds. One of another model, or a damaged one, is refused and changes nothing.
func (m *LM) Restore(b []byte) error {
	bad := errors.New("tiny: that is no kept beginning of this model")
	if len(b) < 16 || string(b[:4]) != stateMagic || binary.LittleEndian.Uint64(b[4:]) != m.mark() {
		return bad
	}
	n := int(binary.LittleEndian.Uint32(b[12:]))
	kv := m.Cfg.KVHeads * (m.Cfg.Dim / m.Cfg.Heads)
	if n < 1 || n > m.Cfg.Ctx || len(b) != 16+n*4+len(m.kc)*2*n*kv*4 {
		return bad
	}
	toks := make([]int, n)
	for i := range toks {
		toks[i] = int(binary.LittleEndian.Uint32(b[16+i*4:]))
		if toks[i] >= m.Cfg.Vocab {
			return bad
		}
	}
	rest := b[16+n*4:]
	m.pos, m.toks = n, toks
	for i := range m.kc {
		for _, dst := range []*[]float32{&m.kc[i], &m.vc[i]} {
			*dst = (*dst)[:0]
			for j := 0; j < n*kv; j++ {
				*dst = append(*dst, math.Float32frombits(binary.LittleEndian.Uint32(rest[j*4:])))
			}
			rest = rest[n*kv*4:]
		}
	}
	return nil
}

// WriteMadeUpLM writes a model of the given shape with weights of chance:
// it says nothing, and costs exactly what a real one of its shape costs.
// For measuring a Kindle before anything is fetched.
func WriteMadeUpLM(path string, c LMConfig, seed uint64) error {
	if err := c.check(); err != nil {
		return err
	}
	tokens := make([][]byte, c.Vocab)
	for i := range tokens {
		switch {
		case i < 256 && i != c.Start && i != c.End && i != c.EOT:
			tokens[i] = []byte{byte(i)}
		case i == c.Start:
			tokens[i] = []byte("<|im_start|>")
		case i == c.End:
			tokens[i] = []byte("<|im_end|>")
		case i == c.EOT:
			tokens[i] = []byte("<|endoftext|>")
		default:
			tokens[i] = []byte(fmt.Sprintf(" w%d", i))
		}
	}
	bpe, err := NewBPE(tokens, nil, true)
	if err != nil {
		return err
	}
	f, err := os.Create(path)
	if err != nil {
		return err
	}
	w := bufio.NewWriterSize(f, 1<<20)
	fail := func(err error) error { f.Close(); os.Remove(path); return err }
	cfg, _ := json.Marshal(c)
	tok := bpe.Bytes(nil)
	head := append([]byte(lmMagic), binary.LittleEndian.AppendUint32(nil, uint32(len(cfg)))...)
	head = append(head, cfg...)
	head = binary.LittleEndian.AppendUint32(head, uint32(len(tok)))
	w.Write(append(head, tok...))
	x := seed | 1
	table := func(rows, cols int) {
		// (each row's sum stays near what a trained row gives: one, more or less)
		scale := make([]byte, 4)
		binary.LittleEndian.PutUint32(scale, math.Float32bits(float32(1/(73*math.Sqrt(float64(cols))))))
		for r := 0; r < rows; r++ {
			w.Write(scale)
		}
		var buf [8]byte
		for left := rows * cols; left > 0; left -= 8 {
			if left&(1<<20-8) == 0 {
				Progress.Add(1) // (writing it is work too: the watcher sees it move)
			}
			x ^= x << 13
			x ^= x >> 7
			x ^= x << 17
			binary.LittleEndian.PutUint64(buf[:], x)
			w.Write(buf[:min(8, left)])
		}
	}
	norm := func() {
		one := make([]byte, 4)
		binary.LittleEndian.PutUint32(one, math.Float32bits(1))
		for i := 0; i < c.Dim; i++ {
			w.Write(one)
		}
	}
	kv := c.KVHeads * (c.Dim / c.Heads)
	table(c.Vocab, c.Dim)
	for i := 0; i < c.Layers; i++ {
		norm()
		table(c.Dim, c.Dim)
		table(kv, c.Dim)
		table(kv, c.Dim)
		table(c.Dim, c.Dim)
		norm()
		table(c.Hidden, c.Dim)
		table(c.Hidden, c.Dim)
		table(c.Dim, c.Hidden)
	}
	norm()
	if err := w.Flush(); err != nil {
		return fail(err)
	}
	return f.Close()
}

// Shapes are the speaking models this was written for.
var Shapes = map[string]LMConfig{
	"smollm2-135m": {Name: "made up, of SmolLM2-135M's shape", Layers: 30, Dim: 576, Heads: 9, KVHeads: 3, Hidden: 1536, Vocab: 49152, Ctx: 512, Eps: 1e-5, Theta: 100000, EOT: 0, Start: 1, End: 2},
	"smollm2-360m": {Name: "made up, of SmolLM2-360M's shape", Layers: 32, Dim: 960, Heads: 15, KVHeads: 5, Hidden: 2560, Vocab: 49152, Ctx: 512, Eps: 1e-5, Theta: 100000, EOT: 0, Start: 1, End: 2},
	// (the size of TinyTalk 2, which answers at 5 pieces a second on an ESP32:
	// 8 layers 256 wide and a list of words cut down to 13 thousand)
	"tiny-8m": {Name: "made up, of an 8-million model's size", Layers: 8, Dim: 256, Heads: 16, KVHeads: 16, Hidden: 688, Vocab: 12928, Ctx: 256, Eps: 1e-5, Theta: 100000, EOT: 0, Start: 1, End: 2},
	"small":   {Name: "made up, small", Layers: 4, Dim: 128, Heads: 4, KVHeads: 2, Hidden: 256, Vocab: 4096, Ctx: 256, Eps: 1e-5, Theta: 100000, EOT: 0, Start: 1, End: 2},
}

// Say feeds the pieces and writes a reply, piece by piece. each gets the
// text as it grows (whole letters only).
func (m *LM) Say(prompt []int, s Sampling, each func(text string)) (Reply, error) {
	if s.TopK <= 0 {
		s.TopK = 40
	}
	if s.Repeat <= 0 {
		s.Repeat = 1.1
	}
	if s.Max <= 0 {
		s.Max = 48
	}
	rng := rand.New(rand.NewSource(s.Seed))
	if len(prompt) == 0 {
		return Reply{}, errors.New("tiny: nothing was asked")
	}
	// a beginning it holds already (who it is and how it speaks, said the
	// last time too) is not read again; the last piece always is, for its scores
	kept := 0
	for kept < len(prompt)-1 && kept < len(m.toks) && m.toks[kept] == prompt[kept] {
		kept++
	}
	if kept < m.pos {
		if kept == 0 {
			m.Reset()
		} else {
			m.Keep(kept)
		}
	}
	out := Reply{Kept: kept, In: len(prompt) - kept, Ended: "max"}
	t0 := time.Now()
	if err := m.Feed(prompt[kept:]); err != nil {
		return out, err
	}
	out.ReadMs = time.Since(t0).Milliseconds()
	t1 := time.Now()
	var said []int
	var text []byte
	shown := 0
	type cand struct {
		id int
		v  float32
	}
	top := make([]cand, 0, s.TopK)
	for len(said) < s.Max {
		if s.Stop != nil && s.Stop() {
			out.Ended = "stopped"
			break
		}
		lg := m.Logits()
		// what was said lately is less likely again
		for i := max(0, len(said)-32); i < len(said); i++ {
			if id := said[i]; lg[id] > 0 {
				lg[id] /= s.Repeat
			} else {
				lg[id] *= s.Repeat
			}
		}
		next := 0
		if s.Temp <= 0 {
			for i, v := range lg {
				if v > lg[next] {
					next = i
				}
			}
		} else {
			top = top[:0]
			for i, v := range lg {
				if len(top) < s.TopK {
					top = append(top, cand{i, v})
					for j := len(top) - 1; j > 0 && top[j].v > top[j-1].v; j-- {
						top[j], top[j-1] = top[j-1], top[j]
					}
				} else if v > top[len(top)-1].v {
					top[len(top)-1] = cand{i, v}
					for j := len(top) - 1; j > 0 && top[j].v > top[j-1].v; j-- {
						top[j], top[j-1] = top[j-1], top[j]
					}
				}
			}
			var sum float64
			ps := make([]float64, len(top))
			for i, c := range top {
				ps[i] = math.Exp(float64((c.v - top[0].v) / s.Temp))
				sum += ps[i]
			}
			r := rng.Float64() * sum
			next = top[len(top)-1].id
			for i, p := range ps {
				if r -= p; r <= 0 {
					next = top[i].id
					break
				}
			}
		}
		if next == m.Cfg.End || next == m.Cfg.EOT || next == m.Cfg.Start {
			out.Ended = "end"
			break
		}
		said = append(said, next)
		text = append(text, m.Tok.Tokens[next]...)
		if each != nil {
			if now := wholeText(text, false); len(now) > shown {
				shown = len(now)
				each(now)
			}
		}
		if err := m.Feed([]int{next}); err != nil {
			if errors.Is(err, ErrFull) {
				out.Ended = "full"
				break
			}
			return out, err
		}
	}
	out.Out = len(said)
	out.WriteMs = time.Since(t1).Milliseconds()
	if out.WriteMs > 0 {
		out.PerSec = float64(out.Out) * 1000 / float64(out.WriteMs)
	}
	out.Text = wholeText(text, true)
	return out, nil
}

// wholeText gives what the pieces written so far say. A piece may be half of
// a letter: while more may come, a beginning of a letter at the end waits for
// its rest. Bytes that are no text at all are left out.
func wholeText(b []byte, done bool) string {
	if !done {
		for cut := 1; cut <= 3 && cut <= len(b); cut++ {
			if c := b[len(b)-cut]; c >= 0xC0 { // a letter of several bytes begins here
				if !utf8.FullRune(b[len(b)-cut:]) {
					b = b[:len(b)-cut]
				}
				break
			} else if c < 0x80 {
				break
			}
		}
	}
	return strings.ToValidUTF8(string(b), "")
}

// WriteLM writes a speaking model: its shape, its tokeniser, and its tables
// as fractions, which are made bytes here (each row by its largest weight).
// next gives the tables in the file's order.
func WriteLM(path string, c LMConfig, tok []byte, next func(name string, rows, cols int) ([]float32, error)) error {
	if err := c.check(); err != nil {
		return err
	}
	f, err := os.Create(path)
	if err != nil {
		return err
	}
	fail := func(err error) error { f.Close(); os.Remove(path); return err }
	cfg, _ := json.Marshal(c)
	head := append([]byte(lmMagic), binary.LittleEndian.AppendUint32(nil, uint32(len(cfg)))...)
	head = append(head, cfg...)
	head = binary.LittleEndian.AppendUint32(head, uint32(len(tok)))
	head = append(head, tok...)
	if _, err := f.Write(head); err != nil {
		return fail(err)
	}
	table := func(name string, rows, cols int) error {
		w, err := next(name, rows, cols)
		if err != nil {
			return err
		}
		if len(w) != rows*cols {
			return fmt.Errorf("tiny: table %s has %d weights, not %d × %d", name, len(w), rows, cols)
		}
		out := make([]byte, rows*4+rows*cols)
		for r := 0; r < rows; r++ {
			row := w[r*cols : (r+1)*cols]
			var top float32
			for _, v := range row {
				if v != v {
					return fmt.Errorf("tiny: table %s holds what is no number", name)
				}
				if v < 0 {
					v = -v
				}
				if v > top {
					top = v
				}
			}
			if top > 1e30 {
				return fmt.Errorf("tiny: table %s holds what is no number", name)
			}
			scale := top / 127
			binary.LittleEndian.PutUint32(out[r*4:], math.Float32bits(scale))
			if scale == 0 {
				continue
			}
			q := out[rows*4+r*cols:]
			for i, v := range row {
				q[i] = byte(int8(math.Round(float64(v / scale))))
			}
		}
		_, err = f.Write(out)
		return err
	}
	norm := func(name string) error {
		w, err := next(name, 1, c.Dim)
		if err != nil {
			return err
		}
		if len(w) != c.Dim {
			return fmt.Errorf("tiny: norm %s has %d weights, not %d", name, len(w), c.Dim)
		}
		out := make([]byte, c.Dim*4)
		for i, v := range w {
			binary.LittleEndian.PutUint32(out[i*4:], math.Float32bits(v))
		}
		_, err = f.Write(out)
		return err
	}
	kv := c.KVHeads * (c.Dim / c.Heads)
	if err := table("embed", c.Vocab, c.Dim); err != nil {
		return fail(err)
	}
	for i := 0; i < c.Layers; i++ {
		p := fmt.Sprintf("layers.%d.", i)
		for _, step := range []func() error{
			func() error { return norm(p + "norm1") },
			func() error { return table(p+"q", c.Dim, c.Dim) },
			func() error { return table(p+"k", kv, c.Dim) },
			func() error { return table(p+"v", kv, c.Dim) },
			func() error { return table(p+"o", c.Dim, c.Dim) },
			func() error { return norm(p + "norm2") },
			func() error { return table(p+"gate", c.Hidden, c.Dim) },
			func() error { return table(p+"up", c.Hidden, c.Dim) },
			func() error { return table(p+"down", c.Dim, c.Hidden) },
		} {
			if err := step(); err != nil {
				return fail(err)
			}
		}
	}
	if err := norm("norm"); err != nil {
		return fail(err)
	}
	return f.Close()
}
