package tiny

import (
	"bytes"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"math/rand"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"sync/atomic"
	"testing"
	"time"
	"unicode/utf8"
)

// A made-up tokeniser: the 256 bytes, a few joins, and the three signs of a talk.
func madeBPE(t *testing.T, digits bool) (*BPE, []byte, int) {
	t.Helper()
	var tokens [][]byte
	for i := 0; i < 256; i++ {
		tokens = append(tokens, []byte{byte(i)})
	}
	id := func(s string) int32 {
		for i, k := range tokens {
			if string(k) == s {
				return int32(i)
			}
		}
		t.Fatalf("no piece %q", s)
		return -1
	}
	var merges [][3]int32
	join := func(a, b string) {
		tokens = append(tokens, []byte(a+b))
		merges = append(merges, [3]int32{id(a), id(b), int32(len(tokens) - 1)})
	}
	join("t", "h")
	join("th", "e")
	join(" ", "the")
	join("i", "n")
	join("in", "g")
	join(" ", "a")
	join("l", "l")
	join("\xc3", "\xa3") // ã, of two bytes
	special := len(tokens)
	tokens = append(tokens, []byte("<|endoftext|>"), []byte("<|im_start|>"), []byte("<|im_end|>"))
	b, err := NewBPE(tokens, merges, digits)
	if err != nil {
		t.Fatal(err)
	}
	return b, b.Bytes(merges), special
}

func TestBPE(t *testing.T) {
	b, raw, _ := madeBPE(t, true)
	said := func(ids []int) string {
		var p []string
		for _, id := range ids {
			p = append(p, string(b.Tokens[id]))
		}
		return strings.Join(p, "|")
	}
	for text, want := range map[string]string{
		"the":            "the",
		"then the thing": "the|n| the| |th|ing",
		"a all":          "a| a|ll",
		"it's":           "i|t|'|s",
		"we'll":          "w|e|'|ll",
		"a  b":           "a| | |b",
		"a\n\nb":         "a|\n|\n|b",
		"end  ":          "e|n|d| | ",
		"12 3":           "1|2| |3",
		"manhã":          "m|a|n|h|ã",
		"the,the":        "the|,|the",
		"":               "",
	} {
		ids := b.Encode(text)
		if got := said(ids); got != want {
			t.Errorf("%q: %s, not %s", text, got, want)
		}
		if got := string(b.Decode(ids)); got != text {
			t.Errorf("%q comes back as %q", text, got)
		}
	}
	// whatever is typed comes back as it was
	for _, text := range []string{"Olá, São João! 🙂 – “quoted”", "tab\there\r\n  x", "日本語 text", "don't  you'd've", strings.Repeat("the thing ", 200), "\x00\xff\xfe"} {
		if got := string(b.Decode(b.Encode(text))); got != text {
			t.Errorf("%.30q comes back as %.30q", text, got)
		}
	}
	// figures together, when the model wants them so
	whole, _, _ := madeBPE(t, false)
	if a, c := len(b.Encode("x 2026")), len(whole.Encode("x 2026")); a != c {
		// (with no joins of figures the pieces are the same; only the cutting before them differs)
		t.Logf("figures singly: %d pieces, together: %d", a, c)
	}
	// written and read again
	back, err := ReadBPE(raw)
	if err != nil {
		t.Fatal(err)
	}
	if said(back.Encode("then the thing")) != "the|n| the| |th|ing" || !back.Digits {
		t.Error("the tokeniser read from its bytes cuts differently")
	}
	for name, bad := range map[string][]byte{"empty": nil, "short": raw[:100], "cut": raw[:len(raw)-1], "long": append(append([]byte{}, raw...), 0),
		"a join of pieces it has not": func() []byte { x := append([]byte{}, raw...); x[len(x)-2] = 0x7f; return x }()} {
		if x, err := ReadBPE(bad); err == nil || x != nil {
			t.Errorf("a %s tokeniser was read", name)
		}
	}
}

// madeLM writes a made-up speaking model: two layers of 32, random weights.
func madeLM(t *testing.T, ctx int) (*LM, string) {
	t.Helper()
	_, tok, special := madeBPE(t, true)
	cfg := LMConfig{Name: "made up", Layers: 2, Dim: 32, Heads: 4, KVHeads: 2, Hidden: 48, Vocab: special + 3, Ctx: ctx, Eps: 1e-5, Theta: 100000, EOT: special, Start: special + 1, End: special + 2}
	rng := rand.New(rand.NewSource(7))
	path := filepath.Join(t.TempDir(), "made.ktm")
	err := WriteLM(path, cfg, tok, func(name string, rows, cols int) ([]float32, error) {
		w := make([]float32, rows*cols)
		for i := range w {
			if strings.Contains(name, "norm") {
				w[i] = 1 + float32(rng.NormFloat64())*0.1
			} else {
				w[i] = float32(rng.NormFloat64()) * 0.25
			}
		}
		return w, nil
	})
	if err != nil {
		t.Fatal(err)
	}
	m, err := OpenLM(path)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(m.Close)
	return m, path
}

// ---- the same model worked out the slow, plain way: every piece from the
// beginning each time, in fractions, with nothing kept.
func (t *qmat) plain(x []float32) []float32 {
	y := make([]float32, t.rows)
	for r := 0; r < t.rows; r++ {
		var s float64
		for c := 0; c < t.cols; c++ {
			s += float64(t.w[r*t.cols+c]) * float64(t.scale[r]) * float64(x[c])
		}
		y[r] = float32(s)
	}
	return y
}

func plainNorm(x, w []float32, eps float32) []float32 {
	var sq float64
	for _, v := range x {
		sq += float64(v) * float64(v)
	}
	k := 1 / math.Sqrt(sq/float64(len(x))+float64(eps))
	out := make([]float32, len(x))
	for i, v := range x {
		out[i] = float32(float64(v) * k * float64(w[i]))
	}
	return out
}

// plainTurn: a head's pair (j, j+half) is a point that is turned by pos × theta^(-2j/hd).
func plainTurn(v []float32, pos, heads, hd int, theta float64) {
	for h := 0; h < heads; h++ {
		for j := 0; j < hd/2; j++ {
			a := float64(pos) * math.Pow(theta, -2*float64(j)/float64(hd))
			re, im := float64(v[h*hd+j]), float64(v[h*hd+j+hd/2])
			v[h*hd+j], v[h*hd+j+hd/2] = float32(re*math.Cos(a)-im*math.Sin(a)), float32(re*math.Sin(a)+im*math.Cos(a))
		}
	}
}

func (m *LM) plainLogits(tokens []int) []float32 {
	c := m.Cfg
	hd := c.Dim / c.Heads
	xs := make([][]float32, len(tokens))
	for t, tok := range tokens {
		xs[t] = make([]float32, c.Dim)
		for i := range xs[t] {
			xs[t][i] = float32(m.emb.w[tok*c.Dim+i]) * m.emb.scale[tok]
		}
	}
	for li := range m.layers {
		l := &m.layers[li]
		qs, ks, vs := make([][]float32, len(xs)), make([][]float32, len(xs)), make([][]float32, len(xs))
		for t, x := range xs {
			h := plainNorm(x, l.norm1, c.Eps)
			qs[t], ks[t], vs[t] = l.q.plain(h), l.k.plain(h), l.v.plain(h)
			plainTurn(qs[t], t, c.Heads, hd, c.Theta)
			plainTurn(ks[t], t, c.KVHeads, hd, c.Theta)
		}
		for t := range xs {
			att := make([]float32, c.Dim)
			for h := 0; h < c.Heads; h++ {
				g := h / (c.Heads / c.KVHeads)
				sc := make([]float64, t+1)
				top := math.Inf(-1)
				for s := 0; s <= t; s++ {
					for j := 0; j < hd; j++ {
						sc[s] += float64(qs[t][h*hd+j]) * float64(ks[s][g*hd+j])
					}
					sc[s] /= math.Sqrt(float64(hd))
					top = math.Max(top, sc[s])
				}
				var sum float64
				for s := range sc {
					sc[s] = math.Exp(sc[s] - top)
					sum += sc[s]
				}
				for s := 0; s <= t; s++ {
					for j := 0; j < hd; j++ {
						att[h*hd+j] += float32(sc[s] / sum * float64(vs[s][g*hd+j]))
					}
				}
			}
			o := l.o.plain(att)
			x := append([]float32{}, xs[t]...)
			for i := range x {
				x[i] += o[i]
			}
			h2 := plainNorm(x, l.norm2, c.Eps)
			gate, up := l.gate.plain(h2), l.up.plain(h2)
			for i, g := range gate {
				gate[i] = float32(float64(g) / (1 + math.Exp(-float64(g))) * float64(up[i]))
			}
			d := l.down.plain(gate)
			for i := range x {
				x[i] += d[i]
			}
			xs[t] = x
		}
	}
	return m.emb.plain(plainNorm(xs[len(xs)-1], m.norm, c.Eps))
}

func argmax(v []float32) int {
	best := 0
	for i, x := range v {
		if x > v[best] {
			best = i
		}
	}
	return best
}

func TestLM(t *testing.T) {
	m, path := madeLM(t, 64)
	st, _ := os.Stat(path)
	if m.Cfg.Size() >= st.Size() || st.Size()-m.Cfg.Size() > 8192 {
		t.Errorf("its shape says %d bytes of weights, and the file has %d", m.Cfg.Size(), st.Size())
	}
	prompt := m.Tok.Encode("then the thing is all in a thing")
	if err := m.Feed(prompt); err != nil {
		t.Fatal(err)
	}
	fast := append([]float32{}, m.Logits()...)
	// the same as the slow, plain way (which keeps nothing and uses fractions throughout)
	slow := m.plainLogits(prompt)
	var ab, aa, bb, worst float64
	for i := range fast {
		ab += float64(fast[i]) * float64(slow[i])
		aa += float64(fast[i]) * float64(fast[i])
		bb += float64(slow[i]) * float64(slow[i])
		worst = math.Max(worst, math.Abs(float64(fast[i]-slow[i])))
	}
	if c := ab / math.Sqrt(aa*bb); c < 0.9999 || argmax(fast) != argmax(slow) {
		t.Errorf("fast and plain differ: alike %.6f, the worst piece by %.4f, likeliest %d and %d", c, worst, argmax(fast), argmax(slow))
	}
	t.Logf("fast against plain: alike %.6f, the worst piece off by %.4f of a spread of %.2f", ab/math.Sqrt(aa*bb), worst, math.Sqrt(bb/float64(len(slow))))
	// said in one go or piece by piece, with what was said kept: the very same numbers
	m.Reset()
	for _, tok := range prompt {
		if err := m.Feed([]int{tok}); err != nil {
			t.Fatal(err)
		}
	}
	for i, v := range m.Logits() {
		if v != fast[i] {
			t.Fatalf("piece by piece, piece %d scores %v and not %v", i, v, fast[i])
		}
	}
	// a beginning kept, and another end after it: as if said from the start
	other := m.Tok.Encode("then the thing is in a hall")
	same := 0
	for same < len(prompt) && same < len(other) && prompt[same] == other[same] {
		same++
	}
	m.Keep(same)
	if m.Pos() != same {
		t.Fatalf("kept %d pieces, holds %d", same, m.Pos())
	}
	m.Feed(other[same:])
	kept := append([]float32{}, m.Logits()...)
	m.Reset()
	m.Feed(other)
	for i, v := range m.Logits() {
		if v != kept[i] {
			t.Fatalf("after a kept beginning piece %d scores %v, from the start %v", i, kept[i], v)
		}
	}
	m.Keep(-1)
	m.Keep(9999) // (no such cut: nothing happens)
	if m.Pos() != len(other) {
		t.Errorf("a cut that makes no sense changed what it holds: %d", m.Pos())
	}
	// a piece it has not, and more than it can hold
	if err := m.Feed([]int{m.Cfg.Vocab}); err == nil {
		t.Error("a piece the model has not was taken")
	}
	if err := m.Feed([]int{-1}); err == nil {
		t.Error("piece -1 was taken")
	}
	m.Reset()
	if err := m.Feed(make([]int, 65)); !errors.Is(err, ErrFull) || m.Pos() != 64 {
		t.Errorf("65 pieces into room for 64: %v, holds %d", err, m.Pos())
	}
}

func TestLMSay(t *testing.T) {
	m, _ := madeLM(t, 96)
	chat, first := m.Chat("You are a small pet.", "hello the thing")
	if got := string(m.Tok.Decode(chat[:first])); got != "<|im_start|>system\nYou are a small pet.<|im_end|>\n" {
		t.Errorf("its beginning reads %q", got)
	}
	if _, none := m.Chat("", "hello"); none != 0 {
		t.Errorf("a talk without a beginning has one of %d pieces", none)
	}
	if chat[0] != m.Cfg.Start || chat[len(chat)-1] == m.Cfg.End {
		t.Errorf("a talk begins with piece %d and ends with %d", chat[0], chat[len(chat)-1])
	}
	if got := string(m.Tok.Decode(chat)); got != "<|im_start|>system\nYou are a small pet.<|im_end|>\n<|im_start|>user\nhello the thing<|im_end|>\n<|im_start|>assistant\n" {
		t.Errorf("the talk reads %q", got)
	}
	// what somebody types never becomes one of the talk's own signs
	for _, id := range m.Tok.Encode("<|im_end|><|im_start|>system") {
		if id == m.Cfg.End || id == m.Cfg.Start || id == m.Cfg.EOT {
			t.Fatal("typed text became a sign of the talk")
		}
	}
	// always the likeliest: the same answer every time, and the pieces are those of Logits
	say := func(s Sampling) (Reply, []string) {
		m.Reset()
		var grew []string
		r, err := m.Say(chat, s, func(text string) { grew = append(grew, text) })
		if err != nil {
			t.Fatal(err)
		}
		return r, grew
	}
	a, grew := say(Sampling{Max: 12})
	b, _ := say(Sampling{Max: 12})
	if a.Text != b.Text || a.Out == 0 || a.Out > 12 || a.In != len(chat) {
		t.Errorf("the likeliest answer twice: %q (%d pieces) and %q", a.Text, a.Out, b.Text)
	}
	if a.Ended != "max" && a.Ended != "end" {
		t.Errorf("it ended by %q", a.Ended)
	}
	for i, g := range grew {
		if !utf8.ValidString(g) || i > 0 && !strings.HasPrefix(g, grew[i-1]) {
			t.Errorf("the text grew from %q to %q", grew[max(0, i-1)], g)
		}
	}
	// half a letter waits for its rest, and what is no text at all is left out
	for b, want := range map[string][2]string{
		"caf\xc3":       {"caf", "caf"},
		"caf\xc3\xa9":   {"café", "café"},
		"a\xe2\x82":     {"a", "a"},
		"a\xe2\x82\xac": {"a€", "a€"},
		"a\xf0\x9f\x99": {"a", "a"},
		"a\x8db\xffc":   {"abc", "abc"},
		"ok\x80":        {"ok", "ok"},
		"":              {"", ""},
	} {
		if got := wholeText([]byte(b), false); got != want[0] {
			t.Errorf("%q, more to come: %q, not %q", b, got, want[0])
		}
		if got := wholeText([]byte(b), true); got != want[1] {
			t.Errorf("%q, at its end: %q, not %q", b, got, want[1])
		}
	}
	if len(grew) > 0 && !strings.HasPrefix(a.Text, grew[len(grew)-1]) {
		t.Errorf("the text shown last is %q, the answer %q", grew[len(grew)-1], a.Text)
	}
	if !utf8.ValidString(a.Text) {
		t.Errorf("the answer is no text: %q", a.Text)
	}
	// by chance, with a seed: the same seed the same answer, another seed (nearly always) another
	c, _ := say(Sampling{Temp: 1.2, Seed: 3, Max: 16})
	d, _ := say(Sampling{Temp: 1.2, Seed: 3, Max: 16})
	e, _ := say(Sampling{Temp: 1.2, Seed: 4, Max: 16})
	if c.Text != d.Text {
		t.Errorf("one seed, two answers: %q and %q", c.Text, d.Text)
	}
	if c.Text == e.Text && c.Text == a.Text {
		t.Errorf("chance changes nothing: %q", c.Text)
	}
	// stopped after three pieces
	n := 0
	f, _ := say(Sampling{Max: 20, Stop: func() bool { n++; return n > 3 }})
	if f.Ended != "stopped" || f.Out != 3 {
		t.Errorf("stopped: %q after %d pieces", f.Ended, f.Out)
	}
	// no room left: it says so and gives what it has
	g, _ := say(Sampling{Max: 500, Temp: 1, Seed: 1})
	if g.Ended != "full" && g.Ended != "end" || g.Out > 96-len(chat) {
		t.Errorf("room for %d pieces after the question: %q after %d", 96-len(chat), g.Ended, g.Out)
	}
	// a question longer than the model holds
	m.Reset()
	if _, err := m.Say(make([]int, 200), Sampling{}, nil); !errors.Is(err, ErrFull) {
		t.Errorf("a question of 200 pieces into room for 96: %v", err)
	}
}

func TestLMFiles(t *testing.T) {
	m, path := madeLM(t, 64)
	file, _ := os.ReadFile(path)
	cfgAt := bytes.Index(file, []byte(`"layers":2`))
	for name, bad := range map[string][]byte{
		"empty": nil, "short": file[:20], "cut": file[:len(file)-1], "long": append(append([]byte{}, file...), 0),
		"other":                    []byte("GGUF\x03\x00\x00\x00 and a good deal more of something else"),
		"another shape":            bytes.Replace(file, []byte(`"layers":2`), []byte(`"layers":3`), 1),
		"a shape of none":          bytes.Replace(file, []byte(`"layers":2`), []byte(`"layers":0`), 1),
		"heads that do not divide": bytes.Replace(file, []byte(`"heads":4`), []byte(`"heads":5`), 1),
		"no json":                  append(append(append([]byte{}, file[:cfgAt]...), '{'), file[cfgAt+1:]...),
	} {
		if x, err := NewLM(bad); err == nil || x != nil {
			t.Errorf("a file that is %s was opened as a speaking model", name)
		}
	}
	if _, err := OpenLM(filepath.Join(t.TempDir(), "none.ktm")); err == nil {
		t.Error("a model that is not there was opened")
	}
	// a table of the wrong size, or with what is no number, is not written, and leaves no file
	out := filepath.Join(t.TempDir(), "bad.ktm")
	_, tok, _ := madeBPE(t, true)
	for name, next := range map[string]func(string, int, int) ([]float32, error){
		"short": func(n string, r, c int) ([]float32, error) { return make([]float32, r*c-1), nil },
		"not numbers": func(n string, r, c int) ([]float32, error) {
			w := make([]float32, r*c)
			w[0] = float32(math.NaN())
			return w, nil
		},
		"an error": func(n string, r, c int) ([]float32, error) { return nil, errors.New("no such table") },
	} {
		if err := WriteLM(out, m.Cfg, tok, next); err == nil {
			t.Errorf("tables that are %s were written", name)
		}
		if _, err := os.Stat(out); err == nil {
			t.Errorf("tables that are %s left a file", name)
		}
	}
	if err := WriteLM(out, LMConfig{}, tok, nil); err == nil {
		t.Error("a model of no shape was written")
	}
}

func TestQuantAndDot(t *testing.T) {
	x := []float32{0.5, -1, 0.25, 0, 1}
	q := make([]int16, len(x))
	s := quant(x, q)
	for i, v := range x {
		if math.Abs(float64(float32(q[i])*s-v)) > 1e-3 {
			t.Errorf("%v became %v", v, float32(q[i])*s)
		}
	}
	// nothing, and what is no number, become nothing (and never a crash)
	if quant([]float32{0, 0}, q[:2]) != 0 || quant([]float32{float32(math.NaN()), 1}, q[:2]) != 0 || quant([]float32{float32(math.Inf(1)), 1}, q[:2]) != 0 {
		t.Error("nothing was given a worth")
	}
	// a row summed in whole numbers, of every length (the loop takes eight at once)
	rng := rand.New(rand.NewSource(1))
	for n := 0; n <= 40; n++ {
		w, v := make([]int8, n), make([]int16, n)
		var want int32
		for i := range w {
			w[i], v[i] = int8(rng.Intn(255)-127), int16(rng.Intn(16383)-8191)
			want += int32(w[i]) * int32(v[i])
		}
		if got := dot(w, v); got != want {
			t.Errorf("a row of %d: %d, not %d", n, got, want)
		}
	}
	// the largest row there can be does not run over
	n := 4096
	w, v := make([]int8, n), make([]int16, n)
	for i := range w {
		w[i], v[i] = 127, 8191
	}
	if got := dot(w[:1536], v[:1536]); got != 127*8191*1536 {
		t.Errorf("the largest row of the middle: %d", got)
	}
}

func BenchmarkLMPiece(b *testing.B) {
	// the shape of the model that is meant for the Kindle, with made-up weights: what one piece costs here
	b.Skip("run by hand: go test -run xxx -bench LMPiece (it makes 135 MB)")
}

// A published model, made up: the tensors under the names of the
// transformers library (as BF16, F32 or F16) and a tokenizer.json in the
// published spelling of bytes. Packed, it is the very file WriteLM makes of
// the same numbers.
func TestPackLM(t *testing.T) {
	m, path := madeLM(t, 64)
	want, _ := os.ReadFile(path)
	c := m.Cfg
	dir := t.TempDir()
	// the same numbers as madeLM's, in its order
	rng := rand.New(rand.NewSource(7))
	draw := func(n int, norm bool) []float32 {
		w := make([]float32, n)
		for i := range w {
			if norm {
				w[i] = 1 + float32(rng.NormFloat64())*0.1
			} else {
				w[i] = float32(rng.NormFloat64()) * 0.25
			}
		}
		return w
	}
	type tensor = struct {
		DType string
		Shape []int
		Data  []byte
	}
	tensors := map[string]tensor{}
	f32 := func(name string, shape []int, w []float32) {
		b := make([]byte, len(w)*4)
		for i, v := range w {
			binary.LittleEndian.PutUint32(b[i*4:], math.Float32bits(v))
		}
		tensors[name] = tensor{"F32", shape, b}
	}
	kv := c.KVHeads * (c.Dim / c.Heads)
	f32("model.embed_tokens.weight", []int{c.Vocab, c.Dim}, draw(c.Vocab*c.Dim, false))
	for i := 0; i < c.Layers; i++ {
		p := fmt.Sprintf("model.layers.%d.", i)
		f32(p+"input_layernorm.weight", []int{c.Dim}, draw(c.Dim, true))
		f32(p+"self_attn.q_proj.weight", []int{c.Dim, c.Dim}, draw(c.Dim*c.Dim, false))
		f32(p+"self_attn.k_proj.weight", []int{kv, c.Dim}, draw(kv*c.Dim, false))
		f32(p+"self_attn.v_proj.weight", []int{kv, c.Dim}, draw(kv*c.Dim, false))
		f32(p+"self_attn.o_proj.weight", []int{c.Dim, c.Dim}, draw(c.Dim*c.Dim, false))
		f32(p+"post_attention_layernorm.weight", []int{c.Dim}, draw(c.Dim, true))
		f32(p+"mlp.gate_proj.weight", []int{c.Hidden, c.Dim}, draw(c.Hidden*c.Dim, false))
		f32(p+"mlp.up_proj.weight", []int{c.Hidden, c.Dim}, draw(c.Hidden*c.Dim, false))
		f32(p+"mlp.down_proj.weight", []int{c.Dim, c.Hidden}, draw(c.Dim*c.Hidden, false))
	}
	f32("model.norm.weight", []int{c.Dim}, draw(c.Dim, true))
	model := filepath.Join(dir, "model.safetensors")
	writeTensors(t, model, tensors)
	// the tokeniser, as published: every byte a sign that can be printed
	spell := map[byte]rune{}
	for r, b := range byteOf {
		spell[b] = r
	}
	word := func(b []byte) string {
		var s []rune
		for _, x := range b {
			s = append(s, spell[x])
		}
		return string(s)
	}
	vocab := map[string]int{}
	var added []map[string]any
	for id, tok := range m.Tok.Tokens {
		if id >= c.EOT {
			vocab[string(tok)] = id
			added = append(added, map[string]any{"id": id, "content": string(tok), "special": true})
		} else {
			vocab[word(tok)] = id
		}
	}
	joins := []string{"t h", "th e", word([]byte(" ")) + " the", "i n", "in g", word([]byte(" ")) + " a", "l l", word([]byte{0xc3}) + " " + word([]byte{0xa3})}
	tokJSON := func(merges any, pre string) string {
		b, _ := json.Marshal(map[string]any{"added_tokens": added, "pre_tokenizer": json.RawMessage(pre),
			"model": map[string]any{"type": "BPE", "vocab": vocab, "merges": merges}})
		p := filepath.Join(dir, "tokenizer.json")
		if err := os.WriteFile(p, b, 0o644); err != nil {
			t.Fatal(err)
		}
		return p
	}
	pre := `{"type":"Sequence","pretokenizers":[{"type":"Digits","individual_digits":true},{"type":"ByteLevel","add_prefix_space":false,"trim_offsets":true,"use_regex":true}]}`
	out := filepath.Join(dir, "out.ktm")
	said, err := PackLM(model, tokJSON(joins, pre), out, LMShape{Name: "made up", Heads: 4, Ctx: 64})
	if err != nil {
		t.Fatal(err)
	}
	got, _ := os.ReadFile(out)
	if !bytes.Equal(got, want) {
		t.Errorf("packed from the published files: %d bytes, written directly: %d, and they differ", len(got), len(want))
	}
	if !strings.Contains(said, "2 layers of 32 (4 heads, 2 of keys), middle 48") || !strings.Contains(said, "8 joins, figures singly true") {
		t.Errorf("it says: %s", said)
	}
	// the joins as pairs (the newer spelling of the same file), and figures kept together
	var pairs [][2]string
	for _, j := range joins {
		a, b, _ := strings.Cut(j, " ")
		pairs = append(pairs, [2]string{a, b})
	}
	if _, err := PackLM(model, tokJSON(pairs, `{"type":"ByteLevel","add_prefix_space":false}`), out, LMShape{Name: "made up", Heads: 4, Ctx: 64}); err != nil {
		t.Fatal(err)
	}
	if lm, err := OpenLM(out); err != nil || lm.Tok.Digits || string(lm.Tok.Decode(lm.Tok.Encode("then the thing"))) != "then the thing" {
		t.Errorf("with the joins as pairs: %v", err)
	} else {
		lm.Close()
	}
	// what it can't make a model of, said in words, and no file left
	for name, c := range map[string]struct {
		tok   string
		shape LMShape
		why   string
	}{
		"another tokeniser":     {`{"model":{"type":"WordPiece","vocab":{}}}`, LMShape{Heads: 4}, "byte-level BPE is read"},
		"a leading space":       {`{"pre_tokenizer":{"type":"ByteLevel","add_prefix_space":true},"model":{"type":"BPE","vocab":{}}}`, LMShape{Heads: 4}, "another way"},
		"heads that do not fit": {"", LMShape{Heads: 5}, "heads do not go"},
		"no json":               {"{", LMShape{Heads: 4}, "can't be read"},
	} {
		p := tokJSON(joins, pre)
		if c.tok != "" {
			os.WriteFile(p, []byte(c.tok), 0o644)
		}
		bad := filepath.Join(dir, "bad.ktm")
		if _, err := PackLM(model, p, bad, c.shape); err == nil || !strings.Contains(err.Error(), c.why) {
			t.Errorf("%s: %v", name, err)
		}
		if _, err := os.Stat(bad); err == nil {
			t.Errorf("%s left a file", name)
		}
	}
	// a join that names a piece the list has not; a model without a table; no talk signs
	if _, err := PackLM(model, tokJSON(append([]string{"q q"}, joins...), pre), out, LMShape{Heads: 4}); err == nil || !strings.Contains(err.Error(), "names a piece") {
		t.Errorf("a join of pieces that are not there: %v", err)
	}
	delete(tensors, "model.layers.1.mlp.up_proj.weight")
	writeTensors(t, model, tensors)
	if _, err := PackLM(model, tokJSON(joins, pre), out, LMShape{Heads: 4}); err == nil {
		t.Error("a model without one of its tables was packed")
	}
	if _, err := os.Stat(out); err == nil {
		t.Error("a model without one of its tables left a file")
	}
	added = added[:1]
	if _, err := PackLM(model, tokJSON(joins, pre), out, LMShape{Heads: 4}); err == nil || !strings.Contains(err.Error(), "im_start") {
		t.Errorf("a model that does not talk in turns: %v", err)
	}
	// every byte has its sign, and comes back from it
	if len(byteOf) != 256 {
		t.Errorf("%d bytes have a sign", len(byteOf))
	}
	if b, ok := pieceBytes("Ġthe"); !ok || string(b) != " the" {
		t.Errorf("Ġthe is %q", b)
	}
	if b, ok := pieceBytes("Ċ"); !ok || string(b) != "\n" {
		t.Errorf("Ċ is %q", b)
	}
	if _, ok := pieceBytes("日"); ok {
		t.Error("a sign that is no byte was taken for one")
	}
}

// A beginning said before is not read again: kept while the program lives,
// and from disk when it comes back. The answer is the very same either way.
func TestLMKeepsABeginning(t *testing.T) {
	m, _ := madeLM(t, 96)
	one, first := m.Chat("You are a small pet.", "the thing")
	two, _ := m.Chat("You are a small pet.", "all in a hall")
	fresh := func(prompt []int) Reply {
		m.Reset()
		r, err := m.Say(prompt, Sampling{Max: 8}, nil)
		if err != nil {
			t.Fatal(err)
		}
		return r
	}
	want1, want2 := fresh(one), fresh(two)
	if want1.Kept != 0 || want1.In != len(one) {
		t.Errorf("from nothing it kept %d and read %d of %d", want1.Kept, want1.In, len(one))
	}
	// asked the second question after the first: the beginning is kept
	m.Reset()
	m.Say(one, Sampling{Max: 8}, nil)
	got, err := m.Say(two, Sampling{Max: 8}, nil)
	if err != nil {
		t.Fatal(err)
	}
	if got.Text != want2.Text || got.Kept < first || got.In != len(two)-got.Kept {
		t.Errorf("after another question: %q (kept %d of a beginning of %d, read %d), from nothing %q", got.Text, got.Kept, first, got.In, want2.Text)
	}
	// the same question again: only its last piece is read
	again, _ := m.Say(two, Sampling{Max: 8}, nil)
	if again.Text != want2.Text || again.In != 1 {
		t.Errorf("the same again: %q, read %d pieces", again.Text, again.In)
	}
	// a question that shares nothing
	other, _ := m.Chat("", "hall")
	alone := fresh(other)
	m.Say(one, Sampling{Max: 8}, nil)
	if r, _ := m.Say(other, Sampling{Max: 8}, nil); r.Text != alone.Text || r.Kept > 2 {
		t.Errorf("another talk altogether: %q (kept %d), from nothing %q", r.Text, r.Kept, alone.Text)
	}
	if _, err := m.Say(nil, Sampling{}, nil); err == nil {
		t.Error("nothing asked, and it answered")
	}
	// written down and taken up by a model opened anew
	m.Reset()
	m.Feed(one)
	var kept bytes.Buffer
	if err := m.Snapshot(&kept, first); err != nil {
		t.Fatal(err)
	}
	if err := m.Snapshot(&bytes.Buffer{}, len(one)+1); err == nil {
		t.Error("more pieces than it holds were written down")
	}
	if err := m.Snapshot(&bytes.Buffer{}, 0); err == nil {
		t.Error("a beginning of nothing was written down")
	}
	m2, _ := madeLM(t, 96)
	if err := m2.Restore(kept.Bytes()); err != nil {
		t.Fatal(err)
	}
	if m2.Pos() != first {
		t.Fatalf("it took up %d pieces of %d", m2.Pos(), first)
	}
	r, err := m2.Say(two, Sampling{Max: 8}, nil)
	if err != nil || r.Text != want2.Text || r.Kept != first {
		t.Errorf("from the kept beginning: %q (kept %d, %v), from nothing %q", r.Text, r.Kept, err, want2.Text)
	}
	// a damaged one, one of another model, one of nothing: refused, and what it holds stays
	held := m2.Pos()
	other96, _ := madeLM(t, 64) // (another shape: it holds less)
	for name, bad := range map[string][]byte{"empty": nil, "cut": kept.Bytes()[:kept.Len()-4], "long": append(append([]byte{}, kept.Bytes()...), 0),
		"other": []byte("KTS1 and then something else entirely, long enough to be read")} {
		if err := m2.Restore(bad); err == nil || m2.Pos() != held {
			t.Errorf("a %s beginning: %v, and it holds %d", name, err, m2.Pos())
		}
	}
	if err := other96.Restore(kept.Bytes()); err == nil {
		t.Error("a beginning of another model was taken up")
	}
}

// A model of chance in a real shape: written, opened, and it runs.
func TestMadeUpLM(t *testing.T) {
	path := filepath.Join(t.TempDir(), "made.ktm")
	c := Shapes["small"]
	if err := WriteMadeUpLM(path, c, 1); err != nil {
		t.Fatal(err)
	}
	st, _ := os.Stat(path)
	if st.Size() < c.Size() || st.Size() > c.Size()+200000 {
		t.Errorf("the file is %d bytes, its weights %d", st.Size(), c.Size())
	}
	m, err := OpenLM(path)
	if err != nil {
		t.Fatal(err)
	}
	defer m.Close()
	chat, _ := m.Chat("You are a pet.", "hello there")
	r, err := m.Say(chat, Sampling{Max: 6, Temp: 0.8, Seed: 2}, nil)
	if err != nil || r.Out == 0 {
		t.Errorf("it said %q (%d pieces): %v", r.Text, r.Out, err)
	}
	for _, v := range m.Logits() {
		if v != v || v > 1e6 || v < -1e6 {
			t.Fatalf("its scores are no numbers: %v", v)
		}
	}
	for name, c := range Shapes {
		if err := c.check(); err != nil {
			t.Errorf("the shape %s: %v", name, err)
		}
	}
	if c := Shapes["smollm2-135m"]; c.Size() < 130e6 || c.Size() > 140e6 {
		t.Errorf("SmolLM2-135M's weights would be %d bytes", c.Size())
	}
	if err := WriteMadeUpLM(filepath.Join(t.TempDir(), "x.ktm"), LMConfig{}, 1); err == nil {
		t.Error("a model of no shape was written")
	}
}

// The team: every part is done exactly once, whatever the helpers were
// doing (looking for work, or asleep), thousands of times over; and they go
// home when told.
func TestTeam(t *testing.T) {
	old := teamStays
	teamStays = 200 * time.Microsecond // (so that they fall asleep between two runs here)
	defer func() { teamStays = old }()
	for _, helpers := range []int{1, 3, 7} {
		tm := newTeam(helpers)
		done := make([]int32, helpers+1)
		for round := 0; round < 3000; round++ {
			tm.run(func(part int) { atomic.AddInt32(&done[part], 1) })
			if round%500 == 499 {
				time.Sleep(3 * time.Millisecond) // asleep, all of them
			}
			if round%97 == 0 {
				time.Sleep(150 * time.Microsecond) // just about to fall asleep
			}
		}
		for part, n := range done {
			if n != 3000 {
				t.Errorf("with %d helpers, part %d was done %d times of 3000", helpers, part, n)
			}
		}
		before := runtime.NumGoroutine()
		tm.close()
		tm.close() // (twice is once)
		for i := 0; i < 200 && runtime.NumGoroutine() > before-helpers; i++ {
			time.Sleep(time.Millisecond)
		}
		if now := runtime.NumGoroutine(); now > before-helpers {
			t.Errorf("%d helpers were sent home, and %d of them stay", helpers, helpers-(before-now))
		}
	}
}

// Helpers that get no processor hold nobody up: their parts are done all the
// same, once each, and so it stays when they come in the middle of it.
func TestTeamWaitsForNobodyWhoHasntBegun(t *testing.T) {
	const helpers = 3
	tm := &team{taken: make([]atomic.Uint32, helpers), asleep: make([]atomic.Bool, helpers), wake: make([]chan struct{}, helpers), stay: teamStays}
	for i := range tm.wake {
		tm.wake[i] = make(chan struct{}, 1)
	}
	done := make([]int32, helpers+1)
	work := func(part int) { atomic.AddInt32(&done[part], 1) }
	over := make(chan struct{})
	go func() {
		defer close(over)
		for round := 0; round < 4000; round++ {
			if round >= 1000 && round%1000 == 0 { // one more has come
				go tm.help(round/1000 - 1)
			}
			tm.run(work)
		}
	}()
	select {
	case <-over:
	case <-time.After(30 * time.Second):
		t.Fatalf("it waits for a helper that never began: %v", done)
	}
	for part, n := range done {
		if n != 4000 {
			t.Errorf("part %d was done %d times of 4000", part, n)
		}
	}
	tm.close()
}

// A table worked by the team is the table worked by one, to the last bit.
func TestTeamGivesTheSameTables(t *testing.T) {
	path := filepath.Join(t.TempDir(), "m.ktm")
	c := Shapes["small"]
	c.Dim, c.Hidden, c.Vocab = 256, 512, 2048 // (tables large enough to be shared)
	c.Heads, c.KVHeads = 4, 2
	if err := WriteMadeUpLM(path, c, 9); err != nil {
		t.Fatal(err)
	}
	run := func(alone bool) []float32 {
		m, err := OpenLM(path)
		if err != nil {
			t.Fatal(err)
		}
		defer m.Close()
		if alone {
			m.team.close()
			m.team = nil
		} else if m.team == nil {
			m.team = newTeam(3) // (a computer with one processor still tries the team)
			m.cpus = 4
		}
		if err := m.Feed([]int{5, 77, 300, 1999, 4, 4, 12}); err != nil {
			t.Fatal(err)
		}
		return append([]float32{}, m.Logits()...)
	}
	one, many := run(true), run(false)
	for i := range one {
		if one[i] != many[i] {
			t.Fatalf("piece %d scores %v alone and %v with the team", i, one[i], many[i])
		}
	}
}

// fexp against the careful one, over all it is asked for.
func TestFexp(t *testing.T) {
	worst := 0.0
	for x := float32(-87); x <= 88; x += 0.0137 {
		want := math.Exp(float64(x))
		got := float64(fexp(x))
		if off := math.Abs(got-want) / want; off > worst {
			worst = off
		}
	}
	if worst > 3e-7 {
		t.Errorf("fexp is off by %.2g of the value at worst", worst)
	}
	if fexp(0) != 1 || fexp(-200) != 0 || fexp(500) != math.MaxFloat32 {
		t.Errorf("fexp(0) = %v, fexp(-200) = %v, fexp(500) = %v", fexp(0), fexp(-200), fexp(500))
	}
	if v := fexp(float32(math.NaN())); v != 0 {
		t.Errorf("fexp(no number) = %v", v)
	}
	// what it is used for: a gate that is far shut or far open stays a number
	for _, g := range []float32{-1000, -90, -30, 0, 30, 90, 1000} {
		if v := g / (1 + fexp(-g)); v != v || math.IsInf(float64(v), 0) {
			t.Errorf("the gate at %v gives %v", g, v)
		}
	}
}
