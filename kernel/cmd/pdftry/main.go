// Command pdftry draws pages of a PDF to PNG files, or prints their text: for
// trying package pdf on a computer.
//
//	go run ./cmd/pdftry -w 800 -p 1,2 -o out file.pdf
//	go run ./cmd/pdftry -text -p 1 file.pdf
//	go run ./cmd/pdftry -all file.pdf        every page, only the time each takes
package main

import (
	"flag"
	"fmt"
	"image/png"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/AndryTheBeast/KindleOS/kernel/pdf"
)

func main() {
	w := flag.Int("w", 800, "width in dots")
	ps := flag.String("p", "1", "pages")
	out := flag.String("o", "page", "names of the pictures")
	text := flag.Bool("text", false, "the text")
	all := flag.Bool("all", false, "every page")
	flag.Parse()
	f, err := os.Open(flag.Arg(0))
	if err != nil {
		fmt.Println(err)
		os.Exit(1)
	}
	st, _ := f.Stat()
	t0 := time.Now()
	d, err := pdf.Open(f, st.Size(), pdf.GoFonts)
	if err != nil {
		fmt.Println(err)
		os.Exit(1)
	}
	fmt.Printf("%d pages, opened in %v, title %q, contents %d\n", len(d.Pages()), time.Since(t0).Round(time.Millisecond), d.Info("Title"), len(d.Outline()))
	draw := func(n int) {
		p := d.Pages()[n-1]
		k := float64(*w) / p.W
		t := time.Now()
		img, whole := p.Draw(k, 0, 0, *w, int(p.H*k+0.5))
		took := time.Since(t)
		if *all {
			if took > 200*time.Millisecond || !whole {
				fmt.Printf("page %d: %v whole %v\n", n, took.Round(time.Millisecond), whole)
			}
			return
		}
		x0, y0, x1, y1 := p.Ink()
		fmt.Printf("page %d (%.0f by %.0f): %v whole %v ink %.2f %.2f %.2f %.2f\n", n, p.W, p.H, took.Round(time.Millisecond), whole, x0, y0, x1, y1)
		o, _ := os.Create(fmt.Sprintf("%s-%d.png", *out, n))
		_ = png.Encode(o, img)
		_ = o.Close()
	}
	if *all {
		t := time.Now()
		for n := range d.Pages() {
			draw(n + 1)
		}
		fmt.Println("all in", time.Since(t).Round(time.Millisecond))
		return
	}
	for _, s := range strings.Split(*ps, ",") {
		n, _ := strconv.Atoi(s)
		if n < 1 || n > len(d.Pages()) {
			continue
		}
		if *text {
			sh := d.Pages()[n-1].Text()
			for _, p := range sh.Paras(pdf.Body([]*pdf.Sheet{sh}), nil) {
				fmt.Printf("[%d %v] %s\n", p.Head, p.Center, p.Text())
			}
			continue
		}
		draw(n)
	}
}
