package main

import (
	"encoding/json"
	"fmt"
	"image"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
	"time"
)

var (
	petSeasons = []string{"spring", "summer", "autumn", "winter"}
	petSkies   = []string{"", "clear", "cloud", "fog", "rain", "snow", "storm"}
)

func petShelfOf(n int) []petBook {
	l := []petBook{}
	for i := 0; i < n; i++ {
		l = append(l, petBook{Title: fmt.Sprintf("A book %d of many words", i*7), Size: int64(60<<10) << uint(i%7)})
	}
	return l
}

// placeAlone is a place as kosd draws it, without the pet: whole, or without
// what stands at its sides.
func placeAlone(t *testing.T, w, h int, sc petScene, bare bool) *image.Gray {
	t.Helper()
	pl := petRoomPlan(w, h, "grown")
	th := petRoomThings(w, h, pl, petLook{Kind: "owl", Age: "grown"}, false)
	var p petInk
	p.bare = bare
	switch sc.Place {
	case "kitchen":
		p.kitchen(w, h, pl, th)
	case "bath":
		p.bathroom(w, h, pl, th)
	case "garden":
		p.dark = sc.Night
		p.garden(w, h, pl, th, sc)
	case "library":
		p.library(w, h, pl, th, sc)
	default:
		t.Fatalf("no such place: %q", sc.Place)
	}
	g, err := svgRaster([]byte(petSVG(w, h, "", p.defs(), p.b.String())), w, h)
	if err != nil {
		t.Fatalf("%s at %dx%d: %v", sc.Place, w, h, err)
	}
	return g
}

func placeName(sc petScene) string {
	s := sc.Place
	if sc.Place == "garden" {
		s += " " + sc.Season + " sky:" + sc.Sky
	}
	if sc.Night {
		s += " night"
	}
	if sc.Snowy {
		s += " snowy"
	}
	if len(sc.Books) > 0 {
		s += fmt.Sprintf(" %d books", len(sc.Books))
	}
	return s
}

// What stands at the sides of a place (a cupboard, a fridge, a tree, a cloud,
// a case of books) stands clear of the pet and of what belongs to its mood, is
// whole inside the picture, and leaves the little table and what stands on it
// alone: in every place, under every sky and in every season, in rooms of every
// shape. Measured on the pixels: a place is drawn with and without its sides,
// and every pixel that differs is one of theirs. (The first drawing of the
// library had its left case behind the table's legs, and the garden's clouds
// reached 15 units into where a wish is drawn; 27 Dec 2026.)
func TestPetPlacesStandClearOfThePet(t *testing.T) {
	check := func(w, h int, sc petScene) {
		t.Helper()
		what := fmt.Sprintf("%s at %dx%d", placeName(sc), w, h)
		full, bare := placeAlone(t, w, h, sc, false), placeAlone(t, w, h, sc, true)
		pl := petRoomPlan(w, h, "grown")
		th := petRoomThings(w, h, pl, petLook{Kind: "owl", Age: "grown"}, false)
		var left, right image.Rectangle
		for y := 0; y < h; y++ {
			for x := 0; x < w; x++ {
				if full.GrayAt(x, y) != bare.GrayAt(x, y) {
					if box := image.Rect(x, y, x+1, y+1); x < w/2 {
						left = left.Union(box)
					} else {
						right = right.Union(box)
					}
				}
			}
		}
		if left.Empty() || right.Empty() {
			t.Errorf("%s: nothing stands at one of its sides (left %v, right %v)", what, left, right)
			return
		}
		marksL, marksR := float64(pl.petX)+14*pl.s, float64(pl.petX)+392*pl.s
		if float64(left.Max.X) > marksL {
			t.Errorf("%s: what stands at the left reaches to %d, the pet's marks begin at %.0f", what, left.Max.X, marksL)
		}
		if float64(right.Min.X) < marksR {
			t.Errorf("%s: what stands at the right begins at %d, the pet's marks end at %.0f", what, right.Min.X, marksR)
		}
		if left.Min.X < 1 || right.Max.X > w-1 || left.Min.Y < 1 || right.Min.Y < 1 || left.Max.Y > h-1 || right.Max.Y > h-1 {
			t.Errorf("%s: something is cut by the picture's edge: left %v, right %v", what, left, right)
		}
		if sc.Place != "garden" && float64(left.Max.Y) > th.propY {
			t.Errorf("%s: what hangs at the left reaches down to %d, and what stands on the little table begins at %.0f", what, left.Max.Y, th.propY)
		}
	}
	rooms := []petScene{{Place: "kitchen"}, {Place: "bath"}, {Place: "library"}, {Place: "library", Books: petShelfOf(200)}}
	// the usual room: every sky in every season, by day and at night, with and without snow
	for _, sc := range rooms {
		check(984, 804, sc)
	}
	for _, season := range petSeasons {
		for _, sky := range petSkies {
			for _, night := range []bool{false, true} {
				for _, snowy := range []bool{false, true} {
					if testing.Short() && (night != snowy) {
						continue
					}
					check(984, 804, petScene{Place: "garden", Season: season, Sky: sky, Night: night, Snowy: snowy})
				}
			}
		}
	}
	// and rooms of other shapes: low (the biggest text), small, wide, tall, the smallest
	n := 0
	for _, sz := range [][2]int{{984, 354}, {494, 402}, {1064, 400}, {600, 492}, {300, 240}, {200, 160}, {1900, 700}, {420, 1100}, {1300, 1300}} {
		for _, sc := range rooms {
			check(sz[0], sz[1], sc)
		}
		for i, season := range petSeasons {
			n++
			check(sz[0], sz[1], petScene{Place: "garden", Season: season, Sky: petSkies[(n+i)%len(petSkies)], Night: n%2 == 0, Snowy: n%3 == 0})
			check(sz[0], sz[1], petScene{Place: "garden", Season: season, Sky: petSkies[(n+i+3)%len(petSkies)], Night: n%2 == 1, Snowy: season == "winter"})
		}
	}
}

var petJointRe = regexp.MustCompile(`<rect x="([^"]+)" y="([^"]+)" width="([^"]+)" height="([^"]+)" fill="url\(#g50\)"`)

// A place is drawn as the panel needs it, like its room: nothing in it is
// scaled or moved by the browser, its tones are the shared patterns of whole
// pixels, and a line of dots (a tile's joint) begins on an even pixel, where
// the dots do. Every kind at every age is drawn in every place, by the page
// and by kosd's own drawer.
func TestPetPlacesAreDrawnAsThePanelNeeds(t *testing.T) {
	scenes := []petScene{{Place: "kitchen"}, {Place: "kitchen", Prop: "soup"}, {Place: "bath"}, {Place: "bath", Tub: 1, Foam: 2}, {Place: "bath", Prop: "brush"},
		{Place: "library"}, {Place: "library", Books: petShelfOf(90)}, {Place: "library", Prop: "tea"}}
	for i, season := range petSeasons {
		scenes = append(scenes, petScene{Place: "garden", Season: season, Sky: petSkies[i], Snowy: season == "winter"},
			petScene{Place: "garden", Season: season, Sky: petSkies[i+3], Night: true}, petScene{Place: "garden", Season: season, Sky: "clear", Prop: "kite"})
	}
	n := 0
	for _, size := range [][2]int{{984, 804}, {984, 354}, {461, 377}, {1236, 900}} {
		for ki, kind := range petKinds {
			for ai, age := range []string{"baby", "child", "young", "grown", "wise"} {
				for si, sc := range scenes {
					if (ki+ai+si)%3 != 0 && !(size[0] == 984 && size[1] == 804) { // a third of them in the other rooms
						continue
					}
					n++
					what := fmt.Sprintf("%s, %s %s at %dx%d", placeName(sc), age, kind.ID, size[0], size[1])
					mood := []string{"calm", "glad", "wants", "sleepy"}[(ki+si)%4]
					look := petLook{Kind: kind.ID, Mood: mood, Age: age}
					if mood == "wants" {
						look.Wish = "play"
					}
					svg := petRoom(size[0], size[1], look, sc, "x")
					wellFormed(t, what, svg)
					for _, bad := range []string{"transform", "<g", "scale(", "translate(", "patternTransform", "NaN", "Inf"} {
						if strings.Contains(svg, bad) {
							t.Fatalf("%s: the picture has %q in it", what, bad)
						}
					}
					defs := map[string]bool{}
					for _, m := range petToneRe.FindAllStringSubmatch(svg, -1) {
						defs[m[1]] = true
					}
					if strings.Count(svg, "<pattern") != len(defs) {
						t.Errorf("%s: %d patterns, %d of them as the test knows them", what, strings.Count(svg, "<pattern"), len(defs))
					}
					for _, m := range petUseRe.FindAllStringSubmatch(svg, -1) {
						if !defs[m[1]] {
							t.Fatalf("%s: tone %s is used and not defined", what, m[1])
						}
					}
					if sc.Place == "bath" {
						joints := 0
						for _, m := range petJointRe.FindAllStringSubmatch(svg, -1) {
							if m[3] != "2" && m[4] != "2" {
								continue // a towel, the shower's head
							}
							joints++
							for _, v := range m[1:3] {
								var px int
								if _, err := fmt.Sscanf(v, "%d", &px); err != nil || strings.Contains(v, ".") || px%2 != 0 {
									t.Fatalf("%s: a joint of the tiles begins at %s: not on an even pixel", what, v)
								}
							}
						}
						if joints < 4 {
							t.Errorf("%s: only %d joints between its tiles", what, joints)
						}
					}
					if n%7 == 0 || (size[0] == 984 && size[1] == 804 && ai == 3) {
						g, err := svgRaster([]byte(svg), size[0], size[1])
						if err != nil {
							t.Fatalf("%s: %v", what, err)
						}
						if _, ink := inkOf(g); ink < size[0]*size[1]/40 {
							t.Errorf("%s: only %d pixels of ink", what, ink)
						}
					}
					// the same pet in its own room is another picture: the place is seen
					if svg == petRoom(size[0], size[1], look, petScene{Prop: sc.Prop, Tub: sc.Tub, Foam: sc.Foam, Night: sc.Night}, "x") {
						t.Errorf("%s: it looks like its own room", what)
					}
				}
			}
		}
	}
	// An egg lies in its own room, and so does who sleeps in the dark: the place they were sent to is not drawn.
	for _, place := range []string{"kitchen", "bath", "garden", "library"} {
		egg := petLook{Kind: "fox", Mood: "calm", Age: "egg"}
		if petRoom(984, 804, egg, petScene{Place: place, Season: "summer"}, "x") != petRoom(984, 804, egg, petScene{}, "x") {
			t.Errorf("an egg in the %s is not in its own room", place)
		}
		asleep := petLook{Kind: "fox", Mood: "asleep", Age: "grown"}
		if petRoom(984, 804, asleep, petScene{Place: place, Season: "summer", LampOff: true, Night: true}, "x") != petRoom(984, 804, asleep, petScene{LampOff: true, Night: true}, "x") {
			t.Errorf("one asleep in the dark is in the %s", place)
		}
	}
	// The lamp can be touched where it stands: in its own room, and nowhere else.
	f := &petFace{Kind: "fox", Age: "grown", Mood: "calm"}
	lamp := func(sc petScene) bool {
		for _, s := range petSpots(984, 804, f, sc) {
			if s.ID == "lamp" {
				return true
			}
		}
		return false
	}
	if !lamp(petScene{}) {
		t.Error("no lamp to touch in its own room")
	}
	for _, place := range []string{"kitchen", "bath", "garden", "library"} {
		if lamp(petScene{Place: place}) {
			t.Errorf("a lamp to touch in the %s, where none stands", place)
		}
	}
}

// The seasons are seen in the garden (four trees, and four things beside the
// path), and so is every sky, the night, and snow that lies: each is a picture
// of its own. Nobody knowing the weather is a picture too, and no other than a
// plain day or night.
func TestPetGardenShowsTheSkyAndTheSeason(t *testing.T) {
	look := petLook{Kind: "cat", Mood: "calm", Age: "grown"}
	seen := map[string]string{}
	for _, season := range petSeasons {
		for _, sky := range petSkies {
			for _, night := range []bool{false, true} {
				for _, snowy := range []bool{false, true} {
					sc := petScene{Place: "garden", Season: season, Sky: sky, Night: night, Snowy: snowy}
					svg := petRoom(984, 804, look, sc, "x")
					wellFormed(t, placeName(sc), svg)
					// snow that lies is seen in winter on the tree and as a snowman; in another season only on the ground and the fence
					if was, ok := seen[svg]; ok {
						t.Errorf("%s looks like %s", placeName(sc), was)
					}
					seen[svg] = placeName(sc)
				}
			}
		}
	}
	if len(seen) != len(petSeasons)*len(petSkies)*4 {
		t.Errorf("%d gardens of %d", len(seen), len(petSeasons)*len(petSkies)*4)
	}
	// rain at night is light on the dark sky, and by day dark on the light one
	day, night := placeAlone(t, 984, 804, petScene{Place: "garden", Season: "spring", Sky: "rain"}, false), placeAlone(t, 984, 804, petScene{Place: "garden", Season: "spring", Sky: "rain", Night: true}, false)
	pl := petRoomPlan(984, 804, "grown")
	drops := func(g *image.Gray, light bool) int {
		n := 0
		x0, y0 := pl.shelfX, pl.shelfY+int(62*pl.u)
		for y := y0; y < y0+int(130*pl.u); y++ {
			for x := x0; x < x0+int(124*pl.u); x++ {
				if v := g.GrayAt(x, y).Y; light && v > 230 || !light && v < 30 {
					n++
				}
			}
		}
		return n
	}
	if d, n := drops(day, false), drops(night, true); d < 300 || n < 300 {
		t.Errorf("rain: %d dark pixels of it by day, %d light ones at night", d, n)
	}
}

// The library's shelves hold the owner's own books: a spine for each, as many
// as fit, the first ones first. How many it shows is what petLibraryHolds says.
func TestPetLibraryShowsTheOwnersBooks(t *testing.T) {
	books := petShelfOf(300)
	sp, n := petSpines(books, petCaseWide, 120)
	if n < 4 || n != len(sp) || n > 12 {
		t.Fatalf("%d spines on a shelf of %g: %v", n, petCaseWide, sp)
	}
	x := 0.0
	for i, s := range sp {
		if s[0] < x || s[0] < 6 || s[0]+s[2] > petCaseWide-6 {
			t.Fatalf("spine %d lies from %g to %g, the one before ended at %g, and the shelf goes from 6 to %g", i, s[0], s[0]+s[2], x, petCaseWide-6)
		}
		x = s[0] + s[2]
		want := map[bool]float64{true: 14}[books[i].Size <= 300<<10]
		switch {
		case books[i].Size > 4<<20:
			want = 26
		case books[i].Size > 1<<20:
			want = 22
		case books[i].Size > 300<<10:
			want = 18
		}
		if s[2] != want {
			t.Errorf("a book of %d bytes is %g thick, want %g", books[i].Size, s[2], want)
		}
		if tall := 120 - s[1]; tall < 0.6*120 || tall > 120 || s[3] < 0 || s[3] > 3 {
			t.Errorf("spine %d: %g high on a shelf of 120, tone %g", i, tall, s[3])
		}
	}
	if again, m := petSpines(books, petCaseWide, 120); m != n || fmt.Sprint(again) != fmt.Sprint(sp) {
		t.Error("the same books stand differently the second time")
	}
	if sp, n := petSpines(nil, petCaseWide, 120); n != 0 || len(sp) != 0 {
		t.Errorf("spines of no books: %v", sp)
	}
	if sp, n := petSpines(books[:2], petCaseWide, 120); n != 2 || len(sp) != 2 {
		t.Errorf("two books: %v", sp)
	}
	look := petLook{Kind: "owl", Mood: "calm", Age: "grown"}
	for _, sz := range [][2]int{{984, 804}, {984, 354}, {494, 402}, {300, 240}, {420, 1100}, {1900, 700}} {
		what := fmt.Sprintf("%dx%d", sz[0], sz[1])
		holds := petLibraryHolds(sz[0], sz[1], books)
		if holds < 8 || holds > petShelfMost {
			t.Errorf("%s: the cases hold %d books (the kernel reads at most %d)", what, holds, petShelfMost)
		}
		pl := petRoomPlan(sz[0], sz[1], "grown")
		tall, hung, high := petCases(pl, petRoomThings(sz[0], sz[1], pl, look, false))
		if tall < 2 || tall > 5 || hung < 1 || hung >= tall || high < 100 {
			t.Errorf("%s: a case of %d rows and one of %d, each %g high", what, tall, hung, high)
		}
		all := petRoom(sz[0], sz[1], look, petScene{Place: "library", Books: books}, "x")
		if all != petRoom(sz[0], sz[1], look, petScene{Place: "library", Books: books[:holds]}, "x") {
			t.Errorf("%s: more than the %d books it is said to hold are drawn", what, holds)
		}
		if all == petRoom(sz[0], sz[1], look, petScene{Place: "library", Books: books[:holds-1]}, "x") {
			t.Errorf("%s: fewer than the %d books it is said to hold are drawn", what, holds)
		}
		if all == petRoom(sz[0], sz[1], look, petScene{Place: "library"}, "x") {
			t.Errorf("%s: shelves with books look like empty ones", what)
		}
		if got := strings.Count(all, "<rect") - strings.Count(petRoom(sz[0], sz[1], look, petScene{Place: "library"}, "x"), "<rect"); got != holds {
			t.Errorf("%s: %d spines are drawn, %d books are held", what, got, holds)
		}
		if petLibraryHolds(sz[0], sz[1], books[:3]) != 3 || petLibraryHolds(sz[0], sz[1], nil) != 0 {
			t.Errorf("%s: three books, or none, are not all held", what)
		}
	}
}

func petBookFile(t *testing.T, k *Kernel, rel string, size int, age time.Duration) {
	t.Helper()
	p := filepath.Join(k.userRoot(), "documents", filepath.FromSlash(rel))
	if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(p, []byte(strings.Repeat("a", size)), 0o644); err != nil {
		t.Fatal(err)
	}
	at := time.Now().Add(-age)
	if err := os.Chtimes(p, at, at); err != nil {
		t.Fatal(err)
	}
}

// Its books are the owner's: what the Library shows, the newest first, by
// their names; nothing of a book's notes folder, nothing that is no book.
func TestPetBooksAreTheOwners(t *testing.T) {
	k := newTestKernel(t)
	if l := k.petBooks(); l == nil || len(l) != 0 {
		t.Fatalf("books of an empty Kindle: %#v", l)
	}
	petBookFile(t, k, "Emma.txt", 2000, 3*time.Hour)
	petBookFile(t, k, "shelf/Dune.txt", 400<<10, time.Hour)
	petBookFile(t, k, "Old tales.txt", 10, 50*time.Hour)
	petBookFile(t, k, "Emma.sdr/notes.txt", 10, time.Minute)
	petBookFile(t, k, ".hidden/secret.txt", 10, time.Minute)
	petBookFile(t, k, "cover.jpg", 10, time.Minute)
	petBookFile(t, k, "list.json", 10, time.Minute)
	l := k.petBooks()
	if len(l) != 3 || l[0].Title != "Dune" || l[1].Title != "Emma" || l[2].Title != "Old tales" || l[0].Size != 400<<10 {
		t.Fatalf("its books: %+v", l)
	}
	for i := 0; i < petShelfMost+15; i++ {
		petBookFile(t, k, fmt.Sprintf("many/Book %03d.txt", i), 10, time.Duration(100+i)*time.Hour)
	}
	if l := k.petBooks(); len(l) != petShelfMost || l[0].Title != "Dune" || l[3].Title != "Book 000" {
		t.Fatalf("of %d books: %d, first %q, fourth %q", petShelfMost+18, len(l), l[0].Title, l[3].Title)
	}
	for n, want := range map[int]string{0: "No books yet", 1: "One book of yours", 2: "2 books of yours", 120: "120 books of yours"} {
		if got := petBooksSay(n); got != want {
			t.Errorf("%d books: %q, want %q", n, got, want)
		}
	}
	for in, want := range map[string]string{
		"Dune":                               "Dune",
		"  Dune  ":                           "Dune",
		"A tale of two cities and more":      "A tale of two\u2026",
		"Supercalifragilisticexpialidocious": "Supercalifragilisti\u2026",
		"Vinte mil l\u00E9guas submarinas":   "Vinte mil l\u00E9guas\u2026",
		"One, two: three, four":              "One, two: three\u2026",
		"Exactly twenty chars":               "Exactly twenty chars",
	} {
		if got := petShort(in, 20); got != want || len([]rune(got)) > 20 {
			t.Errorf("%q in 20 letters: %q, want %q", in, got, want)
		}
	}
}

// The library's list of books is read when the pet walks in and when the list
// of its places is asked for, and is kept for the looks between: a look reads
// no folder.
func TestPetShelfIsReadWhenItWalksIn(t *testing.T) {
	k := newTestKernel(t)
	k.Pet.did = func(time.Time) map[string]map[string]int { return nil }
	hatched(t, k, "owl", "Pip")
	petBookFile(t, k, "Emma.txt", 2000, time.Hour)
	v := petDo(t, k, petAsk{What: "go", Where: "library", W: 984, H: 804})
	one := v.Picture
	if v.Pet.Where != "library" || len(k.Pet.books) != 1 {
		t.Fatalf("in the %s with %d books", v.Pet.Where, len(k.Pet.books))
	}
	petBookFile(t, k, "Dune.txt", 2000, time.Minute)
	if again := k.Pet.view(984, 804); again.Picture != one || len(k.Pet.books) != 1 {
		t.Error("a look read the folder again")
	}
	out, err := k.Pet.places()
	if err != nil {
		t.Fatal(err)
	}
	if l := out["places"].([]petPlaceView); l[4].ID != "library" || l[4].Sub != "2 books of yours" || !l[4].Here {
		t.Fatalf("the list of its places: %+v", l)
	}
	if again := k.Pet.view(984, 804); again.Picture == one {
		t.Error("the second book is not on the shelf after the list was asked for")
	}
	petBookFile(t, k, "Ulysses.txt", 2000, time.Second)
	petDo(t, k, petAsk{What: "go", Where: "garden"})
	petDo(t, k, petAsk{What: "go", Where: "library"})
	if len(k.Pet.books) != 3 && len(k.Pet.view(984, 804).Picture) > 0 && len(k.Pet.books) != 3 {
		t.Errorf("walked in again, and %d books are on the shelf", len(k.Pet.books))
	}
	// a list kept from a clock that was put back is read anew
	k.Pet.mu.Lock()
	k.Pet.booksAt = time.Now().Add(time.Hour)
	k.Pet.books = []petBook{}
	l := k.Pet.shelf(false)
	k.Pet.mu.Unlock()
	if len(l) != 3 {
		t.Errorf("a list from the future is kept: %d books", len(l))
	}
	k.Pet.mu.Lock()
	k.Pet.booksAt = time.Now().Add(-petShelfKept - time.Second)
	k.Pet.books = []petBook{}
	l = k.Pet.shelf(false)
	k.Pet.mu.Unlock()
	if len(l) != 3 {
		t.Errorf("an old list is kept: %d books", len(l))
	}
}

// The sky over its garden is the Kindle's own last forecast, for this hour;
// nothing is fetched for it, and a forecast that says nothing about now, or is
// another town's, gives no sky at all.
func TestPetSkyIsTheKindlesOwnForecast(t *testing.T) {
	want := map[string]string{"sun": "clear", "cloud-sun": "clear", "cloud": "cloud", "fog": "fog", "drizzle": "rain", "rain": "rain", "snow": "snow", "storm": "storm"}
	for code := 0; code < 100; code++ {
		_, icon := wmo(code)
		if got := petSkyOf(icon); want[icon] == "" || got != want[icon] {
			t.Errorf("code %d has the icon %q, and the sky %q (want %q)", code, icon, got, want[icon])
		}
	}
	if petSkyOf("") != "cloud" || petSkyOf("comet") != "cloud" {
		t.Error("an icon it doesn't know is no plain cloud")
	}
	k := newTestKernel(t)
	p := k.Pet
	winter, summer := time.Date(2027, 1, 15, 12, 0, 0, 0, time.Local), time.Date(2027, 7, 15, 12, 0, 0, 0, time.Local)
	if got := p.sky(winter); got != (petSky{}) {
		t.Fatalf("a sky in the simulator, where none is pinned: %+v", got)
	}
	// pinned by a test
	for _, bad := range []string{"hail", "Rain", "sun"} {
		if err := p.pin(bad, false, false); err == nil || !strings.Contains(err.Error(), "No such sky") {
			t.Errorf("pinned %q: %v", bad, err)
		}
	}
	if err := p.pin("", true, false); err == nil {
		t.Error("snow lies under no sky")
	}
	if err := p.pin("rain", false, false); err != nil || p.sky(winter) != (petSky{Kind: "rain", Text: "Rain, 12\u00B0"}) {
		t.Errorf("rain pinned: %v, %+v", err, p.sky(winter))
	}
	if err := p.pin("snow", false, false); err != nil || !p.sky(summer).Snowy {
		t.Errorf("snow pinned, and none lies: %v", err)
	}
	if err := p.pin("clear", true, false); err != nil || p.sky(summer) != (petSky{Kind: "clear", Snowy: true, Text: "Clear, 12\u00B0"}) {
		t.Errorf("a clear day over snow: %v, %+v", err, p.sky(summer))
	}
	if err := p.pin("none", false, false); err != nil || p.sky(summer) != (petSky{}) || p.pinned == nil {
		t.Errorf("no weather pinned: %v, %+v", err, p.sky(summer))
	}
	if err := p.pin("", false, false); err != nil || p.pinned == nil {
		t.Error("saying nothing let go of the sky")
	}
	if err := p.pin("", false, true); err != nil || p.pinned != nil {
		t.Error("a reset keeps the sky")
	}
	if err := p.pin("fog", false, true); err != nil || p.sky(summer).Kind != "fog" {
		t.Error("a reset with a new sky has not the new one")
	}
	_ = p.pin("", false, true)

	// the Kindle's own: a forecast the pages kept
	k.Sim = false
	defer func() { k.Sim = true }()
	keep := func(place, units, icon, text string, temp float64, age time.Duration, hours bool) {
		t.Helper()
		now := wall()
		f := Forecast{Place: place, Units: units, Temp: temp, Icon: icon, Text: text, Updated: now.Add(-age).Unix(),
			Daily: []Day{{Date: now.Format("2006-01-02")}, {Date: now.Add(24 * time.Hour).Format("2006-01-02")}}}
		if hours {
			f.Hourly = []Hour{{Time: now.Format("2006-01-02T15:00"), Temp: 21, Code: 61}}
		}
		b, _ := json.Marshal(f)
		if err := k.KV.Put("weather", "last", json.RawMessage(b)); err != nil {
			t.Fatal(err)
		}
		k.Weather.mu.Lock()
		k.Weather.cache = map[string]cachedWeather{}
		k.Weather.mu.Unlock()
	}
	if err := k.Settings.Merge(map[string]any{"location": map[string]any{"name": "Porto", "lat": 41.15, "lon": -8.61}, "units": "metric"}); err != nil {
		t.Fatal(err)
	}
	if got := p.sky(winter); got != (petSky{}) {
		t.Errorf("a sky with no forecast kept: %+v", got)
	}
	keep("Porto", "metric", "sun", "Clear", -2.4, time.Minute, false)
	if got := p.sky(winter); got != (petSky{Kind: "clear", Snowy: true, Text: "Clear, -2\u00B0"}) {
		t.Errorf("a frosty clear day in winter: %+v", got)
	}
	if got := p.sky(summer); got != (petSky{Kind: "clear", Text: "Clear, -2\u00B0"}) {
		t.Errorf("frost in summer (the far half of the year): %+v", got)
	}
	keep("Porto", "metric", "snow", "Snow", 1, time.Minute, false)
	if got := p.sky(summer); got != (petSky{Kind: "snow", Snowy: true, Text: "Snow, 1\u00B0"}) {
		t.Errorf("snow falls: %+v", got)
	}
	keep("Porto", "metric", "drizzle", "Drizzle", 11.6, time.Minute, false)
	if got := p.sky(winter); got != (petSky{Kind: "rain", Text: "Drizzle, 12\u00B0"}) {
		t.Errorf("drizzle: %+v", got)
	}
	// the owner reads Fahrenheit: frost is below 32
	if err := k.Settings.Merge(map[string]any{"units": "imperial"}); err != nil {
		t.Fatal(err)
	}
	keep("Porto", "metric", "cloud", "Overcast", -2, time.Minute, false)
	if got := p.sky(winter); got != (petSky{Kind: "cloud", Snowy: true, Text: "Overcast, 28\u00B0"}) {
		t.Errorf("frost in Fahrenheit: %+v", got)
	}
	keep("Porto", "metric", "cloud", "Overcast", 10, time.Minute, false)
	if got := p.sky(winter); got != (petSky{Kind: "cloud", Text: "Overcast, 50\u00B0"}) {
		t.Errorf("50 degrees Fahrenheit is no frost: %+v", got)
	}
	_ = k.Settings.Merge(map[string]any{"units": "metric"})
	// hours old: what was forecast for this hour, not what was measured then
	keep("Porto", "metric", "sun", "Clear", 30, 3*time.Hour, true)
	if got := p.sky(summer); got.Kind != "rain" || !strings.HasSuffix(got.Text, ", 21\u00B0") {
		t.Errorf("three hours on, the forecast for now is rain at 21: %+v", got)
	}
	// hours old and nothing about this hour; and another town's
	keep("Porto", "metric", "sun", "Clear", 30, 3*time.Hour, false)
	if got := p.sky(summer); got != (petSky{}) {
		t.Errorf("a forecast that says nothing about now: %+v", got)
	}
	keep("Lisbon", "metric", "sun", "Clear", 30, time.Minute, false)
	if got := p.sky(summer); got != (petSky{}) {
		t.Errorf("another town's forecast: %+v", got)
	}
	// south of the equator the seasons are the other way round
	if err := k.Settings.Merge(map[string]any{"location": map[string]any{"name": "Cape Town", "lat": -33.9, "lon": 18.4}}); err != nil {
		t.Fatal(err)
	}
	keep("Cape Town", "metric", "sun", "Clear", -1, time.Minute, false)
	if p.sky(winter).Snowy || !p.sky(summer).Snowy {
		t.Errorf("frost in the south: in January %v, in July %v", p.sky(winter).Snowy, p.sky(summer).Snowy)
	}
}

func petLineIn(t *testing.T, line string, lists ...[]string) bool {
	t.Helper()
	for _, l := range lists {
		for _, x := range l {
			if strings.Replace(x, "%s", "Pip", 1) == line {
				return true
			}
		}
	}
	return false
}

// Its owner sends it to the places of its home, and it says where it is. It
// eats in the kitchen and is washed in the bathroom, whatever it was sent to,
// and is back where it was afterwards; it sleeps in its own room; an ill one
// stays out of the garden; and what makes no sense is said kindly.
func TestPetGoesToItsPlaces(t *testing.T) {
	// nobody, and an egg
	k := newTestKernel(t)
	if _, err := k.Pet.places(); err == nil || err.(*petError).code != 409 {
		t.Fatalf("the places of nobody: %v", err)
	}
	petFails(t, k, petAsk{What: "go", Where: "garden"}, 409, "")
	petDo(t, k, petAsk{What: "choose", Kind: "fox", Name: "Pip"})
	petFails(t, k, petAsk{What: "go", Where: "garden"}, 409, "Pip is still in its egg.")
	if _, err := k.Pet.places(); err == nil || err.Error() != "Pip is still in its egg." {
		t.Fatalf("the places of an egg: %v", err)
	}
	if v := petSee(k); v.Pet.Where != "room" || v.Pet.WhereName != "Its room" {
		t.Fatalf("an egg is in %q, %q", v.Pet.Where, v.Pet.WhereName)
	}

	k = newTestKernel(t)
	k.Pet.did = func(time.Time) map[string]map[string]int { return nil }
	hatched(t, k, "fox", "Pip")
	later := func(d time.Duration) { _, _ = k.Pet.clock(int64(d/time.Millisecond), "", false) }
	later(time.Minute)
	v := petSee(k)
	if v.Pet.Where != "room" || v.Pet.WhereName != "Its room" || strings.Contains(petLabel(v.Pet), ", in ") {
		t.Fatalf("at first it is in %q (%q): %q", v.Pet.Where, v.Pet.WhereName, petLabel(v.Pet))
	}
	own := v.Picture
	petFails(t, k, petAsk{What: "go", Where: "attic"}, 400, "There is no such place.")
	petFails(t, k, petAsk{What: "go"}, 400, "There is no such place.")
	for _, c := range []struct{ id, name, line, label string }{
		{"kitchen", "The kitchen", "Pip sniffs at the cupboard.", ", in the kitchen"},
		{"bath", "The bathroom", "Pip looks into the mirror.", ", in the bathroom"},
		{"garden", "The garden", "Out into the garden!", ", in the garden"},
		{"library", "The library", "Pip looks along your shelves.", ", in the library"},
	} {
		later(time.Minute)
		v := petDo(t, k, petAsk{What: "go", Where: c.id, W: 984, H: 804})
		if v.Pet.Where != c.id || v.Pet.WhereName != c.name || v.Pet.Line != c.line || !strings.HasSuffix(petLabel(v.Pet), c.label) || k.Pet.load().Where != c.id {
			t.Fatalf("sent to the %s: in %q (%q), %q, %q, kept %q", c.id, v.Pet.Where, v.Pet.WhereName, v.Pet.Line, petLabel(v.Pet), k.Pet.load().Where)
		}
		if v.Picture == own || !strings.Contains(v.Picture, `aria-label="`+petLabel(v.Pet)+`"`) {
			t.Errorf("the %s looks like its own room, or its picture says something else than %q", c.id, petLabel(v.Pet))
		}
		for _, s := range v.Spots {
			if s.ID == "lamp" {
				t.Errorf("a lamp to touch in the %s", c.id)
			}
		}
		if v := petDo(t, k, petAsk{What: "go", Where: c.id}); v.Pet.Line != "Pip is there already." || v.Pet.Where != c.id {
			t.Errorf("sent to the %s a second time: %q", c.id, v.Pet.Line)
		}
		// and a while later it says something of the place
		later(time.Minute)
		if v := petSee(k); v.Pet.Where != c.id || v.Pet.Line == c.line || !strings.HasSuffix(petLabel(v.Pet), c.label) {
			t.Errorf("a minute later in the %s: in %q, %q", c.id, v.Pet.Where, v.Pet.Line)
		}
	}
	later(time.Minute)
	if v := petDo(t, k, petAsk{What: "go", Where: "room", W: 984, H: 804}); v.Pet.Where != "room" || v.Pet.Line != "Back in its room." || k.Pet.load().Where != "" || v.Picture != own && !strings.Contains(v.Picture, "<svg") {
		t.Fatalf("sent back: in %q, %q, kept %q", v.Pet.Where, v.Pet.Line, k.Pet.load().Where)
	}
	if v := petDo(t, k, petAsk{What: "go", Where: "room"}); v.Pet.Line != "Pip is there already." {
		t.Errorf("sent to its room from its room: %q", v.Pet.Line)
	}

	// it eats in the kitchen, and is back in the garden when it has eaten
	later(time.Minute)
	petDo(t, k, petAsk{What: "go", Where: "garden"})
	petSet(t, k, func(s *petState) { s.Food = 40 })
	if v := petDo(t, k, petAsk{What: "feed", Food: "soup", W: 984, H: 804}); v.Pet.Doing != "eat" || v.Pet.Where != "kitchen" || !strings.HasSuffix(petLabel(v.Pet), ", in the kitchen") {
		t.Fatalf("fed in the garden: doing %q in %q (%q)", v.Pet.Doing, v.Pet.Where, petLabel(v.Pet))
	}
	if v := petDo(t, k, petAsk{What: "go", Where: "kitchen"}); v.Pet.Line != "Pip sniffs at the cupboard." || k.Pet.load().Where != "kitchen" {
		// (it was sent to the garden and only eats here: sending it here makes it stay)
		t.Errorf("sent to the kitchen while it eats there: %q, kept %q", v.Pet.Line, k.Pet.load().Where)
	}
	petDo(t, k, petAsk{What: "go", Where: "garden"})
	petDo(t, k, petAsk{What: "feed", Food: "porridge"})
	later(petDoing + time.Second)
	if v := petSee(k); v.Pet.Where != "garden" || v.Pet.Doing != "" {
		t.Errorf("after its meal it is in %q, doing %q", v.Pet.Where, v.Pet.Doing)
	}
	// teeth and the potty are in the bathroom
	if v := petDo(t, k, petAsk{What: "teeth"}); v.Pet.Doing != "brush" || v.Pet.Where != "bath" {
		t.Errorf("teeth: doing %q in %q", v.Pet.Doing, v.Pet.Where)
	}
	later(petDoing + time.Second)
	petSet(t, k, func(s *petState) { s.Due = k.Pet.now().Add(time.Minute).UnixMilli() })
	if v := petDo(t, k, petAsk{What: "toilet"}); v.Pet.Doing != "toilet" || v.Pet.Where != "bath" {
		t.Errorf("the potty: doing %q in %q, %q", v.Pet.Doing, v.Pet.Where, v.Pet.Line)
	}
	later(petDoing + time.Second)
	// the tub stands in the bathroom; nothing is said of the place in the tub, and it can't be sent away from it
	v = petDo(t, k, petAsk{What: "bath", W: 984, H: 804})
	if v.Pet.Bath == 0 || v.Pet.Where != "bath" || strings.Contains(petLabel(v.Pet), ", in ") {
		t.Fatalf("a bath from the garden: bath %d in %q (%q)", v.Pet.Bath, v.Pet.Where, petLabel(v.Pet))
	}
	if v := petDo(t, k, petAsk{What: "go", Where: "library"}); v.Pet.Line != "Pip is in the tub." || v.Pet.Where != "bath" || k.Pet.load().Where != "garden" {
		t.Errorf("sent away from the tub: %q, in %q", v.Pet.Line, v.Pet.Where)
	}
	for _, what := range []string{"soap", "rinse", "dry", "rub", "rub", "rub", "rub", "rub", "rub"} {
		if k.Pet.load().Bath == 0 {
			break
		}
		if _, err := k.Pet.do(petAsk{What: what}); err != nil {
			t.Fatalf("%s: %v", what, err)
		}
	}
	later(petDoing + time.Second)
	if v := petSee(k); v.Pet.Bath != 0 || v.Pet.Where != "garden" {
		t.Fatalf("after its bath: bath %d, in %q", v.Pet.Bath, v.Pet.Where)
	}

	// an ill one comes in from the garden, and is not sent out; any other place is its to go to
	petSet(t, k, func(s *petState) {
		now := k.Pet.now()
		s.Sick, s.SickAt, s.Well, s.Found, s.Cure = "cold", now.UnixMilli(), now.Add(48*time.Hour).UnixMilli(), false, 0
	})
	if v := petSee(k); v.Pet.Where != "room" || k.Pet.load().Where != "garden" {
		t.Errorf("ill, and in %q (kept %q)", v.Pet.Where, k.Pet.load().Where)
	}
	if v := petDo(t, k, petAsk{What: "go", Where: "garden"}); v.Pet.Line != "Pip is not well, and stays in." || v.Pet.Where != "room" {
		t.Errorf("an ill one sent out: %q, in %q", v.Pet.Line, v.Pet.Where)
	}
	later(time.Minute)
	if v := petDo(t, k, petAsk{What: "go", Where: "library"}); v.Pet.Where != "library" || v.Pet.Line != "Pip looks along your shelves." {
		t.Errorf("an ill one sent to the library: %q, in %q", v.Pet.Line, v.Pet.Where)
	}
	petSet(t, k, func(s *petState) { s.Sick, s.SickAt, s.Well, s.Where = "", 0, 0, "garden" })
	if v := petSee(k); v.Pet.Where != "garden" {
		t.Errorf("well again, and in %q", v.Pet.Where)
	}

	// it sleeps in its own room: put to bed out of the garden, it has come in, and wakes there
	_, _ = k.Pet.clock(0, "22:30", false)
	petSet(t, k, func(s *petState) { s.Rest, s.Where, s.Bed = 30, "garden", 0 })
	v = petDo(t, k, petAsk{What: "sleep", W: 984, H: 804})
	if !v.Pet.Asleep || v.Pet.Where != "room" || k.Pet.load().Where != "" {
		t.Fatalf("put to bed in the garden: asleep %v, in %q, kept %q (%q)", v.Pet.Asleep, v.Pet.Where, k.Pet.load().Where, v.Pet.Line)
	}
	if v := petDo(t, k, petAsk{What: "go", Where: "garden"}); v.Pet.Line != "Pip is asleep." || k.Pet.load().Where != "" {
		t.Errorf("a sleeper sent out: %q", v.Pet.Line)
	}
	// dozing off by itself in the library, it is in its bed too
	k2 := newTestKernel(t)
	k2.Pet.did = func(time.Time) map[string]map[string]int { return nil }
	hatched(t, k2, "owl", "Pip")
	petDo(t, k2, petAsk{What: "go", Where: "library"})
	_, _ = k2.Pet.clock(int64(30*time.Hour/time.Millisecond), "", false)
	_, _ = k2.Pet.clock(0, "03:00", false)
	if v := petSee(k2); !v.Pet.Asleep || v.Pet.Where != "room" || k2.Pet.load().Where != "" {
		t.Errorf("at three in the night: asleep %v, in %q, kept %q", v.Pet.Asleep, v.Pet.Where, k2.Pet.load().Where)
	}
}

// A game that runs is none for the library, and more fun out in the garden.
func TestPetPlaysWhereItIs(t *testing.T) {
	k := newTestKernel(t)
	k.Pet.did = func(time.Time) map[string]map[string]int { return nil }
	hatched(t, k, "rabbit", "Bo")
	fav := petFavGame(k.Pet.load())
	play := func(where, game string) (petView, float64) {
		t.Helper()
		_, _ = k.Pet.clock(int64(time.Hour/time.Millisecond), "", false)
		_, _ = k.Pet.clock(0, "12:00", false)
		petSet(t, k, func(s *petState) {
			s.Rest, s.Fun, s.Food, s.Where, s.Bed, s.Sick = 90, 20, 90, where, 0, ""
			s.Toys = map[string]int{"ball": 1, "peekaboo": 1, "kite": 1} // none is news
			s.Own = []string{"kite"}
		})
		v := petDo(t, k, petAsk{What: "play", Game: game})
		return v, k.Pet.load().Fun - 20
	}
	gain := func(id string, out bool) float64 {
		g, _ := petGameOf(id)
		fun := g.Fun
		if id == fav {
			fun += petFavFun
		}
		if out {
			fun += petOutFun
		}
		return fun
	}
	for _, game := range []string{"ball", "kite"} {
		if v, got := play("library", game); v.Pet.Line != "Shh. Not in the library, says Bo." || got > 0.5 || v.Pet.Doing == "play" || v.Pet.Where != "library" {
			t.Errorf("%s in the library: %q, %.1f more fun, doing %q", game, v.Pet.Line, got, v.Pet.Doing)
		}
		if v, got := play("garden", game); v.Pet.Doing != "play" || got < gain(game, true)-0.5 || got > gain(game, true)+0.5 || v.Pet.Where != "garden" {
			t.Errorf("%s in the garden: doing %q, %.1f more fun (want %.0f)", game, v.Pet.Doing, got, gain(game, true))
		}
		for _, where := range []string{"", "kitchen", "bath"} {
			if v, got := play(where, game); v.Pet.Doing != "play" || got < gain(game, false)-0.5 || got > gain(game, false)+0.5 {
				t.Errorf("%s in %q: doing %q, %.1f more fun (want %.0f)", game, where, v.Pet.Doing, got, gain(game, false))
			}
		}
	}
	// a quiet game is one for everywhere, and no more fun outside
	for _, where := range []string{"library", "garden", ""} {
		if v, got := play(where, "peekaboo"); v.Pet.Doing != "play" || got < gain("peekaboo", false)-0.5 || got > gain("peekaboo", false)+0.5 {
			t.Errorf("peekaboo in %q: doing %q, %.1f more fun (want %.0f)", where, v.Pet.Doing, got, gain("peekaboo", false))
		}
	}
}

// What it says in a quiet moment is of the place: of the weather and the
// season in the garden, of the owner's own books in the library, by a title.
func TestPetSaysWhereItIs(t *testing.T) {
	k := newTestKernel(t)
	p := k.Pet
	said := map[string]bool{}
	every := func(sc petScene, lists ...[]string) {
		t.Helper()
		for n := 0; n < 24; n++ {
			line := p.lineIn(n, sc, "Pip")
			if line == "" || strings.Contains(line, "%") || strings.Contains(line, "  ") {
				t.Fatalf("%s, the %dth time: %q", placeName(sc), n, line)
			}
			if !petLineIn(t, line, lists...) {
				t.Fatalf("%s, the %dth time: %q is none of its lines", placeName(sc), n, line)
			}
			said[line] = true
		}
	}
	if p.lineIn(0, petScene{}, "Pip") != "" || p.lineIn(0, petScene{Place: "attic"}, "Pip") != "" {
		t.Error("a line of the place in its own room, or in none")
	}
	every(petScene{Place: "kitchen"}, petInKitchen)
	every(petScene{Place: "bath"}, petInBath)
	every(petScene{Place: "library"}, petNoBooks)
	season := func(s string) []string { return []string{petOutBySeason[s]} }
	prints := []string{"%s leaves small prints in the snow."}
	for _, s := range petSeasons {
		for _, sky := range petSkies {
			every(petScene{Place: "garden", Season: s, Sky: sky}, petOutside[sky], season(s))
			every(petScene{Place: "garden", Season: s, Sky: sky, Snowy: true}, petOutside[sky], season(s), prints)
			night := petOutAtNight[sky]
			if night == nil {
				night = petOutside[sky]
			}
			every(petScene{Place: "garden", Season: s, Sky: sky, Night: true}, night)
		}
	}
	// nothing of the sun at night, and nothing of the season's warmth under rain
	for n := 0; n < 24; n++ {
		if line := p.lineIn(n, petScene{Place: "garden", Season: "summer", Sky: "clear", Night: true}, "Pip"); strings.Contains(line, "sun") || strings.Contains(line, "beetle") {
			t.Errorf("at night: %q", line)
		}
		if line := p.lineIn(n, petScene{Place: "garden", Season: "summer", Sky: "rain"}, "Pip"); strings.Contains(line, "warm") {
			t.Errorf("in the rain: %q", line)
		}
		if line := p.lineIn(n, petScene{Place: "garden", Season: "winter", Sky: "snow", Snowy: true}, "Pip"); !strings.Contains(strings.ToLower(line), "snow") && !strings.Contains(line, "flake") {
			t.Errorf("in the snow: %q", line)
		}
	}
	for _, l := range [][]string{petInKitchen, petInBath, petNoBooks, petOutside[""], petOutside["clear"], petOutside["cloud"], petOutside["fog"], petOutside["rain"], petOutside["snow"], petOutside["storm"],
		petOutAtNight[""], petOutAtNight["clear"], season("spring"), season("summer"), season("autumn"), season("winter")} {
		for _, x := range l {
			if !said[strings.Replace(x, "%s", "Pip", 1)] {
				t.Errorf("never said: %q", x)
			}
		}
	}
	// the library, with books: its own lines, and one of the owner's books by its name
	books := []petBook{{Title: "Emma"}, {Title: "The life and opinions of Tristram Shandy, gentleman, in nine volumes"}, {Title: "Dune"}}
	titles := map[string]bool{}
	for n := 0; n < 36; n++ {
		line := p.lineIn(n, petScene{Place: "library", Books: books}, "Pip")
		if petLineIn(t, line, petInLibrary) {
			continue
		}
		if !strings.HasPrefix(line, "Pip has found \u201c") || !strings.HasSuffix(line, "\u201d on your shelf.") || len([]rune(line)) > 80 {
			t.Fatalf("in the library, the %dth time: %q", n, line)
		}
		titles[line] = true
	}
	for _, want := range []string{"Pip has found \u201cEmma\u201d on your shelf.", "Pip has found \u201cDune\u201d on your shelf.", "Pip has found \u201cThe life and opinions of Tristram\u2026\u201d on your shelf."} {
		if !titles[want] {
			t.Errorf("never said: %q (said: %v)", want, titles)
		}
	}

	// and it is what the pet says: a calm one in the garden under a pinned sky, by day and when it is up at night
	k.Pet.did = func(time.Time) map[string]map[string]int { return nil }
	hatched(t, k, "fox", "Pip")
	petDo(t, k, petAsk{What: "go", Where: "garden"})
	_ = p.pin("rain", false, false)
	_, _ = p.clock(int64(time.Minute/time.Millisecond), "", false)
	petSee(k) // (the look that finds its leaves says so, once)
	if v := petSee(k); !petLineIn(t, v.Pet.Line, petOutside["rain"]) {
		t.Errorf("in the rain it says %q", v.Pet.Line)
	}
	// Up at its bedtime, it yawns and still looks about where it is; and the dark window it blinks at
	// is its own room's: nothing is said of a window where none is. (The first night in the garden had
	// "Pip blinks at the dark window." under a picture of a fence and the moon; 27 Dec 2026.)
	_ = p.pin("clear", false, false)
	_, _ = p.clock(0, "22:00", false)
	for _, where := range []string{"", "kitchen", "bath", "garden", "library"} {
		lines := map[string]bool{}
		for n := 0; n < 12; n++ {
			petSet(t, k, func(s *petState) {
				// (touched a moment ago: it doesn't doze off while somebody is with it)
				s.Rest, s.Bed, s.Tucked, s.Where, s.Said, s.Say, s.SayUntil, s.Mess, s.Touched = 95, 0, false, where, n, "", 0, nil, k.Pet.now().UnixMilli()
			})
			v := petSee(k)
			if v.Pet.Asleep || v.Pet.Mood != "sleepy" || (where == "") != (v.Pet.Where == "room") {
				t.Fatalf("at ten at night, sent to %q: %s in %q, asleep %v", where, v.Pet.Mood, v.Pet.Where, v.Pet.Asleep)
			}
			lines[v.Pet.Line] = true
			switch where {
			case "":
				if !petLineIn(t, v.Pet.Line, petLate) {
					t.Errorf("in its room at night: %q", v.Pet.Line)
				}
			case "kitchen":
				if !petLineIn(t, v.Pet.Line, petLateAway, petInKitchen) {
					t.Errorf("in the kitchen at night: %q", v.Pet.Line)
				}
			case "bath":
				if !petLineIn(t, v.Pet.Line, petLateAway, petInBath) {
					t.Errorf("in the bathroom at night: %q", v.Pet.Line)
				}
			case "garden":
				if !petLineIn(t, v.Pet.Line, petLateAway, petOutAtNight["clear"]) {
					t.Errorf("in the garden at night: %q", v.Pet.Line)
				}
			case "library":
				if !petLineIn(t, v.Pet.Line, petLateAway, petNoBooks) {
					t.Errorf("in the library at night: %q", v.Pet.Line)
				}
			}
		}
		window := lines["Pip blinks at the dark window."]
		if window != (where == "") {
			t.Errorf("sent to %q: the dark window is spoken of: %v", where, window)
		}
		if !lines["Pip yawns. Bedtime?"] || !lines["It is night, and Pip is still up with you."] || (where != "" && len(lines) < 4) {
			t.Errorf("sent to %q, at night it only says: %v", where, lines)
		}
	}
	for _, x := range petLateAway {
		if strings.Contains(x, "window") || !petLineIn(t, strings.Replace(x, "%s", "Pip", 1), petLate) {
			t.Errorf("%q: of a window, or none of the night's lines", x)
		}
	}
}

// The list of its places: the five of them, where it is, the garden with the
// weather (or the season, when nobody knows it), the library with its books.
func TestPetPlacesList(t *testing.T) {
	k := newTestKernel(t)
	k.Pet.did = func(time.Time) map[string]map[string]int { return nil }
	hatched(t, k, "cat", "Mo")
	list := func() []petPlaceView {
		t.Helper()
		out, err := k.Pet.places()
		if err != nil {
			t.Fatal(err)
		}
		l := out["places"].([]petPlaceView)
		here := 0
		for _, pl := range l {
			if pl.Here {
				here++
				if out["here"] != pl.ID {
					t.Fatalf("it is in %v, and %q is marked", out["here"], pl.ID)
				}
			}
			if pl.Name == "" || pl.Sub == "" {
				t.Fatalf("a place with no name or no word about it: %+v", pl)
			}
		}
		if len(l) != 5 || here != 1 || l[0].ID != "room" || l[1].ID != "kitchen" || l[2].ID != "bath" || l[3].ID != "garden" || l[4].ID != "library" {
			t.Fatalf("the list: %+v", l)
		}
		return l
	}
	noonOn := func(y int, m time.Month, d int) { // (a night in between, and it wakes in its own room)
		t.Helper()
		now := k.Pet.now()
		_, _ = k.Pet.clock(int64(time.Date(y, m, d, 12, 0, 0, 0, now.Location()).Sub(now)/time.Millisecond), "", false)
	}
	noonOn(2027, 1, 15)
	l := list()
	if !l[0].Here || l[3].Sub != "Winter" || l[4].Sub != "No books yet" || l[0].Name != "Its room" || l[2].Name != "The bathroom" {
		t.Fatalf("in January, with no books: %+v", l)
	}
	_ = k.Pet.pin("fog", false, false)
	petBookFile(t, k, "Emma.txt", 100, time.Hour)
	petDo(t, k, petAsk{What: "go", Where: "garden"})
	if l := list(); !l[3].Here || l[0].Here || l[3].Sub != "Fog, 12\u00B0" || l[4].Sub != "One book of yours" {
		t.Fatalf("in the garden, in fog, with a book: %+v", l)
	}
	_ = k.Pet.pin("none", false, false)
	noonOn(2027, 7, 15)
	if l := list(); l[3].Sub != "Summer" || !l[0].Here {
		t.Fatalf("in July, with no weather: %+v", l)
	}
	_ = k.Settings.Merge(map[string]any{"location": map[string]any{"name": "Cape Town", "lat": -33.9, "lon": 18.4}})
	if l := list(); l[3].Sub != "Winter" {
		t.Fatalf("in July in the south: %+v", l)
	}
	// where it is for a moment is where it is marked
	petSet(t, k, func(s *petState) { s.Food = 40 })
	petDo(t, k, petAsk{What: "feed", Food: "soup"})
	if l := list(); !l[1].Here {
		t.Fatalf("eating: %+v", l)
	}
}

// A state with a place that is none is still the pet, in its own room.
func TestPetPlaceOfAnOddState(t *testing.T) {
	for where, want := range map[string]string{"": "room", "room": "room", "attic": "room", "GARDEN": "room", " garden": "room", "garden": "garden", "library": "library", "kitchen": "kitchen", "bath": "bath"} {
		s := &petState{Hatched: 1, Where: where}
		if got := s.place(""); got != want {
			t.Errorf("kept %q: in %q, want %q", where, got, want)
		}
	}
	for _, c := range []struct {
		s     petState
		doing string
		want  string
	}{
		{petState{Where: "garden"}, "", "room"}, // an egg
		{petState{Hatched: 1, Where: "garden", Bed: 5}, "", "room"},
		{petState{Hatched: 1, Where: "garden", Bath: 2}, "", "bath"},
		{petState{Hatched: 1, Where: "library"}, "brush", "bath"},
		{petState{Hatched: 1, Where: "library"}, "toilet", "bath"},
		{petState{Hatched: 1, Where: "library"}, "eat", "kitchen"},
		{petState{Hatched: 1, Where: "library"}, "play", "library"},
		{petState{Hatched: 1, Where: "garden", Sick: "cold"}, "", "room"},
		{petState{Hatched: 1, Where: "library", Sick: "cold"}, "", "library"},
		{petState{Hatched: 1, Where: "garden", Sick: "cold"}, "eat", "kitchen"},
		{petState{Hatched: 1, Where: "garden", Bed: 5, Bath: 1}, "eat", "room"},
	} {
		if got := c.s.place(c.doing); got != c.want {
			t.Errorf("%+v doing %q: in %q, want %q", c.s.Where, c.doing, got, c.want)
		}
	}
	k := newTestKernel(t)
	k.Pet.did = func(time.Time) map[string]map[string]int { return nil }
	hatched(t, k, "hamster", "Nut")
	for _, where := range []string{"attic", "room", "GARDEN", strings.Repeat("x", 5000)} {
		raw, _ := json.Marshal(k.Pet.load())
		var m map[string]any
		_ = json.Unmarshal(raw, &m)
		m["where"] = where
		b, _ := json.Marshal(m)
		if err := k.KV.Put("pet", "state", json.RawMessage(b)); err != nil {
			t.Fatal(err)
		}
		v := petSee(k)
		if v.Pet == nil || v.Pet.Where != "room" || v.Pet.WhereName != "Its room" || strings.Contains(petLabel(v.Pet), ", in ") {
			t.Fatalf("kept %q: %+v", where[:4], v.Pet)
		}
		if v := petDo(t, k, petAsk{What: "stroke"}); v.Pet.Where != "room" || k.Pet.load().Where != "" {
			t.Errorf("kept %.8q, and after a stroke it is kept as %.8q", where, k.Pet.load().Where)
		}
	}
	// a place of the wrong kind
	raw, _ := json.Marshal(k.Pet.load())
	var m map[string]any
	_ = json.Unmarshal(raw, &m)
	m["where"] = 7
	b, _ := json.Marshal(m)
	_ = k.KV.Put("pet", "state", json.RawMessage(b))
	if v := petSee(k); v.Pet == nil || v.Pet.Name != "Nut" || v.Pet.Where != "room" {
		t.Errorf("a place that is a number: %+v", v.Pet)
	}
}

func TestPetPlacesRoutes(t *testing.T) {
	k := newTestKernel(t)
	k.Pet.did = func(time.Time) map[string]map[string]int { return nil }
	mux := newRouteMux()
	k.Pet.routes(mux)
	srv := httptest.NewServer(mux)
	defer srv.Close()
	type answer struct {
		Places []petPlaceView
		Here   string
		Error  string
	}
	get := func() (int, answer) {
		t.Helper()
		res, err := http.Get(srv.URL + "/api/pet/places")
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		var a answer
		_ = json.NewDecoder(res.Body).Decode(&a)
		return res.StatusCode, a
	}
	post := func(path, body string, into any) int {
		t.Helper()
		res, err := http.Post(srv.URL+path, "application/json", strings.NewReader(body))
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		if into != nil {
			_ = json.NewDecoder(res.Body).Decode(into)
		}
		return res.StatusCode
	}
	if code, a := get(); code != 409 || a.Error == "" {
		t.Fatalf("the places of nobody: %d %+v", code, a)
	}
	hatched(t, k, "bird", "Tui")
	if code, a := get(); code != 200 || len(a.Places) != 5 || a.Here != "room" || !a.Places[0].Here {
		t.Fatalf("its places: %d %+v", code, a)
	}
	var v petView
	if code := post("/api/pet/do", `{"what":"go","where":"garden","w":984,"h":804}`, &v); code != 200 || v.Pet == nil || v.Pet.Where != "garden" || v.Pet.WhereName != "The garden" || !strings.Contains(v.Picture, "<svg") {
		t.Fatalf("sent to the garden: %d %+v", code, v.Pet)
	}
	if code := post("/api/pet/do", `{"what":"go","where":"moon"}`, nil); code != 400 {
		t.Fatalf("sent to the moon: %d", code)
	}
	if code := post("/api/pet/clock", `{"sky":"hail"}`, nil); code != 400 {
		t.Fatalf("a sky of hail: %d", code)
	}
	if code := post("/api/pet/clock", `{"snowy":true}`, nil); code != 400 {
		t.Fatalf("snow under no sky: %d", code)
	}
	if code := post("/api/pet/clock", `{"sky":"storm"}`, nil); code != 200 {
		t.Fatalf("a storm: %d", code)
	}
	if code, a := get(); code != 200 || a.Here != "garden" || a.Places[3].Sub != "Storm, 12\u00B0" {
		t.Fatalf("in a storm: %d %+v", code, a)
	}
	before := k.Pet.view(984, 804).Picture
	if code := post("/api/pet/clock", `{"sky":"snow"}`, nil); code != 200 || k.Pet.view(984, 804).Picture == before {
		t.Fatalf("snow after the storm: %d, and the garden looks the same", code)
	}
	if code := post("/api/pet/clock", `{"reset":true}`, nil); code != 200 || k.Pet.pinned != nil {
		t.Fatalf("a reset: %d, sky %+v", code, k.Pet.pinned)
	}
	if code, a := get(); code != 200 || strings.Contains(a.Places[3].Sub, "\u00B0") {
		t.Fatalf("after the reset: %d %+v", code, a)
	}
	// a real Kindle's pet has no clock and no sky to be set
	k.Sim = false
	if code := post("/api/pet/clock", `{"sky":"rain"}`, nil); code != 404 || k.Pet.pinned != nil {
		t.Fatalf("a sky set on a real Kindle: %d", code)
	}
	k.Sim = true
}
