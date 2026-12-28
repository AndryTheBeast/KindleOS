package tiny

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"os"
	"strings"
)

func float32frombits(b uint32) float32 { return math.Float32frombits(b) }

// halfToFloat reads a 16-bit float.
func halfToFloat(h uint16) float32 {
	sign := uint32(h>>15) << 31
	exp := uint32(h>>10) & 0x1f
	man := uint32(h) & 0x3ff
	switch {
	case exp == 0 && man == 0:
		return math.Float32frombits(sign)
	case exp == 0: // very small
		for man&0x400 == 0 {
			man <<= 1
			exp--
		}
		exp++
		man &= 0x3ff
	case exp == 31:
		return math.Float32frombits(sign | 0x7f800000 | man<<13)
	}
	return math.Float32frombits(sign | (exp+112)<<23 | man<<13)
}

// tokenizerFile is what is needed of a tokenizer.json.
type tokenizerFile struct {
	Normalizer struct {
		Type         string `json:"type"`
		Lowercase    *bool  `json:"lowercase"`
		StripAccents *bool  `json:"strip_accents"`
	} `json:"normalizer"`
	PreTokenizer json.RawMessage `json:"pre_tokenizer"`
	Model        struct {
		Type   string          `json:"type"`
		Unk    string          `json:"unk_token"`
		Prefix string          `json:"continuing_subword_prefix"`
		Vocab  map[string]int  `json:"vocab"`
		Merges json.RawMessage `json:"merges"`
	} `json:"model"`
	Added []struct {
		ID      int    `json:"id"`
		Content string `json:"content"`
		Special bool   `json:"special"`
	} `json:"added_tokens"`
}

func readTokenizer(path string) (*tokenizerFile, error) {
	b, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	var t tokenizerFile
	if err := json.Unmarshal(b, &t); err != nil {
		return nil, fmt.Errorf("tiny: %s can't be read: %w", path, err)
	}
	return &t, nil
}

// PackEmbedder makes the Kindle's file of a meaning model from the two files
// its makers publish: model.safetensors (one tensor "embeddings" of int8,
// words × dim) and tokenizer.json (WordPiece). It says what it made.
func PackEmbedder(model, tokenizer, out string) (string, error) {
	tk, err := readTokenizer(tokenizer)
	if err != nil {
		return "", err
	}
	if tk.Model.Type != "WordPiece" || tk.Model.Prefix != "" && tk.Model.Prefix != "##" {
		return "", fmt.Errorf("tiny: this tokeniser is a %s (pieces after the first begin with %q): only WordPiece with ## is read", tk.Model.Type, tk.Model.Prefix)
	}
	ts, err := OpenTensors(model)
	if err != nil {
		return "", err
	}
	defer ts.Close()
	raw, info, err := ts.Bytes("embeddings")
	if err != nil {
		return "", err
	}
	if info.DType != "I8" || len(info.Shape) != 2 {
		return "", fmt.Errorf("tiny: the model's numbers are %s of shape %v: one table of int8 is read", info.DType, info.Shape)
	}
	n, dim := info.Shape[0], info.Shape[1]
	pieces := make([]string, n)
	seen := make([]bool, n)
	for w, id := range tk.Model.Vocab {
		if id < 0 || id >= n {
			return "", fmt.Errorf("tiny: the word %q has row %d, and the model has %d rows", w, id, n)
		}
		pieces[id], seen[id] = w, true
	}
	for _, a := range tk.Added { // (words added later take the rows after the list's)
		if a.ID >= 0 && a.ID < n && !seen[a.ID] {
			pieces[a.ID], seen[a.ID] = a.Content, true
		}
	}
	matrix := make([]int8, len(raw))
	for i, b := range raw {
		matrix[i] = int8(b)
	}
	// the word for "unknown" and rows without a word mean nothing: nobody finds them
	for i := range pieces {
		if !seen[i] || pieces[i] == tk.Model.Unk {
			pieces[i] = fmt.Sprintf("\x00unused%d", i)
		}
	}
	var flags byte
	if tk.Normalizer.Lowercase == nil || *tk.Normalizer.Lowercase {
		flags |= EmbedLower
		// (accents go with the small letters unless the file says otherwise)
		if tk.Normalizer.StripAccents == nil || *tk.Normalizer.StripAccents {
			flags |= EmbedNoMarks
		}
	} else if tk.Normalizer.StripAccents != nil && *tk.Normalizer.StripAccents {
		flags |= EmbedNoMarks
	}
	f, err := os.Create(out)
	if err != nil {
		return "", err
	}
	if err := WriteEmbedder(f, pieces, matrix, dim, flags); err != nil {
		f.Close()
		os.Remove(out)
		return "", err
	}
	if err := f.Close(); err != nil {
		return "", err
	}
	st, _ := os.Stat(out)
	return fmt.Sprintf("%d pieces of words, %d numbers each, %.1f MB; small letters %v, accents taken off %v", n, dim, float64(st.Size())/1e6, flags&EmbedLower != 0, flags&EmbedNoMarks != 0), nil
}

// ---- the speaking model

// byteOf turns the published spelling of a byte-level piece (GPT-2's: every
// byte is one sign that can be printed) back into its bytes.
var byteOf = func() map[rune]byte {
	m := map[rune]byte{}
	n := 0
	for b := 0; b < 256; b++ {
		if b >= 33 && b <= 126 || b >= 161 && b <= 172 || b >= 174 {
			m[rune(b)] = byte(b)
		} else {
			m[rune(256+n)] = byte(b)
			n++
		}
	}
	return m
}()

func pieceBytes(s string) ([]byte, bool) {
	out := make([]byte, 0, len(s))
	for _, r := range s {
		b, ok := byteOf[r]
		if !ok {
			return nil, false
		}
		out = append(out, b)
	}
	return out, true
}

// LMShape is what a model's published tensors do not say by themselves.
type LMShape struct {
	Name  string
	Heads int     // 0: 9, SmolLM2-135M's
	Ctx   int     // 0: 512 pieces (on the Kindle each piece held costs memory)
	Eps   float32 // 0: 1e-5
	Theta float64 // 0: 100000
}

// PackLM makes the Kindle's file of a speaking model from the two files its
// makers publish: model.safetensors (a Llama-style decoder under the names
// of the transformers library) and tokenizer.json (byte-level BPE). The
// model's shape is read off its tensors. It says what it made.
func PackLM(model, tokenizer, out string, shape LMShape) (string, error) {
	tk, err := readTokenizer(tokenizer)
	if err != nil {
		return "", err
	}
	if tk.Model.Type != "BPE" {
		return "", fmt.Errorf("tiny: this tokeniser is a %s: byte-level BPE is read", tk.Model.Type)
	}
	if !bytes.Contains(tk.PreTokenizer, []byte(`"ByteLevel"`)) || bytes.Contains(bytes.ReplaceAll(tk.PreTokenizer, []byte(" "), nil), []byte(`"add_prefix_space":true`)) {
		return "", errors.New("tiny: this tokeniser cuts words another way than byte-level BPE without a leading space")
	}
	digits := bytes.Contains(bytes.ReplaceAll(tk.PreTokenizer, []byte(" "), nil), []byte(`"individual_digits":true`))
	ts, err := OpenTensors(model)
	if err != nil {
		return "", err
	}
	defer ts.Close()
	pre := ""
	if _, ok := ts.List["model.embed_tokens.weight"]; ok {
		pre = "model."
	} else if _, ok := ts.List["embed_tokens.weight"]; !ok {
		return "", errors.New("tiny: this is no Llama-style decoder as the transformers library names it (no embed_tokens.weight)")
	}
	dims := func(name string) []int { return ts.List[pre+name].Shape }
	emb := dims("embed_tokens.weight")
	gate, kp := dims("layers.0.mlp.gate_proj.weight"), dims("layers.0.self_attn.k_proj.weight")
	if len(emb) != 2 || len(gate) != 2 || len(kp) != 2 {
		return "", errors.New("tiny: the model's tables have another form than a Llama-style decoder's")
	}
	c := LMConfig{Name: shape.Name, Vocab: emb[0], Dim: emb[1], Hidden: gate[0], Heads: shape.Heads, Ctx: shape.Ctx, Eps: shape.Eps, Theta: shape.Theta}
	for {
		if _, ok := ts.List[fmt.Sprintf("%slayers.%d.self_attn.q_proj.weight", pre, c.Layers)]; !ok {
			break
		}
		c.Layers++
	}
	if c.Heads == 0 {
		c.Heads = 9
	}
	if c.Ctx == 0 {
		c.Ctx = 512
	}
	if c.Eps == 0 {
		c.Eps = 1e-5
	}
	if c.Theta == 0 {
		c.Theta = 100000
	}
	if c.Dim%c.Heads != 0 || kp[0]%(c.Dim/c.Heads) != 0 {
		return "", fmt.Errorf("tiny: %d heads do not go into tables of %d and %d", c.Heads, c.Dim, kp[0])
	}
	c.KVHeads = kp[0] / (c.Dim / c.Heads)
	// the pieces, by their number
	tokens := make([][]byte, c.Vocab)
	special := map[string]int{}
	for _, a := range tk.Added {
		if a.ID < 0 || a.ID >= c.Vocab {
			return "", fmt.Errorf("tiny: the piece %q has number %d, and the model has %d", a.Content, a.ID, c.Vocab)
		}
		tokens[a.ID], special[a.Content] = []byte(a.Content), a.ID
	}
	ids := make(map[string]int32, len(tk.Model.Vocab))
	for s, id := range tk.Model.Vocab {
		if id < 0 || id >= c.Vocab {
			return "", fmt.Errorf("tiny: the piece %q has number %d, and the model has %d", s, id, c.Vocab)
		}
		ids[s] = int32(id)
		if tokens[id] != nil {
			continue // (one of the added ones, spelled as it is)
		}
		b, ok := pieceBytes(s)
		if !ok {
			return "", fmt.Errorf("tiny: the piece %q is not spelled in bytes", s)
		}
		tokens[id] = b
	}
	for id, t := range tokens {
		if t == nil {
			tokens[id] = []byte(fmt.Sprintf("\x00unused%d", id))
		}
	}
	var ok bool
	if c.Start, ok = special["<|im_start|>"]; !ok {
		return "", errors.New("tiny: the tokeniser has no <|im_start|>: this model does not talk in turns")
	}
	if c.End, ok = special["<|im_end|>"]; !ok {
		return "", errors.New("tiny: the tokeniser has no <|im_end|>")
	}
	if c.EOT, ok = special["<|endoftext|>"]; !ok {
		c.EOT = c.End
	}
	// the joins, in their order: either "a b" or ["a", "b"]
	var pairs [][2]string
	var asText []string
	if err := json.Unmarshal(tk.Model.Merges, &asText); err == nil {
		for _, m := range asText {
			a, b, found := strings.Cut(m, " ")
			if !found {
				return "", fmt.Errorf("tiny: the join %q has no two halves", m)
			}
			pairs = append(pairs, [2]string{a, b})
		}
	} else if err := json.Unmarshal(tk.Model.Merges, &pairs); err != nil {
		return "", errors.New("tiny: the tokeniser's joins can't be read")
	}
	merges := make([][3]int32, 0, len(pairs))
	for _, p := range pairs {
		a, okA := ids[p[0]]
		b, okB := ids[p[1]]
		to, okTo := ids[p[0]+p[1]]
		if !okA || !okB || !okTo {
			return "", fmt.Errorf("tiny: the join of %q and %q names a piece the list has not", p[0], p[1])
		}
		merges = append(merges, [3]int32{a, b, to})
	}
	bpe, err := NewBPE(tokens, merges, digits)
	if err != nil {
		return "", err
	}
	if err := c.check(); err != nil {
		return "", err
	}
	// the tables, in the file's order, under the names the makers gave them
	names := map[string]string{"embed": "embed_tokens.weight", "norm": "norm.weight",
		"norm1": "input_layernorm.weight", "norm2": "post_attention_layernorm.weight",
		"q": "self_attn.q_proj.weight", "k": "self_attn.k_proj.weight", "v": "self_attn.v_proj.weight", "o": "self_attn.o_proj.weight",
		"gate": "mlp.gate_proj.weight", "up": "mlp.up_proj.weight", "down": "mlp.down_proj.weight"}
	err = WriteLM(out, c, bpe.Bytes(merges), func(name string, rows, cols int) ([]float32, error) {
		full := pre + names[name]
		if at := strings.LastIndexByte(name, '.'); at >= 0 { // layers.N.q
			full = pre + name[:at+1] + names[name[at+1:]]
		}
		w, dims, err := ts.Floats(full)
		if err != nil {
			return nil, err
		}
		n := 1
		for _, d := range dims {
			n *= d
		}
		if n != rows*cols || len(dims) == 2 && (dims[0] != rows || dims[1] != cols) {
			return nil, fmt.Errorf("tiny: %s is %v, and %d × %d was expected", full, dims, rows, cols)
		}
		return w, nil
	})
	if err != nil {
		return "", err
	}
	st, _ := os.Stat(out)
	return fmt.Sprintf("%d layers of %d (%d heads, %d of keys), middle %d, %d pieces (%d joins, figures singly %v), holds %d pieces at once, %.1f MB",
		c.Layers, c.Dim, c.Heads, c.KVHeads, c.Hidden, c.Vocab, len(merges), digits, c.Ctx, float64(st.Size())/1e6), nil
}
