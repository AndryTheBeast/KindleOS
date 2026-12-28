package tiny

import (
	"bytes"
	"encoding/binary"
	"errors"
	"fmt"
	"io"
	"math"
	"os"
	"sort"
	"unicode"

	"golang.org/x/text/unicode/norm"
)

// Finding by meaning: a static embedding model (the Model2Vec kind). Every
// piece of a word has one row of numbers; a text is the mean of its pieces'
// rows, and two texts mean much the same when their means point the same way.
// No layers and no multiplications of matrices: a text costs as many small
// reads as it has pieces of words, so the Kindle answers at once and the
// model is never loaded as a whole (8 or 64 MB stay on the disk).
//
// The file (.kte) is made on the computer from the model's own files
// (PackEmbedder): little-endian,
//
//	"KTE1" | flags u8 | dim u16 | words u32 | vocabulary bytes u32 |
//	offsets [words+1]u32 | row of each word [words]u32 | vocabulary (sorted) |
//	0 to 15 bytes to a multiple of 16 | words × dim int8, row after row
const (
	embedMagic   = "KTE1"
	EmbedLower   = 1 // letters are made small first
	EmbedNoMarks = 2 // and their accents taken off
	maxWordRunes = 100
)

// Embedder reads a .kte file.
type Embedder struct {
	f     io.ReaderAt
	close func() error
	flags byte
	Dim   int
	Words int
	offs  []uint32
	rows  []uint32
	vocab []byte
	mat   int64
	buf   []byte
}

// OpenEmbedder opens a meaning model. Only its list of words is read into
// memory (a few hundred KB for English).
func OpenEmbedder(path string) (*Embedder, error) {
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	st, err := f.Stat()
	if err != nil {
		f.Close()
		return nil, err
	}
	e, err := NewEmbedder(f, st.Size())
	if err != nil {
		f.Close()
		return nil, err
	}
	e.close = f.Close
	return e, nil
}

// NewEmbedder reads a meaning model of size bytes from r.
func NewEmbedder(r io.ReaderAt, size int64) (*Embedder, error) {
	bad := errors.New("tiny: not a meaning model")
	var head [15]byte
	if _, err := r.ReadAt(head[:], 0); err != nil || string(head[:4]) != embedMagic {
		return nil, bad
	}
	e := &Embedder{f: r, flags: head[4], Dim: int(binary.LittleEndian.Uint16(head[5:])), Words: int(binary.LittleEndian.Uint32(head[7:]))}
	vb := int64(binary.LittleEndian.Uint32(head[11:]))
	if e.Dim < 1 || e.Dim > 4096 || e.Words < 1 || e.Words > 4<<20 || vb > 256<<20 {
		return nil, bad
	}
	tables := int64(e.Words+1)*4 + int64(e.Words)*4
	e.mat = (15 + tables + vb + 15) / 16 * 16
	if size != e.mat+int64(e.Words)*int64(e.Dim) {
		return nil, bad
	}
	raw := make([]byte, tables+vb)
	if _, err := r.ReadAt(raw, 15); err != nil {
		return nil, bad
	}
	e.offs = make([]uint32, e.Words+1)
	e.rows = make([]uint32, e.Words)
	for i := range e.offs {
		e.offs[i] = binary.LittleEndian.Uint32(raw[i*4:])
	}
	for i := range e.rows {
		e.rows[i] = binary.LittleEndian.Uint32(raw[(e.Words+1+i)*4:])
		if int(e.rows[i]) >= e.Words {
			return nil, bad
		}
	}
	e.vocab = raw[tables:]
	for i := 0; i < e.Words; i++ {
		if e.offs[i] > e.offs[i+1] || int64(e.offs[i+1]) > vb {
			return nil, bad
		}
	}
	e.buf = make([]byte, e.Dim)
	return e, nil
}

// Close lets the file go.
func (e *Embedder) Close() error {
	if e.close != nil {
		return e.close()
	}
	return nil
}

// row finds a piece of a word: its row in the matrix, or -1.
func (e *Embedder) row(piece []byte) int {
	i := sort.Search(e.Words, func(i int) bool { return bytes.Compare(e.vocab[e.offs[i]:e.offs[i+1]], piece) >= 0 })
	if i < e.Words && bytes.Equal(e.vocab[e.offs[i]:e.offs[i+1]], piece) {
		return int(e.rows[i])
	}
	return -1
}

// isPunct is what the tokeniser of these models takes for a sign: it stands
// alone, also inside a word.
func isPunct(r rune) bool {
	if r >= 33 && r <= 47 || r >= 58 && r <= 64 || r >= 91 && r <= 96 || r >= 123 && r <= 126 {
		return true
	}
	return unicode.IsPunct(r)
}

// isCJK: each such sign is a word of its own.
func isCJK(r rune) bool {
	return r >= 0x4E00 && r <= 0x9FFF || r >= 0x3400 && r <= 0x4DBF || r >= 0x20000 && r <= 0x2A6DF || r >= 0x2A700 && r <= 0x2B73F ||
		r >= 0x2B740 && r <= 0x2B81F || r >= 0x2B820 && r <= 0x2CEAF || r >= 0xF900 && r <= 0xFAFF || r >= 0x2F800 && r <= 0x2FA1F
}

// Pieces cuts a text as the model's own tokeniser does (WordPiece): words
// and signs, then each word into the longest pieces the model knows, a later
// piece written with "##" before it. A word with a part it does not know is
// left out as a whole. It gives the rows of the pieces found.
func (e *Embedder) Pieces(text string) []int {
	var out []int
	var word []rune
	flush := func() {
		if len(word) == 0 {
			return
		}
		defer func() { word = word[:0] }()
		if len(word) > maxWordRunes {
			return
		}
		var got []int
		var piece []byte
		for start := 0; start < len(word); {
			end, found := len(word), -1
			for ; end > start; end-- {
				piece = piece[:0]
				if start > 0 {
					piece = append(piece, '#', '#')
				}
				piece = append(piece, string(word[start:end])...)
				if found = e.row(piece); found >= 0 {
					break
				}
			}
			if found < 0 {
				return // a part nobody knows: the word says nothing
			}
			got = append(got, found)
			start = end
		}
		out = append(out, got...)
	}
	if e.flags&EmbedNoMarks != 0 {
		text = norm.NFD.String(text)
	}
	for _, r := range text {
		switch {
		case r == 0 || r == 0xFFFD || unicode.Is(unicode.C, r) && r != '\t' && r != '\n' && r != '\r': // (signs that show nothing, the zero-width ones too)
			continue
		case e.flags&EmbedNoMarks != 0 && unicode.Is(unicode.Mn, r):
			continue
		case unicode.IsSpace(r):
			flush()
		case isPunct(r) || isCJK(r):
			flush()
			word = append(word, r)
			flush()
		default:
			if e.flags&EmbedLower != 0 {
				r = unicode.ToLower(r)
			}
			word = append(word, r)
		}
	}
	flush()
	return out
}

// Embed gives what a text means: Dim numbers of length one, and how many
// pieces of words went into them. With no word the model knows: nil, 0.
func (e *Embedder) Embed(text string) ([]float32, int, error) {
	rows := e.Pieces(text)
	if len(rows) == 0 {
		return nil, 0, nil
	}
	sum := make([]int32, e.Dim)
	for _, r := range rows {
		if _, err := e.f.ReadAt(e.buf, e.mat+int64(r)*int64(e.Dim)); err != nil {
			return nil, 0, fmt.Errorf("tiny: the meaning model can't be read: %w", err)
		}
		for i, b := range e.buf {
			sum[i] += int32(int8(b))
		}
	}
	v := make([]float32, e.Dim)
	var sq float64
	for i, s := range sum {
		v[i] = float32(s) / float32(len(rows))
		sq += float64(v[i]) * float64(v[i])
	}
	if sq == 0 {
		return nil, 0, nil
	}
	k := float32(1 / math.Sqrt(sq))
	for i := range v {
		v[i] *= k
	}
	return v, len(rows), nil
}

// Quant makes a meaning small to keep: one byte for each number.
func Quant(v []float32) []int8 {
	var top float32
	for _, x := range v {
		if x < 0 {
			x = -x
		}
		if x > top {
			top = x
		}
	}
	out := make([]int8, len(v))
	if top == 0 {
		return out
	}
	for i, x := range v {
		out[i] = int8(math.Round(float64(x / top * 127)))
	}
	return out
}

// Near says how alike two kept meanings are: 1 the same, 0 nothing in common.
func Near(a, b []int8) float32 {
	if len(a) != len(b) || len(a) == 0 {
		return 0
	}
	var ab, aa, bb int64
	for i := range a {
		x, y := int64(a[i]), int64(b[i])
		ab += x * y
		aa += x * x
		bb += y * y
	}
	if aa == 0 || bb == 0 {
		return 0
	}
	return float32(float64(ab) / math.Sqrt(float64(aa)*float64(bb)))
}

// WriteEmbedder writes a .kte file: the pieces of words (pieces[i] has row
// i of the matrix), and the matrix, row after row.
func WriteEmbedder(w io.Writer, pieces []string, matrix []int8, dim int, flags byte) error {
	n := len(pieces)
	if n == 0 || dim < 1 || len(matrix) != n*dim {
		return fmt.Errorf("tiny: %d pieces of words and %d numbers do not make rows of %d", n, len(matrix), dim)
	}
	order := make([]int, n)
	for i := range order {
		order[i] = i
	}
	sort.Slice(order, func(a, b int) bool { return pieces[order[a]] < pieces[order[b]] })
	for i := 1; i < n; i++ {
		if pieces[order[i]] == pieces[order[i-1]] {
			return fmt.Errorf("tiny: %q is in the list of words twice", pieces[order[i]])
		}
	}
	var vocab []byte
	offs := make([]uint32, 0, n+1)
	for _, i := range order {
		offs = append(offs, uint32(len(vocab)))
		vocab = append(vocab, pieces[i]...)
	}
	offs = append(offs, uint32(len(vocab)))
	b := []byte(embedMagic)
	b = append(b, flags)
	b = binary.LittleEndian.AppendUint16(b, uint16(dim))
	b = binary.LittleEndian.AppendUint32(b, uint32(n))
	b = binary.LittleEndian.AppendUint32(b, uint32(len(vocab)))
	for _, o := range offs {
		b = binary.LittleEndian.AppendUint32(b, o)
	}
	for _, i := range order {
		b = binary.LittleEndian.AppendUint32(b, uint32(i))
	}
	b = append(b, vocab...)
	for len(b)%16 != 0 {
		b = append(b, 0)
	}
	if _, err := w.Write(b); err != nil {
		return err
	}
	out := make([]byte, len(matrix))
	for i, v := range matrix {
		out[i] = byte(v)
	}
	_, err := w.Write(out)
	return err
}
