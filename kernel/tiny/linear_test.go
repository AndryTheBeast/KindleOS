package tiny

import (
	"bytes"
	"testing"
)

func TestLinear(t *testing.T) {
	// three kinds that words tell apart
	said := map[string][]string{
		"fruit": {"an apple and a pear", "two ripe plums", "a pear", "apples", "plums and pears", "a green apple"},
		"tool":  {"a hammer and nails", "the saw", "a sharp saw", "hammers", "nails", "the blunt hammer"},
		"bird":  {"a robin sang", "two owls", "the owl", "robins", "an owl and a robin", "a small robin"},
	}
	labels := []string{"fruit", "tool", "bird"}
	var samples []Sample
	for l, name := range labels {
		for _, s := range said[name] {
			samples = append(samples, Sample{Feats: IntentFeats(s, Tokens(s)), Label: l})
		}
	}
	m := Train(samples, labels, 10, 30, 1)
	for text, want := range map[string]string{"a pear and an apple": "fruit", "the hammer": "tool", "owls": "bird", "ripe apples": "fruit", "a saw and nails": "tool"} {
		best, sure, second := m.Best(IntentFeats(text, Tokens(text)))
		if m.Labels[best] != want {
			t.Errorf("%q is taken for %s", text, m.Labels[best])
		}
		if sure <= 0.34 || sure > 1 || second == best || second < 0 {
			t.Errorf("%q: sure %v, second %d (best %d)", text, sure, second, best)
		}
	}
	// the same seed gives the same model, weight for weight
	if again := Train(samples, labels, 10, 30, 1); !bytes.Equal(m.Bytes(7), again.Bytes(7)) {
		t.Error("two runs of one training give two models")
	}
	// written and read again, it answers the same
	file := m.Bytes(0x1122334455667788)
	back, print, err := ReadLinear(file)
	if err != nil || print != 0x1122334455667788 {
		t.Fatalf("read: %v, fingerprint %x", err, print)
	}
	f := IntentFeats("two owls and a plum", Tokens("two owls and a plum"))
	a, b := m.Scores(f, nil), back.Scores(f, nil)
	for i := range a {
		if a[i] != b[i] {
			t.Errorf("label %d scores %v, and %v once read from its file", i, a[i], b[i])
		}
	}
	// a file that is not one, cut short or with a byte too many, is refused and never crashes
	for name, bad := range map[string][]byte{
		"empty": nil, "short": file[:10], "cut": file[:len(file)-1], "long": append(append([]byte{}, file...), 0),
		"other":              []byte("PK\x03\x04 this is something else entirely, and long enough to have a header"),
		"no labels":          append([]byte("KTL1\x00\x00\x00\x00\x00\x00\x00\x00\x0a\x00"), file[14:]...),
		"huge bits":          append([]byte("KTL1\x00\x00\x00\x00\x00\x00\x00\x00\x40\x03"), file[14:]...),
		"label past the end": []byte("KTL1\x00\x00\x00\x00\x00\x00\x00\x00\x0a\x01\xff"),
	} {
		if m, _, err := ReadLinear(bad); err == nil || m != nil {
			t.Errorf("a %s file was read as a model", name)
		}
	}
	// no features at all: an answer still, and no crash
	if best, sure, _ := m.Best(nil); best < 0 || best >= 3 || sure <= 0 {
		t.Errorf("nothing to go by: %d, %v", best, sure)
	}
}
