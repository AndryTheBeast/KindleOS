package main

import (
	"encoding/json"
	"image"
	"image/png"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
	"time"

	"golang.org/x/image/font"
)

// A glance says how it is, and is no look into its room: it brings no leaves,
// greets nobody, counts as no visit and writes nothing into its book.
func TestPetGlance(t *testing.T) {
	k := newTestKernel(t)
	if g := k.Pet.glance(120); g != nil {
		t.Fatalf("a glance with no pet: %+v", g)
	}
	// an egg
	petAt(k, "12:00")
	petDo(t, k, petAsk{What: "choose", Kind: "fox", Name: "Pip"})
	g := k.Pet.glance(120)
	if g == nil || !g.Egg || g.Word != "An egg" || g.Together != "Not hatched yet" || g.Name != "Pip" || g.KindName != "fox" || g.Line == "" {
		t.Fatalf("an egg at a glance: %+v", g)
	}
	if !strings.HasPrefix(g.Picture, "<svg") || !strings.Contains(g.Picture, `width="120"`) {
		t.Fatalf("its picture, 120 wide: %.80s", g.Picture)
	}
	if g0 := k.Pet.glance(0); g0.Picture != "" {
		t.Fatal("a picture nobody asked for")
	}

	k = newTestKernel(t)
	hatched(t, k, "fox", "Pip")
	petSet(t, k, func(s *petState) {
		s.Food, s.Rest, s.Clean, s.Fun, s.Close = 90, 90, 90, 90, 90
		s.Seen = k.Pet.now().Add(-3 * 24 * time.Hour).UnixMilli() // not looked at for three days
	})
	before := asJSON(k.Pet.load())
	for i := 0; i < 3; i++ {
		g = k.Pet.glance(96)
	}
	if g.Word != "Content" || g.Together != "Day 1 together" || g.Asleep || g.Egg || g.Mood != "calm" || g.Next <= 0 {
		t.Fatalf("a well one at a glance: %+v", g)
	}
	if strings.Contains(g.Line, "back") || strings.Contains(g.Line, "waited") {
		t.Fatalf("a glance greeted its owner: %q", g.Line)
	}
	after := k.Pet.load()
	if after.Seen != k.Pet.now().Add(-3*24*time.Hour).UnixMilli() && asJSON(after) != before {
		t.Fatalf("a glance changed what is kept:\n%s\n%s", before, asJSON(after))
	}
	if after.Leaves != 0 || after.Earned != 0 || len(after.Been) != 0 || after.Missed != 0 {
		t.Fatalf("a glance brought leaves, a visit or a find: %s", asJSON(after))
	}
	// then a real look greets and pays
	if v := petSee(k); v.Found == nil || !petSays(v, "back") {
		t.Fatalf("the look after it: found %+v, says %q", v.Found, v.Pet.Line)
	}

	// what it wants, in a word
	for wish, word := range map[string]string{"food": "Hungry", "wash": "Dusty", "play": "Bored", "cuddle": "Wants a cuddle", "sleep": "Sleepy"} {
		petSet(t, k, func(s *petState) {
			s.Food, s.Rest, s.Clean, s.Fun, s.Close = 90, 90, 90, 90, 90
			s.Seen, s.Missed, s.Back, s.Glad = k.Pet.now().UnixMilli(), 0, 0, 0
			switch wish {
			case "food":
				s.Food = 15
			case "wash":
				s.Clean = 15
			case "play":
				s.Fun = 15
			case "cuddle":
				s.Close = 15
			case "sleep":
				s.Rest = 15
			}
		})
		if g = k.Pet.glance(0); g.Word != word || !strings.Contains(g.Line, "Pip") {
			t.Errorf("wanting %s: %q, %q", wish, g.Word, g.Line)
		}
	}
	// asleep at night, and day 3
	petSet(t, k, func(s *petState) { s.Food, s.Rest, s.Clean, s.Fun, s.Close = 90, 90, 90, 90, 90 })
	petAdd(k, 2*24*time.Hour)
	petAt(k, "23:30")
	if g = k.Pet.glance(96); g.Word != "Asleep" || !g.Asleep || g.Together != "Day 3 together" {
		t.Fatalf("at night: %+v", g)
	}
	// every way it can be has a word, a line and a picture
	seen := map[string]bool{}
	for _, age := range []int{0, 5, 20, 60, 200} {
		for _, hm := range []string{"08:00", "13:00", "22:30", "03:00"} {
			for _, sick := range []string{"", "cold", "tummy"} {
				petAt(k, hm)
				petSet(t, k, func(s *petState) {
					s.Hatched = k.Pet.now().Add(-time.Duration(age)*24*time.Hour - time.Hour).UnixMilli()
					s.Food, s.Rest, s.Clean, s.Fun, s.Close = 90, 90, 90, 90, 90
					s.Sick, s.Found, s.Cure, s.Well = sick, sick != "", 0, 0
					if sick != "" {
						s.SickAt, s.Well = k.Pet.now().UnixMilli(), k.Pet.now().Add(48*time.Hour).UnixMilli()
					}
				})
				g = k.Pet.glance(64)
				if g == nil || g.Word == "" || g.Line == "" || g.Together == "" || !strings.HasPrefix(g.Picture, "<svg") {
					t.Fatalf("day %d at %s, %q: %+v", age, hm, sick, g)
				}
				seen[g.Word] = true
			}
		}
	}
	if !seen["Asleep"] || !seen["Not well"] {
		t.Fatalf("the words seen: %v", seen)
	}
	// Quiet is a setting: the glance says so beside the pet (the route)
	if k.Pet.quiet() {
		t.Fatal("quiet without being asked")
	}
	_ = k.Settings.Merge(map[string]any{"pet": map[string]any{"quiet": true}})
	if !k.Pet.quiet() {
		t.Fatal("pet.quiet is not heard")
	}
}

// On the charger it has a taste of electricity, with the battery low it is a
// little tired too: said now and then, in a quiet moment, and never before
// what it needs.
func TestPetFeelsTheCharger(t *testing.T) {
	k := newTestKernel(t)
	hatched(t, k, "owl", "Pip")
	well := func(s *petState) { s.Food, s.Rest, s.Clean, s.Fun, s.Close = 90, 90, 90, 90, 90 }
	said := func(n int) map[string]int {
		out := map[string]int{}
		for i := 0; i < n; i++ {
			petSet(t, k, func(s *petState) { well(s); s.Said = i; s.Glad, s.Mess = 0, nil })
			out[petSee(k).Pet.Line]++
		}
		return out
	}
	has := func(m map[string]int, part string) int {
		n := 0
		for line, c := range m {
			if strings.Contains(line, part) {
				n += c
			}
		}
		return n
	}
	// (a kernel in a test has the simulated battery: neither on the charger nor low)
	if m := said(12); has(m, "electricity") != 0 || has(m, "battery") != 0 {
		t.Fatalf("with nothing to say about power: %v", m)
	}
	if err := k.Pet.pinPower("plugged", false); err != nil {
		t.Fatal(err)
	}
	m := said(12)
	if n := has(m, "electricity"); n < 2 || n > 6 {
		t.Fatalf("on the charger, in 12 looks: %d times, %v", n, m)
	}
	if has(m, "Pip") != 12 {
		t.Fatalf("a line without its name: %v", m)
	}
	if g := k.Pet.glance(0); !g.Plugged || g.Low {
		t.Fatalf("the glance on the charger: %+v", g)
	}
	_ = k.Pet.pinPower("low", false)
	if n := has(said(12), "battery"); n < 2 || n > 6 {
		t.Fatalf("with the battery low, in 12 looks: %d times", n)
	}
	if g := k.Pet.glance(0); g.Plugged || !g.Low {
		t.Fatalf("the glance with the battery low: %+v", g)
	}
	// what it needs comes first
	for i := 0; i < 6; i++ {
		petSet(t, k, func(s *petState) { well(s); s.Food, s.Said = 12, i })
		if v := petSee(k); v.Pet.Wish != "food" || strings.Contains(v.Pet.Line, "battery") {
			t.Fatalf("hungry with the battery low: %q", v.Pet.Line)
		}
	}
	// a Kindle that tells nothing, a full one, and letting go
	for _, what := range []string{"none", "fine"} {
		_ = k.Pet.pinPower(what, false)
		if m := said(9); has(m, "electricity")+has(m, "battery") != 0 {
			t.Fatalf("%s: %v", what, m)
		}
	}
	if err := k.Pet.pinPower("lightning", false); err == nil {
		t.Fatal("a power that is none was taken")
	}
	_ = k.Pet.pinPower("", true)
	if k.Pet.powerPin != nil {
		t.Fatal("a reset keeps the pinned power")
	}
	if (petPower{battery: 15, known: true}).low() != true || (petPower{battery: 16, known: true}).low() || (petPower{battery: 5, plugged: true, known: true}).low() || (petPower{battery: 5}).low() {
		t.Fatal("low is 15 % and under, off the charger, when the Kindle says so")
	}
}

// The pet's pictures drawn by kosd itself keep their dot tones: a pattern of
// rects is laid over what it fills, pixel for pixel.
func TestSvgTones(t *testing.T) {
	const pats = `<defs><pattern id="g50" width="4" height="4" patternUnits="userSpaceOnUse"><rect width="4" height="4" fill="#fff"/><rect width="2" height="2"/><rect x="2" y="2" width="2" height="2"/></pattern>` +
		`<pattern id="g75" width="4" height="4" patternUnits="userSpaceOnUse"><rect width="4" height="4"/><rect width="2" height="2" fill="#fff"/></pattern></defs>`
	src := `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16">` + pats +
		`<rect width="8" height="16" fill="url(#g50)"/>` +
		`<g fill="url(#g75)"><rect x="8" width="4" height="16"/><rect x="12" width="4" height="8" fill="#000"/><rect x="12" y="8" width="4" height="8" fill="url(#none)"/></g></svg>`
	g, err := svgRasterTones([]byte(src), 16, 16)
	if err != nil {
		t.Fatal(err)
	}
	for y := 0; y < 16; y++ {
		for x := 0; x < 16; x++ {
			want := uint8(255)
			switch {
			case x < 8: // half: two squares of four, on the diagonal
				if (x%4 < 2) == (y%4 < 2) {
					want = 0
				}
			case x < 12: // three quarters: all but one square
				if !(x%4 < 2 && y%4 < 2) {
					want = 0
				}
			case y < 8: // a fill of its own takes the group's pattern's place
				want = 0
			default: // a pattern that is none: a middle gray, as ever
				want = 128
			}
			if got := g.GrayAt(x, y).Y; got != want {
				t.Fatalf("(%d,%d) is %d, not %d", x, y, got, want)
			}
		}
	}
	// the plain drawer is as it was: a pattern is a middle gray
	plain, _ := svgRaster([]byte(src), 16, 16)
	if plain.GrayAt(1, 1).Y != 128 || plain.GrayAt(9, 3).Y != 128 || plain.GrayAt(13, 1).Y != 0 {
		t.Fatalf("the plain drawer: %d %d %d", plain.GrayAt(1, 1).Y, plain.GrayAt(9, 3).Y, plain.GrayAt(13, 1).Y)
	}
	// odd patterns are no tiles, and no crash
	for _, bad := range []string{
		`<svg viewBox="0 0 8 8"><pattern id="a" width="0" height="4"/><rect width="8" height="8" fill="url(#a)"/></svg>`,
		`<svg viewBox="0 0 8 8"><pattern id="a" width="9999" height="9999"><rect width="1" height="1"/></pattern><rect width="8" height="8" fill="url(#a)"/></svg>`,
		`<svg viewBox="0 0 8 8"><pattern width="4" height="4"><rect x="-9" y="-9" width="99" height="99"/></pattern><rect width="8" height="8" fill="url(#)"/></svg>`,
		`<svg viewBox="0 0 8 8"><pattern id="a" width="4" height="4"><rect x="2" width="-5" height="2"/><rect fill="none" width="4" height="4"/></pattern><rect width="8" height="8" fill="url(#a)"/></svg>`,
	} {
		if _, err := svgRasterTones([]byte(bad), 8, 8); err != nil {
			t.Errorf("%s: %v", bad, err)
		}
	}
	// a real portrait: black and white and nothing between in its tones, and the same ink as the plain one
	for _, kind := range []string{"fox", "owl", "blot"} {
		l := petLook{Kind: kind, Mood: "calm", Age: "grown"}
		tones := petInkOf(l, 120)
		if tones == nil || tones.Bounds().Dx() != 120 || tones.Bounds().Dy() != 132 {
			t.Fatalf("%s: its portrait for the lock screen: %v", kind, tones)
		}
		flat, _ := svgRaster([]byte(petPortrait(120, l, "")), 120, 132)
		dark, was := 0, 0
		for y := 0; y < 132; y++ {
			for x := 0; x < 120; x++ {
				if tones.GrayAt(x, y).Y < 128 {
					dark++
				}
				if flat.GrayAt(x, y).Y < 200 {
					was++
				}
			}
		}
		// (a round edge is gray for a pixel; a tone drawn flat is gray all over)
		if n, m := flatGray(tones, tones.Bounds()), flatGray(flat, flat.Bounds()); n > 4 || m < 20 {
			t.Errorf("%s: %d pixels of flat gray in its dots, %d in the plain picture", kind, n, m)
		}
		if dark < 600 || dark > was {
			t.Errorf("%s: %d dark pixels; the plain picture has %d that are not white", kind, dark, was)
		}
		if again := petInkOf(l, 120); again != tones {
			t.Errorf("%s: the same portrait is drawn twice", kind)
		}
	}
}

// flatGray counts the pixels of g in r that are gray and stand among four of
// the very same gray: the inside of an area filled with a gray, not an edge.
func flatGray(g *image.Gray, r image.Rectangle) int {
	n := 0
	for y := r.Min.Y + 1; y < r.Max.Y-1; y++ {
		for x := r.Min.X + 1; x < r.Max.X-1; x++ {
			v := g.GrayAt(x, y).Y
			if v > 40 && v < 215 && g.GrayAt(x-1, y).Y == v && g.GrayAt(x+1, y).Y == v && g.GrayAt(x, y-1).Y == v && g.GrayAt(x, y+1).Y == v {
				n++
			}
		}
	}
	return n
}

// inkIn is the box of the dark pixels of g inside r (empty when there are none).
func inkIn(g *image.Gray, r image.Rectangle) image.Rectangle {
	out := image.Rectangle{}
	for y := r.Min.Y; y < r.Max.Y; y++ {
		for x := r.Min.X; x < r.Max.X; x++ {
			if g.GrayAt(x, y).Y < 128 {
				out = out.Union(image.Rect(x, y, x+1, y+1))
			}
		}
	}
	return out
}

// differs is the box of what is not the same in two pictures, below row y0.
func differs(a, b *image.Gray, y0 int) image.Rectangle {
	out := image.Rectangle{}
	for y := y0; y < a.Bounds().Dy(); y++ {
		for x := 0; x < a.Bounds().Dx(); x++ {
			if a.GrayAt(x, y) != b.GrayAt(x, y) {
				out = out.Union(image.Rect(x, y, x+1, y+1))
			}
		}
	}
	return out
}

// lockDescender is how far a "y" reaches under its line in the lock screen's
// regular face of that size.
func lockDescender(t *testing.T, k *Kernel, size float64) int {
	t.Helper()
	low := func(s string) int {
		c := &canvas{img: image.NewGray(image.Rect(0, 0, 200, 120)), fonts: k.Lock.fonts, faces: map[string]font.Face{}}
		c.rect(0, 0, 200, 120, 255)
		c.text(s, 20, 60, "regular", size, 0, "l")
		return inkIn(c.img, c.img.Bounds()).Max.Y
	}
	d := low("y") - low("D")
	if d < 2 || d > 16 {
		t.Fatalf("a descender of %d px at %v", d, size)
	}
	return d
}

// The pet's card on the lock screen: its portrait and a line, in the Tab
// style a card of its own height, everything in its middle; never when
// something else has the card, in Quiet, or behind the App lock; and it asks
// for nothing there. KOS_SHOT=<folder> keeps the pictures to look at.
func TestLockScreenPetCard(t *testing.T) {
	const W, H = 1072, 1448
	k := newTestKernel(t)
	set := func(style, widget string) {
		_ = k.Settings.Merge(map[string]any{"lockscreen": map[string]any{"style": style, "widget": widget, "showTasks": false, "showEvents": false, "brief": false}})
	}
	shot := func(name string, g *image.Gray) {
		if dir := os.Getenv("KOS_SHOT"); dir != "" {
			f, _ := os.Create(filepath.Join(dir, "pet-"+name+".png"))
			_ = png.Encode(f, g)
			f.Close()
		}
	}
	draw := func() *image.Gray { return k.Lock.Render(W, H).(*image.Gray) }
	set("tab", "none")
	none := draw()
	// no pet: the card chosen, and nothing there
	set("tab", "pet")
	if d := differs(none, draw(), 0); !d.Empty() {
		t.Fatalf("a card with no pet: %v", d)
	}
	hatched(t, k, "fox", "Pip")
	well := func(s *petState) { s.Food, s.Rest, s.Clean, s.Fun, s.Close = 90, 90, 90, 90, 90 }
	petSet(t, k, well)
	petAt(k, "13:00")
	lp := k.Lock.lockPet(time.Now())
	if lp == nil || !strings.HasPrefix(lp.line, "Pip keeps your place in “") || lp.sub != "Day 1 together" || lp.look.Mood != "calm" {
		t.Fatalf("by day, with a book in progress: %+v", lp)
	}
	card := draw()
	shot("tab-day", card)
	box := differs(none, card, 0)
	m := (W - box.Dx()) / 2
	if box.Dy() != petCardH || box.Max.Y != H-104 || box.Min.X != m || box.Max.X != W-m || m < 40 || m > 80 {
		t.Fatalf("the card is %v: %d high (it is to be %d), its foot at %d (the other cards': %d), margins %d and %d", box, box.Dy(), petCardH, box.Max.Y, H-104, box.Min.X, W-box.Max.X)
	}
	in := box.Inset(8) // inside its frame
	mid := float64(box.Min.Y+box.Max.Y) / 2
	// its portrait: at the left, in the middle of the card's height
	pic := inkIn(card, image.Rect(in.Min.X, in.Min.Y, in.Min.X+160, in.Max.Y))
	if pic.Empty() || pic.Dx() < 70 || pic.Dy() < 80 || pic.Min.X-box.Min.X < 24 {
		t.Fatalf("its portrait: %v in the card %v", pic, box)
	}
	if off := float64(pic.Min.Y+pic.Max.Y)/2 - mid; off < -1 || off > 1 {
		t.Errorf("its portrait's ink stands %.1f px off the card's middle (%v in %v)", off, pic, box)
	}
	// its two lines: the first one's capitals as far from the card's top as the second one's baseline from its foot
	words := inkIn(card, image.Rect(pic.Max.X+10, in.Min.Y, in.Max.X, in.Max.Y))
	if words.Empty() || words.Min.X-pic.Max.X < 16 || words.Max.X > in.Max.X-16 {
		t.Fatalf("its words: %v beside the portrait %v in %v", words, pic, box)
	}
	desc := lockDescender(t, k, 26)
	above, below := words.Min.Y-box.Min.Y, box.Max.Y-(words.Max.Y-desc)
	if d := above - below; d < -2 || d > 2 {
		t.Errorf("its words: %d px over the first line's capitals, %d under the second one's baseline (descenders of %d)", above, below, desc)
	}
	// it is drawn in dots: nothing gray in its portrait but the edges of slanted lines
	if n := flatGray(card, pic); n > 4 {
		t.Errorf("its portrait on the lock screen: %d pixels of flat gray", n)
	}

	// a long title gives way, and the sentence keeps its end; a name too long for that keeps its place without the title
	{
		c := &canvas{img: image.NewGray(image.Rect(0, 0, 10, 10)), fonts: k.Lock.fonts, faces: map[string]font.Face{}}
		long := &lockPet{title: "The Rise and Fall of the Roman Empire, Abridged for Evenings", line: "Pip" + petKeeps + "The Rise and Fall of the Roman Empire, Abridged for Evenings”."}
		got := long.fits(c, "regular", 32, 700)
		if !strings.HasPrefix(got, "Pip keeps your place in “The Rise") || !strings.HasSuffix(got, "…”.") || c.width(got, "regular", 32) > 700 {
			t.Errorf("a long title in 700 px: %q (%d px)", got, c.width(got, "regular", 32))
		}
		if all := long.fits(c, "regular", 32, 2000); all != long.line {
			t.Errorf("with room for all of it: %q", all)
		}
		if got = long.fits(c, "regular", 32, 330); got != "Pip keeps your place." {
			t.Errorf("with no room for a title: %q", got)
		}
		// in every width: never wider than its room, never cut inside the sentence's end, no space before the dots
		for w := 40; w <= 1100; w += 7 {
			got = long.fits(c, "regular", 32, w)
			if c.width(got, "regular", 32) > w && w > 60 || strings.Contains(got, " …") || strings.Contains(got, "“…") {
				t.Fatalf("in %d px: %q (%d px)", w, got, c.width(got, "regular", 32))
			}
		}
		if got = long.fits(c, "regular", 32, 150); !strings.HasSuffix(got, "…") || c.width(got, "regular", 32) > 150 {
			t.Errorf("with hardly any room: %q", got)
		}
		plain := &lockPet{line: "Pip is asleep."}
		if got = plain.fits(c, "regular", 32, 700); got != "Pip is asleep." {
			t.Errorf("a line with no title: %q", got)
		}
	}
	// it asks for nothing on the lock screen: hungry, it looks as calm as ever there
	petSet(t, k, func(s *petState) { well(s); s.Food = 12 })
	if lp = k.Lock.lockPet(time.Now()); lp == nil || lp.look.Mood != "calm" || lp.look.Wish != "" || strings.Contains(strings.ToLower(lp.line+lp.sub), "hungry") {
		t.Fatalf("hungry, on the lock screen: %+v", lp)
	}
	if g := k.Pet.glance(0); g.Word != "Hungry" {
		t.Fatalf("(and hungry it is: %+v)", g)
	}
	petSet(t, k, well)
	// asleep at night
	petAt(k, "23:30")
	if lp = k.Lock.lockPet(time.Now()); lp == nil || lp.line != "Pip is asleep." || lp.look.Mood != "asleep" {
		t.Fatalf("at night: %+v", lp)
	}
	night := draw()
	shot("tab-night", night)
	if b := differs(none, night, 0); b != box {
		t.Errorf("the card at night is %v, by day %v", b, box)
	}
	if d := differs(card, night, 0); d.Empty() {
		t.Error("asleep it looks as it does awake")
	}
	petAt(k, "13:00")
	// with no book in progress it keeps watch
	_ = k.Settings.Merge(map[string]any{"appLock": map[string]any{"apps": []any{"library"}}})
	_ = k.Secrets.Set(appLockPinSecret, "salt$hash")
	if lp = k.Lock.lockPet(time.Now()); lp == nil || strings.Contains(lp.line, "place") || !strings.Contains(lp.line, "Pip") {
		t.Fatalf("with the Library locked: %+v", lp)
	}
	shot("tab-watch", draw())
	// the Companion behind the App lock: no card
	_ = k.Settings.Merge(map[string]any{"appLock": map[string]any{"apps": []any{"pet"}}})
	if lp = k.Lock.lockPet(time.Now()); lp != nil {
		t.Fatalf("with the Companion locked: %+v", lp)
	}
	if d := differs(none, draw(), 0); !d.Empty() {
		t.Fatalf("a card with the Companion locked: %v", d)
	}
	_ = k.Settings.Merge(map[string]any{"appLock": map[string]any{"apps": []any{}}})
	// Quiet: no card
	_ = k.Settings.Merge(map[string]any{"pet": map[string]any{"quiet": true}})
	if d := differs(none, draw(), 0); !d.Empty() {
		t.Fatalf("a card in Quiet: %v", d)
	}
	_ = k.Settings.Merge(map[string]any{"pet": map[string]any{"quiet": false}})
	// another card chosen: none of the pet
	set("tab", "reading")
	if k.Lock.lockPet(time.Now()) != nil {
		t.Fatal("the pet's card with the book's chosen")
	}
	// an egg
	k2 := newTestKernel(t)
	_ = k2.Settings.Merge(map[string]any{"lockscreen": map[string]any{"style": "tab", "widget": "pet", "showTasks": false, "showEvents": false, "brief": false}})
	petAt(k2, "12:00")
	petDo(t, k2, petAsk{What: "choose", Kind: "owl", Name: "Wilhelmina Featherstones"})
	if lp = k2.Lock.lockPet(time.Now()); lp == nil || lp.line != "Wilhelmina Featherstones is still in its egg." || lp.sub != "Not hatched yet" || lp.look.Age != "egg" {
		t.Fatalf("an egg: %+v", lp)
	}
	egg := k2.Lock.Render(W, H).(*image.Gray)
	shot("tab-egg", egg)
	_ = k2.Settings.Merge(map[string]any{"lockscreen": map[string]any{"widget": "none"}})
	if b := differs(k2.Lock.Render(W, H).(*image.Gray), egg, 0); b != box {
		t.Errorf("an egg's card is %v, a pet's %v", b, box)
	}

	// the Classic styles have no card: its line alone, where the other lines stand
	for _, style := range []string{"classic", "minimal", "big", "ink"} {
		set(style, "none")
		without := draw()
		set(style, "pet")
		with := draw()
		shot(style, with)
		d := differs(without, with, 0)
		if style == "minimal" { // (Minimal has no bottom line at all)
			if !d.Empty() {
				t.Errorf("minimal: something of the pet is drawn: %v", d)
			}
			continue
		}
		if d.Empty() || d.Dy() > 60 || d.Min.Y < H-300 || d.Max.Y > H-230 || d.Dx() < 200 {
			t.Errorf("%s: its line is %v", style, d)
		}
		if off := float64(d.Min.X+d.Max.X)/2 - W/2; off < -3 || off > 3 {
			t.Errorf("%s: its line stands %.1f px off the middle", style, off)
		}
	}
}

// The morning brief takes the bottom card's place at its usual height, also
// when the highlight of the day would have a taller card there.
func TestLockBriefKeepsItsPlace(t *testing.T) {
	const W, H = 1072, 1448
	k := newTestKernel(t)
	hatched(t, k, "fox", "Pip")
	draw := func(set map[string]any) *image.Gray {
		_ = k.Settings.Merge(map[string]any{"lockscreen": set})
		return k.Lock.render(W, H, true).(*image.Gray)
	}
	base := map[string]any{"style": "tab", "widget": "none", "showTasks": false, "showEvents": false, "quoteHighlights": false, "brief": true}
	if k.Highlights == nil || k.Highlights.Daily() == nil {
		t.Fatal("no highlight of the day to try it with")
	}
	plain := draw(base)
	foot := func(g *image.Gray) int { // the lowest row of the card: the last dark row over the foot line's words
		for y := H - 60 - 40; y > H/2; y-- {
			n := 0
			for x := W / 4; x < W*3/4; x++ {
				if g.GrayAt(x, y).Y < 128 {
					n++
				}
			}
			if n > W/4 {
				return y
			}
		}
		return 0
	}
	want := foot(plain)
	if want < H-120 || want > H-95 {
		t.Fatalf("the brief's card ends at %d", want)
	}
	for name, set := range map[string]map[string]any{
		"the pet's card":           {"widget": "pet"},
		"the highlight of the day": {"widget": "quote", "quoteHighlights": true},
	} {
		if got := foot(draw(set)); got != want {
			t.Errorf("with %s chosen the brief's card ends at %d, not %d", name, got, want)
		}
		_ = draw(base)
	}
}

// The two ends of the day on its card: a morning word with the day ahead
// under it, an evening look back with the day to come under it; asleep it
// says nothing itself; nothing of a locked app, no blame for a quiet day, and
// each can be switched off. With the live clock off the Kindle wakes for them:
// at the morning's start, at noon and at eight, and never when the card isn't
// shown.
func TestLockScreenPetDayEnds(t *testing.T) {
	k := newTestKernel(t)
	_ = k.Settings.Merge(map[string]any{
		"lockscreen": map[string]any{"style": "tab", "widget": "pet", "showTasks": false, "showEvents": false, "brief": false, "liveClock": false},
		// (no book in progress, and nothing read: the card's own line is "keeps watch")
		"appLock": map[string]any{"apps": []any{"library"}}})
	_ = k.Secrets.Set(appLockPinSecret, "salt$hash")
	hatched(t, k, "fox", "Pip")
	well := func(s *petState) { s.Food, s.Rest, s.Clean, s.Fun, s.Close = 90, 90, 90, 90, 90 }
	awake := func() {
		petSet(t, k, func(s *petState) {
			well(s)
			s.Bed, s.Tucked, s.Nap = 0, false, false
			s.Seen, s.Touched = k.Pet.now().UnixMilli(), k.Pet.now().UnixMilli()
		})
	}
	pnow := func() time.Time { return time.Now().Add(k.Pet.ahead()) }
	card := func() *lockPet { return k.Lock.lockPet(time.Now()) }
	put := func(app, key string, v any) {
		raw, _ := json.Marshal(v)
		if err := k.KV.Put(app, key, raw); err != nil {
			t.Fatal(err)
		}
	}
	// the day of the test: it begins at half past five (by the pet's clock)
	petAt(k, "05:30")
	day := pnow()
	d := func(n int) string { return day.AddDate(0, 0, n).Format(petDay) }
	name := func(n int) string { return day.AddDate(0, 0, n).Weekday().String() }
	type M = map[string]any
	put("calendar", "events", []M{
		{"id": "e1", "title": "Dentist", "date": d(0), "time": "10:30", "end": "11:00", "repeat": "none"},
		{"id": "e2", "title": "Market", "date": d(1), "time": "", "allDay": true, "repeat": "none"},
		{"id": "e3", "title": "Choir", "date": d(1), "time": "19:00", "end": "20:00", "repeat": "none"}})
	eight := time.Date(day.Year(), day.Month(), day.Day(), 8, 0, 0, 0, day.Location()).UnixMilli()
	put("todo", "items", []M{
		{"id": "t1", "text": "Buy paint", "done": false, "due": d(0)},
		{"id": "t2", "text": "Pay the rent", "done": false, "due": d(-2)},
		{"id": "t3", "text": "Post the letter", "done": true, "doneAt": d(0), "due": d(0)},
		{"id": "t4", "text": "Call the plumber", "done": true, "doneAt": eight},
		{"id": "t5", "text": "Sort the tins", "done": false, "due": d(1)},
		{"id": "t6", "text": "Yesterday's", "done": true, "doneAt": d(-1)}})
	put("focus", "log", []M{{"date": d(0), "minutes": 25}, {"date": d(0), "minutes": 25}, {"date": d(-1), "minutes": 50}})
	put("journal", "entries", M{d(0): M{"text": "Painted the fence.", "mood": 4}})
	morning := regexp.MustCompile(`^Good morning!( [−0-9]+°(, [a-z][a-z ]*)?\.)?$`)
	shot := func(name string) {
		if dir := os.Getenv("KOS_SHOT"); dir != "" {
			f, _ := os.Create(filepath.Join(dir, "pet-"+name+".png"))
			_ = png.Encode(f, k.Lock.Render(1072, 1448).(*image.Gray))
			f.Close()
		}
	}

	// before the morning: the card as ever
	awake()
	if lp := card(); lp == nil || strings.HasPrefix(lp.line, "Good morning") || lp.sub != "Day 1 together" {
		t.Fatalf("at half past five: %+v", lp)
	}
	// the wake-ups, by the hour: the morning's start at seven
	gap := func(want string) {
		t.Helper()
		next := k.Lock.petWake(time.Now())
		if want == "" {
			if !next.IsZero() {
				t.Fatalf("it would wake the Kindle at %v, and has no reason to", next.Add(k.Pet.ahead()).Format("15:04"))
			}
			return
		}
		if next.IsZero() || next.Add(k.Pet.ahead()).Format("15:04") != want {
			t.Fatalf("the next wake-up for its card is at %v, it is to be at %s", next.Add(k.Pet.ahead()).Format("15:04"), want)
		}
		at := time.Now() // (on a busy computer the answer itself took three seconds)
		if s, ok := k.Lock.wakeSeconds(at); !ok || s > int(next.Sub(at).Seconds())+2 {
			t.Fatalf("the lock screen sleeps %d s (%v), past its card's hour in %v", s, ok, next.Sub(at))
		}
	}
	gap("07:00")
	// an alarm at a quarter past six: the morning begins with it
	put("clock", "alarms", []M{{"id": "a1", "time": "06:15", "days": []int{0, 1, 2, 3, 4, 5, 6}, "on": true, "label": "", "sunrise": 0}})
	gap("06:15")
	petAt(k, "06:30")
	// asleep still: it says nothing itself, and the day ahead stands under it
	petSet(t, k, func(s *petState) { well(s); s.Bed, s.Tucked = k.Pet.now().Add(-8*time.Hour).UnixMilli(), true })
	if lp := card(); lp == nil || lp.line != "Pip is asleep." || lp.sub != "10:30 Dentist · 2 due" || lp.look.Mood != "asleep" {
		t.Fatalf("asleep in its owner's morning: %+v", lp)
	}
	put("clock", "alarms", []M{})
	petAt(k, "09:00")
	awake()
	lp := card()
	if lp == nil || !morning.MatchString(lp.line) || lp.sub != "10:30 Dentist · 2 due" || lp.title != "" {
		t.Fatalf("its morning word: %+v", lp)
	}
	shot("tab-morning")
	// where the card is one line (the Classic styles), the day ahead follows the morning word when both fit
	one := &canvas{img: image.NewGray(image.Rect(0, 0, 1072, 200)), fonts: k.Lock.fonts, faces: map[string]font.Face{}}
	if got := lp.single(one, "regular", 36, 950); got != lp.line+" 10:30 Dentist · 2 due" {
		t.Errorf("its morning word on one line: %q", got)
	}
	if got := lp.single(one, "regular", 36, one.width(lp.line, "regular", 36)+30); got != lp.line {
		t.Errorf("its morning word on one short line: %q", got)
	}
	_ = k.Settings.Merge(M{"lockscreen": M{"style": "classic"}})
	shot("classic-morning")
	_ = k.Settings.Merge(M{"lockscreen": M{"style": "tab"}})
	gap("12:00")
	// a twelve-hour clock
	_ = k.Settings.Merge(M{"clock24h": false})
	if lp = card(); lp == nil || lp.sub != "10:30 AM Dentist · 2 due" {
		t.Fatalf("by a twelve-hour clock: %+v", lp)
	}
	_ = k.Settings.Merge(M{"clock24h": true})
	// the Calendar and To-Do behind the App lock: nothing of them, and no "nothing planned" either
	_ = k.Settings.Merge(M{"appLock": M{"apps": []any{"library", "calendar", "todo"}}})
	if lp = card(); lp == nil || !morning.MatchString(lp.line) || lp.sub != "Day 1 together" {
		t.Fatalf("with the Calendar and To-Do locked: %+v", lp)
	}
	_ = k.Settings.Merge(M{"appLock": M{"apps": []any{"library"}}})
	// switched off: the card as ever, and no wake-up at noon for it
	_ = k.Settings.Merge(M{"pet": M{"morning": false}})
	if lp = card(); lp == nil || strings.HasPrefix(lp.line, "Good morning") || lp.sub != "Day 1 together" {
		t.Fatalf("the morning word switched off: %+v", lp)
	}
	gap("20:00")
	_ = k.Settings.Merge(M{"pet": M{"morning": true}})
	// the brief is on: the morning is the brief's, the card gives way, and the wake-ups are the brief's own
	_ = k.Settings.Merge(M{"lockscreen": M{"brief": true}})
	if lp = card(); lp != nil && strings.HasPrefix(lp.line, "Good morning") {
		t.Fatalf("with the morning brief on, the card says the morning word as well: %+v", lp)
	}
	gap("20:00")
	_ = k.Settings.Merge(M{"lockscreen": M{"brief": false}})

	// noon: the morning is over
	petAt(k, "12:00")
	awake()
	if lp = card(); lp == nil || strings.HasPrefix(lp.line, "Good morning") || lp.sub != "Day 1 together" {
		t.Fatalf("at noon: %+v", lp)
	}
	gap("20:00")

	// eight in the evening: the day by its name, and the day to come under it
	petAt(k, "20:00")
	awake()
	back := name(0) + ": 2 tasks done, 50 min of focus and a page in your journal."
	ahead := name(1) + ": 19:00 Choir · 3 due"
	if lp = card(); lp == nil || lp.line != back || lp.sub != ahead {
		t.Fatalf("its evening look back: %+v\n(to be %q over %q)", lp, back, ahead)
	}
	shot("tab-evening")
	for _, style := range []string{"classic", "minimal", "big", "ink"} {
		_ = k.Settings.Merge(M{"lockscreen": M{"style": style}})
		shot(style + "-evening")
	}
	_ = k.Settings.Merge(M{"lockscreen": M{"style": "tab"}})
	gap("07:00")
	// too long for its place: the last of them is left out, never half a word
	c := &canvas{img: image.NewGray(image.Rect(0, 0, 1072, 200)), fonts: k.Lock.fonts, faces: map[string]font.Face{}}
	whole := c.width(lp.line, "regular", 32)
	if got := lp.fits(c, "regular", 32, whole); got != lp.line {
		t.Errorf("in a place as wide as the line: %q", got)
	}
	if got := lp.fits(c, "regular", 32, whole-40); got != name(0)+": 2 tasks done and 50 min of focus." {
		t.Errorf("in a place a little too narrow: %q", got)
	}
	if got := lp.fits(c, "regular", 32, c.width(name(0)+": 2 tasks done.", "regular", 32)+4); got != name(0)+": 2 tasks done." {
		t.Errorf("in a narrow place: %q", got)
	}
	// asleep: it says nothing itself, and tomorrow stands under it
	petSet(t, k, func(s *petState) { well(s); s.Bed, s.Tucked = k.Pet.now().UnixMilli(), true })
	if lp = card(); lp == nil || lp.line != "Pip is asleep." || lp.sub != ahead {
		t.Fatalf("asleep in the evening: %+v", lp)
	}
	awake()
	// To-Do locked: nothing of it in either line
	_ = k.Settings.Merge(M{"appLock": M{"apps": []any{"library", "todo"}}})
	if lp = card(); lp == nil || lp.line != name(0)+": 50 min of focus and a page in your journal." || lp.sub != name(1)+": 19:00 Choir" {
		t.Fatalf("with To-Do locked: %+v", lp)
	}
	// everything it could tell of is locked: a quiet day is not claimed, the card is as ever below
	_ = k.Settings.Merge(M{"appLock": M{"apps": []any{"library", "todo", "focus", "journal", "habits", "calendar"}}})
	if lp = card(); lp == nil || strings.Contains(lp.line, ":") || lp.sub != k.Pet.glance(0).Together || len(lp.facts) != 0 {
		t.Fatalf("with everything locked: %+v", lp)
	}
	_ = k.Settings.Merge(M{"appLock": M{"apps": []any{"library"}}})
	// switched off
	_ = k.Settings.Merge(M{"pet": M{"evening": false}})
	if lp = card(); lp == nil || strings.Contains(lp.line, ":") || lp.sub != k.Pet.glance(0).Together {
		t.Fatalf("the look back switched off: %+v", lp)
	}
	_ = k.Settings.Merge(M{"pet": M{"evening": true}})

	// half past one at night: still that day, by its name, and the day that has begun under it
	petAt(k, "01:30")
	awake()
	if lp = card(); lp == nil || lp.line != back || lp.sub != ahead {
		t.Fatalf("after midnight: %+v\n(to be %q over %q)", lp, back, ahead)
	}
	// half past four: the night's card
	petAt(k, "04:30")
	awake()
	if lp = card(); lp == nil || strings.Contains(lp.line, ":") || lp.sub != k.Pet.glance(0).Together || !strings.HasPrefix(lp.sub, "Day ") {
		t.Fatalf("at half past four: %+v", lp)
	}
	// a day with nothing done is a quiet day, and nobody is blamed
	petAt(k, "21:00")
	awake()
	if lp = card(); lp == nil || lp.line != name(1)+": a quiet day." || lp.sub != name(2)+": 3 due" {
		t.Fatalf("after a day with nothing done: %+v", lp)
	}
	put("todo", "items", []M{})
	if lp = card(); lp == nil || lp.line != name(1)+": a quiet day." || lp.sub != name(2)+": nothing planned." {
		t.Fatalf("with nothing due and nothing planned: %+v", lp)
	}
	for _, w := range []string{"only", "just", "nothing done", "forgot", "should", "lazy", "no tasks"} {
		if strings.Contains(strings.ToLower(lp.line+" "+lp.sub), w) {
			t.Errorf("a quiet day is said with %q: %q / %q", w, lp.line, lp.sub)
		}
	}
	// no reason to wake the Kindle: both switched off, the card not chosen, Quiet, behind the App lock, an egg
	_ = k.Settings.Merge(M{"pet": M{"morning": false, "evening": false}})
	gap("")
	_ = k.Settings.Merge(M{"pet": M{"morning": true, "evening": true}})
	gap("07:00")
	_ = k.Settings.Merge(M{"lockscreen": M{"widget": "quote"}})
	gap("")
	_ = k.Settings.Merge(M{"lockscreen": M{"widget": "pet"}, "pet": M{"quiet": true}})
	gap("")
	_ = k.Settings.Merge(M{"pet": M{"quiet": false}, "appLock": M{"apps": []any{"pet"}}})
	gap("")
	_ = k.Settings.Merge(M{"appLock": M{"apps": []any{}}})
	gap("07:00")
	petDo(t, k, petAsk{What: "goodbye", Sure: true})
	gap("")
	petDo(t, k, petAsk{What: "choose", Kind: "owl", Name: "Mo"})
	if lp = card(); lp == nil || !strings.Contains(lp.line, "egg") || strings.Contains(lp.sub, ":") {
		t.Fatalf("an egg in the evening: %+v", lp)
	}
	gap("")
}
