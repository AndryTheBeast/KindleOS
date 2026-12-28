// tinytrain makes the two small models with which the Kindle understands a
// request (kernel/tiny): what it is about, and which of its words say what,
// when, how long, where. It learns from made-up sentences only
// (kernel/tiny/gen), on this computer, in well under a minute, and the same
// run gives the same files bit for bit.
//
//	cd kernel && go run ./cmd/tinytrain            (writes tiny/models/)
//	cd kernel && go run ./cmd/tinytrain -try       (figures only, nothing written)
package main

import (
	"bytes"
	"compress/gzip"
	"flag"
	"fmt"
	"os"
	"path/filepath"
	"time"

	"github.com/AndryTheBeast/KindleOS/kernel/tiny"
	"github.com/AndryTheBeast/KindleOS/kernel/tiny/gen"
)

func main() {
	n := flag.Int("n", gen.TrainN, "made-up sentences for each kind of request")
	bits := flag.Uint("bits", gen.IntentBits, "the first model has 2^bits weights for each kind")
	tagBits := flag.Uint("tagbits", gen.TagBits, "the second has 2^tagbits for each part")
	passes := flag.Int("passes", gen.Passes, "times through the sentences")
	out := flag.String("out", "tiny/models", "where the models are written")
	try := flag.Bool("try", false, "figures only: write nothing")
	said := flag.String("said", "tiny/testdata/said.txt", "requests written by hand, to measure on")
	held := flag.String("held", "tiny/testdata/said2.txt", "a second set, kept apart: never mended for")
	wrong := flag.Bool("wrong", false, "list what was misunderstood")
	flag.Parse()

	t0 := time.Now()
	u, print := gen.TrainBoth(*n, *bits, *tagBits, *passes)
	fmt.Printf("trained on %d made-up sentences in %.1f s (fingerprint %016x)\n", *n*len(tiny.Intents), time.Since(t0).Seconds(), print)

	// fresh made-up sentences, of another seed
	fresh := gen.Sentences(gen.Seed+1, 400)
	okI, okT, okS, toks := 0, 0, 0, 0
	for _, s := range fresh {
		got := u.Understand(s.Text)
		if got.Intent == tiny.Intents[s.Intent] {
			okI++
		}
		tags := u.Tags(s.Toks, tiny.Intents[s.Intent])
		all := true
		for i := range tags {
			toks++
			if tags[i] == s.Tags[i] {
				okT++
			} else {
				all = false
			}
		}
		if all {
			okS++
		}
	}
	fmt.Printf("fresh made-up sentences: kind right %.1f %%, words' parts right %.1f %%, a whole sentence's parts %.1f %% (of %d)\n",
		100*float64(okI)/float64(len(fresh)), 100*float64(okT)/float64(toks), 100*float64(okS)/float64(len(fresh)), len(fresh))

	for _, f := range []struct{ path, name string }{{*said, "hand-written requests"}, {*held, "hand-written and kept apart"}} {
		rows, err := tiny.ReadSaid(f.path)
		if err != nil {
			fmt.Println("no "+f.name+":", err)
			continue
		}
		r := tiny.Measure(u, rows)
		fmt.Printf("%s: kind right %d of %d (%.1f %%), right or second %d; parts right %d of %d (%.1f %%)\n",
			f.name, r.Kind, r.N, 100*float64(r.Kind)/float64(r.N), r.KindOrSecond, r.Parts, r.PartsN, 100*float64(r.Parts)/float64(max(1, r.PartsN)))
		for i, line := range tiny.Lines {
			fmt.Printf("  not sure below %.0f %%: %d right ones asked about, %d wrong ones done without asking\n", line*100, r.Asked[i], r.Slips[i])
		}
		if *wrong {
			for _, w := range r.Wrong {
				fmt.Println("  " + w)
			}
		}
	}
	if *try {
		return
	}
	for name, m := range map[string]*tiny.Linear{"intent": u.Intent, "tag": u.Tag} {
		var z bytes.Buffer
		w, _ := gzip.NewWriterLevel(&z, gzip.BestCompression)
		w.Write(m.Bytes(print))
		w.Close()
		p := filepath.Join(*out, name+".ktl.gz")
		if err := os.MkdirAll(*out, 0o755); err != nil {
			fmt.Println(err)
			os.Exit(1)
		}
		if err := os.WriteFile(p, z.Bytes(), 0o644); err != nil {
			fmt.Println(err)
			os.Exit(1)
		}
		fmt.Printf("%s: %d KB (%d KB before gzip)\n", p, z.Len()/1024, len(m.Bytes(print))/1024)
	}
}
