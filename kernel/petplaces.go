package main

// The Companion's home (item 75, its third part): the places it can be. Its
// own room is where it sleeps and where its things are; it eats in the
// kitchen and is washed in the bathroom, and goes there by itself for as long
// as that takes; its owner can send it into the garden, which has the real
// weather and the season of the owner's place, and into the library, whose
// shelves hold the owner's own books, one spine each.
//
// A place is a look, drawn like its room (petprops.go): in the panel's own
// pixels, and with the same places for what stands at the sides, so that the
// pet, what belongs to its mood, and what is done with it lie where they
// always do. Nothing runs for the weather: the garden shows the last forecast
// the Kindle has, and only the season when there is none.

import (
	"hash/fnv"
	"math"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

type petWhere struct {
	ID, Name, Sub string
	Go            string // what is said when it gets there
}

var petWheres = []petWhere{
	{"room", "Its room", "Where it sleeps, with its things", "Back in its room."},
	{"kitchen", "The kitchen", "Where it eats", "%s sniffs at the cupboard."},
	{"bath", "The bathroom", "Tub, towel and toothbrush", "%s looks into the mirror."},
	{"garden", "The garden", "Out of doors", "Out into the garden!"},
	{"library", "The library", "Your books", "%s looks along your shelves."},
}

func petWhereOf(id string) (petWhere, bool) {
	for _, pl := range petWheres {
		if pl.ID == id {
			return pl, true
		}
	}
	return petWhere{}, false
}

// place is where it is at this moment: where it sleeps, eats and is washed,
// whatever it was sent to; and else where its owner sent it. An ill one stays
// in, out of the garden.
func (s *petState) place(doing string) string {
	switch {
	case s.Hatched == 0, s.Bed != 0:
		return "room"
	case s.Bath != 0, doing == "brush", doing == "toilet":
		return "bath"
	case doing == "eat":
		return "kitchen"
	case s.Sick != "" && s.Where == "garden":
		return "room"
	}
	if _, ok := petWhereOf(s.Where); ok {
		return s.Where
	}
	return "room"
}

// petSky is the weather over the garden.
type petSky struct {
	Kind  string // clear | cloud | fog | rain | snow | storm; "" when nobody knows
	Snowy bool   // snow lies
	Text  string // "Rain, 12°": for the list of its places
}

// sky reads the weather from the last forecast the Kindle has, without
// asking anybody (the Weather app and the lock screen fetch it; the pet never
// does). The tests pin it (/api/pet/clock, in a sandbox and the simulator).
func (p *petKeeper) sky(t time.Time) petSky {
	if p.struck("sky") { // (struck out of what it knows: its garden has the season's sky)
		return petSky{}
	}
	if p.pinned != nil {
		return *p.pinned
	}
	if p.k.Weather == nil || p.k.Settings == nil || p.k.Sim {
		return petSky{}
	}
	f := p.k.Weather.Cached()
	if f == nil {
		return petSky{}
	}
	sky := petSky{Kind: petSkyOf(f.Icon)}
	cold := f.Temp <= 0
	if f.Units == "imperial" {
		cold = f.Temp <= 32
	}
	sky.Snowy = sky.Kind == "snow" || cold && p.season(t) == "winter"
	sky.Text = f.Text + ", " + strconv.Itoa(int(math.Round(f.Temp))) + "\u00B0"
	return sky
}

// pin holds the weather for a test, or lets go of it.
func (p *petKeeper) pin(sky string, snowy, reset bool) error {
	p.mu.Lock()
	defer p.mu.Unlock()
	if reset {
		p.pinned = nil
	}
	switch sky {
	case "":
		if snowy {
			return petErr(400, "Snow lies under a sky: say which.")
		}
	case "none":
		p.pinned = &petSky{}
	case "clear", "cloud", "fog", "rain", "snow", "storm":
		p.pinned = &petSky{Kind: sky, Snowy: snowy || sky == "snow", Text: strings.ToUpper(sky[:1]) + sky[1:] + ", 12\u00B0"}
	default:
		return petErr(400, "No such sky: "+sky)
	}
	return nil
}

func petSkyOf(icon string) string {
	switch icon {
	case "sun", "cloud-sun":
		return "clear"
	case "fog":
		return "fog"
	case "drizzle", "rain":
		return "rain"
	case "snow":
		return "snow"
	case "storm":
		return "storm"
	}
	return "cloud"
}

// petBook is one of the owner's books as its library shows it: a spine, as
// thick as the book is large, in a tone of its own.
type petBook struct {
	Title string
	Size  int64
}

const petShelfMost = 120 // more spines than the shelves hold are not asked for

// books are the owner's books, the newest first: what the Library shows.
func (k *Kernel) petBooks() []petBook {
	l, _ := k.libraryBooks()
	if len(l) > petShelfMost {
		l = l[:petShelfMost]
	}
	out := make([]petBook, 0, len(l)) // (never nil: no book is an answer too)
	for _, e := range l {
		title := e.Title
		if title == "" {
			title = strings.TrimSuffix(e.Name, filepath.Ext(e.Name))
		}
		out = append(out, petBook{Title: title, Size: e.Size})
	}
	return out
}

// shelf is the owner's books as the library shows them: read when it goes
// there and when the list of its places is asked for, and else at most every
// twenty seconds, so that a look at it reads no folder a second time.
func (p *petKeeper) shelf(fresh bool) []petBook {
	now := wall()
	if fresh || p.books == nil || now.Before(p.booksAt) || now.Sub(p.booksAt) > petShelfKept {
		p.books, p.booksAt = p.k.petBooks(), now
	}
	return p.books
}

const petShelfKept = 20 * time.Second

func petBooksSay(n int) string {
	switch n {
	case 0:
		return "No books yet"
	case 1:
		return "One book of yours"
	}
	return strconv.Itoa(n) + " books of yours"
}

// What it says in a place when nothing else is to be said.
var (
	petInKitchen = []string{"%s looks into the cupboard.", "%s sits by the table, and waits.", "It smells of something good here."}
	petInBath    = []string{"%s looks at itself in the mirror.", "%s taps the tub. It rings.", "%s sniffs the soap."}
	petInLibrary = []string{"%s looks along your shelves.", "%s reads a page, and then another.", "%s turns a page, very carefully."}
	petNoBooks   = []string{"The shelves are empty: no book is on this Kindle yet.", "%s dusts an empty shelf."}
	petOutside   = map[string][]string{
		"":      {"%s is out in the garden.", "%s smells the grass.", "%s watches a beetle."},
		"clear": {"%s sits in the sun.", "%s watches a beetle.", "%s smells the grass."},
		"cloud": {"%s watches the clouds go by.", "%s smells the grass.", "A grey day. %s doesn’t mind."},
		"fog":   {"%s can hardly see the fence.", "Fog. %s stays close."},
		"rain":  {"It rains. %s catches a drop on its nose.", "%s listens to the rain."},
		"snow":  {"Snow! %s looks at every flake.", "%s leaves small prints in the snow."},
		"storm": {"Thunder! %s would rather go in.", "%s counts between the flash and the thunder."},
	}
	petOutAtNight = map[string][]string{
		"":      {"%s is out under the night sky.", "%s listens to the night."},
		"clear": {"%s counts the stars.", "The moon is out, and so is %s."},
	}
	petOutBySeason = map[string]string{
		"spring": "%s smells the blossom.",
		"summer": "%s lies in the warm grass.",
		"autumn": "%s rustles through the leaves.",
		"winter": "%s breathes little clouds.",
	}
)

// lineIn is its line in a quiet moment where it is, the nth of them; "" in
// its own room, which has its own.
func (p *petKeeper) lineIn(n int, sc petScene, name string) string {
	say := func(l []string) string { return petSay(l, n, name) }
	switch sc.Place {
	case "kitchen":
		return say(petInKitchen)
	case "bath":
		return say(petInBath)
	case "library":
		if len(sc.Books) == 0 {
			return say(petNoBooks)
		}
		if n%3 == 2 { // one of the owner's own, by its name
			b := sc.Books[(n/3)%len(sc.Books)]
			return name + " has found \u201c" + petShort(b.Title, 40) + "\u201d on your shelf."
		}
		return say(petInLibrary)
	case "garden":
		if sc.Night {
			if l, ok := petOutAtNight[sc.Sky]; ok {
				return say(l)
			}
		}
		l := petOutside[sc.Sky]
		if (sc.Sky == "" || sc.Sky == "clear" || sc.Sky == "cloud") && !sc.Night && n%4 == 3 {
			return strings.Replace(petOutBySeason[sc.Season], "%s", name, 1)
		}
		if sc.Snowy && sc.Sky != "snow" && n%2 == 0 {
			return name + " leaves small prints in the snow."
		}
		return say(l)
	}
	return ""
}

// petShort is a title no longer than n letters, cut at a word.
func petShort(s string, n int) string {
	r := []rune(strings.TrimSpace(s))
	if len(r) <= n {
		return string(r)
	}
	cut := n - 1
	for i := cut; i > n/2; i-- {
		if r[i] == ' ' {
			cut = i
			break
		}
	}
	return strings.TrimRight(string(r[:cut]), " ,;:-") + "\u2026"
}

// petPlaceView is a place in the list of them.
type petPlaceView struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	Sub  string `json:"sub"`
	Here bool   `json:"here,omitempty"`
}

// places is the list of where it can go, each with a word about it: the
// garden with the weather, the library with the number of the owner's books.
func (p *petKeeper) places() (map[string]any, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	s, t := p.load(), p.now()
	if s == nil {
		return nil, petErr(409, "There is no companion yet.")
	}
	p.live(s, t)
	f, sc, _ := p.face(s, t)
	if f.Age == "egg" {
		return nil, petErr(409, s.Name+" is still in its egg.")
	}
	out := []petPlaceView{}
	for _, pl := range petWheres {
		v := petPlaceView{ID: pl.ID, Name: pl.Name, Sub: pl.Sub, Here: pl.ID == f.Where}
		switch pl.ID {
		case "garden":
			season := p.season(t)
			v.Sub = strings.ToUpper(season[:1]) + season[1:]
			if sky := p.sky(t); sky.Text != "" {
				v.Sub = sky.Text
			}
		case "library":
			v.Sub = petBooksSay(len(p.shelf(true)))
		}
		out = append(out, v)
	}
	_ = sc
	return map[string]any{"places": out, "here": f.Where}, nil
}

// ------------------------------------------------------------------ drawing

// even is v on the panel's even pixels: where a tone's dots begin.
func even(v float64) float64 { return 2 * math.Round(v/2) }

// kitchen: a wall cupboard with cups where its room has the window, a board
// with a pot and jars where the shelf is, and the fridge where the lamp stands.
func (p *petInk) kitchen(w, h int, pl petPlan, th petThings) {
	u, ff := pl.u, float64(pl.floor)
	fw, fh := float64(w), float64(h)
	g25, g50 := p.tone("g25"), p.tone("g50")
	p.rect(0, ff, fw, fh-ff, 0, p.tone("g12"), "", 0)
	p.rect(0, ff-2, fw, 4, 0, petK, "", 0)
	if p.bare {
		return
	}
	p.at(float64(pl.winX), float64(pl.winY), u, func() {
		p.rect(0, 0, 120, 146, 8, petP, petK, 6)
		p.path("M 60 3 L 60 143", "", petK, 5)
		p.circ(47, 80, 5, petK, "", 0)
		p.circ(73, 80, 5, petK, "", 0)
		for i, x := range []float64{22, 60, 98} { // three cups on their hooks
			fill := petP
			if i == 1 {
				fill = g25
			}
			p.path(pts("M", x, 146, "L", x, 158), "", petK, 4)
			p.path(pts("M", x-15, 158, "L", x+15, 158, "L", x+11, 188, "L", x-11, 188, "Z"), fill, petK, 5)
		}
	})
	p.at(float64(pl.shelfX), float64(pl.shelfY), u, func() {
		p.rect(0, 98, 136, 8, 0, petK, "", 0)
		p.path("M 16 60 Q 38 40 60 60", petP, petK, 5) // the pot's lid, and the pot
		p.circ(38, 44, 5, petK, "", 0)
		p.rect(10, 60, 56, 38, 6, g50, petK, 5)
		p.path("M 2 70 L 10 70 M 66 70 L 74 70", "", petK, 6)
		p.rect(82, 52, 22, 46, 4, petP, petK, 5) // two jars
		p.rect(80, 46, 26, 8, 2, petK, "", 0)
		p.rect(110, 64, 20, 34, 4, g25, petK, 5)
		p.rect(108, 58, 24, 8, 2, petK, "", 0)
	})
	p.at(float64(th.lampX), ff, u, func() {
		p.rect(-52, -300, 104, 338, 10, petP, petK, 6)
		p.path("M -52 -190 L 52 -190", "", petK, 5)
		p.path("M -34 -264 L -34 -216 M -34 -164 L -34 -92", "", petK, 7)
		p.path("M -40 38 L -40 48 M 40 38 L 40 48", "", petK, 7)
	})
}

// bathroom: tiles on the wall, a mirror over a basin where the window is, a
// rail with towels where the shelf is, and the shower where the lamp stands.
func (p *petInk) bathroom(w, h int, pl petPlan, th petThings) {
	u, ff := pl.u, float64(pl.floor)
	fw, fh := float64(w), float64(h)
	g25, g50 := p.tone("g25"), p.tone("g50")
	// the tiles: a rail, and their joints under it, as lines of dots
	top := even(ff - 286*u)
	step := even(88 * u)
	if step < 8 {
		step = 8
	}
	for x := even(fw/2) - step/2; x > 0; x -= step {
		p.rect(even(x), top, 2, ff-top, 0, g50, "", 0)
		p.rect(even(fw-x), top, 2, ff-top, 0, g50, "", 0)
	}
	for y := top + step; y < ff-step/3; y += step {
		p.rect(0, even(y), fw, 2, 0, g50, "", 0)
	}
	p.rect(0, top-4, fw, 4, 0, petK, "", 0)
	p.rect(0, ff, fw, fh-ff, 0, p.tone("g12"), "", 0)
	p.rect(0, ff-2, fw, 4, 0, petK, "", 0)
	if p.bare {
		return
	}
	p.at(float64(pl.winX), float64(pl.winY), u, func() {
		p.circ(60, 58, 54, petP, petK, 6)
		p.path("M 34 44 L 56 22 M 46 66 L 82 30", "", petK, 4) // the light in the glass
		p.path("M 14 150 L 106 150 Q 100 188 60 188 Q 20 188 14 150 Z", petP, petK, 6)
		p.path("M 60 150 L 60 132 Q 60 124 70 124 L 78 124", "", petK, 6)
	})
	p.at(float64(pl.shelfX), float64(pl.shelfY), u, func() {
		p.rect(0, 12, 136, 8, 4, petK, "", 0)
		p.path("M 8 12 L 8 0 M 128 12 L 128 0", "", petK, 6)
		p.rect(14, 16, 46, 84, 4, petP, petK, 5)
		p.path("M 14 78 L 60 78 M 14 88 L 60 88", "", petK, 4)
		p.rect(74, 16, 46, 66, 4, g25, petK, 5)
	})
	p.at(float64(th.lampX), ff, u, func() {
		p.rect(26, -300, 8, 340, 0, petK, "", 0)
		p.path("M 30 -300 Q 30 -326 4 -326 L -14 -326", "", petK, 8)
		p.path("M -44 -300 L 16 -300 L 6 -326 L -34 -326 Z", g50, petK, 5)
		p.path("M -34 -284 L -38 -262 M -14 -284 L -14 -258 M 6 -284 L 10 -262", "", petK, 4)
		p.ell(30, 40, 26, 8, petP, petK, 5)
	})
}

// garden: the sky of the owner's place, a fence, a tree as the season has it,
// and what the season puts beside the path. At night it is dark out there.
func (p *petInk) garden(w, h int, pl petPlan, th petThings, sc petScene) {
	u, ff := pl.u, float64(pl.floor)
	fw, fh := float64(w), float64(h)
	g25, g75 := p.tone("g25"), p.tone("g75")
	night := sc.Night
	paper, ink := petP, petK
	if night {
		p.rect(0, 0, fw, ff, 0, g75, "", 0)
	}
	ground := g25
	switch {
	case sc.Snowy && night:
		ground = g25
	case sc.Snowy:
		ground = petP
	case night:
		ground = g75
	}
	p.rect(0, ff, fw, fh-ff, 0, ground, "", 0)
	// the sky's own: sun or moon, clouds, and what falls from them
	cloud := func(x, y, k float64, fill string) {
		p.at(x, y, k*u, func() {
			p.path("M 6 70 Q -10 40 22 36 Q 30 6 62 16 Q 88 -4 106 26 Q 138 28 130 58 Q 132 70 118 70 Z", fill, ink, 5)
		})
	}
	falls := func(x, y float64, what string) {
		p.at(x, y, u, func() {
			for i, d := range [][2]float64{{14, 0}, {52, 14}, {92, 4}, {30, 50}, {74, 62}, {110, 48}, {10, 98}, {56, 108}, {98, 100}} {
				switch what {
				case "rain":
					stroke := ink
					if night {
						stroke = petP
					}
					p.path(pts("M", d[0]+8, d[1], "L", d[0], d[1]+24), "", stroke, 4)
				case "snow":
					fill := paper
					if !night {
						fill = petP
					}
					p.circ(d[0], d[1]+8, 5+float64(i%2), fill, ink, 3)
				}
			}
		})
	}
	sx, sy := float64(pl.shelfX), float64(pl.shelfY)
	wx, wy := float64(pl.winX), float64(pl.winY)
	p.side(func() { p.sky(sc, sx, sy, wx, wy, u, cloud, falls) })
	p.gardenRest(w, h, pl, th, sc)
}

// sky is what stands in the garden's sky: over the tree at the left and over
// the path at the right, where its room has the window and the shelf.
func (p *petInk) sky(sc petScene, sx, sy, wx, wy, u float64, cloud func(x, y, k float64, fill string), falls func(x, y float64, what string)) {
	g25, g50 := p.tone("g25"), p.tone("g50")
	night := sc.Night
	switch sc.Sky {
	case "", "clear":
		if night {
			p.at(sx, sy, u, func() {
				p.path("M 78 2 A 34 34 0 1 0 102 60 A 27 27 0 1 1 78 2 Z", petP, "", 0)
			})
			if sc.Sky == "clear" { // stars are seen on a night known to be clear; an unknown one has its moon, and says nothing more
				for _, s := range [][3]float64{{wx + 20*u, wy + 10*u, 7}, {wx + 92*u, wy + 54*u, 5}, {sx + 14*u, sy + 86*u, 5}, {sx + 118*u, sy - 30*u, 6}, {wx + 54*u, wy - 34*u, 5}} {
					n := s[2] * u
					p.path(pts("M", s[0], s[1]-n, "L", s[0], s[1]+n, "M", s[0]-n, s[1], "L", s[0]+n, s[1]), "", petP, 3*u)
				}
			}
		} else {
			p.at(sx, sy, u, func() {
				p.circ(68, 40, 34, g25, petK, 5)
				p.path("M 68 -18 L 68 -6 M 68 86 L 68 98 M 10 40 L 22 40 M 114 40 L 126 40 M 27 -1 L 36 8 M 100 72 L 109 81 M 27 81 L 36 72 M 100 8 L 109 -1", "", petK, 5)
			})
			if sc.Sky == "clear" { // a known fair day has a small cloud too; an unknown one says nothing more
				cloud(wx+8*u, wy-36*u, 0.7, petP)
			}
		}
	case "cloud", "fog":
		cloud(sx+10*u, sy-20*u, 0.9, petP)
		cloud(wx+8*u, wy-40*u, 0.8, g25)
	case "rain", "snow", "storm":
		fill := g25
		if sc.Sky == "storm" {
			fill = g50
		}
		cloud(sx+10*u, sy-20*u, 0.9, fill)
		cloud(wx+8*u, wy-40*u, 0.8, fill)
		what := sc.Sky
		if what == "storm" {
			what = "rain"
			p.at(sx, sy, u, func() {
				p.path("M 70 60 L 44 104 L 66 104 L 50 146 L 96 92 L 72 92 L 88 60 Z", petP, petK, 5)
			})
			falls(wx-4*u, wy+34*u, what)
		} else {
			falls(sx, sy+62*u, what)
			falls(wx-4*u, wy+34*u, what)
		}
	}
}

// gardenRest is the garden under its sky: the fence, the tree, what the
// season puts beside the path, and the fog over them.
func (p *petInk) gardenRest(w, h int, pl petPlan, th petThings, sc petScene) {
	u, ff := pl.u, float64(pl.floor)
	fw := float64(w)
	g25 := p.tone("g25")
	paper, ink := petP, petK
	wx := float64(pl.winX)
	// the fence: two rails, and its pales before them
	for _, y := range []float64{66, 30} {
		p.rect(0, ff-y*u, fw, 9*u, 0, paper, ink, 4*u)
	}
	step := 46 * u
	for x := fw/2 - step/2; x > -step; x -= step {
		for _, c := range []float64{x, fw - x} {
			p.at(c, ff, u, func() {
				p.path("M -11 2 L -11 -74 L 0 -90 L 11 -74 L 11 2 Z", paper, ink, 4)
			})
		}
	}
	p.rect(0, ff-2, fw, 4, 0, petK, "", 0)
	if sc.Snowy { // it lies on the rails
		for _, y := range []float64{66} {
			p.rect(0, ff-y*u-6*u, fw, 6*u, 0, petP, "", 0)
		}
	}
	p.side(func() { p.gardenSides(pl, th, sc, wx+60*u, ff) })
	if sc.Sky == "fog" { // it lies over the fence and the tree, in bands
		thick := even(math.Max(10, 22*u))
		for _, b := range [][3]float64{{186, 0, 0.46}, {146, 0.3, 1}, {106, 0, 0.62}, {66, 0.5, 1}} {
			p.rect(even(fw*b[1]), even(ff-b[0]*u), even(fw*(b[2]-b[1])), thick, thick/2, g25, "", 0)
		}
	}
}

// gardenSides: the tree, at the left: a trunk, and a crown as the season has
// it; and beside the path, at the right, what the season brings.
func (p *petInk) gardenSides(pl petPlan, th petThings, sc petScene, tx, ff float64) {
	u := pl.u
	g12, g25, g50 := p.tone("g12"), p.tone("g25"), p.tone("g50")
	p.at(tx, ff, u, func() {
		p.path("M -16 34 Q -10 -120 -14 -250 L 14 -250 Q 10 -120 18 34 Z", g50, petK, 5)
		switch sc.Season {
		case "winter":
			p.path("M 0 -250 L 0 -380 M 0 -290 L -56 -350 M 0 -310 L 52 -372 M -30 -322 L -40 -386 M 28 -342 L 62 -340 M 0 -350 L -24 -398 M 0 -366 L 26 -408", "", petK, 7)
			if sc.Snowy {
				p.path("M -58 -356 L -40 -338 M 34 -360 L 56 -382 M -8 -386 L 8 -386", "", petP, 5)
			}
		case "autumn":
			p.circ(0, -330, 76, g12, petK, 5)
			for _, l := range [][2]float64{{-40, -350}, {22, -372}, {44, -318}, {-14, -300}, {-52, -300}, {8, -340}} {
				p.path(pts("M", l[0], l[1], "q 12 -12 22 0 q -10 12 -22 0 Z"), petK, "", 0)
			}
			for _, l := range [][2]float64{{-64, 18}, {40, 26}, {8, 10}, {-30, 40}} { // and what has fallen
				p.path(pts("M", l[0], l[1], "q 12 -12 22 0 q -10 12 -22 0 Z"), petK, "", 0)
			}
		case "spring":
			p.circ(0, -330, 76, g25, petK, 5)
			for _, b := range [][2]float64{{-38, -352}, {18, -376}, {44, -322}, {-10, -306}, {-50, -306}, {10, -342}, {-20, -384}} {
				p.circ(b[0], b[1], 9, petP, petK, 4)
			}
		default: // summer
			p.circ(0, -330, 76, g50, petK, 5)
			p.path("M -40 -340 q 14 -14 28 0 M 6 -364 q 14 -14 28 0 M -4 -308 q 14 -14 28 0", "", petK, 4)
		}
	})
	// and beside the path, at the right, what the season brings
	p.at(float64(th.lampX), ff, u, func() {
		switch {
		case sc.Season == "winter" && sc.Snowy: // a snowman
			p.circ(0, -6, 44, petP, petK, 5)
			p.circ(0, -74, 32, petP, petK, 5)
			p.circ(0, -124, 22, petP, petK, 5)
			p.circ(-8, -130, 3, petK, "", 0)
			p.circ(8, -130, 3, petK, "", 0)
			p.path("M 0 -122 L 18 -118 L 0 -114 Z", petK, "", 0)
			p.path("M -18 -146 L 18 -146 L 14 -174 L -14 -174 Z", petK, "", 0)
			p.path("M -30 -82 L -58 -106 M 30 -82 L 58 -106", "", petK, 5)
			p.circ(0, -78, 3, petK, "", 0)
			p.circ(0, -60, 3, petK, "", 0)
		case sc.Season == "winter": // a little fir
			p.rect(-6, 4, 12, 34, 0, petK, "", 0)
			p.path("M 0 -150 L 34 -92 L 16 -92 L 44 -40 L 22 -40 L 52 12 L -52 12 L -22 -40 L -44 -40 L -16 -92 L -34 -92 Z", g50, petK, 5)
		case sc.Season == "autumn": // a pumpkin
			p.ell(0, 0, 52, 38, g25, petK, 5)
			p.path("M -20 -34 Q -34 0 -20 34 M 20 -34 Q 34 0 20 34 M 0 -38 L 0 38", "", petK, 4)
			p.path("M 0 -38 Q 2 -56 16 -58", "", petK, 7)
		case sc.Season == "spring": // three tulips
			for _, t := range [][2]float64{{-36, -78}, {0, -108}, {36, -70}} {
				p.path(pts("M", t[0], 34, "L", t[0], t[1]+20), "", petK, 5)
				p.path(pts("M", t[0]-16, t[1]-14, "L", t[0]-8, t[1]-2, "L", t[0], t[1]-16, "L", t[0]+8, t[1]-2, "L", t[0]+16, t[1]-14, "L", t[0]+12, t[1]+18, "Q", t[0], t[1]+28, t[0]-12, t[1]+18, "Z"), petP, petK, 5)
				p.path(pts("M", t[0], 14, "q -22 -10 -24 -34 q 20 6 24 34 Z"), g50, petK, 4)
			}
		default: // summer: a sunflower
			p.path("M 0 36 L 0 -196", "", petK, 7)
			p.path("M 0 -40 q -40 -8 -46 -44 q 36 4 46 44 Z M 0 -90 q 40 -8 46 -44 q -36 4 -46 44 Z", g50, petK, 4)
			for i := 0; i < 12; i++ {
				a := float64(i) * math.Pi / 6
				x, y := 46*math.Cos(a), -236+46*math.Sin(a)
				p.circ(x, y, 13, petP, petK, 4)
			}
			p.circ(0, -236, 32, g50, petK, 5)
		}
	})
}

// petSpines lays books on a shelf's board: so many of them as fit into
// `wide`, each as thick as the book is large, as high and in a tone as its
// name makes it. It gives the boxes (x, top, width) and tones, and how many
// books it took.
func petSpines(books []petBook, wide, high float64) (out [][4]float64, n int) {
	x := 6.0
	for _, b := range books {
		hsh := fnv.New32a()
		_, _ = hsh.Write([]byte(b.Title))
		v := hsh.Sum32()
		thick := 14.0
		switch {
		case b.Size > 4<<20:
			thick = 26
		case b.Size > 1<<20:
			thick = 22
		case b.Size > 300<<10:
			thick = 18
		}
		if x+thick > wide-6 {
			break
		}
		tall := math.Round(high * (0.62 + float64(v>>8%7)*0.05))
		out = append(out, [4]float64{x, high - tall, thick, float64(v % 4)})
		x += thick + 2
		n++
	}
	return out, n
}

// library: two tall cases of shelves, one at each side, with the owner's own
// books on them: a spine for each, the newest at the top left. A shelf with
// no book is empty.
func (p *petInk) library(w, h int, pl petPlan, th petThings, sc petScene) {
	u, ff := pl.u, float64(pl.floor)
	fw, fh := float64(w), float64(h)
	fills := []string{petP, p.tone("g25"), p.tone("g50"), petK}
	back := p.tone("g12")
	p.rect(0, ff, fw, fh-ff, 0, back, "", 0)
	p.rect(0, ff-2, fw, 4, 0, petK, "", 0)
	if p.bare {
		return
	}
	const wide, top = petCaseWide, petCaseTop
	tall, hung, high := petCases(pl, th)
	left := sc.Books
	for i, x0 := range []float64{14 * u, fw - (14+wide)*u} {
		rows := tall
		if i == 0 { // the case at the left hangs on the wall, over the little table and what stands on it
			rows = hung
		}
		bottom := top + 8 + float64(rows)*high
		p.at(x0, 0, u, func() {
			// (its back in the lightest tone: an empty shelf is seen as a shelf, not as a white box)
			p.rect(0, top, wide, bottom-top, 4, back, petK, 6)
			for r := 0; r < rows; r++ {
				y := top + 8 + float64(r)*high
				if r > 0 {
					p.rect(3, y-8, wide-6, 8, 0, petK, "", 0)
				}
				sp, n := petSpines(left, wide, high-14)
				left = left[n:]
				for _, s := range sp {
					p.rect(s[0], y+s[1]+6, s[2], high-14-s[1], 0, fills[int(s[3])], petK, 4)
				}
			}
		})
	}
}

const petCaseWide, petCaseTop = 148.0, 56.0 // a case of the library: how wide, and where it begins, in the room's unit

// petCases says how the library's two cases are built in a room: the rows of
// the tall one at the right, which stands on the floor; those of the one at
// the left, which hangs on the wall and ends above what stands on the little
// table; and how high a row is, in the room's unit.
func petCases(pl petPlan, th petThings) (tall, hung int, high float64) {
	bottom := (float64(pl.floor) + 36*pl.u) / pl.u
	tall = int((bottom - petCaseTop) / 128)
	if tall < 2 {
		tall = 2
	}
	if tall > 5 {
		tall = 5
	}
	high = (bottom - petCaseTop - 8) / float64(tall)
	free := (th.propY - 12*pl.u) / pl.u
	hung = int((free - petCaseTop - 8) / high)
	if hung < 1 {
		hung = 1
	}
	if hung >= tall {
		hung = tall - 1
	}
	return tall, hung, high
}

// petLibraryHolds says how many spines the two cases of a library of that
// size show, of those books.
func petLibraryHolds(w, h int, books []petBook) int {
	w, h = petSize(w, 200, 2400), petSize(h, 160, 2400)
	pl := petRoomPlan(w, h, "grown")
	tall, hung, high := petCases(pl, petRoomThings(w, h, pl, petLook{Kind: petKinds[0].ID, Age: "grown"}, false))
	n := 0
	for i := 0; i < tall+hung; i++ {
		_, k := petSpines(books[n:], petCaseWide, high-14)
		n += k
	}
	return n
}
