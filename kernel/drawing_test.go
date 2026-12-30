package main

import (
	"fmt"
	"image"
	"image/draw"
	"image/png"
	"math"
	"math/rand"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// thirty wishes, as somebody would type them
var thirtyWishes = []string{
	"A quiet lake with a full moon",
	"a cat on a hill in front of the moon",
	"Three sailing boats at sunset",
	"a lighthouse in a storm",
	"mountains with snow and a small cabin",
	"a fox in the forest in winter",
	"a hot air balloon over the hills",
	"a cup of tea and a stack of books by the window in the rain",
	"a candle at night",
	"a castle on a hill, crescent moon and stars",
	"an owl on a branch",
	"a palm tree on the beach",
	"the city at night in the rain",
	"a windmill in a field of tulips",
	"a person with an umbrella under a street lamp",
	"cactus in the desert",
	"a whale under the northern lights",
	"a rocket and a planet with rings",
	"a steam train in the mountains",
	"two swans on a lake in the mist",
	"a tent and a campfire under the milky way",
	"fishes in the sea",
	"five birds over the sea at dawn",
	"a big tree on a hill",
	"a vase with flowers",
	"um gato e um cão debaixo de uma árvore",
	"uma casa pequena na serra com neve",
	"um barco à vela ao pôr do sol",
	"a waterfall with trees",
	"a snowman and three penguins",
}

// what must be in the plan of each, in the order above
var thirtyPlans = []string{
	"a lake, the full Moon, at night", "a cat, hills, the full Moon, at night", "three sailing boats, the sea, at sunset", "a lighthouse, the sea, a storm, at night",
	"a house, mountains, snow", "a fox, a forest, snow", "a hot-air balloon, hills", "a cup of tea, a stack of books, a room, rain", "a candle, a room, at night", "a castle, hills, the Moon, stars, at night",
	"an owl, hills, the full Moon, at night", "a palm tree, a beach, the Sun", "a city, rain, at night", "a windmill, nine tulips, fields", "a person with an umbrella, a street lamp, fields, at night", "a cactus, dunes, the Sun",
	"a whale, the sea, northern lights, at night", "a rocket, a planet with rings, space, at night", "a steam train, mountains", "two swans, a lake, mist", "a tent, a campfire, the Milky Way, at night", "seven fish, under water",
	"birds, the sea, at dawn", "a tree, hills", "a vase of flowers, a room", "a cat, a dog, a tree, hills", "a house, mountains, snow", "a sailing boat, the sea, at sunset", "five trees, a waterfall", "a snowman, three penguins",
}

func TestDrawWishes(t *testing.T) {
	dir := os.Getenv("DRAW_SHEET")
	for i, q := range thirtyWishes {
		w := readWish(q)
		if len(w.Missing) > 0 {
			t.Errorf("%q: not understood: %v", q, w.Missing)
		}
		p := w
		p.Sky = map[string]bool{}
		for k, v := range w.Sky {
			p.Sky[k] = v
		}
		p.settle(rand.New(rand.NewSource(1)))
		said := strings.ReplaceAll(p.says(), " and ", ", ")
		for _, want := range strings.Split(thirtyPlans[i], ", ") {
			if !strings.Contains(", "+said+",", ", "+want+",") {
				t.Errorf("%q: %q isn't in %q", q, want, said)
			}
		}
	}
	const cell, cols = 268, 6
	h := cell * 1448 / 1072
	all := image.NewGray(image.Rect(0, 0, cols*cell, 5*h))
	for i, q := range thirtyWishes {
		svg := drawWish(readWish(q), 1)
		if svg != drawWish(readWish(q), 1) {
			t.Errorf("%q: the same seed makes another picture", q)
		}
		if n := strings.Count(svg, "/>"); n > svgMaxElements-200 || len(svg) > svgMaxBytes {
			t.Errorf("%q: %d elements, %d bytes", q, n, len(svg))
		}
		g, err := svgRaster([]byte(svg), cell, h)
		if err != nil {
			t.Fatalf("%q: %v", q, err)
		}
		lo, hi := uint8(255), uint8(0)
		for _, v := range g.Pix {
			lo, hi = min(lo, v), max(hi, v)
		}
		if hi-lo < 120 {
			t.Errorf("%q: gray in gray, %d to %d", q, lo, hi)
		}
		at := image.Pt(i%cols*cell, i/cols*h)
		draw.Draw(all, image.Rectangle{at, at.Add(image.Pt(cell, h))}, g, image.Point{}, draw.Src)
	}
	if dir != "" {
		f, err := os.Create(filepath.Join(dir, "thirty.png"))
		if err != nil {
			t.Fatal(err)
		}
		_ = png.Encode(f, all)
		f.Close()
	}
}

// What is said to be in a picture can be seen in it: nothing in the sky stands
// behind something on land, or over another; nothing is out of the sheet.
func TestDrawNothingHidden(t *testing.T) {
	wishes := []string{"birds over a tree", "two birds and a castle", "a balloon over a lighthouse", "birds, a tree and a house", "five birds over a church", "a kite and a tree", "three balloons and a windmill", "a plane over a palm", "birds and a ship", "birds over a snowman and a fir",
		"a butterfly over a sunflower", "two butterflies over three tulips", "a rocket and a planet in space", "birds and two sailing boats", "a balloon, a plane and birds over a castle", "birds over an elephant", "a heart over a house and a tree", "birds over a forest with a deer"}
	small := 0
	for _, q := range append(wishes, thirtyWishes...) {
		for seed := int64(1); seed <= 60; seed++ {
			d := drawWished(readWish(q), seed)
			for i, f := range d.fly {
				if f[0] < -1 || f[2] > sceneW+1 || f[1] < -1 || f[3]-f[1] < 20 {
					t.Errorf("%q, %d: it is out of the sheet: %.0f", q, seed, f)
				}
				if f[3]-f[1] < 45 {
					small++
				}
				for _, o := range append(append([][4]float64{}, d.stand...), d.fly[i+1:]...) {
					w, h := math.Min(f[2], o[2])-math.Max(f[0], o[0]), math.Min(f[3], o[3])-math.Max(f[1], o[1])
					if w > 0 && h > 0 && w*h > 0.12*(f[2]-f[0])*(f[3]-f[1]) {
						t.Errorf("%q, %d: %.0f %% of it is behind something", q, seed, 100*w*h/((f[2]-f[0])*(f[3]-f[1])))
					}
				}
			}
		}
	}
	t.Logf("%d very small", small)
}

// DRAW_ONE="a wish|another" DRAW_SHEET=DIR: each as the panel shows it, whole.
func TestDrawOne(t *testing.T) {
	if os.Getenv("DRAW_ONE") == "" {
		t.Skip("DRAW_ONE is not set")
	}
	for i, q := range strings.Split(os.Getenv("DRAW_ONE"), "|") {
		w := readWish(q)
		g, err := svgRaster([]byte(drawWish(w, int64(i+1))), 1072, 1448)
		if err != nil {
			t.Fatal(err)
		}
		bgDither(g, 16)
		f, err := os.Create(filepath.Join(os.Getenv("DRAW_SHEET"), fmt.Sprintf("one-%d.png", i+1)))
		if err != nil {
			t.Fatal(err)
		}
		_ = png.Encode(f, g)
		f.Close()
		w.settle(rand.New(rand.NewSource(1)))
		t.Logf("%q: %s; missing %v", q, w.says(), w.Missing)
	}
}

// What a word stands for that has no shape of its own: from the list, and from
// what the computer's model says it is.
func TestDrawKind(t *testing.T) {
	for is, want := range map[string]string{
		"a breed of dog": "dog", "a type of tree": "tree", "a male horse": "horse", "a large fishing boat": "boat", "a type of bird": "bird", "dog": "dog", "A large bird of prey": "bird",
		"a tall tower with a dome and minarets": "castle", "a flower": "flower", "a flowering plant": "fern", "a sailing boat": "sailing boat", "a deep gorge with steep sides": "mountains",
		"a system of government": "", "a strong wind": "", "a musical instrument": "", "a female name": "", "an idea": "", "the feeling of love": "", "a place for ships by the sea": "", "": "", "a tool used on a boat": "", "a colour of the sky": "",
	} {
		if got := drawKind(is); got != want {
			t.Errorf("%q is drawn as %q, want %q", is, got, want)
		}
	}
	for w, like := range drawLike { // each leads to something that has a shape, and none hides a word that has its own
		if x := readWish(like); x.empty() || len(x.Missing) > 0 {
			t.Errorf("%q is like %q, which has no shape", w, like)
		}
		if drawBook[w] != "" && drawBook[w] != drawBook[like] {
			t.Logf("%q has a shape of its own (%s)", w, drawBook[w])
		}
	}
	for w, want := range map[string]string{"spaniels": "dogs", "poppies": "flowers", "robin": "bird", "finches": "birds", "fishermen": "people", "larches": "firs", "arranha-céus": "city"} {
		if drawLike[w] != want {
			t.Errorf("%s: %q", w, drawLike[w])
		}
	}
}

// "Draw me…" in a chat, and what sounds like it.
func TestDrawAsked(t *testing.T) {
	one := func(s string) []ChatMessage { return []ChatMessage{{Role: "user", Text: s}} }
	for q, want := range map[string]bool{
		"Draw me a fox": true, "please draw a lighthouse in a storm": true, "Can you draw a cat?": true, "Desenha-me um gato": true, "Podes desenhar uma casa na serra?": true,
		"Make a picture of a whale": true, "make me a wallpaper with mountains": true, "Create a lock screen with a moon": true, "Faz um desenho de um barco": true, "paint a sunset over the sea": true,
		"a drawing of an owl, please": true, "Can you draw?": true, "Draw me a cat on a hill": true, "Draw a boat out on the sea": true,
		"Draw a graph of x^2": false, "draw y = 2x + 1": false, "What conclusion do you draw from it?": false, "Draw conclusions from this text": false, "Who painted the Mona Lisa?": false, "Make a table of the planets": false,
		"Make a list of paintings by Monet": false, "I drew a fox yesterday": false, "Can you draw up a plan for the week?": false, "Draw on what you know of me": false, "How do I draw a horse?": false, "": false, "desenha o gráfico de sin(x)": false,
	} {
		if got := drawAsked(one(q)) != ""; got != want {
			t.Errorf("%q: %v", q, got)
		}
	}
	talk := []ChatMessage{{Role: "user", Text: "Draw me a fox"}, {Role: "assistant", Text: "I drew it, and you didn’t keep it. Say “another one”, or say it in other words."}, {Role: "user", Text: "Another one"}}
	if got := drawAsked(talk); got != "Draw me a fox" {
		t.Errorf("another one: %q", got)
	}
	talk = append(talk, ChatMessage{Role: "assistant", Text: "I drew it, and it is in your Backgrounds."}, ChatMessage{Role: "user", Text: "again, please"})
	if got := drawAsked(talk); got != "Draw me a fox" {
		t.Errorf("and once more: %q", got)
	}
	if got := drawAsked([]ChatMessage{{Role: "user", Text: "Tell me a joke"}, {Role: "assistant", Text: "Knock knock."}, {Role: "user", Text: "another one"}}); got != "" {
		t.Errorf("another joke is no drawing: %q", got)
	}
}

func TestReadWish(t *testing.T) {
	for q, want := range map[string]string{
		"draw me a dragon over a castle":         "[castle×1] [] missing [dragon]",
		"Please draw a picture of three cats":    "[cat×3] [] missing []",
		"make a lock screen with a lighthouse":   "[lighthouse×1] [] missing []",
		"desenha-me um farol à noite":            "[lighthouse×1] [] missing []",
		"Albert Einstein on a bicycle":           "[bicycle×1] [] missing [albert einstein]",
		"a dozen birds":                          "[birds×12] [] missing []",
		"99 cats":                                "[cat×12] [] missing []",
		"nothing here says it":                   "[] [] missing [says]",
		"":                                       "[] [] missing []",
		"flores num campo":                       "[daisy×11] [field] missing []",
		"a tiny house far away in the mountains": "[house×1] [mountains] missing []",
	} {
		w := readWish(q)
		l := []string{}
		for _, x := range w.Things {
			l = append(l, fmt.Sprintf("%s×%d", x.ID, x.N))
		}
		if got := fmt.Sprintf("%v %v missing %v", l, w.Ground, w.Missing); got != want {
			t.Errorf("%q: %s\n      want %s", q, got, want)
		}
	}
}
