package main

import (
	"bytes"
	"encoding/json"
	"encoding/xml"
	"fmt"
	"go/format"
	"image"
	"math"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"testing"
	"time"
)

var (
	petMoods = []string{"calm", "glad", "asleep", "wants"}
)

func asJSON(v any) string {
	b, _ := json.Marshal(v)
	return string(b)
}

func wellFormed(t *testing.T, what, svg string) {
	t.Helper()
	d := xml.NewDecoder(strings.NewReader(svg))
	for {
		if _, err := d.Token(); err != nil {
			if err.Error() != "EOF" {
				t.Fatalf("%s is no well-formed SVG: %v", what, err)
			}
			return
		}
	}
}

// inkOf is where a picture has ink: its box, and how many pixels.
func inkOf(g *image.Gray) (image.Rectangle, int) {
	box, n := image.Rectangle{}, 0
	for y := g.Rect.Min.Y; y < g.Rect.Max.Y; y++ {
		for x := g.Rect.Min.X; x < g.Rect.Max.X; x++ {
			if g.GrayAt(x, y).Y < 200 {
				box = box.Union(image.Rect(x, y, x+1, y+1))
				n++
			}
		}
	}
	return box, n
}

// Every kind in every mood and at every age is a picture of its own, drawn
// whole inside its box, by the page (an SVG) and by kosd's own drawer alike.
func TestPetEveryKindMoodAndAgeIsDrawn(t *testing.T) {
	if len(petKinds) != 10 {
		t.Fatalf("%d kinds to choose from, want 10", len(petKinds))
	}
	for _, want := range []string{"bird", "hamster", "rabbit"} { // asked for by name
		if _, ok := petKindOf(want); !ok {
			t.Errorf("no %s among the kinds", want)
		}
	}
	seen := map[string]string{}
	for _, k := range petKinds {
		if k.Name == "" || !strings.HasSuffix(k.Line, ".") {
			t.Errorf("%s: name %q, line %q", k.ID, k.Name, k.Line)
		}
		for _, age := range petAges {
			for _, mood := range petMoods {
				what := k.ID + "/" + age + "/" + mood
				svg := petPortrait(400, petLook{Kind: k.ID, Mood: mood, Age: age, Crack: 2}, "The "+k.Name)
				wellFormed(t, what, svg)
				if strings.Contains(svg, "NaN") || strings.Contains(svg, "Inf") {
					t.Fatalf("%s has a number that is none", what)
				}
				g, err := svgRaster([]byte(svg), 400, 440)
				if err != nil {
					t.Fatalf("%s: kosd can't draw it: %v", what, err)
				}
				box, n := inkOf(g)
				if n < 4000 {
					t.Errorf("%s: only %d pixels of ink", what, n)
				}
				if box.Min.X < 2 || box.Min.Y < 2 || box.Max.X > 398 || box.Max.Y > 438 {
					t.Errorf("%s: its ink %v reaches the edge of its box", what, box)
				}
				// an egg is the same whatever is in it feels; everything else differs by mood
				key := svg
				if other, dup := seen[key]; dup && age != "egg" {
					t.Errorf("%s looks exactly like %s", what, other)
				}
				seen[key] = what
			}
		}
	}
}

// A grown pet stands in the middle of its box, on its floor: every kind's ink
// is measured.
func TestPetStandsInTheMiddleOnItsFloor(t *testing.T) {
	for _, k := range petKinds {
		g, err := svgRaster([]byte(petPlain(petLook{Kind: k.ID, Mood: "calm", Age: "grown"})), 400, 440)
		if err != nil {
			t.Fatal(err)
		}
		box, _ := inkOf(g)
		if box.Max.Y < 400 || box.Max.Y > 438 {
			t.Errorf("%s stands on %d, not on the floor of its box (400 to 438)", k.ID, box.Max.Y)
		}
		mid := float64(box.Min.X+box.Max.X) / 2
		// a tail to one side moves the middle of the ink, never the body: 40 is the widest tail's half
		if mid < 160 || mid > 240 {
			t.Errorf("%s: the middle of its ink is at %.1f of 400", k.ID, mid)
		}
	}
}

var (
	petToneRe = regexp.MustCompile(`<pattern id="(g\d+)" width="(\d)" height="(\d)" patternUnits="userSpaceOnUse">`)
	petUseRe  = regexp.MustCompile(`"url\(#(g\d+)\)"`)
)

// The dots of a tone are whole pixels of the panel wherever it is used: a
// picture's numbers are the panel's pixels, and nothing in it is scaled by
// whoever draws it. (Inside a scaled group the Kindle's browser drew them
// blurred: 19 % of a face's pixels were grey on its own picture, 27 Dec 2026.)
func TestPetTonesAreWholePixels(t *testing.T) {
	for _, size := range [][2]int{{988, 800}, {984, 804}, {700, 380}, {461, 377}, {1236, 900}} {
		for _, kind := range petKinds {
			for _, age := range petAges {
				what := strconv.Itoa(size[0]) + "x" + strconv.Itoa(size[1]) + " " + kind.ID + " " + age
				svg := petRoom(size[0], size[1], petLook{Kind: kind.ID, Mood: "glad", Age: age}, petScene{Night: age == "young"}, "x")
				wellFormed(t, what, svg)
				for _, bad := range []string{"transform", "<g", "scale(", "translate(", "patternTransform"} {
					if strings.Contains(svg, bad) {
						t.Fatalf("%s: the picture has %q in it: something is scaled or moved by the browser", what, bad)
					}
				}
				defs := map[string]bool{}
				for _, m := range petToneRe.FindAllStringSubmatch(svg, -1) {
					defs[m[1]] = true
				}
				if strings.Count(svg, "<pattern") != len(defs) {
					t.Errorf("%s: %d patterns, %d of them as the test knows them", what, strings.Count(svg, "<pattern"), len(defs))
				}
				used := petUseRe.FindAllStringSubmatch(svg, -1)
				for _, m := range used {
					if !defs[m[1]] {
						t.Fatalf("%s: tone %s is used and not defined", what, m[1])
					}
				}
				if len(used) < 3 {
					t.Errorf("%s: only %d places with a tone", what, len(used))
				}
			}
		}
	}
}

// What belongs to a mood (the z of its sleep, a wish, the "!" of one that has
// to go, the sparks of a glad one, the dust of an unwashed one) stands beside
// the pet and never on it: between each mark and the pet's own ink there is a
// gap, for every kind at every age. (Seen on the care sheets, 27 Dec 2026: the
// wish of a fox sat on the tip of its ear, and an owl's "!" on its tuft.)
func TestPetMarksStandClearOfThePet(t *testing.T) {
	const gap = 5 // pixels of the box of 400 x 440
	looks := []petLook{{Mood: "asleep"}, {Mood: "sleepy"}, {Mood: "glad"}, {Mood: "playing"}, {Mood: "grumpy"}, {Mood: "sick"}, {Mood: "needs"},
		{Mood: "wants", Wish: "food"}, {Mood: "wants", Wish: "wash"}, {Mood: "wants", Wish: "play"}, {Mood: "wants", Wish: "cuddle"}, {Mood: "wants", Wish: "wash", Dusty: true}, {Mood: "calm", Dusty: true}}
	for _, k := range petKinds {
		for _, age := range petAges[1:] {
			for _, l := range looks {
				l.Kind, l.Age = k.ID, age
				what := k.ID + "/" + age + "/" + l.Mood + " " + l.Wish
				if l.Dusty {
					what += " dusty"
				}
				var body, marks petInk
				body.at(0, 0, 1, func() { body.body(l) })
				marks.at(0, 0, 1, func() { marks.marks(l) })
				if marks.b.Len() == 0 {
					t.Errorf("%s: nothing is drawn beside it", what)
					continue
				}
				gb, err := svgRaster([]byte(petSVG(400, 440, "", body.defs(), body.b.String())), 400, 440)
				if err != nil {
					t.Fatal(err)
				}
				gm, err := svgRaster([]byte(petSVG(400, 440, "", marks.defs(), marks.b.String())), 400, 440)
				if err != nil {
					t.Fatal(err)
				}
				gf, err := svgRaster([]byte(petPlain(l)), 400, 440)
				if err != nil {
					t.Fatal(err)
				}
				box, n := inkOf(gm)
				if n < 60 {
					t.Errorf("%s: only %d pixels of marks", what, n)
				}
				if box.Min.X < 2 || box.Min.Y < 2 || box.Max.X > 398 || box.Max.Y > 438 {
					t.Errorf("%s: its marks %v reach the edge of its box", what, box)
				}
				// a mark's pixels: its own ink, and whatever it changes in the picture (a white
				// bubble over an ear changes it too)
				near, worst := 0, image.Point{}
				for y := 0; y < 440; y++ {
					for x := 0; x < 400; x++ {
						if gm.GrayAt(x, y).Y >= 200 && gf.GrayAt(x, y).Y == gb.GrayAt(x, y).Y {
							continue
						}
					look:
						for dy := -gap; dy <= gap; dy++ {
							for dx := -gap; dx <= gap; dx++ {
								if xx, yy := x+dx, y+dy; xx >= 0 && yy >= 0 && xx < 400 && yy < 440 && gb.GrayAt(xx, yy).Y < 200 {
									near++
									worst = image.Pt(x, y)
									break look
								}
							}
						}
					}
				}
				if near > 0 {
					t.Errorf("%s: %d pixels of its marks lie on the pet or within %d px of it (one at %v)", what, near, gap, worst)
				}
			}
		}
	}
}

// petboxes.go says where each kind's ink lies in its box at each age, so a
// portrait stands in the middle of its frame by its ink, and where beside it
// the marks of a mood have room. Both tables are what kosd's own drawer
// measures: KOS_PET_BOXES=write go test -run TestPetBoxes writes the file
// anew after a drawing changed.
func TestPetBoxes(t *testing.T) {
	var b strings.Builder
	b.WriteString("package main\n\n// Where each kind's ink lies in its box of 400 x 440 at each age (calm):\n// left, top, right, bottom. Measured by TestPetBoxes, which writes this file\n// (KOS_PET_BOXES=write go test -run TestPetBoxes .). Do not edit.\nvar petBoxes = map[string][4]int{\n")
	bad := 0
	write := os.Getenv("KOS_PET_BOXES") == "write"
	for _, k := range petKinds {
		for _, age := range petAges {
			g, err := svgRaster([]byte(petPlain(petLook{Kind: k.ID, Mood: "calm", Age: age})), 400, 440)
			if err != nil {
				t.Fatal(err)
			}
			box, _ := inkOf(g)
			got := [4]int{box.Min.X, box.Min.Y, box.Max.X, box.Max.Y}
			b.WriteString("\t\"" + k.ID + "/" + age + "\": {" + strconv.Itoa(got[0]) + ", " + strconv.Itoa(got[1]) + ", " + strconv.Itoa(got[2]) + ", " + strconv.Itoa(got[3]) + "},\n")
			if want, ok := petBoxes[k.ID+"/"+age]; !ok || want != got {
				bad++
				if !write {
					t.Errorf("%s/%s: its ink lies at %v, petboxes.go says %v", k.ID, age, got, want)
				}
			}
		}
	}
	b.WriteString("}\n\n// Where the marks of a mood have room beside each kind at each age: how far\n// their corner is moved from the top right one of the box, which tail a wish\n// has, and how far the dust and the two marks of play are moved. Measured\n// with the boxes above; a kind with no room at all fails the test.\nvar petMarkAt = map[string]petMarkPlace{\n")
	for _, k := range petKinds {
		for _, age := range petAges[1:] {
			got, short := petMarkRoom(t, k.ID, age)
			for _, what := range short {
				t.Errorf("%s/%s: no room in its box for %s", k.ID, age, what)
			}
			b.WriteString(fmt.Sprintf("\t\"%s/%s\": {%d, %d, %d, %d, %d, %d, %d, %d, %d},\n", k.ID, age, got.X, got.Y, got.Tail, got.DustX, got.DustY, got.LeftX, got.LeftY, got.RightX, got.RightY))
			if want, ok := petMarkAt[k.ID+"/"+age]; !ok || want != got {
				bad++
				if !write {
					t.Errorf("%s/%s: its marks have room at %+v, petboxes.go says %+v", k.ID, age, got, want)
				}
			}
		}
	}
	b.WriteString("}\n")
	if write && bad > 0 {
		src, err := format.Source([]byte(b.String()))
		if err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile("petboxes.go", src, 0o644); err != nil {
			t.Fatal(err)
		}
		t.Logf("petboxes.go written anew: %d entries had changed", bad)
	}
}

// petMarkRoom measures where beside a kind of an age its marks have room: the
// nearest place to where they are drawn by themselves that keeps petMarkGap
// pixels from the pet's ink (in any of its faces) and stays in the box.
const petMarkGap = 6

func petMarkRoom(t *testing.T, kind, age string) (petMarkPlace, []string) {
	t.Helper()
	draw := func(fn func(p *petInk)) *image.Gray {
		var p petInk
		p.at(0, 0, 1, func() { fn(&p) })
		g, err := svgRaster([]byte(petSVG(400, 440, "", p.defs(), p.b.String())), 400, 440)
		if err != nil {
			t.Fatal(err)
		}
		return g
	}
	// the pet's ink, in every face it has
	var ink [440][400]bool
	looks := []petLook{}
	for _, mood := range []string{"calm", "glad", "asleep", "wants", "grumpy", "sick", "playing"} {
		looks = append(looks, petLook{Mood: mood, Shape: "bright"})
	}
	for _, g := range petGoods { // …and with everything it can wear
		switch g.Slot {
		case "hat":
			looks = append(looks, petLook{Mood: "calm", Hat: g.ID})
		case "glasses":
			looks = append(looks, petLook{Mood: "calm", Specs: g.ID})
		case "neck":
			looks = append(looks, petLook{Mood: "calm", Neck: g.ID})
		}
	}
	for _, l := range looks {
		l.Kind, l.Age = kind, age
		g := draw(func(p *petInk) { p.body(l) })
		for y := 0; y < 440; y++ {
			for x := 0; x < 400; x++ {
				if g.GrayAt(x, y).Y < 200 {
					ink[y][x] = true
				}
			}
		}
	}
	// …and everything nearer to it than the gap
	var row, blocked [440][400]bool
	for y := 0; y < 440; y++ {
		for x := 0; x < 400; x++ {
			for d := -petMarkGap; d <= petMarkGap && !row[y][x]; d++ {
				if xx := x + d; xx >= 0 && xx < 400 && ink[y][xx] {
					row[y][x] = true
				}
			}
		}
	}
	for y := 0; y < 440; y++ {
		for x := 0; x < 400; x++ {
			for d := -petMarkGap; d <= petMarkGap && !blocked[y][x]; d++ {
				if yy := y + d; yy >= 0 && yy < 440 && row[yy][x] {
					blocked[y][x] = true
				}
			}
		}
	}
	points := func(g *image.Gray, keep func(x, y int) bool) []image.Point {
		var out []image.Point
		for y := 0; y < 440; y++ {
			for x := 0; x < 400; x++ {
				if g.GrayAt(x, y).Y < 200 && keep(x, y) {
					out = append(out, image.Pt(x, y))
				}
			}
		}
		return out
	}
	disc := func(cx, cy, r float64) []image.Point {
		var out []image.Point
		for y := int(cy - r - 1); y <= int(cy+r+1); y++ {
			for x := int(cx - r - 1); x <= int(cx+r+1); x++ {
				if math.Hypot(float64(x)+0.5-cx, float64(y)+0.5-cy) <= r {
					out = append(out, image.Pt(x, y))
				}
			}
		}
		return out
	}
	free := func(fp []image.Point, dx, dy int) bool {
		for _, q := range fp {
			x, y := q.X+dx, q.Y+dy
			if x < 3 || y < 3 || x > 396 || y > 436 || blocked[y][x] {
				return false
			}
		}
		return true
	}
	// the nearest place a footprint is free at, at most 90 pixels away
	type shift struct{ x, y int }
	var all []shift
	for dy := -90; dy <= 90; dy++ {
		for dx := -90; dx <= 90; dx++ {
			all = append(all, shift{dx, dy})
		}
	}
	sort.SliceStable(all, func(i, j int) bool {
		return all[i].x*all[i].x+all[i].y*all[i].y < all[j].x*all[j].x+all[j].y*all[j].y
	})
	place := func(fp []image.Point) (int, int, bool) {
		for _, s := range all {
			if free(fp, s.x, s.y) {
				return s.x, s.y, true
			}
		}
		return 0, 0, false
	}
	any := func(x, y int) bool { return true }
	var m petMarkPlace
	var short []string
	// the corner: every mood's mark there, and the whole round of a wish
	corner := disc(petCornerX, petCornerY, petWishR+3.5)
	for _, l := range []petLook{{Mood: "asleep"}, {Mood: "sleepy"}, {Mood: "grumpy"}, {Mood: "sick"}, {Mood: "needs"}} {
		l := l
		corner = append(corner, points(draw(func(p *petInk) { p.marksAt(l, petMarkPlace{}) }), any)...)
	}
	ok := false
	if m.X, m.Y, ok = place(corner); !ok {
		short = append(short, "a mood's mark in its corner")
	} else {
		for i, d := range petTails { // the first tail that has room
			cx, cy := petCornerX+float64(m.X), petCornerY+float64(m.Y)
			dots := append(disc(cx+d[0]*(petWishR+14), cy+d[1]*(petWishR+14), 9.5), disc(cx+d[0]*(petWishR+30), cy+d[1]*(petWishR+30), 6)...)
			if free(dots, 0, 0) {
				m.Tail = i + 1
				break
			}
		}
	}
	if m.DustX, m.DustY, ok = place(points(draw(func(p *petInk) { p.marksAt(petLook{Mood: "calm", Dusty: true}, petMarkPlace{}) }), any)); !ok {
		short = append(short, "its dust")
	}
	play := draw(func(p *petInk) { p.marksAt(petLook{Mood: "playing"}, petMarkPlace{}) })
	if m.LeftX, m.LeftY, ok = place(points(play, func(x, y int) bool { return x < 200 })); !ok {
		short = append(short, "the mark of play on its left")
	}
	if m.RightX, m.RightY, ok = place(points(play, func(x, y int) bool { return x >= 200 })); !ok {
		short = append(short, "the mark of play on its right")
	}
	return m, short
}

// A portrait's ink is in the middle of its frame, up and down and from side to
// side, at every size a tile or a sheet asks for: to one pixel. Its ink is all
// that is drawn of it: with the marks of a mood (the sparks of the glad one an
// album's picture shows, the z of a sleeper, a wish) the whole of it stands in
// the middle. (The sweep in Ink at the biggest text, 27 Dec 2026: an album's
// pictures stood 15 px low in their tiles, their feet on the frame.)
func TestPetPortraitIsInTheMiddleByItsInk(t *testing.T) {
	looks := []petLook{{Mood: "calm"}, {Mood: "glad"}, {Mood: "asleep"}, {Mood: "sleepy"}, {Mood: "playing"}, {Mood: "grumpy"}, {Mood: "sick"}, {Mood: "needs"},
		{Mood: "wants", Wish: "food"}, {Mood: "wants", Wish: "cuddle"}, {Mood: "wants", Wish: "wash", Dusty: true}, {Mood: "calm", Dusty: true}}
	for _, w := range []int{302, 314, 400, 461, 546, 600} {
		h := (w*11 + 5) / 10
		for _, k := range petKinds {
			for _, age := range petAges {
				for _, l := range looks {
					if w != 400 && w != 302 && l.Mood != "calm" && l.Mood != "glad" { // (every mood at two sizes, the album's two at all)
						continue
					}
					l.Kind, l.Age = k.ID, age
					what := fmt.Sprintf("%s/%s/%s %s at %d", k.ID, age, l.Mood, l.Wish, w)
					if l.Dusty {
						what += ", dusty"
					}
					g, err := svgRaster([]byte(petPortrait(w, l, "x")), w, h)
					if err != nil {
						t.Fatal(err)
					}
					box, _ := inkOf(g)
					left, r, top, bottom := box.Min.X, w-box.Max.X, box.Min.Y, h-box.Max.Y
					if d := left - r; d < -2 || d > 2 {
						t.Errorf("%s: %d px of paper at the left, %d at the right", what, left, r)
					}
					if d := top - bottom; d < -2 || d > 2 {
						t.Errorf("%s: %d px of paper above, %d below", what, top, bottom)
					}
					if left < 2 || r < 2 || top < 2 || bottom < 2 {
						t.Errorf("%s: it touches its frame (%d %d %d %d)", what, left, top, r, bottom)
					}
				}
			}
		}
	}
}

// A path keeps its shape when it is moved and scaled: big letters are places,
// small ones steps, an arc keeps its turn and its flags.
func TestPetPlace(t *testing.T) {
	for _, c := range []struct {
		d       string
		x, y, k float64
		want    string
	}{
		{"M 10 20 L 30 40 Z", 0, 0, 1, "M 10 20 L 30 40 Z"},
		{"M 10 20 L 30 40 Z", 100, 200, 2, "M 120 240 L 160 280 Z"},
		{"M 10 20 q 10 13 20 0", 5, 5, 0.5, "M 10 15 q 5 6.5 10 0"},
		{"M 82 172 A 64 64 0 0 1 210 172 Z", 10, 0, 0.5, "M 51 86 A 32 32 0 0 1 115 86 Z"},
		{"M 0 0 L 10 0 20 10 H 5 V 7 h 2 v -2", 1, 2, 2, "M 1 2 L 21 2 41 22 H 11 V 16 h 4 v -4"},
		{"M 1 1 C 2 2 3 3 4 4 Q 5 5 6 6 M 7 7 L 8 8", 0, 10, 1, "M 1 11 C 2 12 3 13 4 14 Q 5 15 6 16 M 7 17 L 8 18"},
	} {
		if got := petPlace(c.d, c.x, c.y, c.k); got != c.want {
			t.Errorf("petPlace(%q, %v, %v, %v) = %q, want %q", c.d, c.x, c.y, c.k, got, c.want)
		}
	}
	if got := petMirror("M 100 162 L 90 32 Q 150 10 188 98 Z"); petPlace(got, 0, 0, 2) != "M 600 324 L 620 64 Q 500 20 424 196 Z" {
		t.Errorf("a mirrored path, placed: %q", petPlace(got, 0, 0, 2))
	}
	// a place inside a place: the inner one's numbers are the outer one's
	var p petInk
	p.at(100, 50, 2, func() {
		p.at(10, 10, 0.5, func() { p.circ(4, 4, 2, petK, petK, 8) })
		p.rect(1, 1, 2, 2, 1, petP, "", 0)
	})
	p.circ(1, 2, 3, "", "", 0)
	want := `<circle cx="124" cy="74" r="2" fill="#000" stroke="#000" stroke-width="8" stroke-linejoin="round" stroke-linecap="round"/>` +
		`<rect x="102" y="52" width="4" height="4" rx="2" fill="#fff"/><circle cx="1" cy="2" r="3" fill="none"/>`
	if got := p.b.String(); got != want {
		t.Errorf("places inside places:\n got %s\nwant %s", got, want)
	}
}

// What belongs to a mood is drawn in the corners of the pet's box: the window
// and the shelf stand clear of them in a room of any shape. (A glad pet's mark
// lay on the black window at night and could not be seen.)
func TestPetRoomKeepsTheCornersOfItsBoxFree(t *testing.T) {
	for w := 300; w <= 1600; w += 37 {
		for h := 200; h <= 1300; h += 41 {
			for _, age := range []string{"egg", "grown"} {
				pl := petRoomPlan(w, h, age)
				// the marks reach from 14 to 392 of the box's 400
				left, right := float64(pl.petX)+14*pl.s, float64(pl.petX)+392*pl.s
				if win := float64(pl.winX) + 120*pl.u + 3*pl.u; win > left {
					t.Fatalf("%dx%d %s: the window ends at %.0f, the pet's marks begin at %.0f", w, h, age, win, left)
				}
				if shelf := float64(pl.shelfX) - 3*pl.u; shelf < right {
					t.Fatalf("%dx%d %s: the shelf begins at %.0f, the pet's marks end at %.0f", w, h, age, shelf, right)
				}
				if pl.winX < 0 || float64(pl.shelfX)+136*pl.u > float64(w) {
					t.Fatalf("%dx%d: the window or the shelf is outside the room", w, h)
				}
				// its feet are on the rug, and the rug on the floor
				if feet := float64(pl.petY) + 430*pl.s; feet < float64(pl.floor) || feet > float64(h) {
					t.Fatalf("%dx%d %s: its feet are at %.0f, the floor goes from %d to %d", w, h, age, feet, pl.floor, h)
				}
				if float64(pl.rug)+50*pl.u+3 > float64(h) || float64(pl.rug)-50*pl.u < float64(pl.floor) {
					t.Fatalf("%dx%d: the rug (%d ± %.0f) isn't on the floor (%d to %d)", w, h, pl.rug, 50*pl.u, pl.floor, h)
				}
				if pl.petY < 0 && age == "grown" && float64(h) >= 0.75*float64(w) {
					t.Fatalf("%dx%d: the pet's box begins above the room (%d)", w, h, pl.petY)
				}
			}
		}
	}
}

// kosd draws the room as the page does: day and night are different skies.
func TestPetRoomByDayAndNight(t *testing.T) {
	look := petLook{Kind: "owl", Mood: "calm", Age: "grown"}
	day, night := petRoom(984, 804, look, petScene{}, "Pip"), petRoom(984, 804, look, petScene{Night: true}, "Pip")
	if day == night {
		t.Fatal("the window shows the same sky by day and at night")
	}
	for name, svg := range map[string]string{"day": day, "night": night} {
		g, err := svgRaster([]byte(svg), 984, 804)
		if err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		if _, n := inkOf(g); n < 50000 {
			t.Errorf("%s: only %d pixels of ink in the room", name, n)
		}
	}
	if !strings.Contains(day, `aria-label="Pip"`) {
		t.Error("the picture doesn't say what it shows")
	}
	if got := petRoom(1, 1, look, petScene{}, `a "b" <c>`); !strings.Contains(got, `width="200" height="160"`) || !strings.Contains(got, "a &quot;b&quot; &lt;c&gt;") {
		t.Errorf("a room of no size, or a name with signs: %.200s", got)
	}
}

func petDo(t *testing.T, k *Kernel, in petAsk) petView {
	t.Helper()
	v, err := k.Pet.do(in)
	if err != nil {
		t.Fatalf("%s: %v", in.What, err)
	}
	return v
}

// From the egg to a pet: six strokes, a moment of shaking, and it is out.
func TestPetHatchesFromItsEgg(t *testing.T) {
	k := newTestKernel(t)
	_, _ = k.Pet.clock(0, "12:00", false)
	if v := k.Pet.view(984, 804); v.Pet != nil || v.Picture != "" || v.Next <= 0 {
		t.Fatalf("before there is one: %+v", v)
	}
	if _, err := k.Pet.do(petAsk{What: "stroke"}); err == nil {
		t.Fatal("a stroke with no pet was taken")
	}
	v := petDo(t, k, petAsk{What: "choose", Kind: "rabbit", Name: "  Miss \t Fluff\n", W: 984, H: 804})
	if v.Pet == nil || v.Pet.Name != "Miss Fluff" || v.Pet.Age != "egg" || v.Pet.Crack != 0 || v.Pet.KindName != "rabbit" || !strings.Contains(v.Picture, "<svg") {
		t.Fatalf("a new egg: %+v", v.Pet)
	}
	if !strings.Contains(v.Pet.Line, "stroke") {
		t.Errorf("the egg doesn't say what to do: %q", v.Pet.Line)
	}
	if _, err := k.Pet.do(petAsk{What: "choose", Kind: "owl", Name: "Two"}); err == nil || !strings.Contains(err.Error(), "Miss Fluff") {
		t.Fatalf("a second pet: %v", err)
	}
	cracks, lines := []int{}, map[string]bool{}
	for i := 1; i < petWarmth; i++ {
		v = petDo(t, k, petAsk{What: "stroke"})
		if v.Pet.Age != "egg" || v.Pet.Warm != i || v.Pet.Hatched != 0 {
			t.Fatalf("stroke %d: %+v", i, v.Pet)
		}
		cracks = append(cracks, v.Pet.Crack)
		lines[v.Pet.Line] = true
	}
	if got, _ := json.Marshal(cracks); string(got) != "[0,1,1,2,2]" {
		t.Errorf("the cracks came as %s", got)
	}
	if len(lines) < 3 {
		t.Errorf("the egg said only %d things on its way", len(lines))
	}
	v = petDo(t, k, petAsk{What: "stroke", W: 984, H: 804})
	if v.Pet.Age != "egg" || v.Pet.Crack != 3 || v.Pet.Hatched == 0 || v.Next > int64(petHatching/time.Millisecond)+1 || v.Next <= 0 {
		t.Fatalf("the sixth stroke: %+v, next %d", v.Pet, v.Next)
	}
	shaking := v.Picture
	if v2 := petDo(t, k, petAsk{What: "stroke"}); v2.Pet.Warm != petWarmth || v2.Pet.Age != "egg" {
		t.Fatalf("a stroke while it comes out: %+v", v2.Pet)
	}
	if _, err := k.Pet.clock(int64(petHatching/time.Millisecond)+10, "", false); err != nil {
		t.Fatal(err)
	}
	v = k.Pet.view(984, 804)
	if v.Pet.Age != "baby" || v.Pet.Mood != "glad" || v.Pet.Line != "Hello, Miss Fluff!" || v.Picture == shaking || v.Pet.Days != 0 {
		t.Fatalf("out of the egg: %+v", v.Pet)
	}
	if v.Next <= 0 || v.Next > int64(petHello/time.Millisecond)+1 {
		t.Fatalf("glad to be out until %d ms from now", v.Next)
	}
	_, _ = k.Pet.clock(int64(petHello/time.Millisecond)+10, "", false)
	if v = k.Pet.view(0, 0); v.Pet.Mood != "calm" || v.Picture != "" {
		t.Fatalf("after its hello: %+v", v.Pet)
	}
}

// hatched is a pet just out of its egg, a little after noon by its own clock.
func hatched(t *testing.T, k *Kernel, kind, name string) {
	t.Helper()
	_, _ = k.Pet.clock(0, "12:00", false)
	petDo(t, k, petAsk{What: "choose", Kind: kind, Name: name})
	for i := 0; i < petWarmth; i++ {
		petDo(t, k, petAsk{What: "stroke"})
	}
	_, _ = k.Pet.clock(int64((petHatching+petHello)/time.Millisecond)+50, "", false)
	// What a pet makes of a food comes from the moment its egg arrived, and
	// that moment is the test's own millisecond: about one run in five, the
	// soup a test feeds was something this pet turns away from (27 Dec 2026).
	// So the egg is moved back, a millisecond at a time, to a moment at which
	// it simply likes what the tests feed.
	s := k.Pet.load()
	for n := 0; ; n++ {
		fine := petTaste(s, "fish") >= 1
		for _, f := range []string{"soup", "porridge", "biscuit", "cake", "honey"} {
			if petTaste(s, f) != 1 && petKindLoves[s.Kind] != f {
				fine = false
			}
		}
		if fine {
			break
		}
		if n > 20000 {
			t.Fatal("no moment for the egg at which it likes what the tests feed")
		}
		s.Egg--
	}
	if err := k.Pet.save(s); err != nil {
		t.Fatal(err)
	}
}

// A stroke makes it glad for a while, and it says something else each time.
func TestPetIsGladWhenStroked(t *testing.T) {
	k := newTestKernel(t)
	hatched(t, k, "fox", "Pip")
	calm := k.Pet.view(984, 804)
	if calm.Pet.Mood != "calm" || calm.Night {
		t.Fatalf("at noon: %+v night %v", calm.Pet, calm.Night)
	}
	said := map[string]bool{}
	last := ""
	for i := 0; i < 6; i++ {
		v := petDo(t, k, petAsk{What: "stroke", W: 984, H: 804})
		if v.Pet.Mood != "glad" || v.Picture == calm.Picture || v.Next <= 0 || v.Next > int64(petGlad/time.Millisecond)+1 {
			t.Fatalf("stroke %d: %+v next %d", i, v.Pet, v.Next)
		}
		if v.Pet.Line == last {
			t.Errorf("it said %q twice in a row", last)
		}
		last = v.Pet.Line
		said[last] = true
	}
	if len(said) < 3 {
		t.Errorf("only %d sentences for a stroke", len(said))
	}
	_, _ = k.Pet.clock(int64(petGlad/time.Millisecond)+10, "", false)
	v := k.Pet.view(984, 804)
	if v.Pet.Mood != "calm" || v.Picture != calm.Picture {
		t.Fatalf("a while after: %+v", v.Pet)
	}
	// nothing changes by itself before one of its needs has moved on: the page asks again then, not before
	if v.Next < int64(10*time.Minute/time.Millisecond) || v.Next > int64(2*time.Hour/time.Millisecond) {
		t.Errorf("at noon the next change is in %d ms, want when a need has moved on", v.Next)
	}
	_, _ = k.Pet.clock(0, "21:00", false)
	if n := k.Pet.view(984, 804); !n.Night || n.Picture == calm.Picture || !strings.Contains(n.Pet.Line, "Pip") || n.Pet.Mood != "sleepy" || n.Pet.Asleep {
		t.Fatalf("at nine in the evening: night %v, %+v", n.Night, n.Pet)
	}
	_, _ = k.Pet.clock(0, "07:00", false)
	if n := k.Pet.view(984, 804); n.Night || n.Pet.Asleep {
		t.Fatalf("at seven in the morning it is day again, and it is up: %+v", n.Pet)
	}
}

// It grows by the clock: years pass in a moment here, and a clock set back
// makes it no younger than new.
func TestPetGrowsByTheClock(t *testing.T) {
	k := newTestKernel(t)
	hatched(t, k, "tortoise", "Olm")
	want := []struct {
		days int
		age  string
	}{{0, "baby"}, {2, "baby"}, {3, "child"}, {9, "child"}, {10, "young"}, {29, "young"}, {30, "grown"}, {119, "grown"}, {120, "wise"}, {3650, "wise"}}
	day, at := int64(24*time.Hour/time.Millisecond), 0
	pictures := map[string]string{}
	for _, w := range want {
		_, _ = k.Pet.clock(int64(w.days-at)*day, "", false)
		at = w.days
		v := k.Pet.view(984, 804)
		if v.Pet.Age != w.age || v.Pet.Days < w.days || v.Pet.Days > w.days+1 {
			t.Fatalf("after %d days: %s, %d days", w.days, v.Pet.Age, v.Pet.Days)
		}
		if v.Next <= 0 || v.Next > day+1 {
			t.Fatalf("after %d days the next change is in %d ms: more than a day", w.days, v.Next)
		}
		pictures[w.age] = v.Picture
	}
	if pictures["baby"] == pictures["child"] || pictures["child"] == pictures["young"] || pictures["young"] == pictures["grown"] {
		t.Error("it looks the same at two ages")
	}
	_, _ = k.Pet.clock(-4000*day, "", false) // the Kindle's clock fell back to before it hatched
	if v := k.Pet.view(984, 804); v.Pet.Days != 0 || v.Pet.Age != "baby" || v.Next <= 0 {
		t.Fatalf("with the clock set back: %+v next %d", v.Pet, v.Next)
	}
	if v := petDo(t, k, petAsk{What: "stroke"}); v.Pet.Mood != "glad" {
		t.Fatalf("a stroke with the clock set back: %+v", v.Pet)
	}
}

// The test clock goes back to the Kindle's own, and a real Kindle has none.
func TestPetClockResets(t *testing.T) {
	k := newTestKernel(t)
	before := k.Pet.now()
	_, _ = k.Pet.clock(400*24*3600*1000, "", false)
	if d := k.Pet.now().Sub(before); d < 399*24*time.Hour {
		t.Fatalf("the clock moved on by %v", d)
	}
	_, _ = k.Pet.clock(0, "", true)
	if d := k.Pet.now().Sub(before); d < 0 || d > time.Minute {
		t.Fatalf("after a reset the clock is %v from the Kindle's", d)
	}
	if now, _ := k.Pet.clock(5000, "", true); now.Sub(before) < 5*time.Second || now.Sub(before) > time.Minute {
		t.Fatalf("a reset with a step: %v from the Kindle's", now.Sub(before))
	}
	_, _ = k.Pet.clock(0, "", true)
}

// What stands in the store is not always what the kernel wrote: a backup from
// elsewhere, a file mended by hand. The pet is taken as far as it makes sense.
func TestPetTakesAnOddStateAsFarAsItMakesSense(t *testing.T) {
	k := newTestKernel(t)
	put := func(v string) petView {
		t.Helper()
		if err := k.KV.Put("pet", "state", []byte(v)); err != nil {
			t.Fatal(err)
		}
		v2 := k.Pet.view(984, 804)
		if v2.Pet != nil {
			wellFormed(t, v, v2.Picture)
		}
		return v2
	}
	_, _ = k.Pet.clock(0, "12:00", false)
	now := k.Pet.now().UnixMilli()
	n := func(v int64) string { return strconv.FormatInt(v, 10) }
	if v := put(`{"kind":"dragon","name":"Pip"}`); v.Pet != nil {
		t.Errorf("an animal nobody knows: %+v", v.Pet)
	}
	if v := put(`"not a pet"`); v.Pet != nil {
		t.Errorf("something that is no pet: %+v", v.Pet)
	}
	if v := put(`{"kind":"fox","name":"` + strings.Repeat("Wilhelmina ", 30) + `","hatched":` + n(now-5*24*3600*1000) + `}`); v.Pet == nil || v.Pet.Name != "Wilhelmina Wilhelmina Wi" || v.Pet.Age != "child" || v.Pet.Egg != v.Pet.Hatched {
		t.Errorf("a name of 330 letters, and no day it arrived: %+v", v.Pet)
	}
	if v := put(`{"kind":"blot","name":" \n\t "}`); v.Pet == nil || v.Pet.Name != "Ink drop" || v.Pet.Age != "egg" {
		t.Errorf("no name: %+v", v.Pet)
	}
	if v := put(`{"kind":"owl","name":"Pip\nthe second","warm":-4,"strokes":-9}`); v.Pet == nil || v.Pet.Name != "Pip the second" || v.Pet.Warm != 0 || v.Pet.Crack != 0 {
		t.Errorf("a name of two lines, strokes below nothing: %+v", v.Pet)
	}
	// warm enough and never opened: one more stroke opens it
	if v := put(`{"kind":"cat","name":"Pip","warm":900}`); v.Pet == nil || v.Pet.Age != "egg" || v.Pet.Warm != petWarmth-1 {
		t.Errorf("an egg warmer than warm: %+v", v.Pet)
	}
	if v := petDo(t, k, petAsk{What: "stroke"}); v.Pet.Hatched == 0 || v.Pet.Line != "Here it comes!" {
		t.Errorf("the stroke after that: %+v", v.Pet)
	}
	// hatched in a time to come (the clock was wrong when it did): a baby of 0 days, calm
	if v := put(`{"kind":"bird","name":"Pip","hatched":` + n(now+400*24*3600*1000) + `,"glad":` + n(now+900*24*3600*1000) + `}`); v.Pet == nil || v.Pet.Age != "baby" || v.Pet.Days != 0 || v.Pet.Mood != "calm" {
		t.Errorf("hatched in a year to come: %+v", v.Pet)
	}
	if v := put(`{"kind":"rabbit","name":"Pip","hatched":-5,"egg":-7}`); v.Pet == nil || v.Pet.Age != "egg" || v.Pet.Egg != 0 {
		t.Errorf("days before days: %+v", v.Pet)
	}
}

func TestPetNames(t *testing.T) {
	for in, want := range map[string]string{
		"Pip": "Pip", "  Pip  ": "Pip", "Dona\tFlor\r\nII": "Dona Flor II", "Zé": "Zé", "小猫": "小猫",
		strings.Repeat("a", petNameMost): strings.Repeat("a", petNameMost), "a\x00b\x07c": "a b c",
	} {
		if got, err := petName(in); err != nil || got != want {
			t.Errorf("petName(%q) = %q, %v; want %q", in, got, err, want)
		}
	}
	for _, in := range []string{"", "   ", "\n\t", strings.Repeat("a", petNameMost+1), strings.Repeat("ñ", 300)} {
		if got, err := petName(in); err == nil || !strings.HasSuffix(err.Error(), ".") {
			t.Errorf("petName(%.30q) = %q, %v: want a sentence that says why not", in, got, err)
		}
	}
	k := newTestKernel(t)
	if _, err := k.Pet.do(petAsk{What: "choose", Kind: "dragon", Name: "Pip"}); err == nil {
		t.Error("a kind that isn't one was taken")
	}
	if _, err := k.Pet.do(petAsk{What: "choose", Kind: "owl", Name: strings.Repeat("x", 300)}); err == nil {
		t.Error("a name of 300 letters was taken")
	}
	if k.Pet.load() != nil {
		t.Fatal("a refused choice left a pet behind")
	}
	hatched(t, k, "owl", "Pip")
	if v := petDo(t, k, petAsk{What: "name", Name: "Dona Flor"}); v.Pet.Name != "Dona Flor" || !strings.Contains(v.Pet.Line, "Dona Flor") {
		t.Fatalf("renamed: %+v", v.Pet)
	}
	if _, err := k.Pet.do(petAsk{What: "name", Name: " "}); err == nil {
		t.Error("an empty name was taken")
	}
	if _, err := k.Pet.do(petAsk{What: "dance"}); err == nil || !strings.Contains(err.Error(), "dance") {
		t.Errorf("an unknown wish: %v", err)
	}
	if v := k.Pet.view(0, 0); v.Pet.Name != "Dona Flor" {
		t.Fatalf("after the refusals: %+v", v.Pet)
	}
}

// A goodbye has to be meant, takes everything of the pet along, and leaves
// room for another one.
func TestPetGoodbye(t *testing.T) {
	k := newTestKernel(t)
	hatched(t, k, "cat", "Mia")
	_ = k.KV.Put("pet", "diary", json.RawMessage(`["a day"]`))
	if _, err := k.Pet.do(petAsk{What: "goodbye"}); err == nil {
		t.Fatal("a goodbye that wasn't meant was taken")
	}
	if k.Pet.load() == nil {
		t.Fatal("it left without a goodbye")
	}
	v := petDo(t, k, petAsk{What: "goodbye", Sure: true, W: 984, H: 804})
	if v.Pet != nil || v.Picture != "" {
		t.Fatalf("after the goodbye: %+v", v)
	}
	if keys, _ := k.KV.Keys("pet"); len(keys) != 0 {
		t.Fatalf("it left %v behind", keys)
	}
	if v := petDo(t, k, petAsk{What: "choose", Kind: "bird", Name: "Tui"}); v.Pet == nil || v.Pet.Age != "egg" || v.Pet.Warm != 0 {
		t.Fatalf("another one after it: %+v", v.Pet)
	}
}

// A backup takes the pet along, and a restore brings it back as it was.
func TestPetComesBackFromABackup(t *testing.T) {
	k := newTestKernel(t)
	hatched(t, k, "hamster", "Nut")
	petDo(t, k, petAsk{What: "stroke"})
	// with what is its own: leaves, things, where it is, its collection and its owner's birthday
	petSet(t, k, func(s *petState) {
		s.Leaves, s.Earned, s.Own, s.On = 40, 95, []string{"cap", "kite"}, map[string]string{"hat": "cap"}
		s.Where, s.Been, s.Skies, s.Seasons, s.Feasts, s.Yours = "garden", []string{"room", "garden"}, []string{"rain"}, []string{"winter"}, []string{"its"}, "03-14"
	})
	before := k.Pet.load()
	info, err := k.writeBackup("manual")
	if err != nil {
		t.Fatal(err)
	}
	petDo(t, k, petAsk{What: "goodbye", Sure: true})
	petDo(t, k, petAsk{What: "choose", Kind: "owl", Name: "Other"})
	if err := k.restore(info.Name); err != nil {
		t.Fatal(err)
	}
	after := k.Pet.load()
	if a, b := asJSON(after), asJSON(before); after == nil || a != b {
		t.Fatalf("restored %s, was %s", a, b)
	}
	if after.Where != "garden" || after.Yours != "03-14" || len(after.Been) != 2 || after.On["hat"] != "cap" || after.Leaves != 40 {
		t.Fatalf("restored without its things, its place or its book: %s", asJSON(after))
	}
	// a state that is no pet's (a file cut short, another version's) is no pet, and no crash
	for _, bad := range []string{`{}`, `{"kind":"dragon","name":"x"}`, `[1,2]`, `"pet"`, `{"kind":"owl","name":"A","hatched":-5,"warm":99}`} {
		_ = k.KV.Put("pet", "state", json.RawMessage(bad))
		v := k.Pet.view(600, 400)
		if strings.Contains(bad, `"owl"`) != (v.Pet != nil) {
			t.Errorf("state %s: pet %+v", bad, v.Pet)
		}
	}
}

func TestPetRoutes(t *testing.T) {
	k := newTestKernel(t)
	srv := httptest.NewServer(k.Routes())
	defer srv.Close()
	call := func(method, path string, body any) (int, map[string]any, []byte) {
		t.Helper()
		var rd *bytes.Reader
		b, _ := json.Marshal(body)
		rd = bytes.NewReader(b)
		req, _ := http.NewRequest(method, srv.URL+path, rd)
		req.Header.Set("Content-Type", "application/json")
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer resp.Body.Close()
		var raw bytes.Buffer
		_, _ = raw.ReadFrom(resp.Body)
		var out map[string]any
		_ = json.Unmarshal(raw.Bytes(), &out)
		return resp.StatusCode, out, raw.Bytes()
	}
	if code, out, _ := call("GET", "/api/pet", nil); code != 200 || out["pet"] != nil {
		t.Fatalf("GET /api/pet with none: %d %v", code, out)
	}
	code, _, raw := call("GET", "/api/pet/kinds?w=150", nil)
	var kinds []struct{ ID, Name, Line, Picture string }
	if err := json.Unmarshal(raw, &kinds); err != nil || code != 200 || len(kinds) != 10 {
		t.Fatalf("kinds: %d %v %d", code, err, len(kinds))
	}
	for _, kd := range kinds {
		if !strings.Contains(kd.Picture, `width="150" height="165"`) || kd.Name == "" {
			t.Errorf("kind %s: %.80s", kd.ID, kd.Picture)
		}
	}
	if _, _, raw := call("GET", "/api/pet/kinds", nil); bytes.Contains(raw, []byte("<svg")) {
		t.Error("the kinds came with pictures nobody asked for")
	}
	if code, _, _ := call("GET", "/api/pet/do", nil); code != 405 {
		t.Errorf("GET /api/pet/do: %d", code)
	}
	if code, out, _ := call("POST", "/api/pet/do", map[string]any{"what": "stroke"}); code != 409 || out["error"] == nil {
		t.Errorf("a stroke with no pet: %d %v", code, out)
	}
	if code, out, _ := call("POST", "/api/pet/do", map[string]any{"what": "choose", "kind": "owl", "name": ""}); code != 400 || out["error"] != "Give it a name first." {
		t.Errorf("no name: %d %v", code, out)
	}
	code, out, _ := call("POST", "/api/pet/do", map[string]any{"what": "choose", "kind": "owl", "name": "Pip", "w": 600, "h": 480})
	if pet, _ := out["pet"].(map[string]any); code != 200 || pet["name"] != "Pip" || !strings.Contains(out["picture"].(string), `width="600" height="480"`) {
		t.Fatalf("choose: %d %v", code, out["pet"])
	}
	if code, out, _ := call("GET", "/api/pet?w=600&h=480", nil); code != 200 || !strings.Contains(out["picture"].(string), "<svg") {
		t.Errorf("GET /api/pet: %d", code)
	}
	// the clock is the tests' and the simulator's: a real Kindle has no such door
	if code, out, _ := call("POST", "/api/pet/clock", map[string]any{"at": "23:30"}); code != 200 || !strings.HasSuffix(out["time"].(string), "23:30") {
		t.Errorf("the clock in the simulator: %d %v", code, out)
	}
	if code, _, _ := call("POST", "/api/pet/clock", map[string]any{"at": "25:99"}); code != 400 {
		t.Errorf("a time that is none: %d", code)
	}
	if code, _, _ := call("GET", "/api/pet/clock", nil); code != 405 {
		t.Errorf("GET /api/pet/clock: %d", code)
	}
	k.Sim = false
	if code, _, _ := call("POST", "/api/pet/clock", map[string]any{"add": 1000}); code != 404 {
		t.Errorf("the clock on a real Kindle: %d", code)
	}
}

// Only a grumpy pet looks cross. One that is ill, has to go, or would like
// something looks as if it asks: its brows rise towards the middle of its
// face. It never blames, and its face doesn't either. (Seen on the care
// sheets, 27 Dec 2026: "would like a cuddle" wore the brows of anger.)
func TestPetOnlyAGrumpyOneLooksCross(t *testing.T) {
	// the brows as eyes() draws them, in a picture of their own: the same eyes, two ways
	brows := func(cross bool) [2][4]float64 {
		p := &petInk{s: 1, cross: cross}
		p.eyes("wants", [2]float64{150, 250}, 180, 16, 20)
		var out [2][4]float64
		n := 0
		for _, m := range regexp.MustCompile(`<path d="M ([\d.]+) ([\d.]+) L ([\d.]+) ([\d.]+)"`).FindAllStringSubmatch(p.b.String(), -1) {
			if n < 2 {
				for i := 0; i < 4; i++ {
					out[n][i], _ = strconv.ParseFloat(m[i+1], 64)
				}
				n++
			}
		}
		if n != 2 {
			t.Fatalf("%d brows in %s", n, p.b.String())
		}
		return out
	}
	// which end of a brow is nearer the middle of the face (x 200), and is it the higher one?
	innerHigh := func(b [4]float64) bool {
		ix, iy, ox, oy := b[0], b[1], b[2], b[3]
		if math.Abs(ox-200) < math.Abs(ix-200) {
			ix, iy, ox, oy = ox, oy, ix, iy
		}
		_ = ox
		return iy < oy
	}
	for _, b := range brows(true) {
		if innerHigh(b) {
			t.Errorf("a cross brow rises to the middle: %v", b)
		}
	}
	for _, b := range brows(false) {
		if !innerHigh(b) {
			t.Errorf("an asking brow falls to the middle: %v", b)
		}
	}
	// and in whole pictures: grumpy is a face of its own
	for _, k := range petKinds {
		pic := func(mood string) string {
			return petPortrait(300, petLook{Kind: k.ID, Mood: mood, Age: "grown"}, "x")
		}
		grumpy, sick, wants, needs := pic("grumpy"), pic("sick"), pic("wants"), pic("needs")
		if grumpy == sick || grumpy == wants || grumpy == needs {
			t.Errorf("%s: a grumpy one looks like one that is ill or asks", k.ID)
		}
	}
}

// No bath without its face: behind its tub, in its towel and under its
// blanket its eyes, and a little of its cheeks, show over what stands before
// it, for every kind at every age, in a high room and in the low one of the
// biggest text. A low face gets a lower tub (towel, blanket); lower than the
// least of it, and the pet sits up. (Seen on the care sheets, 27 Dec 2026: the
// tortoise in its bath was a shell behind a tub, and a shell under a blanket.)
func TestPetFaceShowsBehindWhatStandsBeforeIt(t *testing.T) {
	covers := []struct {
		name string
		sc   petScene
		mood string
	}{
		{"in the tub", petScene{Tub: 1}, "bath"},
		{"with all the foam", petScene{Tub: 1, Foam: 3}, "bath"},
		{"rinsed", petScene{Tub: 2, Foam: 3}, "bath"},
		{"in its towel", petScene{Tub: 3}, "bath"},
		{"under its blanket", petScene{Blanket: true, LampOff: true, Night: true}, "asleep"},
	}
	for _, size := range [][2]int{{984, 804}, {988, 694}, {954, 394}, {954, 346}, {494, 402}} {
		w, h := size[0], size[1]
		for _, k := range petKinds {
			for _, age := range petAges[1:] {
				pl := petRoomPlan(w, h, age)
				rug, u := float64(pl.rug), pl.u
				for _, c := range covers {
					l := petLook{Kind: k.ID, Mood: c.mood, Age: age}
					th := petRoomThings(w, h, pl, l, false)
					who := fmt.Sprintf("%s, %s, %s, in a room of %d x %d", k.ID, age, c.name, w, h)
					full, least := petCoverSize(c.sc)
					top, up := petCoverOf(l, pl, th, c.sc)
					var probe petInk
					probe.one(l, pl.petX, pl.petY-up, pl.s)
					if probe.eyeLow == 0 {
						t.Fatalf("%s: nobody noted where its eyes are", who)
					}
					if top < least || top > full {
						t.Errorf("%s: it stands %v high (between %v and %v)", who, top, least, full)
					}
					if edge := rug - top*u; probe.eyeLow > edge-petCheek*u+1.5 {
						t.Errorf("%s: its eyes end at %.0f, what stands before it begins at %.0f (sat up by %d)", who, probe.eyeLow, edge, up)
					}
					if up < 0 || th.inkT-up < 0 {
						t.Errorf("%s: sat up by %d, its head at %d", who, up, th.inkT-up)
					}
					// the place to touch goes up with it
					f := &petFace{Kind: k.ID, Age: age, Name: "Pip", Asleep: c.mood == "asleep"}
					for _, sp := range petSpots(w, h, f, c.sc) {
						if sp.ID != "pet" {
							continue
						}
						if mid, want := sp.Y+sp.H/2, (th.inkT+th.inkB)/2-up; mid < want-2 || mid > want+2 {
							if sp.Y > 0 && sp.Y+sp.H < h { // (a place kept inside the picture is moved)
								t.Errorf("%s: its place to touch is at %d, it is at %d", who, mid, want)
							}
						}
					}
				}
				// With all the foam on, no bubble lies over its eyes. The bubbles are the
				// circles that the third soap adds to the picture; those of the cap sit on
				// the crown of its head, the others on the rim, and none of these begins
				// higher than where its eyes end.
				l := petLook{Kind: k.ID, Mood: "bath", Age: age}
				th := petRoomThings(w, h, pl, l, false)
				rim, up := petCoverOf(l, pl, th, petScene{Tub: 1})
				var probe petInk
				probe.one(l, pl.petX, pl.petY-up, pl.s)
				circles := func(foam int) map[string]bool {
					out := map[string]bool{}
					for _, m := range regexp.MustCompile(`<circle cx="[\d.]+" cy="[\d.]+" r="[\d.]+"`).FindAllString(petRoom(w, h, l, petScene{Tub: 1, Foam: foam}, "x"), -1) {
						out[m] = true
					}
					return out
				}
				before, crown, seen := circles(1), th.crown-float64(up), 0
				for c := range circles(3) {
					if before[c] {
						continue
					}
					var cx, cy, r float64
					if _, err := fmt.Sscanf(c, `<circle cx="%g" cy="%g" r="%g"`, &cx, &cy, &r); err != nil {
						t.Fatalf("%s: %v", c, err)
					}
					seen++
					if cy < (crown+probe.eyeLow)/2 || math.Abs(cx-float64(w)/2) > 100*u { // the cap on its head, or far out on the rim
						continue
					}
					if cy-r < probe.eyeLow-2 {
						t.Errorf("%s, %s, %d x %d: a bubble at %.0f,%.0f (r %.0f) lies over its eyes, which end at %.0f (rim %v, sat up by %d)", k.ID, age, w, h, cx, cy, r, probe.eyeLow, rim, up)
					}
				}
				if seen != 11 { // eight more on the rim, three on its head
					t.Errorf("%s, %s, %d x %d: the third soap adds %d bubbles", k.ID, age, w, h, seen)
				}
			}
		}
	}
	// the kinds with their face high up keep the full tub, towel and blanket, and nothing before a pet moves it
	for _, kind := range []string{"owl", "fox", "cat", "bird", "hamster", "rabbit"} {
		for _, c := range covers {
			l := petLook{Kind: kind, Mood: c.mood, Age: "grown"}
			pl := petRoomPlan(984, 804, "grown")
			full, _ := petCoverSize(c.sc)
			if top, up := petCoverOf(l, pl, petRoomThings(984, 804, pl, l, false), c.sc); top != full || up != 0 {
				t.Errorf("%s, %s: it stands %v high (full %v), and the pet sat up by %d", kind, c.name, top, full, up)
			}
		}
	}
	for _, k := range petKinds {
		l := petLook{Kind: k.ID, Mood: "calm", Age: "grown"}
		pl := petRoomPlan(984, 804, "grown")
		if top, up := petCoverOf(l, pl, petRoomThings(984, 804, pl, l, false), petScene{}); top != 0 || up != 0 {
			t.Errorf("%s with nothing before it: %v, %d", k.ID, top, up)
		}
	}
	if testing.Verbose() { // the table of it
		for _, k := range petKinds {
			line := k.ID + ":"
			for _, age := range petAges[1:] {
				pl := petRoomPlan(984, 804, age)
				for _, c := range []int{0, 3, 4} {
					l := petLook{Kind: k.ID, Mood: covers[c].mood, Age: age}
					top, up := petCoverOf(l, pl, petRoomThings(984, 804, pl, l, false), covers[c].sc)
					line += fmt.Sprintf(" %v/%d", top, up)
				}
				line += " |"
			}
			t.Log(line)
		}
	}
}

// KOS_PET_OUT=DIR go test -run TestPetPicturesToFiles: the pictures as files,
// to look at them (and to try them in another browser).
func TestPetPicturesToFiles(t *testing.T) {
	dir := os.Getenv("KOS_PET_OUT")
	if dir == "" {
		t.Skip("KOS_PET_OUT is not set")
	}
	for _, k := range petKinds {
		for _, age := range petAges {
			for _, mood := range petMoods {
				svg := petRoom(984, 804, petLook{Kind: k.ID, Mood: mood, Age: age, Crack: 2}, petScene{Night: mood == "asleep"}, k.Name)
				if err := os.WriteFile(filepath.Join(dir, k.ID+"-"+age+"-"+mood+".svg"), []byte(svg), 0o644); err != nil {
					t.Fatal(err)
				}
			}
		}
	}
	// and sheets to look at: every scene of its care, what it wears, what it eats
	page := func(name string, cells []string) {
		html := `<!doctype html><meta charset="utf-8"><style>body{margin:8px;font:14px sans-serif;background:#8aa}figure{display:inline-block;margin:4px;background:#fff;padding:4px;vertical-align:top}figcaption{padding:2px 0 4px}svg{display:block}</style>` + strings.Join(cells, "")
		if err := os.WriteFile(filepath.Join(dir, name), []byte(html), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	fig := func(label, svg string) string {
		return "<figure><figcaption>" + label + "</figcaption>" + svg + "</figure>"
	}
	type scene struct {
		name string
		mood string
		sc   petScene
		l    petLook
	}
	scenes := []scene{
		{"calm", "calm", petScene{}, petLook{}}, {"sleepy", "sleepy", petScene{Night: true}, petLook{}}, {"grumpy", "grumpy", petScene{}, petLook{}},
		{"sick", "sick", petScene{}, petLook{}}, {"has to go", "needs", petScene{}, petLook{}},
		{"wants food", "wants", petScene{}, petLook{Wish: "food"}}, {"wants a wash, dusty", "wants", petScene{}, petLook{Wish: "wash", Dusty: true}},
		{"wants to play", "wants", petScene{}, petLook{Wish: "play"}}, {"wants a cuddle", "wants", petScene{}, petLook{Wish: "cuddle"}},
		{"eats porridge", "eating", petScene{Prop: "porridge"}, petLook{}}, {"eats cake, crumbs", "eating", petScene{Prop: "cake", Mess: []string{"crumbs"}}, petLook{}},
		{"plays ball", "playing", petScene{Prop: "ball"}, petLook{}}, {"peekaboo", "playing", petScene{Prop: "peekaboo"}, petLook{}}, {"held", "held", petScene{Held: true}, petLook{}},
		{"tub", "bath", petScene{Tub: 1}, petLook{}}, {"foam 1", "bath", petScene{Tub: 1, Foam: 1}, petLook{}}, {"foam 2", "bath", petScene{Tub: 1, Foam: 2}, petLook{}},
		{"foam 3", "bath", petScene{Tub: 1, Foam: 3}, petLook{}}, {"rinsed", "bath", petScene{Tub: 2, Foam: 3}, petLook{}}, {"towel", "bath", petScene{Tub: 3, Foam: 3}, petLook{}},
		{"asleep on the rug", "asleep", petScene{Night: true}, petLook{}}, {"tucked in", "asleep", petScene{Night: true, LampOff: true, Blanket: true}, petLook{}},
		{"a nap, tucked in", "asleep", petScene{LampOff: true, Blanket: true}, petLook{}},
		{"three things on the floor", "calm", petScene{Mess: []string{"drop", "crumbs", "drop"}}, petLook{}}, {"on the potty", "glad", petScene{Prop: "potty"}, petLook{}},
		{"teeth", "glad", petScene{Prop: "brush"}, petLook{}}, {"tea", "sick", petScene{Prop: "tea"}, petLook{}}, {"medicine", "sick", petScene{Prop: "medicine"}, petLook{}},
		{"thermometer", "calm", petScene{Prop: "thermometer"}, petLook{}}, {"birthday", "glad", petScene{Prop: "birthday"}, petLook{}},
	}
	for _, k := range petKinds {
		var cells []string
		for _, sc := range scenes {
			l := sc.l
			l.Kind, l.Mood, l.Age = k.ID, sc.mood, "grown"
			cells = append(cells, fig(sc.name, petRoom(494, 402, l, sc.sc, sc.name)))
		}
		page("care-"+k.ID+".html", cells)
	}
	var cells []string
	for _, k := range petKinds {
		for _, shape := range []string{"round", "sporty", "neat", "cuddly", "bright", "dreamy", "bookish"} {
			for _, age := range []string{"young", "wise"} {
				cells = append(cells, fig(k.ID+" "+shape+" "+age, petPortrait(180, petLook{Kind: k.ID, Mood: "calm", Age: age, Shape: shape}, "x")))
			}
		}
		cells = append(cells, "<br>")
	}
	page("shapes.html", cells)
	cells = nil
	for _, f := range petFoods {
		cells = append(cells, fig(f.ID, petFoodPicture(150, f.ID, f.Name)))
	}
	for _, id := range []string{"ball", "peekaboo", "potty", "birthday", "tea", "medicine", "thermometer", "brush"} {
		var p petInk
		p.at(18, 18, 1.14, func() { p.prop(id) })
		cells = append(cells, fig(id, petSVG(150, 150, id, p.defs(), p.b.String())))
	}
	page("things.html", cells)
	// what it wears, kind by kind: every hat, every pair of glasses, everything round its neck, and the ages
	for _, k := range petKinds {
		cells = nil
		big := func(label string, l petLook) {
			l.Kind = k.ID
			if l.Age == "" {
				l.Age = "grown"
			}
			if l.Mood == "" {
				l.Mood = "calm"
			}
			cells = append(cells, fig(label, petPortrait(300, l, label)))
		}
		for _, g := range petGoods {
			switch g.Slot {
			case "hat":
				big(g.ID, petLook{Hat: g.ID})
			case "glasses":
				big(g.ID, petLook{Specs: g.ID})
			case "neck":
				big(g.ID, petLook{Neck: g.ID})
			}
		}
		cells = append(cells, "<br>")
		big("baby, cap, square", petLook{Age: "baby", Hat: "cap", Specs: "square"})
		big("child, beanie, scarf", petLook{Age: "child", Hat: "beanie", Neck: "scarf"})
		big("young, wizard, monocle, key", petLook{Age: "young", Hat: "wizard", Specs: "monocle", Neck: "key"})
		big("wise, crown, halfmoon, bell", petLook{Age: "wise", Hat: "crown", Specs: "halfmoon", Neck: "bell"})
		big("wise, winged, asleep, nightcap", petLook{Age: "wise", Hat: "nightcap", Specs: "winged", Mood: "asleep"})
		big("glad, party, wants: tophat", petLook{Hat: "party", Mood: "glad"})
		big("wants food, tophat, square", petLook{Hat: "tophat", Specs: "square", Mood: "wants", Wish: "food"})
		big("grumpy, straw, winged", petLook{Hat: "straw", Specs: "winged", Mood: "grumpy"})
		page("wear-"+k.ID+".html", cells)
	}
	// its room with its things, by day and in the dark
	cells = nil
	rooms := []petScene{
		{Wall: "stripes", Rug: "rugstripes", Shelf: "cactus", Window: "curtains"}, {Wall: "dots", Rug: "rugdots", Shelf: "globe", Window: "box"},
		{Wall: "checks", Rug: "rugstar", Shelf: "clock", Window: "lights"}, {Wall: "stars", Shelf: "cup", Window: "curtains", Night: true},
		{Wall: "waves", Rug: "rugstar", Shelf: "clock", Window: "lights", Night: true, LampOff: true, Blanket: true},
		{Wall: "stars", Rug: "rugdots", Shelf: "cup", Window: "box", Prop: "blocks"}, {Wall: "waves", Rug: "rugstripes", Prop: "kite"}, {Prop: "teddy", Window: "lights", Night: true},
	}
	for i, sc := range rooms {
		l := petLook{Kind: petKinds[i%len(petKinds)].ID, Age: "grown", Mood: "calm", Hat: []string{"cap", "", "wizard", "nightcap"}[i%4]}
		if sc.Prop != "" {
			l.Mood = "playing"
		}
		if sc.Blanket {
			l.Mood = "asleep"
		}
		cells = append(cells, fig(fmt.Sprintf("%s %s %s %s %s", sc.Wall, sc.Rug, sc.Shelf, sc.Window, sc.Prop), petRoom(984, 804, l, sc, "room")))
	}
	page("rooms.html", cells)
	cells = nil
	for _, g := range petGoods {
		cells = append(cells, fig(g.ID, petGoodPicture(150, g.ID, g.Name)))
	}
	page("goods.html", cells)
	// the other places of its home: the kitchen, the bathroom, the garden under every sky and in every season, the library
	cells = nil
	shelf := func(n int) []petBook {
		var l []petBook
		for i := 0; i < n; i++ {
			l = append(l, petBook{Title: fmt.Sprintf("A book %d of many words", i*7), Size: int64(60<<10) << uint(i%7)})
		}
		return l
	}
	type where struct {
		name string
		mood string
		sc   petScene
	}
	places := []where{
		{"kitchen", "calm", petScene{Place: "kitchen"}}, {"kitchen, eating", "eating", petScene{Place: "kitchen", Prop: "porridge"}},
		{"kitchen at night, crumbs", "sleepy", petScene{Place: "kitchen", Night: true, Mess: []string{"crumbs", "drop"}}},
		{"bathroom", "calm", petScene{Place: "bath"}}, {"bathroom, tub and foam", "bath", petScene{Place: "bath", Tub: 1, Foam: 2}},
		{"bathroom, towel", "bath", petScene{Place: "bath", Tub: 3}}, {"bathroom, teeth", "glad", petScene{Place: "bath", Prop: "brush"}},
		{"bathroom, potty", "glad", petScene{Place: "bath", Prop: "potty"}},
		{"library, no book", "calm", petScene{Place: "library"}}, {"library, 3 books", "calm", petScene{Place: "library", Books: shelf(3)}},
		{"library, 30 books", "calm", petScene{Place: "library", Books: shelf(30)}}, {"library, 120 books, wants", "wants", petScene{Place: "library", Books: shelf(120)}},
	}
	for _, season := range []string{"spring", "summer", "autumn", "winter"} {
		places = append(places, where{"garden, " + season + ", nobody knows the sky", "calm", petScene{Place: "garden", Season: season}})
		places = append(places, where{"garden, " + season + ", clear", "glad", petScene{Place: "garden", Season: season, Sky: "clear"}})
		places = append(places, where{"garden, " + season + ", clear night", "calm", petScene{Place: "garden", Season: season, Sky: "clear", Night: true}})
	}
	for _, sky := range []string{"cloud", "fog", "rain", "storm"} {
		places = append(places, where{"garden, autumn, " + sky, "calm", petScene{Place: "garden", Season: "autumn", Sky: sky}})
	}
	places = append(places, where{"garden, winter, snow", "glad", petScene{Place: "garden", Season: "winter", Sky: "snow", Snowy: true}},
		where{"garden, winter, snow lies, clear", "playing", petScene{Place: "garden", Season: "winter", Sky: "clear", Snowy: true, Prop: "ball"}},
		where{"garden, winter, snow at night", "sleepy", petScene{Place: "garden", Season: "winter", Sky: "snow", Snowy: true, Night: true}},
		where{"garden, spring, rain at night", "calm", petScene{Place: "garden", Season: "spring", Sky: "rain", Night: true}},
		where{"garden, summer, kite", "playing", petScene{Place: "garden", Season: "summer", Sky: "clear", Prop: "kite"}},
		where{"garden, summer, held", "held", petScene{Place: "garden", Season: "summer", Sky: "cloud", Held: true}},
		where{"garden, spring, birthday", "glad", petScene{Place: "garden", Season: "spring", Sky: "clear", Prop: "birthday"}},
		where{"garden, autumn, fog at night", "calm", petScene{Place: "garden", Season: "autumn", Sky: "fog", Night: true}})
	for i, pl := range places {
		l := petLook{Kind: petKinds[i%len(petKinds)].ID, Age: []string{"grown", "baby", "wise", "child", "young"}[i%5], Mood: pl.mood}
		if pl.mood == "wants" {
			l.Wish = "play"
		}
		cells = append(cells, fig(pl.name+" ("+l.Kind+", "+l.Age+")", petRoom(984, 804, l, pl.sc, pl.name)))
		if len(cells) == 6 || i == len(places)-1 { // six to a sheet: large enough to be looked at
			page(fmt.Sprintf("places-%d.html", i/6+1), cells)
			cells = nil
		}
	}
	cells = nil
	for i, pl := range places { // and in a low room (the biggest text), and a small one
		l := petLook{Kind: petKinds[(i+3)%len(petKinds)].ID, Age: "grown", Mood: pl.mood}
		cells = append(cells, fig(pl.name+" 984 x 354", petRoom(984, 354, l, pl.sc, pl.name)))
		cells = append(cells, fig(pl.name+" 494 x 402", petRoom(494, 402, l, pl.sc, pl.name)))
		if len(cells) == 12 || i == len(places)-1 {
			page(fmt.Sprintf("places-low-%d.html", i/6+1), cells)
			cells = nil
		}
	}
}
