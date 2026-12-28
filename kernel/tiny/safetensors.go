package tiny

import (
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
)

// A model as its makers publish it (safetensors): eight bytes that say how
// long the list of tensors is, the list as JSON, then the numbers. Read on
// the computer only, to make the Kindle's own files from it.
type tensorInfo struct {
	DType  string   `json:"dtype"`
	Shape  []int    `json:"shape"`
	Offset [2]int64 `json:"data_offsets"`
}

// Tensors is an open safetensors file.
type Tensors struct {
	f    *os.File
	base int64
	List map[string]tensorInfo
}

// OpenTensors opens a safetensors file.
func OpenTensors(path string) (*Tensors, error) {
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	bad := func(why string) (*Tensors, error) {
		f.Close()
		return nil, errors.New("tiny: " + path + " is not a safetensors file: " + why)
	}
	st, _ := f.Stat()
	var n [8]byte
	if _, err := io.ReadFull(f, n[:]); err != nil {
		return bad("too short")
	}
	size := int64(binary.LittleEndian.Uint64(n[:]))
	if size < 2 || size > 64<<20 || 8+size > st.Size() {
		return bad("its list of tensors is said to be longer than the file")
	}
	head := make([]byte, size)
	if _, err := io.ReadFull(f, head); err != nil {
		return bad("too short")
	}
	var raw map[string]json.RawMessage
	if err := json.Unmarshal(head, &raw); err != nil {
		return bad("its list of tensors can't be read")
	}
	t := &Tensors{f: f, base: 8 + size, List: map[string]tensorInfo{}}
	for name, m := range raw {
		if name == "__metadata__" {
			continue
		}
		var info tensorInfo
		if err := json.Unmarshal(m, &info); err != nil {
			return bad("tensor " + name + " can't be read")
		}
		if info.Offset[0] < 0 || info.Offset[1] < info.Offset[0] || t.base+info.Offset[1] > st.Size() {
			return bad("tensor " + name + " lies outside the file")
		}
		t.List[name] = info
	}
	return t, nil
}

// Close lets the file go.
func (t *Tensors) Close() error { return t.f.Close() }

func (i tensorInfo) count() int64 {
	n := int64(1)
	for _, s := range i.Shape {
		n *= int64(s)
	}
	return n
}

// Bytes reads a tensor's numbers as they lie in the file.
func (t *Tensors) Bytes(name string) ([]byte, tensorInfo, error) {
	info, ok := t.List[name]
	if !ok {
		return nil, info, fmt.Errorf("tiny: the model has no tensor %q", name)
	}
	b := make([]byte, info.Offset[1]-info.Offset[0])
	if _, err := t.f.ReadAt(b, t.base+info.Offset[0]); err != nil {
		return nil, info, err
	}
	width := map[string]int64{"I8": 1, "U8": 1, "F16": 2, "BF16": 2, "F32": 4}[info.DType]
	if width == 0 || int64(len(b)) != info.count()*width {
		return nil, info, fmt.Errorf("tiny: tensor %q is of a kind (%s) or size this can't read", name, info.DType)
	}
	return b, info, nil
}

// Floats reads a tensor as float32, whatever it was kept as (F32, F16, BF16).
func (t *Tensors) Floats(name string) ([]float32, []int, error) {
	b, info, err := t.Bytes(name)
	if err != nil {
		return nil, nil, err
	}
	out := make([]float32, info.count())
	switch info.DType {
	case "F32":
		for i := range out {
			out[i] = float32frombits(binary.LittleEndian.Uint32(b[i*4:]))
		}
	case "BF16": // the upper half of a float32
		for i := range out {
			out[i] = float32frombits(uint32(binary.LittleEndian.Uint16(b[i*2:])) << 16)
		}
	case "F16":
		for i := range out {
			out[i] = halfToFloat(binary.LittleEndian.Uint16(b[i*2:]))
		}
	default:
		return nil, nil, fmt.Errorf("tiny: tensor %q holds no fractions (%s)", name, info.DType)
	}
	return out, info.Shape, nil
}
