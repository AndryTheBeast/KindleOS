package tiny

import (
	"bytes"
	"encoding/binary"
	"encoding/json"
	"math"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"testing"
)

// writeTensors writes a safetensors file of made-up tensors.
func writeTensors(t *testing.T, path string, tensors map[string]struct {
	DType string
	Shape []int
	Data  []byte
}) {
	t.Helper()
	names := make([]string, 0, len(tensors))
	for n := range tensors {
		names = append(names, n)
	}
	sort.Strings(names)
	head := map[string]any{"__metadata__": map[string]string{"made": "for a test"}}
	var data []byte
	for _, n := range names {
		x := tensors[n]
		head[n] = map[string]any{"dtype": x.DType, "shape": x.Shape, "data_offsets": []int{len(data), len(data) + len(x.Data)}}
		data = append(data, x.Data...)
	}
	h, _ := json.Marshal(head)
	out := binary.LittleEndian.AppendUint64(nil, uint64(len(h)))
	out = append(append(out, h...), data...)
	if err := os.WriteFile(path, out, 0o644); err != nil {
		t.Fatal(err)
	}
}

type madeTensor = struct {
	DType string
	Shape []int
	Data  []byte
}

// A made-up meaning model of 8 numbers a word: plumbing on the first, pets
// on the second, the garden on the third.
var madeWords = []struct {
	w string
	v [8]int8
}{
	{"[UNK]", [8]int8{90, 90, 90, 90, 90, 90, 90, 90}},
	{"the", [8]int8{1, 1, 1, 0, 0, 0, 0, 2}},
	{"tap", [8]int8{100, 0, 5, 0, 0, 0, 0, 0}},
	{"leak", [8]int8{110, 0, 0, 0, 10, 0, 0, 0}},
	{"##ing", [8]int8{0, 0, 0, 0, 3, 0, 0, 0}},
	{"plumber", [8]int8{120, 0, 0, 0, 0, 5, 0, 0}},
	{"water", [8]int8{80, 0, 30, 0, 0, 0, 0, 0}},
	{"pipe", [8]int8{105, 0, 0, 0, 0, 0, 0, 0}},
	{"cat", [8]int8{0, 110, 0, 0, 0, 0, 4, 0}},
	{"dog", [8]int8{0, 115, 0, 0, 0, 0, 0, 0}},
	{"pet", [8]int8{0, 100, 0, 0, 0, 0, 0, 0}},
	{"##s", [8]int8{0, 0, 0, 0, 0, 0, 0, 1}},
	{"garden", [8]int8{0, 0, 120, 0, 0, 0, 0, 0}},
	{"lemon", [8]int8{0, 0, 100, 20, 0, 0, 0, 0}},
	{"tree", [8]int8{0, 0, 110, 0, 0, 0, 0, 0}},
	{"cafe", [8]int8{0, 0, 0, 100, 0, 0, 0, 0}},
	{"!", [8]int8{0, 0, 0, 0, 0, 0, 0, 1}},
	{"水", [8]int8{80, 0, 30, 0, 0, 0, 0, 0}},
}

func madeEmbedder(t *testing.T, flags byte) (*Embedder, []byte) {
	t.Helper()
	var pieces []string
	var matrix []int8
	for _, w := range madeWords {
		pieces = append(pieces, w.w)
		matrix = append(matrix, w.v[:]...)
	}
	var b bytes.Buffer
	if err := WriteEmbedder(&b, pieces, matrix, 8, flags); err != nil {
		t.Fatal(err)
	}
	e, err := NewEmbedder(bytes.NewReader(b.Bytes()), int64(b.Len()))
	if err != nil {
		t.Fatal(err)
	}
	return e, b.Bytes()
}

func cos(a, b []float32) float64 {
	var s float64
	for i := range a {
		s += float64(a[i]) * float64(b[i])
	}
	return s
}

func TestEmbedder(t *testing.T) {
	e, file := madeEmbedder(t, EmbedLower|EmbedNoMarks)
	if e.Dim != 8 || e.Words != len(madeWords) {
		t.Fatalf("%d numbers, %d words", e.Dim, e.Words)
	}
	row := func(w string) int {
		for i, m := range madeWords {
			if m.w == w {
				return i
			}
		}
		t.Fatalf("no word %q", w)
		return -1
	}
	// cut as the model's own tokeniser cuts: small letters, signs alone, the
	// longest pieces, a word with an unknown part left out as a whole
	for text, want := range map[string][]string{
		"The tap is leaking!":        {"the", "tap", "leak", "##ing", "!"},
		"PETS, cats & dogs":          {"pet", "##s", "cat", "##s", "dog", "##s"},
		"tapx leaks":                 {"leak", "##s"}, // "tapx": no piece "##x"
		"Café\u0301 CAFÉ cafe\u0301": {"cafe", "cafe", "cafe"},
		"水pipe水":                     {"水", "pipe", "水"},
		"the\x00 tap\u200b":          {"the", "tap"}, // signs that show nothing go
		"":                           nil,
		"zzz qqq":                    nil,
		strings.Repeat("a", 300):     nil,
	} {
		var wantRows []int
		for _, w := range want {
			wantRows = append(wantRows, row(w))
		}
		got := e.Pieces(text)
		if len(got) != len(wantRows) {
			t.Errorf("%q: pieces %v, not %v", text, got, wantRows)
			continue
		}
		for i := range got {
			if got[i] != wantRows[i] {
				t.Errorf("%q: pieces %v, not %v", text, got, wantRows)
				break
			}
		}
	}
	vec := func(text string) []float32 {
		v, n, err := e.Embed(text)
		if err != nil || n == 0 {
			t.Fatalf("%q: %v, %d pieces", text, err, n)
		}
		var sq float64
		for _, x := range v {
			sq += float64(x) * float64(x)
		}
		if math.Abs(sq-1) > 1e-5 {
			t.Errorf("%q: its meaning has length %v, not 1", text, math.Sqrt(sq))
		}
		return v
	}
	// what a text means: near to what is about the same, far from the rest
	tap, plumb, pets, garden := vec("the leaking tap"), vec("plumber, water pipe"), vec("my cat and the dog"), vec("a lemon tree in the garden")
	if cos(tap, plumb) < 0.9 || cos(tap, pets) > 0.2 || cos(tap, garden) > 0.3 || cos(pets, garden) > 0.2 {
		t.Errorf("tap~plumber %.2f, tap~pets %.2f, tap~garden %.2f, pets~garden %.2f", cos(tap, plumb), cos(tap, pets), cos(tap, garden), cos(pets, garden))
	}
	// the order of the words changes nothing, nor does saying one twice change much
	if c := cos(vec("tap water"), vec("water tap")); c < 0.99999 {
		t.Errorf("two orders of the same words: %v", c)
	}
	// nothing the model knows: no meaning, and no error
	if v, n, err := e.Embed("zzz qqq"); v != nil || n != 0 || err != nil {
		t.Errorf("unknown words: %v, %d, %v", v, n, err)
	}
	// kept as one byte a number, it is still as near to the others
	qa, qb, qc := Quant(tap), Quant(plumb), Quant(pets)
	if n := Near(qa, qb); n < 0.9 {
		t.Errorf("kept small, tap~plumber is %.2f", n)
	}
	if n := Near(qa, qc); n > 0.2 {
		t.Errorf("kept small, tap~pets is %.2f", n)
	}
	if n := Near(qa, qa); math.Abs(float64(n)-1) > 1e-6 {
		t.Errorf("a meaning is %.4f near to itself", n)
	}
	if Near(qa, qb[:4]) != 0 || Near(nil, nil) != 0 || Near(make([]int8, 8), qa) != 0 {
		t.Error("two meanings of two lengths, or an empty one, are said to be near")
	}
	// accents kept, when the model wants them: "café" is then another word than "cafe"
	keep, _ := madeEmbedder(t, EmbedLower)
	if got := keep.Pieces("Café cafe"); len(got) != 1 || got[0] != row("cafe") {
		t.Errorf("accents kept: %v", got)
	}
	// big and small letters kept: "The" is then unknown
	exact, _ := madeEmbedder(t, 0)
	if got := exact.Pieces("The the"); len(got) != 1 {
		t.Errorf("letters kept as written: %v", got)
	}

	// a file that is not one is refused, and never crashes
	for name, bad := range map[string][]byte{
		"empty": nil, "short": file[:10], "cut": file[:len(file)-1], "long": append(append([]byte{}, file...), 0),
		"other":    []byte("GGUF and then a good deal more than fifteen bytes of something else"),
		"no words": append([]byte("KTE1\x03\x08\x00\x00\x00\x00\x00"), file[11:]...),
		"a row past the end": func() []byte {
			b := append([]byte{}, file...)
			binary.LittleEndian.PutUint32(b[15+(len(madeWords)+1)*4:], 9999)
			return b
		}(),
		"offsets backwards": func() []byte {
			b := append([]byte{}, file...)
			binary.LittleEndian.PutUint32(b[15+4:], 0xfffffff0)
			return b
		}(),
	} {
		if e, err := NewEmbedder(bytes.NewReader(bad), int64(len(bad))); err == nil || e != nil {
			t.Errorf("a %s file was read as a meaning model", name)
		}
	}
	if err := WriteEmbedder(&bytes.Buffer{}, []string{"a", "a"}, make([]int8, 16), 8, 0); err == nil {
		t.Error("a word twice in the list was written")
	}
	if err := WriteEmbedder(&bytes.Buffer{}, []string{"a", "b"}, make([]int8, 15), 8, 0); err == nil {
		t.Error("rows that are not whole were written")
	}
}

// The model's makers publish two files; the Kindle's one is made of them.
func TestPackEmbedder(t *testing.T) {
	dir := t.TempDir()
	vocab := map[string]int{}
	var data []byte
	for i, w := range madeWords {
		vocab[w.w] = i
		for _, x := range w.v {
			data = append(data, byte(x))
		}
	}
	// (one row more than words: such a row is never found)
	data = append(data, 9, 9, 9, 9, 9, 9, 9, 9)
	writeTensors(t, filepath.Join(dir, "model.safetensors"), map[string]madeTensor{"embeddings": {"I8", []int{len(madeWords) + 1, 8}, data}})
	tok := func(model string, lower any) string {
		b, _ := json.Marshal(map[string]any{
			"normalizer": map[string]any{"type": "BertNormalizer", "lowercase": lower, "strip_accents": nil},
			"model":      map[string]any{"type": model, "unk_token": "[UNK]", "continuing_subword_prefix": "##", "vocab": vocab},
		})
		p := filepath.Join(dir, "tokenizer-"+model+".json")
		os.WriteFile(p, b, 0o644)
		return p
	}
	out := filepath.Join(dir, "meaning.kte")
	said, err := PackEmbedder(filepath.Join(dir, "model.safetensors"), tok("WordPiece", true), out)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(said, "19 pieces of words, 8 numbers each") || !strings.Contains(said, "accents taken off true") {
		t.Errorf("it says: %s", said)
	}
	e, err := OpenEmbedder(out)
	if err != nil {
		t.Fatal(err)
	}
	defer e.Close()
	direct, _ := madeEmbedder(t, EmbedLower|EmbedNoMarks)
	for _, text := range []string{"The leaking tap!", "CAFÉ", "pets"} {
		a, na, _ := e.Embed(text)
		b, nb, _ := direct.Embed(text)
		if na != nb || na == 0 || cos(a, b) < 0.99999 {
			t.Errorf("%q: packed and written directly differ (%d and %d pieces)", text, na, nb)
		}
	}
	// the word for "unknown" has a row, and is never found: "[UNK]" typed by somebody means nothing
	if got := e.Pieces("[UNK]"); len(got) != 0 {
		// ("[", "unk", "]" are no words of this model)
		t.Errorf("[UNK] gives %v", got)
	}
	// what this can't read is refused in words, and leaves no file
	bad := filepath.Join(dir, "bad.kte")
	if _, err := PackEmbedder(filepath.Join(dir, "model.safetensors"), tok("BPE", true), bad); err == nil || !strings.Contains(err.Error(), "WordPiece") {
		t.Errorf("a tokeniser of another kind: %v", err)
	}
	writeTensors(t, filepath.Join(dir, "f32.safetensors"), map[string]madeTensor{"embeddings": {"F32", []int{1, 2}, make([]byte, 8)}})
	if _, err := PackEmbedder(filepath.Join(dir, "f32.safetensors"), tok("WordPiece", true), bad); err == nil {
		t.Error("a model of fractions was packed as one of bytes")
	}
	vocab["beyond"] = 500
	if _, err := PackEmbedder(filepath.Join(dir, "model.safetensors"), tok("WordPiece", true), bad); err == nil {
		t.Error("a word with a row the model has not was packed")
	}
	delete(vocab, "beyond")
	if _, err := os.Stat(bad); err == nil {
		t.Error("a refused model left a file")
	}
	if _, err := PackEmbedder(filepath.Join(dir, "none.safetensors"), tok("WordPiece", true), bad); err == nil {
		t.Error("a model that is not there was packed")
	}
}

func TestTensors(t *testing.T) {
	dir := t.TempDir()
	p := filepath.Join(dir, "m.safetensors")
	f32 := binary.LittleEndian.AppendUint32(binary.LittleEndian.AppendUint32(nil, math.Float32bits(1.5)), math.Float32bits(-0.25))
	// 1.5 and -0.25 as 16-bit floats, and as the upper halves of 32-bit ones
	f16 := []byte{0x00, 0x3e, 0x00, 0xb4}
	bf16 := []byte{0xc0, 0x3f, 0x80, 0xbe}
	writeTensors(t, p, map[string]madeTensor{"a": {"F32", []int{2}, f32}, "b": {"F16", []int{1, 2}, f16}, "c": {"BF16", []int{2, 1}, bf16}, "d": {"I8", []int{3}, []byte{1, 2, 3}}})
	ts, err := OpenTensors(p)
	if err != nil {
		t.Fatal(err)
	}
	defer ts.Close()
	for _, n := range []string{"a", "b", "c"} {
		v, shape, err := ts.Floats(n)
		if err != nil || len(v) != 2 || v[0] != 1.5 || v[1] != -0.25 || len(shape) == 0 {
			t.Errorf("tensor %s: %v %v %v", n, v, shape, err)
		}
	}
	if _, _, err := ts.Floats("d"); err == nil {
		t.Error("bytes were read as fractions")
	}
	if _, _, err := ts.Floats("nope"); err == nil {
		t.Error("a tensor that is not there was read")
	}
	if halfToFloat(0x0001) <= 0 || halfToFloat(0x7c00) <= math.MaxFloat32 || halfToFloat(0x8000) != 0 {
		t.Error("the smallest, the endless and minus nothing as 16-bit floats")
	}
	// files that are not what they say
	for name, b := range map[string][]byte{
		"empty": nil, "short": {1, 2, 3},
		"a list longer than the file": binary.LittleEndian.AppendUint64(nil, 1<<40),
		"no json":                     append(binary.LittleEndian.AppendUint64(nil, 4), "{{{{"...),
		"a tensor outside":            append(binary.LittleEndian.AppendUint64(nil, 61), `{"a":{"dtype":"F32","shape":[2],"data_offsets":[0,800000]}}  `...),
	} {
		q := filepath.Join(dir, "bad.safetensors")
		os.WriteFile(q, b, 0o644)
		if x, err := OpenTensors(q); err == nil {
			x.Close()
			t.Errorf("a file with %s was opened", name)
		}
	}
}
