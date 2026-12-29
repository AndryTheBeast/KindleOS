package main

// The things of the Companion's room (item 75, its second part): what it
// eats, what it is washed, healed and played with, and where in the picture a
// finger finds them. Drawn as the pet is (petdraw.go): in the panel's own
// pixels, black, white and dot tones, nothing scaled by whoever shows it.

import "math"

// petScene is what else is to be seen in its room.
type petScene struct {
	Night   bool     // the window shows the night
	LampOff bool     // the lamp is off: it is dark in the room
	Blanket bool     // it lies under its blanket
	Tub     int      // 1 in the water, 2 rinsed, 3 in its towel
	Foam    int      // 0 to 3
	Mess    []string // what lies on the floor: drop | crumbs
	Prop    string   // what stands there for it: a food, ball, peekaboo, potty, birthday, tea, medicine, thermometer, brush
	Held    bool     // its owner holds it up
	Dusty   bool
	Wall    string // its things (petGoods): the wallpaper,
	Rug     string // the rug,
	Shelf   string // what stands on the shelf of its own,
	Window  string // and what hangs or stands at the window
	// where it is, when not in its own room (petplaces.go): kitchen | bath |
	// garden | library; and what is to be seen there
	Place  string
	Sky    string    // the garden's weather: clear | cloud | fog | rain | snow | storm; "" when nobody knows
	Snowy  bool      // snow lies in the garden
	Season string    // the garden's season
	Books  []petBook // the library's: the owner's books
	Away   bool      // it is not there (it hides in an app, petgames.go): the room as it left it
}

// food draws one thing of the larder into a place of 100 x 100.
func (p *petInk) food(id string) {
	g25, g50 := p.tone("g25"), p.tone("g50")
	bowl := func(fill string) {
		p.path("M 10 46 L 90 46 Q 88 86 50 86 Q 12 86 10 46 Z", petP, petK, 5)
		p.ell(50, 46, 40, 10, fill, petK, 5)
	}
	switch id {
	case "porridge":
		bowl(g25)
		p.path("M 60 44 L 86 12", "", petK, 6)
	case "soup":
		bowl(g50)
		p.path("M 34 30 q 7 -8 0 -16 M 50 30 q 7 -8 0 -16 M 66 30 q 7 -8 0 -16", "", petK, 4)
	case "fish":
		p.path("M 68 50 L 92 28 L 92 72 Z", g50, petK, 5)
		p.path("M 8 50 Q 40 16 74 50 Q 40 84 8 50 Z", g25, petK, 5)
		p.circ(28, 46, 5, petK, "", 0)
		p.path("M 44 34 Q 52 50 44 66", "", petK, 4)
	case "pancakes": // three, one on the other, butter on top and syrup down the side
		p.ell(50, 86, 44, 7, petP, petK, 5)
		p.rect(14, 66, 72, 17, 8, petP, petK, 5)
		p.rect(14, 49, 72, 17, 8, petP, petK, 5)
		p.path("M 14 42 Q 14 30 50 30 Q 86 30 86 42 Q 86 49 78 49 L 74 49 L 74 62 Q 70 70 66 62 L 66 49 L 22 49 Q 14 49 14 42 Z", g50, petK, 5)
		p.rect(38, 18, 24, 15, 3, petP, petK, 5)
	case "pizza": // a slice, its crust above
		p.path("M 18 32 L 50 92 L 82 32 Z", petP, petK, 5)
		p.path("M 12 32 Q 10 16 24 17 Q 50 8 76 17 Q 90 16 88 32 Q 50 22 12 32 Z", g50, petK, 5)
		p.circ(38, 44, 7, petK, "", 0)
		p.circ(61, 46, 7, petK, "", 0)
		p.circ(49, 65, 6, petK, "", 0)
	case "sandwich": // two whole slices, what is between them, and a pick through it (one cut across
		// had a slanting top, and the owner took it for a hamburger whose top was cut off)
		p.path("M 50 32 L 50 16", "", petK, 5)
		p.circ(50, 10, 7, petK, "", 0)
		p.rect(10, 32, 80, 17, 7, petP, petK, 5)
		p.path("M 7 55 Q 16 66 26 56 Q 36 66 46 56 Q 56 66 66 56 Q 76 66 93 55", "", petK, 5)
		p.rect(12, 64, 76, 8, 2, g50, petK, 4)
		p.rect(10, 74, 80, 17, 7, petP, petK, 5)
	case "banana":
		p.path("M 26 16 Q 24 62 86 58 Q 94 64 88 70 Q 60 92 34 80 Q 6 64 14 18 Z", g25, petK, 5)
		p.path("M 14 18 L 13 7 L 25 6 L 26 17 Z", petK, petK, 4)
		p.path("M 21 30 Q 24 74 78 70", "", petK, 4)
	case "melon": // a slice of a water melon
		p.path("M 8 36 L 92 36 Q 88 82 50 82 Q 12 82 8 36 Z", petP, petK, 5)
		p.path("M 18 36 L 82 36 Q 78 70 50 70 Q 22 70 18 36 Z", g50, petK, 4)
		for _, s := range [][2]float64{{34, 46}, {50, 46}, {66, 46}, {42, 58}, {58, 58}} {
			p.ell(s[0], s[1], 3, 5, petK, "", 0)
		}
	case "mushroom":
		p.path("M 36 52 Q 40 70 33 84 Q 50 94 67 84 Q 60 70 64 52 Z", petP, petK, 5)
		p.path("M 8 54 Q 10 14 50 14 Q 90 14 92 54 Q 50 64 8 54 Z", g50, petK, 5)
		p.circ(32, 38, 7, petP, petK, 3)
		p.circ(56, 28, 6, petP, petK, 3)
		p.circ(72, 44, 7, petP, petK, 3)
	case "apple":
		p.path("M 50 36 C 30 22 10 38 14 60 C 18 82 38 92 50 84 C 62 92 82 82 86 60 C 90 38 70 22 50 36 Z", g25, petK, 5)
		p.path("M 50 36 Q 50 22 58 14", "", petK, 5)
		p.path("M 58 22 Q 74 10 84 22 Q 70 32 58 22 Z", petK, "", 0)
	case "berries":
		p.circ(32, 62, 20, g50, petK, 5)
		p.circ(68, 62, 20, g50, petK, 5)
		p.circ(50, 36, 20, g50, petK, 5)
		p.path("M 50 16 Q 58 4 70 8 Q 64 18 50 16 Z", petK, "", 0)
		p.circ(26, 56, 4, petP, "", 0)
		p.circ(62, 56, 4, petP, "", 0)
		p.circ(44, 30, 4, petP, "", 0)
	case "carrot":
		p.path("M 28 26 L 12 10 M 34 22 L 32 4 M 24 32 L 6 28", "", petK, 6)
		p.path("M 34 20 Q 16 26 22 44 L 90 92 L 50 24 Q 44 16 34 20 Z", g50, petK, 5)
		p.path("M 40 44 L 50 38 M 56 60 L 64 54", "", petK, 4)
	case "nuts":
		p.ell(34, 60, 22, 26, g25, petK, 5)
		p.path("M 12 54 A 22 22 0 0 1 56 54 Z", petK, petK, 4)
		p.ell(70, 66, 18, 21, g25, petK, 5)
		p.path("M 52 61 A 18 18 0 0 1 88 61 Z", petK, petK, 4)
		p.path("M 34 32 L 34 22 M 70 43 L 70 34", "", petK, 5)
	case "cheese":
		p.path("M 8 76 L 92 76 L 92 48 L 36 22 Z", petP, petK, 5)
		p.path("M 8 76 L 36 48 L 92 48 M 36 48 L 36 22", "", petK, 5)
		p.circ(54, 62, 6, petK, "", 0)
		p.circ(76, 64, 5, petK, "", 0)
		p.circ(28, 66, 4, petK, "", 0)
	case "seeds":
		p.ell(50, 80, 42, 8, petP, petK, 5)
		for _, s := range [][2]float64{{22, 68}, {40, 70}, {58, 70}, {30, 56}, {48, 58}, {66, 60}, {40, 44}, {56, 46}} {
			p.path(pts("M", s[0], s[1], "q 9 -11 18 0 q -9 11 -18 0 Z"), petK, "", 0)
		}
	case "cake":
		p.path("M 12 80 L 88 80 L 88 48 L 12 48 Z", petP, petK, 5)
		p.path("M 12 48 Q 25 62 38 48 Q 50 62 62 48 Q 75 62 88 48 L 88 40 L 12 40 Z", g50, petK, 5)
		p.path("M 12 66 L 88 66", "", petK, 4)
		p.circ(50, 28, 9, petK, "", 0)
	case "honey":
		p.rect(22, 34, 56, 54, 12, g25, petK, 5)
		p.rect(18, 20, 64, 16, 5, petK, "", 0)
		p.rect(34, 50, 32, 22, 4, petP, petK, 4)
		p.path("M 50 56 L 50 66", "", petK, 4)
	case "biscuit":
		p.circ(50, 52, 36, g25, petK, 5)
		for _, d := range [][2]float64{{36, 40}, {60, 36}, {70, 58}, {48, 60}, {32, 66}, {56, 76}} {
			p.circ(d[0], d[1], 4, petK, "", 0)
		}
	}
}

// prop draws what stands before the pet into a place of 100 x 100.
func (p *petInk) prop(id string) {
	g25, g50 := p.tone("g25"), p.tone("g50")
	switch id {
	case "ball":
		p.path("M 6 14 q -8 10 0 20 M 94 14 q 8 10 0 20", "", petK, 5)
		p.circ(50, 56, 36, petP, petK, 6)
		p.path("M 16 44 Q 50 22 84 44 L 86 62 Q 50 40 14 62 Z", g50, petK, 5)
	case "peekaboo": // a spotted cloth
		p.path("M 10 30 Q 30 16 50 30 Q 70 16 90 30 L 84 82 Q 66 70 50 82 Q 34 70 16 82 Z", petP, petK, 5)
		for _, d := range [][2]float64{{30, 42}, {52, 48}, {72, 42}, {36, 62}, {62, 64}} {
			p.circ(d[0], d[1], 5, g50, "", 0)
		}
	case "potty":
		p.path("M 78 48 q 22 4 6 24", "", petK, 6)
		p.path("M 18 40 L 82 40 L 74 86 L 26 86 Z", petP, petK, 6)
		p.rect(10, 30, 80, 14, 7, petP, petK, 6)
	case "birthday": // a whole cake, with its candle
		p.path("M 50 8 Q 58 18 50 26 Q 42 18 50 8 Z", petK, "", 0)
		p.rect(46, 26, 8, 24, 0, g50, petK, 4)
		p.rect(12, 50, 76, 38, 8, petP, petK, 5)
		p.path("M 12 58 Q 22 72 31 58 Q 41 72 50 58 Q 60 72 69 58 Q 79 72 88 58", "", petK, 5)
	case "tea":
		p.path("M 36 26 q 7 -8 0 -16 M 54 26 q 7 -8 0 -16", "", petK, 4)
		p.path("M 72 50 q 22 2 14 18 q -6 10 -18 6", "", petK, 6)
		p.path("M 20 40 L 76 40 Q 74 82 48 82 Q 22 82 20 40 Z", petP, petK, 5)
		p.ell(48, 88, 38, 6, petP, petK, 5)
	case "medicine":
		p.rect(24, 38, 40, 50, 8, g25, petK, 5)
		p.rect(34, 24, 20, 14, 0, petP, petK, 5)
		p.rect(30, 12, 28, 12, 4, petK, "", 0)
		p.rect(32, 52, 24, 24, 3, petP, petK, 4)
		p.path("M 44 57 L 44 71 M 37 64 L 51 64", "", petK, 5)
		p.path("M 74 86 L 86 50", "", petK, 6)
		p.ell(88, 42, 8, 11, petP, petK, 5)
	case "thermometer":
		p.path("M 26 78 L 80 24", "", petK, 17)
		p.path("M 28 76 L 78 26", "", petP, 7)
		p.circ(22, 82, 14, petK, "", 0)
		p.path("M 28 76 L 50 54", "", petK, 5)
	case "brush":
		p.path("M 8 66 L 92 66", "", petK, 10)
		p.path("M 58 60 L 58 42 M 68 60 L 68 42 M 78 60 L 78 42 M 88 60 L 88 42", "", petK, 6)
		p.path("M 26 16 L 26 40 M 14 28 L 38 28", "", petK, 5)
	case "blocks", "kite", "teddy":
		p.toy(id)
	default:
		p.food(id)
	}
}

// petFoodPicture is one thing of the larder alone, w pixels wide and high.
func petFoodPicture(w int, id, label string) string {
	w = petSize(w, 24, 800)
	var p petInk
	in := math.Round(float64(w) * 0.12) // air round it
	p.at(in, in, (float64(w)-2*in)/100, func() { p.food(id) })
	return petSVG(w, w, label, p.defs(), p.b.String())
}

// petThings is where the things of the room stand, beside the plan of the
// room itself: in the picture's pixels.
type petThings struct {
	lampX, lampTop, lampBottom int // the lamp's middle, and how far it reaches
	lampW                      int
	tableX, tableTop, tableW   float64 // the little table under the window
	propX, propY, propS        float64 // the corner and scale of the place of 100 x 100 on it…
	frontX, frontY             float64 // …of the one before the pet's feet (1.5 u)…
	ballX                      float64 // …and of the one beside them
	messX, messY               [petMessMost]float64
	messS                      float64
	inkL, inkT, inkR, inkB     int     // where the pet's own ink lies
	crown                      float64 // the top of its head, between its ears
	lift                       int     // how far up it is held
}

// petCrowns is where each kind's head ends at the top, between what stands up
// from it (ears, a crest, feelers), in its own box.
var petCrowns = map[string]float64{"owl": 84, "fox": 88, "blot": 104, "cat": 86, "hedgehog": 96, "tortoise": 102, "worm": 100, "bird": 90, "hamster": 86, "rabbit": 106}

func petRoomThings(w, h int, pl petPlan, l petLook, held bool) petThings {
	u := pl.u
	r := func(v float64) int { return int(math.Round(v)) }
	t := petThings{lampX: w - r(96*u), lampTop: pl.floor - r(318*u), lampBottom: pl.floor + r(52*u), lampW: r(116 * u)}
	cx, rug := float64(w)/2, float64(pl.rug)
	// What it is given stands on the little table under the window, large enough
	// to be known; what it sits on or plays with stands before its feet, a ball
	// beside them; and what lies about lies in the corner left of the rug.
	t.tableX, t.tableTop, t.tableW = math.Round(16*u), math.Round(float64(pl.floor)-96*u), math.Round(144*u)
	t.propS = 1.4 * u
	t.propX, t.propY = t.tableX+math.Round(2*u), t.tableTop-math.Round(124*u)
	t.frontX, t.frontY = math.Round(cx-75*u), math.Round(rug-54*u)
	t.ballX = math.Round(cx + 150*u)
	t.messS = 0.8 * u
	for i := range t.messX {
		t.messX[i], t.messY[i] = math.Round((8+float64(i)*56)*u), math.Round(float64(pl.floor)+(52+float64(i%2)*40)*u)
	}
	crown := petCrowns[l.Kind]
	switch l.Age {
	case "baby":
		crown = 36 + 0.68*crown
	default:
		k := petScale(l.Kind, l.Age)
		crown = 432*(1-k) + k*crown
	}
	t.crown = float64(pl.petY) + crown*pl.s
	b, _ := petBoxOf(l) // its own ink, and its hat's
	lift := 0
	if held { // as far up as the room has room
		lift = r(70 * u)
		if most := pl.petY + r(float64(b[1])*pl.s) - r(10*u); lift > most {
			lift = most
		}
		if lift < 0 {
			lift = 0
		}
	}
	t.lift = lift
	t.inkL, t.inkT = pl.petX+r(float64(b[0])*pl.s), pl.petY+r(float64(b[1])*pl.s)-lift
	t.inkR, t.inkB = pl.petX+r(float64(b[2])*pl.s), pl.petY+r(float64(b[3])*pl.s)-lift
	return t
}

// petRoom is the pet in its room, w x h pixels: a window with the sky of the
// hour, a shelf, a lamp, a rug, the pet on it, and what is being done with it.
func petRoom(w, h int, l petLook, sc petScene, label string) string {
	w, h = petSize(w, 200, 2400), petSize(h, 160, 2400)
	if sc.Tub != 0 { // nothing is worn in the bath
		l.Hat, l.Specs, l.Neck = "", "", ""
	}
	pl := petRoomPlan(w, h, l.Age)
	th := petRoomThings(w, h, pl, l, sc.Held)
	u, floor := pl.u, pl.floor
	fw, ff := float64(w), float64(floor)
	var p petInk
	p.dark = sc.LampOff
	// An egg lies in its own room, and so does who sleeps in the dark.
	place := sc.Place
	if l.Age == "egg" || sc.LampOff {
		place = ""
	}
	switch place {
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
		p.ownRoom(w, h, pl, l, sc)
	}
	if l.Age != "egg" && place == "" {
		// the lamp: lit, with its light under the shade, or off
		p.at(float64(th.lampX), ff, u, func() {
			shade := petP
			if sc.LampOff {
				shade = p.tone("g50")
			}
			p.ell(0, 40, 44, 11, petP, petK, 5)
			p.rect(-4, -236, 8, 276, 0, petK, "", 0)
			p.path("M -30 -314 L 30 -314 L 54 -232 L -54 -232 Z", shade, petK, 6)
			if !sc.LampOff {
				p.path("M -38 -214 L -48 -186 M 0 -214 L 0 -182 M 38 -214 L 48 -186", "", petK, 5)
			}
		})
	}
	if l.Age != "egg" {
		// the little table (none on the grass)
		if place != "garden" {
			p.at(th.tableX, th.tableTop, u, func() {
				p.path("M 18 12 L 12 104 M 126 12 L 132 104", "", petK, 7)
				p.rect(0, 0, 144, 13, 5, petP, petK, 5)
			})
		}
		// what lies on the floor
		for i, m := range sc.Mess {
			if i >= petMessMost {
				break
			}
			p.at(th.messX[i], th.messY[i], th.messS, func() {
				if m == "crumbs" {
					for _, c := range [][3]float64{{16, 58, 7}, {40, 40, 5}, {58, 66, 8}, {78, 46, 6}, {34, 78, 5}, {84, 76, 4}} {
						p.circ(c[0], c[1], c[2], petK, "", 0)
					}
					return
				}
				p.ell(50, 78, 40, 16, p.tone("g50"), petK, 6)
				p.ell(50, 54, 28, 14, p.tone("g50"), petK, 6)
				p.ell(50, 32, 16, 11, p.tone("g50"), petK, 6)
				p.path("M 50 21 q 6 -8 0 -14", "", petK, 5)
			})
		}
	}
	// the rug, and the pet on it
	cx, rug := fw/2, float64(pl.rug)
	rugFill, rugIn := petP, p.tone("g25")
	if sc.LampOff {
		rugFill, rugIn = p.tone("g25"), p.tone("g50")
	}
	own := sc.Rug != "" && l.Age != "egg" && place == ""
	if own {
		rugIn = petRugIn(&p, sc.Rug, sc.LampOff)
	}
	if place == "garden" { // on the grass: its shadow
		shade := p.tone("g50")
		if sc.Night && !sc.Snowy {
			shade = petK
		}
		p.ell(cx, rug+4*u, 236*u, 30*u, shade, "", 0)
	} else {
		p.ell(cx, rug, 300*u, 50*u, rugFill, petK, 5)
		p.ell(cx, rug, 262*u, 36*u, rugIn, "", 0)
	}
	if own {
		p.at(cx, rug, u, func() { p.rugOf(sc.Rug, sc.LampOff, 262, 36) })
	}
	if l.Age == "egg" {
		p.one(l, pl.petX, pl.petY, pl.s)
		return petSVG(w, h, label, p.defs(), p.b.String())
	}
	if sc.Away { // nobody on the rug
		return petSVG(w, h, label, p.defs(), p.b.String())
	}
	petY := pl.petY
	if sc.Held { // in its owner's hands: up from the rug, and its shadow stays
		petY -= th.lift
		p.ell(cx, rug+6*u, 130*u, 16*u, p.tone("g75"), "", 0)
	}
	look := l
	if sc.Tub != 0 {
		look.Mood, look.Foam, look.Dusty = "bath", sc.Foam, false
	}
	// what stands before it stands below its eyes (petCoverOf)
	top, up := petCoverOf(look, pl, th, sc)
	full, _ := petCoverSize(sc)
	d := full - top // how much lower than at its full height
	petY -= up
	th.crown -= float64(up)
	p.one(look, pl.petX, petY, pl.s)
	switch {
	case sc.Tub == 1 || sc.Tub == 2: // the tub stands before it, and it wears the foam
		p.at(cx, rug, u, func() {
			p.ell(-200, 44, 34, 14, petK, "", 0)
			p.ell(200, 44, 34, 14, petK, "", 0)
			p.path(pts("M", -282, -150+d, "L", 282, -150+d, "Q", 276, 40, 200, 40, "L", -200, 40, "Q", -276, 40, -282, -150+d, "Z"), petP, petK, 8)
			p.rect(-304, -176+d, 608, 40, 20, petP, petK, 8)
			// (the water's ripples, in the room the tub's side has)
			k := (190 - d) / 190
			for _, wv := range [][2]float64{{-236, 54}, {-40, 90}, {150, 60}} {
				p.path(pts("M", wv[0], -150+d+wv[1]*k, "q 20 -16 40 0 q 20 16 40 0"), "", petK, 5)
			}
		})
		bubbles := [][3]float64{{-250, -186, 30}, {-196, -200, 24}, {236, -190, 32}, {180, -202, 22}, // one foam
			{-130, -196, 28}, {120, -198, 26}, {-290, -160, 20}, {288, -164, 22}, // two
			{-60, -200, 24}, {56, -202, 22}, {0, -196, 28}, {-164, -214, 18}} // three
		n := []int{0, 4, 8, 12}[sc.Foam]
		if sc.Tub == 2 { // rinsed off
			n = 0
		}
		for i, b := range bubbles[:n] {
			y := b[1] + d
			if i >= 8 && i <= 10 && (d > 0 || up > 0) {
				// the three in the middle stand before its face where that sits low:
				// there they hang over the rim's front, and its eyes stay free
				y = -150 + d + float64(i-9)*4
			}
			p.circ(cx+b[0]*u, rug+y*u, b[2]*u, petP, petK, 5)
		}
		if sc.Foam >= 2 && sc.Tub == 1 { // a cap of foam on its head
			caps := [][3]float64{{-40, -6, 30}, {36, -8, 32}, {-2, -34, 36}}
			if sc.Foam == 2 {
				caps = caps[:2]
			}
			for _, b := range caps {
				p.circ(cx+b[0]*u, th.crown+b[1]*u, b[2]*u, petP, petK, 5)
			}
		}
		if sc.Tub == 2 { // rinsed: the last drops
			for _, d := range [][2]float64{{-250, -250}, {-210, -310}, {236, -262}, {204, -322}, {-282, -330}, {274, -340}} {
				p.at(cx+d[0]*u, rug+d[1]*u, u, func() {
					p.path("M 0 -20 C 12 -4 14 2 14 6 A 14 14 0 0 1 -14 6 C -14 2 -12 -4 0 -20 Z", petK, "", 0)
				})
			}
		}
	case sc.Tub == 3: // out of the water, in its towel
		p.at(cx, rug, u, func() {
			p.path(pts("M", -186, -206+d, "Q", 0, -246+d, 186, -206+d, "Q", 216, -100+d/2, 232, -8, "Q", 0, 36, -232, -8, "Q", -216, -100+d/2, -186, -206+d, "Z"), petP, petK, 8)
			p.path("M -226 -44 Q 0 -4 226 -44 M -220 -76 Q 0 -36 220 -76", "", petK, 6)
			p.path(pts("M", 150, -214+d, "Q", 60, -150+d/2, -30, -40), "", petK, 6)
		})
	case sc.Blanket: // under its blanket
		p.at(cx, rug, u, func() {
			p.path(pts("M", -250, -146+d, "Q", 0, -206+d, 250, -146+d, "Q", 304, -50+d/2, 282, 28, "Q", 0, 78, -282, 28, "Q", -304, -50+d/2, -250, -146+d, "Z"), p.tone("g25"), petK, 8)
			p.path(pts("M", -250, -146+d, "Q", 0, -206+d, 250, -146+d, "Q", 264, -128+d, 270, -108+d, "Q", 0, -170+d, -270, -108+d, "Q", -264, -128+d, -250, -146+d, "Z"), petP, petK, 6)
			p.path(pts("M", -150, -128+d, "Q", -130, -40+d/2, -150, 44, "M", 0, -138+d, "Q", 14, -40+d/2, 0, 56, "M", 150, -128+d, "Q", 130, -40+d/2, 150, 44, "M", -288, -34+d/2, "Q", 0, -92+d/2, 288, -34+d/2), "", petK, 4)
		})
	}
	if sc.Prop != "" && sc.Tub == 0 && !sc.Blanket {
		switch sc.Prop {
		case "ball", "blocks", "kite", "teddy":
			p.at(th.ballX, th.frontY, 1.5*u, func() { p.prop(sc.Prop) })
		case "potty", "peekaboo":
			p.at(th.frontX, th.frontY, 1.5*u, func() { p.prop(sc.Prop) })
		default:
			if place == "garden" { // on the grass, beside it
				p.at(th.ballX, th.frontY, 1.5*u, func() { p.prop(sc.Prop) })
				break
			}
			p.at(th.propX, th.propY, th.propS, func() { p.prop(sc.Prop) })
		}
	}
	return petSVG(w, h, label, p.defs(), p.b.String())
}

// ownRoom is its own room: the wall and its paper, the floor, a tall window
// with the sky of the hour, and a shelf with books.
func (p *petInk) ownRoom(w, h int, pl petPlan, l petLook, sc petScene) {
	u, floor := pl.u, pl.floor
	fw, fh, ff := float64(w), float64(h), float64(floor)
	// the wall and the floor
	if sc.LampOff {
		p.rect(0, 0, fw, fh, 0, p.tone("g75"), "", 0)
	} else {
		if l.Age != "egg" { // (in the dark a wallpaper is not seen)
			if fill := p.wall(sc.Wall, u, 0, 0); fill != "" {
				p.rect(0, 0, fw, ff, 0, fill, "", 0)
			}
		}
		p.rect(0, ff, fw, fh-ff, 0, p.tone("g12"), "", 0)
	}
	p.rect(0, ff-2, fw, 4, 0, petK, "", 0)
	// A tall window with the sky of the hour, and a shelf with books. Both stand
	// clear of the pet's box: what belongs to its mood (the marks of a glad one,
	// a wish, its sleep) is drawn in the corners of that box.
	star := func(x, y, n float64, ink string) {
		p.path(pts("M", x, y-n, "L", x, y+n, "M", x-n, y, "L", x+n, y), "", ink, 3)
	}
	p.at(float64(pl.winX), float64(pl.winY), u, func() {
		if !sc.Night {
			p.rect(0, 0, 120, 190, 10, petP, petK, 6)
			p.circ(76, 46, 22, p.tone("g25"), petK, 5)
			p.path("M 16 162 q 4 -24 26 -20 q 12 -20 34 -6 q 20 -4 20 26 Z", petP, petK, 5)
			p.rect(0, 92, 120, 6, 0, petK, "", 0)
			return
		}
		frame := petK
		if sc.LampOff {
			frame = petP
		}
		p.rect(0, 0, 120, 190, 10, petK, frame, 6)
		p.path("M 78 22 A 26 26 0 1 0 96 66 A 21 21 0 1 1 78 22 Z", petP, "", 0)
		star(28, 38, 6, petP)
		star(46, 70, 4, petP)
		star(34, 138, 6, petP)
		star(88, 152, 5, petP)
		star(72, 118, 4, petP)
		p.rect(3, 92, 114, 6, 0, petP, "", 0)
	})
	if sc.Window != "" && l.Age != "egg" {
		p.at(float64(pl.winX), float64(pl.winY), u, func() { p.atWindow(sc.Window) })
	}
	p.at(float64(pl.shelfX), float64(pl.shelfY), u, func() {
		p.rect(0, 98, 136, 8, 0, petK, "", 0)
		for _, b := range []struct {
			x, y, w float64
			fill    string
		}{{8, 18, 20, p.tone("g50")}, {30, 0, 26, petP}, {58, 30, 18, petK}, {78, 12, 24, p.tone("g25")}, {104, 38, 16, petP}} {
			p.rect(b.x, b.y, b.w, 98-b.y, 0, b.fill, petK, 5)
		}
		if sc.Shelf != "" && l.Age != "egg" { // a board of its own over the books
			p.rect(0, -14, 136, 8, 0, petK, "", 0)
			p.at(36, -78, 0.64, func() { p.onShelf(sc.Shelf) })
		}
	})
}

// What stands before the pet (its tub, its towel, its blanket) never hides its
// face. Each has a full height over the rug (in the room's unit, in the
// middle, where its eyes are) and a least one: a kind whose face sits low
// (the tortoise's, the hedgehog's, the ink drop's) gets a lower one, a tub
// down to a basin; lower than that, and the pet sits up behind it as far as
// the room has room. (The tortoise in its bath was a shell behind a tub, and
// under its blanket a shell without a face: 27 Dec 2026.)
const (
	petTubRim, petBasin        = 176.0, 76.0
	petTowelTop, petTowelLeast = 226.0, 126.0
	petQuiltTop, petQuiltLeast = 176.0, 96.0
	petCheek                   = 14.0 // so much of its face shows under its eyes
)

// petCoverSize is the full and the least height of what the scene puts before
// the pet (0, 0: nothing).
func petCoverSize(sc petScene) (full, least float64) {
	switch {
	case sc.Tub == 1 || sc.Tub == 2:
		return petTubRim, petBasin
	case sc.Tub == 3:
		return petTowelTop, petTowelLeast
	case sc.Blanket:
		return petQuiltTop, petQuiltLeast
	}
	return 0, 0
}

// petCoverOf fits it to who sits behind it: how high it stands, and how far
// the pet sits up (in pixels) when even the least would hide its eyes.
func petCoverOf(look petLook, pl petPlan, th petThings, sc petScene) (top float64, up int) {
	full, least := petCoverSize(sc)
	if full == 0 {
		return 0, 0
	}
	var probe petInk
	probe.one(look, pl.petX, pl.petY, pl.s)
	if probe.eyeLow == 0 {
		return full, 0
	}
	u, top := pl.u, full
	over := (float64(pl.rug) - probe.eyeLow) / u // how far over the rug its eyes end
	if most := math.Floor(over - petCheek); most < top {
		top = math.Max(least, most)
	}
	if short := top + petCheek - over; short > 0 {
		up = int(math.Ceil(short * u))
		if most := th.inkT - int(math.Round(10*u)); up > most {
			up = most
		}
		if up < 0 {
			up = 0
		}
	}
	return top, up
}

// petSpots are the places of the room's picture that a finger finds: the pet
// (its head to stroke, its tummy to tickle; in the tub the whole of it, to
// rub), the lamp, and what lies on the floor. None smaller than a finger.
func petSpots(w, h int, f *petFace, sc petScene) []petSpot {
	w, h = petSize(w, 200, 2400), petSize(h, 160, 2400)
	pl := petRoomPlan(w, h, f.Age)
	hat, _, _ := petWearing(f.On, f.Asleep, sc.Tub != 0)
	th := petRoomThings(w, h, pl, petLook{Kind: f.Kind, Age: f.Age, Hat: hat}, sc.Held)
	least := int(math.Round(96 * math.Max(pl.u, 0.75)))
	var out []petSpot
	// box is a place made large enough for a finger, and kept inside the picture
	box := func(l, t, r, b, wide, high int) (int, int, int, int) {
		if d := wide - (r - l); d > 0 {
			l, r = l-d/2, r+(d-d/2)
		}
		if d := high - (b - t); d > 0 {
			t, b = t-d/2, b+(d-d/2)
		}
		if l < 0 {
			l, r = 0, r-l
		}
		if t < 0 {
			t, b = 0, b-t
		}
		if r > w {
			l, r = l-(r-w), w
		}
		if b > h {
			t, b = t-(b-h), h
		}
		if l < 0 {
			l = 0
		}
		if t < 0 {
			t = 0
		}
		return l, t, r, b
	}
	// put adds a spot. No two lie on top of each other: in a room too small for
	// all of them, a later one keeps what the earlier ones leave of it, and one
	// that would be a sliver is left out.
	put := func(id, label, do string, l, t, r, b int) {
		for _, o := range out {
			if l >= o.X+o.W || o.X >= r || t >= o.Y+o.H || o.Y >= b {
				continue
			}
			cut := [4]int{o.X + o.W - l, r - o.X, o.Y + o.H - t, b - o.Y} // from its left, right, top, bottom
			least := 0
			for i, c := range cut {
				if c < cut[least] {
					least = i
				}
			}
			switch least {
			case 0:
				l = o.X + o.W
			case 1:
				r = o.X
			case 2:
				t = o.Y + o.H
			default:
				b = o.Y
			}
		}
		if r-l < least/3 || b-t < least/3 {
			return
		}
		out = append(out, petSpot{ID: id, Label: label, Do: do, X: l, Y: t, W: r - l, H: b - t})
	}
	add := func(id, label, do string, l, t, r, b int) {
		l, t, r, b = box(l, t, r, b, least, least)
		put(id, label, do, l, t, r, b)
	}
	switch {
	case f.Age == "egg":
		add("pet", "The egg", "stroke", th.inkL, th.inkT, th.inkR, th.inkB)
		return out
	case sc.Tub != 0:
		_, up := petCoverOf(petLook{Kind: f.Kind, Age: f.Age, Mood: "bath"}, pl, th, sc)
		add("pet", "Rub "+f.Name, "rub", th.inkL, th.inkT-up, th.inkR, th.inkB-up)
	case f.Asleep:
		_, up := petCoverOf(petLook{Kind: f.Kind, Age: f.Age, Mood: "asleep"}, pl, th, sc)
		add("pet", f.Name+", asleep", "stroke", th.inkL, th.inkT-up, th.inkR, th.inkB-up)
	default:
		l, t, r, b := box(th.inkL, th.inkT, th.inkR, th.inkB, least, 2*least) // its head above, its tummy below
		mid := t + (b-t)*55/100
		put("head", "Stroke "+f.Name, "stroke", l, t, r, mid)
		put("tummy", "Tickle "+f.Name, "tickle", l, mid, r, b)
	}
	if sc.Place == "" || sc.LampOff { // the lamp stands in its own room
		add("lamp", "The lamp", "lamp", th.lampX-th.lampW/2, th.lampTop, th.lampX+th.lampW/2, th.lampBottom)
	}
	if n := len(sc.Mess); n > 0 {
		if n > petMessMost {
			n = petMessMost
		}
		s := 100 * th.messS
		add("mess", "What lies on the floor", "tidy", int(th.messX[0]), int(th.messY[0]), int(th.messX[n-1]+s), int(math.Max(th.messY[0], th.messY[(n-1)%2])+s))
	}
	return out
}
