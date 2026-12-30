package bookread

import (
	"bytes"
	"encoding/binary"
	"os"
	"testing"
)

// makeMobi is the first record of a MOBI book: enough to say what it is.
func makeMobi(name string, enc uint32, exth map[uint32][]string) []byte {
	var x bytes.Buffer
	n := uint32(0)
	for _, k := range []uint32{100, 503, 524} {
		for _, v := range exth[k] {
			_ = binary.Write(&x, binary.BigEndian, k)
			_ = binary.Write(&x, binary.BigEndian, uint32(len(v)+8))
			x.WriteString(v)
			n++
		}
	}
	const head = 232
	rec := make([]byte, 16+head)
	copy(rec[16:], "MOBI")
	put := func(at int, v uint32) { binary.BigEndian.PutUint32(rec[at:], v) }
	put(20, head)
	put(28, enc)
	if n > 0 {
		put(128, 0x40)
		rec = append(rec, "EXTH"...)
		rec = binary.BigEndian.AppendUint32(rec, uint32(x.Len()+12))
		rec = binary.BigEndian.AppendUint32(rec, n)
		rec = append(rec, x.Bytes()...)
	}
	put = func(at int, v uint32) { binary.BigEndian.PutUint32(rec[at:], v) }
	put(84, uint32(len(rec)))
	put(88, uint32(len(name)))
	rec = append(rec, name...)
	pdb := make([]byte, 86)
	copy(pdb[60:], "BOOKMOBI")
	binary.BigEndian.PutUint16(pdb[76:], 1)
	binary.BigEndian.PutUint32(pdb[78:], 90)
	return append(append(pdb, 0, 0, 0, 0), rec...)
}

func TestMobiMeta(t *testing.T) {
	for _, c := range []struct {
		what          string
		b             []byte
		title, author string
	}{
		{"name only", makeMobi("The Sea", 65001, nil), "The Sea", ""},
		{"EXTH", makeMobi("old", 65001, map[uint32][]string{100: {"Ann B", "Carl &amp; D"}, 503: {"Παλιά  Θάλασσα"}}), "Παλιά Θάλασσα", "Ann B, Carl & D"},
		{"latin", makeMobi("Caf\xe9", 1252, map[uint32][]string{100: {"Jos\xe9"}}), "Café", "José"},
	} {
		title, author, err := mobiMeta(bytes.NewReader(c.b))
		if err != nil || title != c.title || author != c.author {
			t.Errorf("%s: %q %q %v", c.what, title, author, err)
		}
	}
	good := makeMobi("x", 65001, map[uint32][]string{100: {"Someone"}})
	for i := 0; i < len(good); i++ { // cut short anywhere: no panic
		_, _, _ = mobiMeta(bytes.NewReader(good[:i]))
	}
	for i := 86; i < len(good); i++ { // and with any one byte wrong
		b := append([]byte(nil), good...)
		b[i] = 0xff
		_, _, _ = mobiMeta(bytes.NewReader(b))
	}
	if _, _, err := mobiMeta(bytes.NewReader(make([]byte, 400))); err == nil {
		t.Error("nothing is a MOBI")
	}
}

func mustRead(t *testing.T, p string) []byte {
	b, err := os.ReadFile(p)
	if err != nil {
		t.Fatal(err)
	}
	return b
}

func TestNamesApart(t *testing.T) {
	for in, want := range map[string]string{
		"Ann Lee,Ben Cole,Cy": "Ann Lee, Ben Cole, Cy",
		"Ann Lee, Ben Cole":   "Ann Lee, Ben Cole",
		"Lee,Ann;Cole,Ben":    "Lee, Ann; Cole, Ben",
		"10,000 Hands":        "10,000 Hands",
		"":                    "",
	} {
		if got := NamesApart(in); got != want {
			t.Errorf("%q: %q, not %q", in, got, want)
		}
	}
}
