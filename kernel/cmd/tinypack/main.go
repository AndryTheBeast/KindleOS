// tinypack makes the Kindle's files of a model from the files its makers
// publish (the models of item 77, kernel/tiny), and tries one on this
// computer.
//
//	go run ./cmd/tinypack -kind talk  -model DIR/model.safetensors -tokenizer DIR/tokenizer.json -out smollm2-135m.ktm
//	go run ./cmd/tinypack -kind words -model DIR/model.safetensors -tokenizer DIR/tokenizer.json -out blink-8m.kte
//	go run ./cmd/tinypack -ask "What is a Kindle?" -out smollm2-135m.ktm
//
// Nothing is fetched here: the two files are downloaded by hand, with the
// owner's yes, and their checksums compared (_lab/ai/facts.md).
package main

import (
	"crypto/sha256"
	"encoding/hex"
	"flag"
	"fmt"
	"io"
	"os"
	"strings"

	"github.com/AndryTheBeast/KindleOS/kernel/tiny"
)

func main() {
	kind := flag.String("kind", "talk", "talk (a speaking model, .ktm) or words (a model of meanings, .kte)")
	model := flag.String("model", "", "the makers' model.safetensors")
	tok := flag.String("tokenizer", "", "the makers' tokenizer.json")
	out := flag.String("out", "", "the Kindle's file (written, or with -ask the one that is asked)")
	name := flag.String("name", "", "the name it tells (talk)")
	heads := flag.Int("heads", 0, "heads of a speaking model (0: 9, SmolLM2-135M's)")
	ctx := flag.Int("ctx", 0, "pieces a speaking model holds at once (0: 512)")
	ask := flag.String("ask", "", "ask the speaking model in -out this, and print what it writes")
	system := flag.String("system", "", "with -ask: who it is and how it speaks")
	max := flag.Int("max", 48, "with -ask: pieces at most")
	temp := flag.Float64("temp", 0, "with -ask: 0 is always the likeliest piece")
	flag.Parse()
	if *out == "" {
		fail("-out is needed")
	}
	if *ask != "" {
		m, err := tiny.OpenLM(*out)
		if err != nil {
			fail(err.Error())
		}
		defer m.Close()
		pieces, _ := m.Chat(*system, *ask)
		r, err := m.Say(pieces, tiny.Sampling{Temp: float32(*temp), Seed: 1, Max: *max}, nil)
		if err != nil {
			fail(err.Error())
		}
		fmt.Printf("%s\n\n(read %d pieces in %d ms, wrote %d at %.1f a second, ended: %s)\n", strings.TrimSpace(r.Text), r.In, r.ReadMs, r.Out, r.PerSec, r.Ended)
		return
	}
	if *model == "" || *tok == "" {
		fail("-model and -tokenizer are needed")
	}
	var said string
	var err error
	switch *kind {
	case "talk":
		said, err = tiny.PackLM(*model, *tok, *out, tiny.LMShape{Name: *name, Heads: *heads, Ctx: *ctx})
	case "words":
		said, err = tiny.PackEmbedder(*model, *tok, *out)
	default:
		fail("-kind is talk or words")
	}
	if err != nil {
		os.Remove(*out)
		fail(err.Error())
	}
	f, err := os.Open(*out)
	if err != nil {
		fail(err.Error())
	}
	defer f.Close()
	h := sha256.New()
	n, _ := io.Copy(h, f)
	fmt.Printf("%s\n%s\n%d bytes, sha256 %s\n", *out, said, n, hex.EncodeToString(h.Sum(nil)))
}

func fail(why string) {
	fmt.Fprintln(os.Stderr, "tinypack:", why)
	os.Exit(1)
}
