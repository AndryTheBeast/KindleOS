package tiny

import (
	"encoding/binary"
	"errors"
	"unicode"
	"unicode/utf8"
)

// BPE is the speaking model's own way of cutting a text into pieces
// (byte-level BPE, as GPT-2 has it): a text is first cut into words with the
// space before them, each word is its bytes, and the two neighbours that the
// model's list ranks first are joined, again and again. Kept as raw bytes: on
// the Kindle nothing of the published file's own spelling of bytes is left.
type BPE struct {
	Tokens [][]byte
	byteID [256]int32
	merges map[uint64]merge
	Digits bool // each figure is a piece of its own
	cache  map[string][]int
}

type merge struct {
	rank int32
	into int32
}

// NewBPE makes a tokeniser from the pieces (by their number) and the joins
// in the order of their rank: a, b, and what they become.
func NewBPE(tokens [][]byte, merges [][3]int32, digits bool) (*BPE, error) {
	b := &BPE{Tokens: tokens, merges: make(map[uint64]merge, len(merges)), Digits: digits, cache: map[string][]int{}}
	for i := range b.byteID {
		b.byteID[i] = -1
	}
	for id, t := range tokens {
		if len(t) == 1 && b.byteID[t[0]] < 0 {
			b.byteID[t[0]] = int32(id)
		}
	}
	n := int32(len(tokens))
	for rank, m := range merges {
		if m[0] < 0 || m[1] < 0 || m[2] < 0 || m[0] >= n || m[1] >= n || m[2] >= n {
			return nil, errors.New("tiny: the tokeniser joins pieces it has not")
		}
		key := uint64(m[0])<<32 | uint64(m[1])
		if _, dup := b.merges[key]; !dup {
			b.merges[key] = merge{int32(rank), m[2]}
		}
	}
	return b, nil
}

// Bytes writes the tokeniser down.
func (b *BPE) Bytes(merges [][3]int32) []byte {
	out := binary.LittleEndian.AppendUint32(nil, uint32(len(b.Tokens)))
	for _, t := range b.Tokens {
		out = binary.LittleEndian.AppendUint16(out, uint16(len(t)))
		out = append(out, t...)
	}
	out = binary.LittleEndian.AppendUint32(out, uint32(len(merges)))
	for _, m := range merges {
		for _, v := range m {
			out = binary.LittleEndian.AppendUint32(out, uint32(v))
		}
	}
	if b.Digits {
		return append(out, 1)
	}
	return append(out, 0)
}

// ReadBPE reads a tokeniser written by Bytes.
func ReadBPE(raw []byte) (*BPE, error) {
	bad := errors.New("tiny: the model's tokeniser can't be read")
	if len(raw) < 4 {
		return nil, bad
	}
	n := int(binary.LittleEndian.Uint32(raw))
	raw = raw[4:]
	if n < 1 || n > 1<<20 {
		return nil, bad
	}
	tokens := make([][]byte, n)
	for i := range tokens {
		if len(raw) < 2 {
			return nil, bad
		}
		l := int(binary.LittleEndian.Uint16(raw))
		if len(raw) < 2+l {
			return nil, bad
		}
		tokens[i] = raw[2 : 2+l : 2+l]
		raw = raw[2+l:]
	}
	if len(raw) < 4 {
		return nil, bad
	}
	m := int(binary.LittleEndian.Uint32(raw))
	raw = raw[4:]
	if m < 0 || m > 1<<22 || len(raw) != m*12+1 {
		return nil, bad
	}
	merges := make([][3]int32, m)
	for i := range merges {
		for j := 0; j < 3; j++ {
			merges[i][j] = int32(binary.LittleEndian.Uint32(raw[i*12+j*4:]))
		}
	}
	return NewBPE(tokens, merges, raw[m*12] == 1)
}

// words cuts a text as the pre-tokeniser does: a word with the one space
// before it, figures, signs, and runs of white space.
func (b *BPE) words(text string, emit func(string)) {
	if b.Digits { // every figure alone, and the rest between them on its own
		start := 0
		for i, r := range text {
			if unicode.IsDigit(r) {
				if start < i {
					splitWords(text[start:i], emit)
				}
				emit(text[i : i+utf8.RuneLen(r)])
				start = i + utf8.RuneLen(r)
			}
		}
		if start < len(text) {
			splitWords(text[start:], emit)
		}
		return
	}
	splitWords(text, emit)
}

func isL(r rune) bool { return unicode.IsLetter(r) }
func isN(r rune) bool { return unicode.IsNumber(r) }

// splitWords is the pattern
// 's|'t|'re|'ve|'m|'ll|'d| ?\p{L}+| ?\p{N}+| ?[^\s\p{L}\p{N}]+|\s+(?!\S)|\s+
// by hand (Go's patterns can't look ahead).
func splitWords(s string, emit func(string)) {
	// (where each sign begins, in bytes: a byte that is no text counts as one)
	rs := make([]rune, 0, len(s))
	at := make([]int, 0, len(s)+1)
	for i, r := range s {
		rs = append(rs, r)
		at = append(at, i)
	}
	at = append(at, len(s))
	cut := func(a, b int) { emit(s[at[a]:at[b]]) }
	for i := 0; i < len(rs); {
		// the short forms
		if rs[i] == '\'' && i+1 < len(rs) {
			two := ""
			if i+2 < len(rs) {
				two = string(rs[i+1 : i+3])
			}
			if two == "re" || two == "ve" || two == "ll" {
				cut(i, i+3)
				i += 3
				continue
			}
			if c := rs[i+1]; c == 's' || c == 't' || c == 'm' || c == 'd' {
				cut(i, i+2)
				i += 2
				continue
			}
		}
		j := i
		if rs[j] == ' ' && j+1 < len(rs) && !unicode.IsSpace(rs[j+1]) {
			j++
		}
		if !unicode.IsSpace(rs[j]) {
			k := j
			switch {
			case isL(rs[k]):
				for k < len(rs) && isL(rs[k]) {
					k++
				}
			case isN(rs[k]):
				for k < len(rs) && isN(rs[k]) {
					k++
				}
			default:
				for k < len(rs) && !unicode.IsSpace(rs[k]) && !isL(rs[k]) && !isN(rs[k]) {
					k++
				}
			}
			cut(i, k)
			i = k
			continue
		}
		// white space: all of a run but its last sign, when something follows
		// (that last one, if a space, goes with the word after it)
		k := i
		for k < len(rs) && unicode.IsSpace(rs[k]) {
			k++
		}
		if k < len(rs) && k-i >= 2 {
			k--
		}
		cut(i, k)
		i = k
	}
}

// Encode cuts a text into the numbers of its pieces.
func (b *BPE) Encode(text string) []int {
	var out []int
	b.words(text, func(w string) {
		if ids, ok := b.cache[w]; ok {
			out = append(out, ids...)
			return
		}
		ids := make([]int32, 0, len(w))
		for i := 0; i < len(w); i++ {
			if id := b.byteID[w[i]]; id >= 0 {
				ids = append(ids, id)
			}
		}
		for len(ids) > 1 {
			best, bestRank, into := -1, int32(1<<30), int32(0)
			for i := 0; i+1 < len(ids); i++ {
				if m, ok := b.merges[uint64(ids[i])<<32|uint64(ids[i+1])]; ok && m.rank < bestRank {
					best, bestRank, into = i, m.rank, m.into
				}
			}
			if best < 0 {
				break
			}
			// every place where this pair stands is joined
			a, c := ids[best], ids[best+1]
			j := 0
			for i := 0; i < len(ids); i++ {
				if i+1 < len(ids) && ids[i] == a && ids[i+1] == c {
					ids[j] = into
					i++
				} else {
					ids[j] = ids[i]
				}
				j++
			}
			ids = ids[:j]
		}
		got := make([]int, len(ids))
		for i, id := range ids {
			got[i] = int(id)
		}
		if len(b.cache) < 4096 && len(w) <= 32 {
			b.cache[w] = got
		}
		out = append(out, got...)
	})
	return out
}

// Decode gives the bytes of pieces. A piece that is no text by itself (half
// of a letter with an accent) becomes text with the pieces after it.
func (b *BPE) Decode(ids []int) []byte {
	var out []byte
	for _, id := range ids {
		if id >= 0 && id < len(b.Tokens) {
			out = append(out, b.Tokens[id]...)
		}
	}
	return out
}
