package gen

import (
	"encoding/binary"
	"hash/fnv"
	"math/rand"

	"github.com/AndryTheBeast/KindleOS/kernel/tiny"
)

// How the models in kernel/tiny/models were made. Change one of these, a
// pattern or a word, and they have to be made anew: go run ./cmd/tinytrain
const (
	Seed       = 20261226
	TrainN     = 3000 // made-up sentences for each kind of request
	IntentBits = 13
	TagBits    = 15
	Passes     = 6
)

// Sentences makes n requests of each kind, always the same for one seed.
func Sentences(seed int64, n int) []Sentence {
	r := rand.New(rand.NewSource(seed))
	out := make([]Sentence, 0, n*len(tiny.Intents))
	for i := 0; i < n; i++ {
		for k := range tiny.Intents {
			out = append(out, Make(r, k))
		}
	}
	return out
}

// Print is the fingerprint of what the models learn from: the sentences, the
// kinds, the parts and the sizes. A model carries the one it was made with.
func Print(n int, bits, tagBits uint, passes int) uint64 {
	h := fnv.New64a()
	var b [8]byte
	for _, v := range []uint64{uint64(n), uint64(bits), uint64(tagBits), uint64(passes), uint64(Seed)} {
		binary.LittleEndian.PutUint64(b[:], v)
		h.Write(b[:])
	}
	for _, l := range tiny.Intents {
		h.Write([]byte(l + "\n"))
	}
	for _, l := range tiny.Tags {
		h.Write([]byte(l + "\n"))
	}
	// (a few hundred sentences say whether a pattern, a word, the cutting
	// into words or what the models look at has changed)
	for _, s := range Sentences(Seed, 40) {
		h.Write([]byte(s.Text))
		for _, f := range tiny.IntentFeats(s.Text, s.Toks) {
			binary.LittleEndian.PutUint32(b[:4], f)
			h.Write(b[:4])
		}
		prev := "<s>"
		for i, t := range s.Tags {
			h.Write([]byte{byte(t)})
			for _, f := range tiny.TagFeats(s.Toks, i, prev, tiny.Intents[s.Intent], nil) {
				binary.LittleEndian.PutUint32(b[:4], f)
				h.Write(b[:4])
			}
			prev = tiny.Tags[t]
		}
		h.Write([]byte{byte(s.Intent), '\n'})
	}
	return h.Sum64()
}

// TrainBoth makes the two models.
func TrainBoth(n int, bits, tagBits uint, passes int) (*tiny.Understander, uint64) {
	sents := Sentences(Seed, n)
	var is, ts []tiny.Sample
	for _, s := range sents {
		is = append(is, tiny.Sample{Feats: tiny.IntentFeats(s.Text, s.Toks), Label: s.Intent})
		prev := "<s>"
		for i := range s.Toks {
			ts = append(ts, tiny.Sample{Feats: append([]uint32(nil), tiny.TagFeats(s.Toks, i, prev, tiny.Intents[s.Intent], nil)...), Label: s.Tags[i]})
			prev = tiny.Tags[s.Tags[i]]
		}
	}
	u := &tiny.Understander{
		Intent: tiny.Train(is, tiny.Intents, bits, passes, Seed),
		Tag:    tiny.Train(ts, tiny.Tags, tagBits, passes, Seed+7),
	}
	return u, Print(n, bits, tagBits, passes)
}
