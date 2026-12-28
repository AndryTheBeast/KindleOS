package tiny

import (
	"bytes"
	"compress/gzip"
	_ "embed"
	"io"
	"sync"
)

// The two models with which the Kindle understands a request, made by
// `go run ./cmd/tinytrain` from made-up sentences (gen/). They travel inside
// kosd: understanding needs no pack and no download.
//
//go:embed models/intent.ktl.gz
var intentFile []byte

//go:embed models/tag.ktl.gz
var tagFile []byte

var own struct {
	once  sync.Once
	u     *Understander
	print uint64
	err   error
}

func gunzip(b []byte) ([]byte, error) {
	r, err := gzip.NewReader(bytes.NewReader(b))
	if err != nil {
		return nil, err
	}
	defer r.Close()
	return io.ReadAll(r)
}

// Own gives the models that came with kosd, and the fingerprint of what they
// were trained on. They are unpacked when first asked for (about 400 KB).
func Own() (*Understander, uint64, error) {
	own.once.Do(func() {
		var u Understander
		var p1, p2 uint64
		for _, f := range []struct {
			file  []byte
			into  **Linear
			print *uint64
		}{{intentFile, &u.Intent, &p1}, {tagFile, &u.Tag, &p2}} {
			raw, err := gunzip(f.file)
			if err == nil {
				*f.into, *f.print, err = ReadLinear(raw)
			}
			if err != nil {
				own.err = err
				return
			}
		}
		if p1 != p2 {
			own.err = errTwoRuns
			return
		}
		own.u, own.print = &u, p1
	})
	return own.u, own.print, own.err
}
