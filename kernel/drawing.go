package main

// Drawings from words ("a quiet lake with a full moon"), made on the Kindle:
// Local AI has no eyes and no hands (its models write words only, a picture
// model for the computer is another matter), but it can say what a picture
// has in it. So a wish becomes a plan (wish: what sky, what ground, which
// things and how many), and KindleOS's own code draws the plan with its own
// shapes (drawparts.go) as an SVG, like its scenes (scenes.go).
//
// The words are read here first, English and Portuguese, without any model:
// that needs no computer, no Wi-Fi and no time. Only where words are left
// over that nothing here knows is Local AI asked, and it may answer with
// nothing but names from the list (drawask.go).
//
// What can't be drawn is said, never drawn as something else.

import (
	"fmt"
	"math"
	"math/rand"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"unicode/utf8"
)

type wishThing struct {
	ID   string  `json:"what"`
	N    int     `json:"many"`
	Size float64 `json:"-"` // 1 as it comes
	Far  bool    `json:"-"`
	Side int     `json:"-"` // -1 on the left, 1 on the right
}

type wish struct {
	Time    string // night dusk dawn day, "" none was said
	Moon    string // full, crescent, "" none
	Sky     map[string]bool
	Ground  []string
	Things  []wishThing
	Missing []string // words that say something and that nothing here can draw
}

func (w *wish) is(sky string) bool { return w.Sky[sky] }
func (w *wish) on(ground ...string) bool {
	for _, g := range w.Ground {
		for _, o := range ground {
			if g == o {
				return true
			}
		}
	}
	return false
}
func (w *wish) empty() bool {
	return w.Time == "" && w.Moon == "" && len(w.Sky) == 0 && len(w.Ground) == 0 && len(w.Things) == 0
}
func (w *wish) thing(id string) *wishThing {
	for i := range w.Things {
		if w.Things[i].ID == id {
			return &w.Things[i]
		}
	}
	return nil
}

var (
	wishWord  = regexp.MustCompile(`[\p{L}\d]+(?:['’-][\p{L}\d]+)*`)
	wishAsked = regexp.MustCompile(`(?i)^\W*(?:(?:please|hey|ok|okay|and|now|can you|could you|would you|will you|i(?:['’]d| would) like(?: you to)?|i want(?: you to)?|por favor|podes|consegues|quero(?: que)?|gostava(?: que)?)[\s,]+)*(?:draw|paint|sketch|make|create|generate|design|show|give|desenh\w+|pint\w+|faz(?:-me)?|cria\w*|gera\w*|mostra\w*)?(?:-me)?\s+(?:me\s+|us\s+)?(?:(?:a|an|the|another|new|uma?|o|outr[oa])\s+)*(?:(?:nice|simple|beautiful|new|bonit[oa]|simples|nov[oa])\s+)*(?:(?:picture|drawing|image|background|wallpaper|lock ?screen|painting|sketch|desenho|imagem|fundo|quadro|pintura)s?\b(?:\s+(?:for|para)\s+(?:my|the|o|a|meu|minha)?\s*(?:kindle|lock ?screen|ecrã(?: de bloqueio)?|background))?\s*(?:of|with|showing|that shows|de|do|da|com|:|-)?\s*)?`)
)

// words that say nothing about what is in the picture
var wishPlain = func() map[string]bool {
	m := map[string]bool{}
	for _, w := range strings.Fields(`a an the of in on at with and or by under over above below near nearby next to beside besides behind before front between among around through across into out from is are be there here some it its his her their my our your that this these those which who where while as like up down
 very quite really so too just only also all every each no not without more most
 quiet calm still silent peaceful tranquil beautiful pretty nice lovely simple old ancient new young wild deep high low wide open closed empty lonely lone alone single full round soft gentle cosy cozy warm hot cold cool frozen icy fresh dry wet bright clear shining glowing glittering sparkling pale thick thin tall short long green blue red yellow golden orange pink purple brown black white gray grey silver colorful colourful dreamy magical mystical minimalist minimal detailed realistic abstract japanese vintage style cartoon silhouette silhouettes line lines contrast huge big large giant tiny small little wooden stone distant far away distance horizon middle center centre left right side top bottom corner foreground reflected reflection reflecting reflections shadow shadows light lights sky skies ground land landscape scene scenery view nature air ones one
 nothing close closeup close-up rings branch branches steam sea-side debaixo dentro fora ramo ramos anéis
 sitting sits sat standing stands stand flying flies fly swimming swims sailing sails sail walking walks walk running runs sleeping sleeps looking looks watching watches reading reads resting floating floats drifting growing grows falling falls rising rises setting hanging hangs burning burns steaming blooming blossoming covered surrounded filled lit seen going coming holding wearing playing moving passing crossing hidden
 pictures drawings images backgrounds desenhos imagens fundos well paint sketch able
 draw drawn drawing make made create picture image background wallpaper lockscreen lock screen kindle ereader reader ink e-ink please want would could can you i me us we something anything thing things for
 um uma uns umas o os as à às ao aos de do da dos das em no na nos nas num numa com e ou por pelo pela sobre sob perto junto ao lado atrás frente entre através até para que é são está estão há onde quando como mais muito muita pouco também só sem todo toda
 calmo calma tranquilo tranquila sossegado sossegada quieto quieta bonito bonita lindo linda simples velho velha antigo antiga novo nova alto alta baixo baixa fundo funda largo cheio cheia vazio vazia sozinho sozinha só suave quente frio fria gelado gelada seco seca claro clara brilhante escuro escura verde azul vermelho vermelha amarelo amarela preto preta branco branca cinzento cinzenta dourado dourada grande grandes enorme enormes pequeno pequena pequenos pequenas longe distante distância horizonte meio centro esquerda direita canto céu chão terra paisagem cena vista natureza ar luz luzes sombra sombras reflexo reflexos refletido refletida
 sentado sentada de pé a voar voar nadar a nadar navegar andar a andar correr dormir a dormir olhar a olhar ler a ler flutuar cair nascer pôr
 desenha desenho desenhar faz fazer cria criar imagem fundo ecrã bloqueio quero queria gostava podes me mim algo coisa por favor`) {
		m[w] = true
	}
	return m
}()

var wishSizes = map[string]float64{"huge": 1.45, "giant": 1.45, "enormous": 1.45, "big": 1.25, "large": 1.25, "tall": 1.2, "enorme": 1.45, "enormes": 1.45, "gigante": 1.45, "grande": 1.25, "grandes": 1.25, "alto": 1.2, "alta": 1.2,
	"tiny": 0.55, "small": 0.7, "little": 0.75, "pequeno": 0.7, "pequena": 0.7, "pequenos": 0.7, "pequenas": 0.7, "minúsculo": 0.55, "minúscula": 0.55}

// how many "trees" are, when nobody says
var wishMany = map[string]int{"tree": 5, "baretree": 4, "fir": 7, "palm": 3, "cactus": 4, "daisy": 11, "tulip": 9, "sunflower": 7, "fern": 3, "mushroom": 5, "birds": 7, "fish": 7, "house": 4, "sheep": 4, "lamp": 4, "reeds": 4, "balloon": 4, "planet": 3, "heart": 5, "fence": 1, "books": 1, "elephant": 2, "horse": 2, "penguin": 4, "duck": 3, "bicycle": 1, "bench": 1, "castle": 1, "ship": 2}

var wishOne = map[string]bool{"cactus": true, "grass": true, "books": true, "gaivotas": false, "lens": true, "lápis": true}

func wishPlural(word string) bool {
	switch word {
	case "children", "people", "mice", "geese", "men", "women", "snowmen", "crianças", "cacti", "flock":
		return true
	}
	return strings.HasSuffix(word, "s") && !wishOne[word] && !strings.HasSuffix(word, "ss")
}

// readWish finds in somebody's words what to draw.
func readWish(text string) wish {
	w := wish{Sky: map[string]bool{}}
	text = wishAsked.ReplaceAllString(" "+strings.TrimSpace(text), " ")
	low := strings.ReplaceAll(strings.ToLower(text), "’", "'")
	words := wishWord.FindAllString(low, -1)
	n, size, far, side, dark, said := 0, 1.0, false, 0, false, 0
	thing := func(id, word string) {
		many := n
		if many == 0 {
			many = 1
			if wishPlural(word) {
				many = max(3, wishMany[id])
				if m, ok := wishMany[id]; ok {
					many = m
				}
			}
		}
		if t := w.thing(id); t != nil { // ("the cat looks at the moon; the cat is black": one cat)
			t.N = max(t.N, many)
			t.Size *= size
		} else if len(w.Things) < 9 {
			w.Things = append(w.Things, wishThing{ID: id, N: min(many, 12), Size: size, Far: far, Side: side})
		}
		n, size, far, side = 0, 1, false, 0
	}
	put := func(id, word string) {
		said++
		kind, what, two := strings.Cut(id, ":")
		switch {
		case !two:
			thing(id, word)
			return
		case kind == "ground":
			if !w.on(what) {
				w.Ground = append(w.Ground, what)
			}
		case what == "night" || what == "dusk" || what == "dawn" || what == "day":
			w.Time = what
		case what == "moon":
			if w.Moon == "" {
				w.Moon = "full"
			}
		case what == "crescent":
			w.Moon = "crescent"
		default:
			w.Sky[what] = true
		}
		n, size = 0, 1
	}
	for i := 0; i < len(words); i++ {
		took := false
		for k := min(4, len(words)-i); k >= 2; k-- { // the longest name first: "hot air balloon", "a bare tree"
			name := strings.Join(words[i:i+k], " ")
			if id := drawPairs[name]; id != "" {
				head := words[i+k-1] // the word that says one or more: "hot air balloons", but "a vase of flowers"
				if regexp.MustCompile(` (?:of|with|de|com|a|à) `).MatchString(name) {
					head = words[i]
				}
				put(id, head)
				i += k - 1
				took = true
				break
			}
		}
		if took {
			continue
		}
		word := words[i]
		// ("the light of the moon", "a light house": names go before what words say otherwise)
		if id := drawBook[word]; id != "" {
			if word == "waves" && len(w.Things) > 0 && w.on("sea") {
				continue
			}
			put(id, word)
			continue
		}
		if v, err := strconv.Atoi(word); err == nil && v > 0 {
			n = min(v, 12)
			continue
		}
		if m := drawNumbers[word]; m > 0 && !(m == 1 && word != "one" && word != "um" && word != "uma" && word != "1") {
			n = m
			continue
		}
		if k := wishSizes[word]; k > 0 {
			size = k
			continue
		}
		switch word {
		case "dark", "darkness", "escuro", "escura", "escuridão":
			dark = true
		case "distant", "distance", "far", "longe", "distante", "distância":
			if t := len(w.Things); t > 0 && word != "distant" && word != "distante" {
				w.Things[t-1].Far = true
			} else {
				far = true
			}
		case "left", "esquerda":
			if t := len(w.Things); t > 0 {
				w.Things[t-1].Side = -1
			}
		case "right", "direita":
			if t := len(w.Things); t > 0 {
				w.Things[t-1].Side = 1
			}
		case "reading":
			if w.thing("openbook") == nil && w.thing("person") != nil {
				w.Things = append(w.Things, wishThing{ID: "openbook", N: 1, Size: 1})
			}
		case "waterfront", "harbour", "harbor", "port", "porto":
			put("ground:sea", word)
		default:
			if utf8.RuneCountInString(word) > 2 && !wishPlain[word] && !strings.HasSuffix(word, "ly") && !petHas(w.Missing, word) && len(w.Missing) < 8 {
				w.Missing = append(w.Missing, word)
			}
		}
	}
	if dark && w.Time == "" {
		w.Time = "night"
	}
	if said == 0 {
		w.Time = ""
	}
	return w
}

// settle puts in what a wish leaves open: a boat needs water, a candle a
// table, stars a night. What somebody asked for is never taken away.
func (w *wish) settle(r *rand.Rand) {
	has := func(ids ...string) bool {
		for _, id := range ids {
			if w.thing(id) != nil {
				return true
			}
		}
		return false
	}
	ground := func(g string) {
		if len(w.Ground) == 0 {
			w.Ground = []string{g}
		}
	}
	table, others := 0, 0
	for _, t := range w.Things {
		if drawPart[t.ID].where == atTable {
			table++
		} else if drawPart[t.ID].where != atSky {
			others++
		}
	}
	switch {
	case w.on("underwater"):
		w.Ground = []string{"underwater"}
	case w.on("space") || has("planet", "rocket") && len(w.Ground) == 0 && others == 0:
		w.Ground = []string{"space"}
	case table > 0 && !w.on("sea", "beach", "lake", "river", "mountains", "hills", "desert", "forest", "field", "island", "road"):
		w.Ground = []string{"room"}
	case has("fish") && !has("sailboat", "rowboat", "ship", "swan", "duck") && w.on("sea") || has("fish") && len(w.Ground) == 0 && others == 1:
		w.Ground = []string{"underwater"}
	case has("lighthouse", "sailboat", "ship", "whale"):
		if !w.on("sea", "lake", "beach", "river", "island") {
			w.Ground = append([]string{"sea"}, w.Ground...)
		}
	case has("swan", "duck", "rowboat"):
		if !w.on("sea", "lake", "beach", "river", "island") {
			w.Ground = append([]string{"lake"}, w.Ground...)
		}
	}
	// one with an umbrella holds it
	if p, u := w.thing("person"), w.thing("umbrella"); p != nil && u != nil {
		w.Sky["held"] = true
		rest := w.Things[:0:0]
		for _, t := range w.Things {
			if t.ID != "umbrella" {
				rest = append(rest, t)
			}
		}
		w.Things = rest
	}
	switch {
	case has("palm"):
		ground("beach")
	case has("cactus"):
		ground("desert")
	case has("penguin"):
		ground("mountains")
		w.Sky["snowy"] = true
	case has("snowman"):
		ground("field")
		w.Sky["snowy"] = true
	case has("tent", "fire", "bear", "deer"):
		ground([]string{"forest", "mountains"}[r.Intn(2)])
	case has("windmill", "sheep", "horse", "sunflower", "tulip", "daisy", "train", "kite", "balloon"):
		ground("field")
	case has("car", "bicycle") && len(w.Ground) == 0:
		ground("field")
	case has("lamp", "bench"):
		ground("field")
	case has("ghost", "pumpkin"):
		ground("hills")
	case has("elephant"):
		ground("field")
	case has("fern", "mushroom", "hedgehog", "snail"):
		ground("forest")
	}
	ground("hills")
	if w.Time == "" {
		switch {
		case w.Moon != "" || w.is("stars") || w.is("galaxy") || w.is("comet") || w.is("aurora") || w.is("lightning"):
			w.Time = "night"
		case has("owl", "ghost", "pumpkin", "fire", "lantern", "candle", "planet", "rocket", "lamp"), has("lighthouse") && w.is("storm"):
			w.Time = "night"
		case w.is("storm"):
			w.Time = "dusk"
		default:
			w.Time = "day"
		}
	}
	if w.Time == "day" && w.on("desert", "beach") && !w.is("rain") && !w.is("snow") && !w.is("clouds") && !w.is("storm") && !w.is("fog") {
		w.Sky["sun"] = true
	}
	if w.is("storm") {
		w.Sky["clouds"], w.Sky["rain"] = true, !w.is("snow")
	}
	if w.is("snow") {
		w.Sky["snowy"] = true
	}
	if has("ghost", "owl") && w.Moon == "" && w.Time == "night" {
		w.Moon = "full"
	}
}

// says: what is in the drawing, in words, as the owner reads it.
func drawCount(n int) string {
	if w := []string{"", "", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"}; n >= 2 && n < len(w) {
		return w[n]
	}
	return fmt.Sprint(n)
}

func (w *wish) says() string {
	l := []string{}
	for _, t := range w.Things {
		p := drawPart[t.ID]
		if t.ID == "person" && t.N == 1 && w.is("held") {
			l = append(l, "a person with an umbrella")
		} else if t.N == 1 || t.ID == "birds" || t.ID == "reeds" {
			l = append(l, p.name)
		} else {
			l = append(l, drawCount(t.N)+" "+p.many)
		}
	}
	names := map[string]string{"sea": "the sea", "beach": "a beach", "lake": "a lake", "river": "a river", "mountains": "mountains", "hills": "hills", "desert": "dunes", "forest": "a forest", "field": "fields", "city": "a city", "island": "an island",
		"volcano": "a volcano", "waterfall": "a waterfall", "road": "a road", "bridge": "a bridge", "room": "a room", "space": "space", "underwater": "under water"}
	for _, g := range w.Ground {
		if names[g] != "" {
			l = append(l, names[g])
		}
	}
	if w.Moon == "full" {
		l = append(l, "the full Moon")
	} else if w.Moon != "" {
		l = append(l, "the Moon")
	}
	sky := map[string]string{"sun": "the Sun", "stars": "stars", "galaxy": "the Milky Way", "comet": "a shooting star", "aurora": "northern lights", "rainbow": "a rainbow", "clouds": "clouds", "rain": "rain", "snow": "snow", "fog": "mist", "storm": "a storm", "lightning": "lightning", "autumn": "falling leaves"}
	keys := []string{}
	for k, on := range w.Sky {
		if on && sky[k] != "" && !(w.is("storm") && (k == "clouds" || k == "rain")) {
			keys = append(keys, sky[k])
		}
	}
	sort.Strings(keys)
	l = append(l, keys...)
	s := strings.Join(l, ", ")
	if i := strings.LastIndex(s, ", "); i >= 0 {
		s = s[:i] + " and " + s[i+2:]
	}
	if t := map[string]string{"night": ", at night", "dusk": ", at sunset", "dawn": ", at dawn"}[w.Time]; t != "" {
		s += t
	}
	return s
}

// ---------------------------------------------------------------- drawing

type drawing struct {
	*sheet
	w             *wish
	ink, mid, lit float64
	night, snowy  bool
	top, low      float64 // the sky's gray above and at the horizon
	hor           float64
	mx, my, mr    float64 // the Moon or the Sun
	back, base    []float64
	water         [2]float64 // from where to where there is water
	land          float64    // the gray of the ground in front
	placed        [][2]float64
	stand, fly    [][4]float64 // where the things on land and water are, and those in the sky: left, top, right, foot
}

// drawWish draws a wish; seed makes another one of the same.
func drawWish(w wish, seed int64) string { return drawWished(w, seed).svg() }

func (d *drawing) svg() string {
	return fmt.Sprintf(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 %d %d">%s</svg>`, int(sceneW), int(sceneH), d.b.String())
}

func drawWished(w wish, seed int64) *drawing {
	r := rand.New(rand.NewSource(seed*6151 + 17))
	w.Sky = func(m map[string]bool) map[string]bool {
		c := map[string]bool{}
		for k, v := range m {
			c[k] = v
		}
		return c
	}(w.Sky)
	w.Ground = append([]string{}, w.Ground...)
	w.settle(r)
	d := &drawing{sheet: &sheet{r: r}, w: &w}
	d.tones()
	switch w.Ground[0] {
	case "room":
		d.room()
	case "space":
		d.space()
	case "underwater":
		d.under()
	default:
		d.outside()
	}
	return d
}

func (d *drawing) tones() {
	d.night = d.w.Time == "night"
	d.snowy = d.w.is("snowy")
	switch d.w.Time {
	case "night":
		d.ink, d.mid, d.lit, d.top, d.low, d.land = 4, 92, 236, 14, 118, 10
	case "dusk":
		d.ink, d.mid, d.lit, d.top, d.low, d.land = 12, 104, 240, 74, 238, 22
	case "dawn":
		d.ink, d.mid, d.lit, d.top, d.low, d.land = 26, 116, 248, 128, 226, 48
	default:
		d.ink, d.mid, d.lit, d.top, d.low, d.land = 26, 116, 248, 192, 250, 52
	}
	if d.w.is("storm") && d.night {
		d.top, d.low = 26, 128
	} else if d.w.is("storm") {
		d.top, d.low = d.top*0.55, d.low*0.72
	} else if d.snowy && !d.night {
		d.top, d.low = 132, 206
	} else if d.w.is("rain") && !d.night {
		d.top, d.low = d.top*0.72, d.low*0.86
	}
	if d.snowy {
		d.land = map[bool]float64{true: 214, false: 250}[d.night]
	}
}

func (d *drawing) between(f float64) float64 { return d.low + (d.land-d.low)*f } // from the horizon to what is near

// ---- the sky

func (d *drawing) sky() {
	d.sheet.sky(0, d.hor+4, d.top, d.low)
	d.rect(0, d.hor+2, sceneW, 260, d.low) // (a hill's line may lie lower than the horizon)
	cover := d.w.is("clouds") || d.w.is("storm") || d.w.is("rain") || d.w.is("snow") || d.w.is("fog")
	if d.w.is("galaxy") {
		x0, slope := d.in(250, 750), d.in(-0.6, 0.6)
		for range 1100 {
			y := d.in(-20, d.hor-40)
			d.star(x0+(y-d.hor/2)*slope+d.r.NormFloat64()*85, y, d.in(0.6, 1.6), d.in(0.15, 0.6))
		}
	}
	if d.night && (!cover || d.w.is("stars")) || d.w.is("stars") {
		for range 230 {
			f := math.Pow(d.r.Float64(), 1.3)
			d.star(d.in(0, sceneW), f*(d.hor-30), 0.9+2.6*math.Pow(d.r.Float64(), 6), (0.95-f*0.55)*d.in(0.5, 1))
		}
	}
	if d.w.is("aurora") {
		for c := range 2 {
			a, b, y0 := d.in(0, 6), d.in(0, 6), 200+float64(c)*170+d.in(-40, 40)
			for i := range 100 {
				x := float64(i) * 10
				y := y0 + 90*math.Sin(a+x/210) + 26*math.Sin(b+x/63)
				h := 210 + 90*math.Sin(b+x/120) + 40*math.Sin(a+x/37)
				for j := range 6 {
					g := float64(j) / 6
					fmt.Fprintf(&d.b, `<rect x="%.0f" y="%.1f" width="10.5" height="%.1f" fill="#ffffff" opacity="%.3f"/>`, x, y-h*(1-g)*0.8, h*(1-g), 0.075)
				}
			}
		}
	}
	switch {
	case d.w.Moon != "" || d.night && d.w.is("moon"):
		phase := 0.5
		if d.w.Moon == "crescent" {
			phase = []float64{0.13, 0.87}[d.r.Intn(2)]
		}
		for i := 30; i > 0 && d.night; i-- {
			f := float64(i) / 30
			r := d.mr * (1 + f*f*1.9)
			if phase != 0.5 { // (only a part of it shines: no disc of light behind the dark one)
				r = d.mr * 2.9 * f * f
			}
			d.circle(d.mx, d.my, r, 255, 0.016)
		}
		if phase == 0.5 {
			d.moon(d.mx, d.my, d.mr, phase)
		} else {
			d.crescent(d.mx, d.my, d.mr, phase < 0.5)
		}
	case d.w.is("sun") || (d.w.Time == "dusk" || d.w.Time == "dawn") && !cover:
		for i := 26; i > 0; i-- {
			f := float64(i) / 26
			d.circle(d.mx, d.my, d.mr*(1+f*f*2.2), 255, 0.03)
		}
		d.circle(d.mx, d.my, d.mr, 255, 1)
		if d.w.Time == "day" { // on a light sky it is its edge that shows
			d.b.WriteString(fmt.Sprintf(`<circle cx="%.1f" cy="%.1f" r="%.1f" fill="none" stroke="%s" stroke-width="5"/>`, d.mx, d.my, d.mr, gray(d.mid)))
			for i := range 16 {
				a, l := 2*math.Pi*float64(i)/16, 1.36+0.18*float64(i%2)
				d.line(d.mx+math.Cos(a)*d.mr*1.16, d.my+math.Sin(a)*d.mr*1.16, d.mx+math.Cos(a)*d.mr*l, d.my+math.Sin(a)*d.mr*l, 5, d.mid, 1)
			}
		}
	}
	if d.w.is("rainbow") {
		x, y, r := d.in(420, 580), d.hor+60, 520.0
		for i, g := range []float64{70, 110, 150, 185, 215, 240} {
			q := r - float64(i)*17
			fmt.Fprintf(&d.b, `<path d="M%.1f %.1fA%.1f %.1f 0 0 1 %.1f %.1f" fill="none" stroke="%s" stroke-width="17.5" opacity="0.62"/>`, x-q, y, q, q, x+q, y, gray(g))
		}
	}
	if d.w.is("comet") {
		for i := range 1 + d.r.Intn(2) {
			x, y, l := d.in(380, 820), d.in(140, 380)+float64(i)*150, d.in(190, 300)
			for j := range 22 {
				f := float64(j) / 22
				d.line(x+l*f, y-l*0.52*f, x+l*(f+0.05), y-l*0.52*(f+0.05), 7*(1-f)+0.6, 255, 0.95*(1-f))
			}
			d.star(x, y, 6, 1)
		}
	}
	switch {
	case d.w.is("storm"):
		for range 13 {
			d.cloud(d.in(-60, 1060), d.in(30, 400), d.in(1.5, 2.7), d.in(d.top*0.5, d.top*1.15+16), 1)
		}
	case d.w.is("clouds") || d.w.is("rain") || d.w.is("snow"):
		for i := range 5 {
			g := map[bool]float64{true: d.in(66, 96), false: d.in(238, 253)}[d.night]
			if d.w.is("rain") {
				g = d.top * d.in(0.7, 0.95)
			}
			d.cloud(d.in(0, 200)+float64(i)*190, 110+float64((i*2)%5)*95+d.in(-30, 30), d.in(0.8, 1.5), g, 0.96)
		}
	}
	if d.w.is("lightning") {
		x, y := d.in(300, 700), 330.0
		pts, back := [][2]float64{}, [][2]float64{}
		for i := 0; y < d.hor-10; i++ {
			w := 13 * (1 - float64(i)*0.06)
			pts, back = append(pts, [2]float64{x - w/2, y}), append(back, [2]float64{x + w/2, y})
			x += d.in(-58, 58)
			y += d.in(34, 74)
		}
		for i := len(back) - 1; i >= 0; i-- {
			pts = append(pts, back[i])
		}
		d.shape(pts, 255, 1)
	}
}

func (d *drawing) crescent(x, y, r float64, right bool) {
	m := map[bool]float64{true: 1, false: -1}[right]
	sweep, other := 1, 0
	if !right {
		sweep, other = 0, 1
	}
	_ = m
	fmt.Fprintf(&d.b, `<g transform="rotate(%d %.1f %.1f)"><path d="M%.1f %.1fA%.1f %.1f 0 0 %d %.1f %.1fA%.1f %.1f 0 0 %d %.1f %.1fZ" fill="#fafafa"/></g>`,
		map[bool]int{true: 24, false: -24}[right], x, y, x, y-r, r, r, sweep, x, y+r, r*1.25, r*1.25, other, x, y-r)
}

func (d *drawing) cloud(x, y, k, g, op float64) {
	for _, dark := range []bool{true, false} {
		t, dy := g, 0.0
		if dark {
			t, dy = g*0.86, 11*k
		}
		for _, c := range [][3]float64{{-78, 0, 30}, {-42, -16, 42}, {4, -30, 54}, {50, -14, 42}, {84, 1, 28}} {
			d.circle(x+c[0]*k, y+c[1]*k+dy, c[2]*k, t, op)
		}
		fmt.Fprintf(&d.b, `<rect x="%.1f" y="%.1f" width="%.1f" height="%.1f" fill="%s" opacity="%.2f"/>`, x-78*k, y-4*k+dy, 162*k, 33*k, gray(t), op)
	}
}

// ---- the ground

func (d *drawing) outside() {
	w := d.w
	g := w.Ground[0]
	wet := w.on("sea", "beach", "lake", "river", "island")
	d.hor = map[string]float64{"sea": 780, "beach": 700, "lake": 770, "island": 790, "river": 720, "mountains": 880, "desert": 860, "forest": 960, "city": 1010, "waterfall": 940, "volcano": 900, "bridge": 820}[g]
	if d.hor == 0 {
		d.hor = 860
	}
	// the Moon or the Sun: behind the one thing that the picture is of, where there is one
	d.mx, d.my, d.mr = d.in(240, 760), d.in(250, 360), 96
	only := len(w.Things) == 1 && w.Things[0].N == 1 && !w.Things[0].Far
	front := only && drawPart[w.Things[0].ID].where == atFront
	if w.Time == "dusk" || w.Time == "dawn" {
		d.my, d.mr = d.hor-d.in(60, 170), 128
	}
	if only && !wet && w.Moon == "full" || front && !wet && (w.is("sun") || w.Time == "dusk") {
		d.mx, d.my, d.mr = 500, d.hor-190, 235
	}
	d.sky()
	if d.w.is("fog") {
		d.low = d.low*0.6 + 100
	}
	d.back, d.base = nil, nil
	for i, k := range w.Ground { // what is far first
		if i > 0 && (k == "mountains" || k == "hills" || k == "forest" || k == "city" || k == "volcano") {
			d.far(k)
		}
	}
	switch g {
	case "sea", "beach", "island":
		d.sea()
	case "lake":
		d.lake()
	case "river":
		d.river()
	case "mountains":
		d.ridges()
	case "volcano":
		d.volcano()
	case "waterfall":
		d.waterfall()
	case "desert":
		d.dunes()
	case "forest":
		d.forest()
	case "city":
		d.city()
	case "bridge":
		d.bridge()
	default:
		d.hills()
	}
	if w.on("bridge") && g != "bridge" && d.water[1] > 0 {
		d.span(d.hor + 26)
	}
	if w.on("road") {
		d.road()
	}
	if d.w.is("fog") {
		for i := range 3 {
			d.mist(d.hor-160+float64(i)*120, 200+float64(i)*150, map[bool]float64{true: 150, false: 252}[d.night])
		}
	}
	d.things()
	d.weather()
}

func lineAt(h []float64, x float64) float64 {
	f := math.Max(0, math.Min(float64(len(h)-1), x/sceneW*float64(len(h)-1)))
	i := int(f)
	if i >= len(h)-1 {
		return h[len(h)-1]
	}
	return h[i] + (h[i+1]-h[i])*(f-float64(i))
}

func (d *drawing) far(k string) {
	switch k {
	case "mountains", "volcano":
		d.sheet.land(d.ridge(d.hor-150, 130, 0.5), d.between(0.2))
		d.peaks(d.ridge(d.hor-70, 90, 0.5), d.between(0.36))
	case "hills":
		d.sheet.land(d.curve(d.hor-70, 34), d.between(0.24))
	case "forest":
		d.firs(d.hor+10, 120, d.between(0.45))
	case "city":
		d.skyline(d.hor+6, 0.62, d.between(0.4))
	}
}

func (d *drawing) peaks(h []float64, g float64) {
	d.sheet.land(h, g)
	if !d.snowy {
		return
	}
}

func (d *drawing) hills() {
	meadow := d.w.on("field")
	n := 3
	for i := range n {
		f := float64(i) / float64(n)
		amp := 46.0
		if meadow {
			amp = 20
		}
		h := d.curve(d.hor-20+f*150, amp)
		d.sheet.land(h, d.between(0.18+f*0.42))
		if d.w.is("fog") {
			d.mist(d.hor+f*150, 190, 250)
		}
		d.back = h
	}
	d.front(1090, 24)
}

// front is the ground that is near: what is in front stands on its edge.
func (d *drawing) front(y, amp float64) {
	d.base = d.curve(y, amp)
	d.sheet.land(d.base, d.land)
	if d.snowy {
		return
	}
	g := d.land
	for x := d.in(0, 8); x < sceneW; x += d.in(7, 19) { // its grass
		y0, h := lineAt(d.base, x)+6, d.in(10, 27)
		b := d.in(-9, 9)
		d.shape([][2]float64{{x - 2, y0}, {x + b, y0 - h}, {x + 2.4, y0}}, g, 1)
	}
}

func (d *drawing) ridges() {
	const n = 4
	for i := range n {
		f := float64(i) / n
		h := d.ridge(d.hor-190+f*250, 165-f*70, 0.52-f*0.04)
		d.sheet.land(h, d.between(0.14+f*0.5))
		if d.snowy || i < 2 && !d.night { // snow on the tops
			d.caps(h, d.between(0.14+f*0.5), 74-f*30)
		}
		d.mist(d.hor-80+f*250, 170, map[bool]float64{true: 150, false: 250}[d.night])
		d.back = h
	}
	d.back = d.curve(d.hor+130, 20)
	d.sheet.land(d.back, d.between(0.8))
	d.front(1130, 22)
}

// caps lays snow on the tops of a range.
func (d *drawing) caps(h []float64, g, deep float64) {
	white := map[bool]float64{true: 206, false: 255}[d.night]
	top := h[0]
	for _, y := range h {
		top = math.Min(top, y)
	}
	line := top + deep*1.15
	for i := 0; i < len(h); {
		if h[i] >= line {
			i++
			continue
		}
		j := i
		for j < len(h) && h[j] < line {
			j++
		}
		pts, under := [][2]float64{}, [][2]float64{}
		for k := i; k < j; k++ {
			x := sceneW * float64(k) / float64(len(h)-1)
			pts = append(pts, [2]float64{x, h[k]})
			drop := (line - h[k]) * (0.72 + 0.28*float64(k%3-1))
			under = append(under, [2]float64{x, h[k] + math.Max(0, drop)})
		}
		for k := len(under) - 1; k >= 0; k-- {
			pts = append(pts, under[k])
		}
		d.shape(pts, white, 0.92)
		i = j
	}
}

func (d *drawing) dunes() {
	for i := range 4 {
		f := float64(i) / 4
		h := d.curve(d.hor-30+f*210, 48+f*20)
		g := d.between(0.16 + f*0.5)
		d.sheet.land(h, g)
		for j := 1; j < 5+i*3; j++ {
			y := float64(j*j)*1.8 + float64(j)*(9+f*13)
			d.b.WriteString(`<polyline fill="none" stroke="` + gray(g+16-float64(j%2)*28) + `" stroke-width="2" opacity="0.55" points="`)
			for k := 0; k < len(h); k += 2 {
				fmt.Fprintf(&d.b, "%.1f,%.1f ", sceneW*float64(k)/float64(len(h)-1), h[k]+y+3*math.Sin(float64(k)*0.7+float64(j)))
			}
			d.b.WriteString(`"/>`)
		}
		d.back = h
	}
	d.base = d.curve(1100, 26)
	d.sheet.land(d.base, d.land)
}

func (d *drawing) forest() {
	for i := range 4 {
		f := float64(i) / 4
		d.firs(d.hor-250+f*330, 210+f*170, d.between(0.12+f*0.62))
		g := d.between(0.12 + f*0.62)
		d.mist(d.hor-210+f*330, 230, g+(math.Max(d.low, 120)-g)*0.55)
	}
	d.back = d.curve(d.hor+110, 18)
	d.sheet.land(d.back, d.between(0.82))
	d.front(1120, 20)
	for _, x := range []float64{d.in(-10, 40), d.in(960, 1010)} { // two trees that frame it
		d.fir(x, 1185, d.in(740, 880), map[bool]float64{true: d.ink, false: d.land}[d.snowy])
	}
}

func (d *drawing) skyline(y, k, g float64) {
	for x := d.in(-60, 0); x < sceneW; {
		w, h := d.in(64, 140)*(0.6+k*0.4), d.in(190, 520)*k
		d.rect(x, y-h, w, h+200, g)
		if d.r.Intn(3) == 0 {
			d.line(x+w/2, y-h, x+w/2, y-h-d.in(30, 80)*k, 3, g, 1)
		}
		for wy := y - h + 18; k > 0.7 && wy < y-20; wy += 32 {
			for wx := x + 12; wx < x+w-18; wx += 24 {
				if d.r.Float64() < map[bool]float64{true: 0.36, false: 0.2}[d.night] {
					d.rect(wx, wy, 10, 15, map[bool]float64{true: 244, false: 226}[d.night])
				}
			}
		}
		x += w + d.in(0, 14)
	}
}

func (d *drawing) city() {
	d.skyline(d.hor-30, 0.9*0.77, d.between(0.24))
	d.mist(d.hor-330, 320, d.low)
	d.skyline(d.hor+30, 0.99, d.between(0.62))
	d.back = d.curve(1080, 0)
	d.base = d.curve(1150, 0)
	d.rect(0, 1040, sceneW, sceneH-1040, d.between(0.75))
	d.rect(0, 1140, sceneW, sceneH-1140, d.land)
	for x := d.in(20, 60); x < sceneW && !d.snowy; x += 150 { // the street's line
		d.rect(x, 1246, 80, 8, d.land+60)
	}
}

// glitter is light on water under the Moon or the Sun, or where there is none everywhere a little.
func (d *drawing) glitter(y0, y1 float64) {
	if d.w.Moon != "" || d.w.is("sun") || d.w.Time == "dusk" || d.w.Time == "dawn" {
		for range 520 {
			f := math.Pow(d.r.Float64(), 1.3)
			y, spread := y0+4+f*(y1-y0), 34+f*170
			x := d.mx + d.r.NormFloat64()*spread*0.55
			w := (6 + f*42) * d.in(0.5, 1.2)
			d.line(x-w, y, x+w, y, 1.4+f*4, 252, math.Max(0.12, 0.95-math.Abs(x-d.mx)/(spread*1.7)))
		}
	}
	for range 190 {
		f := d.r.Float64()
		y, x, w := y0+6+f*(y1-y0), d.in(0, sceneW), 10+f*58
		d.line(x-w, y, x+w, y, 1+f*2.6, map[bool]float64{true: 118, false: 246}[d.night || d.w.is("storm")], 0.5)
	}
}

func (d *drawing) seaTone() (float64, float64) {
	if d.night || d.w.is("storm") {
		return d.low * 0.62, 14
	}
	if d.w.Time == "dusk" {
		return 168, 44
	}
	return 196, 92
}

func (d *drawing) sea() {
	a, b := d.seaTone()
	d.sheet.sky(d.hor, sceneH, a, b)
	d.water = [2]float64{d.hor, sceneH}
	d.glitter(d.hor, sceneH)
	if d.w.is("storm") {
		for i := range 5 {
			f := float64(i) / 4
			y := d.hor + 60 + f*430
			h := make([]float64, 81)
			p := d.in(0, 6)
			for k := range h {
				t := math.Mod(float64(k)/80*(6-f*3)+p, 1)
				h[k] = y - (22+f*52)*math.Pow(1-math.Abs(2*t-1), 1.6)
			}
			g := a + (b-a)*f
			d.sheet.land(h, g*0.9)
			for k := 1; k < len(h)-1; k++ { // foam on the tops
				if h[k] < h[k-1] && h[k] <= h[k+1] {
					x := sceneW * float64(k) / 80
					for range 16 {
						at := x + d.in(-34, 40)
						d.circle(at, lineAt(h, at)+d.in(-3, 8), d.in(1.2, 3.8), 246, 0.9)
					}
				}
			}
		}
	}
	switch {
	case d.w.on("beach"):
		sand := map[bool]float64{true: 132, false: 236}[d.night]
		h := make([]float64, 81)
		p := d.in(0, 6)
		for k := range h {
			h[k] = 960 + 70*math.Sin(p+float64(k)/80*2.6) + 8*math.Sin(float64(k)/5)
		}
		foam := make([]float64, 81)
		for k := range foam {
			foam[k] = h[k] - 16 - 6*math.Sin(float64(k)/3)
		}
		d.sheet.land(foam, 255)
		d.sheet.land(h, sand)
		for range 420 {
			x := d.in(0, sceneW)
			d.circle(x, d.in(lineAt(h, x)+14, sceneH), d.in(0.8, 2), sand*0.62, 0.7)
		}
		d.back = make([]float64, 81)
		d.base = make([]float64, 81)
		for k := range h {
			d.back[k], d.base[k] = h[k]+50, 1180
		}
		d.water[1] = 930
	case d.w.on("island") || d.onShore():
		// an island where the things that need land stand, or a cliff at the side
		x0, wide, y := 500.0, 330.0, d.hor+150
		if !d.w.on("island") {
			x0, wide = []float64{255, 745}[d.r.Intn(2)], 250
			if d.w.Moon != "" || d.w.is("sun") {
				x0 = map[bool]float64{true: 745, false: 255}[d.mx < 500]
			}
		}
		g := map[bool]float64{true: d.ink + 6, false: 58}[d.night]
		if d.snowy {
			g = d.land
		}
		h := make([]float64, 81)
		for k := range h {
			x := sceneW * float64(k) / 80
			t := (x - x0) / wide
			h[k] = y + 60
			if math.Abs(t) < 1 {
				h[k] = y + 16 - 96*math.Pow(math.Cos(t*math.Pi/2), 0.75) + 4*math.Sin(x/17)
			}
		}
		pts := [][2]float64{}
		for k := range h {
			if x := sceneW * float64(k) / 80; math.Abs(x-x0) < wide {
				pts = append(pts, [2]float64{x, h[k]})
			}
		}
		pts = append(pts, [2]float64{x0 + wide + 18, y + 26}, [2]float64{x0, y + 40}, [2]float64{x0 - wide - 18, y + 26})
		d.shape(pts, g, 1)
		for range 44 { // where the water breaks on it
			x := x0 + d.in(-1, 1)*wide
			d.line(x-d.in(8, 26), y+32+d.in(-6, 12), x+d.in(8, 26), y+32+d.in(-6, 12), 3, 248, 0.8)
		}
		d.back, d.base = h, h
		d.placed = [][2]float64{{0, x0 - wide*0.62}, {x0 + wide*0.62, sceneW}}
	}
}

// onShore: something stands on land in a picture of the sea.
func (d *drawing) onShore() bool {
	for _, t := range d.w.Things {
		if at := drawPart[t.ID].where; at == atLand || at == atFront {
			return true
		}
	}
	return false
}

func (d *drawing) lake() {
	// the other shore, and the same again in the water
	from := d.b.Len()
	if !d.w.on("mountains", "forest", "city", "hills") {
		if d.r.Intn(2) == 0 {
			d.sheet.land(d.ridge(d.hor-150, 110, 0.5), d.between(0.2))
		}
		d.sheet.land(d.curve(d.hor-60, 26), d.between(0.36))
	}
	d.firs(d.hor-14, 86, d.between(0.6))
	shore := d.b.String()[from:]
	a, b := d.seaTone()
	d.sheet.sky(d.hor, sceneH, a, b)
	fmt.Fprintf(&d.b, `<g opacity="0.34" transform="translate(0 %.1f) scale(1 -0.62)">`, d.hor*1.62)
	d.b.WriteString(strings.ReplaceAll(shore, fmt.Sprintf("%.1f", sceneH+5), fmt.Sprintf("%.1f", d.hor)))
	d.b.WriteString("</g>")
	// (below the reflected land the water again, a little over it: still water)
	d.water = [2]float64{d.hor, 1160}
	d.glitter(d.hor, sceneH)
	d.line(0, d.hor+1, sceneW, d.hor+1, 4, 250, 0.7)
	d.back = d.curve(d.hor-6, 0)
	h := d.curve(1230, 18)
	for k := range h { // the shore on this side, higher at one edge
		t := float64(k) / 80
		h[k] -= 120 * math.Pow(t, 2.4)
	}
	if d.r.Intn(2) == 0 {
		for i, j := 0, len(h)-1; i < j; i, j = i+1, j-1 {
			h[i], h[j] = h[j], h[i]
		}
	}
	d.base = h
	d.sheet.land(h, d.land)
	if !d.snowy {
		for range 3 {
			x := d.in(60, 940)
			d.put("reeds", x, lineAt(h, x)+8, d.in(1.1, 1.7), d.land, 0)
		}
	}
}

func (d *drawing) river() {
	d.hills()
	a, _ := d.seaTone()
	g := math.Max(a, map[bool]float64{true: 150, false: 244}[d.night])
	left, right := [][2]float64{}, [][2]float64{}
	p := d.in(0, 6)
	for i := 0; i <= 40; i++ {
		f := float64(i) / 40
		y := d.hor + 60 + f*(sceneH-d.hor-55)
		x := 500 + 190*math.Sin(p+f*4.2)*(0.35+f*0.65)
		w := 7 + 150*math.Pow(f, 1.7)
		left, right = append(left, [2]float64{x - w, y}), append(right, [2]float64{x + w, y})
	}
	for i := len(right) - 1; i >= 0; i-- {
		left = append(left, right[i])
	}
	d.shape(left, g, 1)
	d.water = [2]float64{1120, 1290}
}

func (d *drawing) road() {
	pts, right := [][2]float64{}, [][2]float64{}
	p, y0 := d.in(0, 6), d.hor+40
	if d.back != nil {
		y0 = lineAt(d.back, 500+150*math.Sin(p)*0.3) + 2
	}
	g := map[bool]float64{true: 104, false: 224}[d.night]
	if d.snowy {
		g = 176
	}
	at := func(f float64) (float64, float64, float64) {
		return 500 + 150*math.Sin(p+f*3.4)*(0.3+f*0.7), y0 + f*(sceneH+10-y0), 5 + 165*math.Pow(f, 1.8)
	}
	for i := 0; i <= 40; i++ {
		x, y, w := at(float64(i) / 40)
		pts, right = append(pts, [2]float64{x - w, y}), append(right, [2]float64{x + w, y})
	}
	for i := len(right) - 1; i >= 0; i-- {
		pts = append(pts, right[i])
	}
	d.shape(pts, g, 1)
	for i := range 11 {
		f := 0.2 + float64(i)*0.075
		x, y, w := at(f)
		x2, y2, _ := at(f + 0.03)
		d.line(x, y, x2, y2, math.Max(1.5, w*0.05), d.land, 0.8)
	}
}

func (d *drawing) volcano() {
	x, y := d.in(400, 600), d.hor-430
	for i := range 16 {
		f := float64(i)
		d.circle(x+f*15*math.Sin(f*0.4+1)+f*9, y-24-f*21, 30+f*8, map[bool]float64{true: 128 - f*3, false: 150 + f*4}[d.night], 0.5-f*0.018)
	}
	p := &pen{s: d.sheet, night: d.night}
	p.glow(x, y, 260)
	d.shape([][2]float64{{x - 480, d.hor + 60}, {x - 210, d.hor - 160}, {x - 62, y + 6}, {x - 30, y + 18}, {x + 24, y + 14}, {x + 60, y}, {x + 200, d.hor - 170}, {x + 500, d.hor + 60}}, d.between(0.5), 1)
	for i, l := range []float64{-34, 2, 38} { // what runs down
		pts := fmt.Sprintf("M%.1f %.1f", x+l*0.6, y+16)
		cx, cy := x+l*0.6, y+16
		for range 7 {
			cx += l*0.35 + d.in(-14, 14)
			cy += d.in(26, 46) * (1 - 0.2*float64(i%2))
			pts += fmt.Sprintf("L%.1f %.1f", cx, cy)
		}
		fmt.Fprintf(&d.b, `<path d="%s" fill="none" stroke="#ffffff" stroke-width="7" opacity="0.92"/>`, pts)
	}
	d.back = d.curve(d.hor+80, 26)
	d.sheet.land(d.back, d.between(0.78))
	d.front(1100, 24)
}

func (d *drawing) waterfall() {
	g, x := d.between(0.6), 500+d.in(-60, 60)
	rock := func(m float64) {
		pts := [][2]float64{}
		for i := 0; i <= 14; i++ {
			f := float64(i) / 14
			pts = append(pts, [2]float64{x + m*(112+20*math.Sin(f*9)+d.in(-9, 9)+f*26), 360 + f*640})
		}
		pts = append(pts, [2]float64{x + m*700, 1010}, [2]float64{x + m*700, 300}, [2]float64{x + m*340, 322})
		d.shape(pts, g, 1)
		for range 16 {
			px, py := x+m*d.in(170, 480), d.in(400, 960)
			d.line(px, py, px+d.in(-12, 12), py+d.in(30, 80), 4, g-26, 0.8)
		}
	}
	d.rect(x-150, 372, 300, 650, 236)
	rock(-1)
	rock(1)
	for range 150 {
		px, py := x+d.in(-116, 116), d.in(370, 940)
		d.line(px, py, px+d.in(-3, 3), py+d.in(40, 130), d.in(1.5, 4), d.in(150, 205), 0.75)
	}
	a, b := d.seaTone()
	d.sheet.sky(985, sceneH, a, b)
	for i := range 60 {
		d.circle(x+d.r.NormFloat64()*90, 985+d.in(-34, 22), d.in(10, 36), 252, 0.32+float64(i%3)*0.1)
	}
	d.mx = x
	d.glitter(1000, sceneH)
	d.water = [2]float64{1040, 1240}
	d.back = d.curve(330, 0)
	for k := range d.back {
		if px := sceneW * float64(k) / 80; math.Abs(px-x) < 260 {
			d.back[k] = 326
		} else {
			d.back[k] = 312
		}
	}
	for _, m := range []float64{-1, 1} {
		for i := 0; i < 4 && len(d.w.Things) == 0; i++ {
			d.fir(x+m*(190+float64(i)*78+d.in(-14, 14)), 334, d.in(110, 210), d.between(0.82))
		}
	}
	d.base = d.curve(1260, 14)
	d.sheet.land(d.base, d.land)
}

// span is a stone bridge from edge to edge, its feet in the water at y.
func (d *drawing) span(y float64) {
	g := d.between(0.86)
	up := func(x float64) float64 { return y - 128 - 62*math.Cos((x-500)/500*math.Pi/2) }
	s := fmt.Sprintf("M-10 %.1f", y+10)
	s += fmt.Sprintf("L-10 %.1fQ500 %.1f 1010 %.1fL1010 %.1f", up(0), up(500)-62, up(1000), y+10)
	for _, a := range []float64{840, 500, 160} {
		r := map[float64]float64{840: 118, 500: 150, 160: 118}[a]
		s += fmt.Sprintf("L%.1f %.1fA%.1f %.1f 0 0 0 %.1f %.1f", a+r, y+10, r, r*0.92, a-r, y+10)
	}
	fmt.Fprintf(&d.b, `<path d="%sZ" fill="%s"/>`, s, gray(g))
	fmt.Fprintf(&d.b, `<path d="M-10 %.1fQ500 %.1f 1010 %.1f" fill="none" stroke="%s" stroke-width="9"/>`, up(0)+18, up(500)-44, up(1000)+18, gray(g+44))
	d.back = make([]float64, 81)
	for k := range d.back {
		t := float64(k) / 80
		d.back[k] = (1-t)*(1-t)*up(0) + 2*t*(1-t)*(up(500)-62) + t*t*up(1000) + 4
	}
}

func (d *drawing) bridge() {
	d.sheet.land(d.curve(d.hor-60, 26), d.between(0.3))
	a, b := d.seaTone()
	d.sheet.sky(d.hor, sceneH, a, b)
	d.water = [2]float64{d.hor + 40, 1180}
	d.glitter(d.hor, sceneH)
	d.span(d.hor + 26)
	d.base = d.curve(1270, 14)
	d.sheet.land(d.base, d.land)
}

// ---- other places

func (d *drawing) room() {
	w := d.w
	const wx, wy, ww, wh = 210.0, 170.0, 580.0, 610.0
	sky := w.Moon != "" || len(w.Sky) > 0 || w.on("room") && !w.empty()
	d.hor, d.mx, d.my, d.mr = wy+wh, d.in(360, 640), d.in(300, 420), 74
	if sky {
		d.sky()
		d.sheet.land(d.curve(wy+wh-90, 22), d.between(0.6))
		d.weather()
	}
	wall := map[string]float64{"night": 46, "dusk": 96, "dawn": 206}[w.Time]
	if wall == 0 {
		wall = 214
	}
	d.rect(-5, -5, sceneW+10, wy+5, wall)
	d.rect(-5, wy-1, wx+5, wh+2, wall)
	d.rect(wx+ww, wy-1, sceneW, wh+2, wall)
	d.rect(-5, wy+wh, sceneW+10, sceneH, wall)
	frame := map[bool]float64{true: 14, false: 250}[d.night]
	edge := map[bool]float64{true: 92, false: 60}[d.night]
	for _, r := range [][4]float64{{wx - 22, wy - 22, ww + 44, 22}, {wx - 22, wy + wh, ww + 44, 22}, {wx - 22, wy, 22, wh}, {wx + ww, wy, 22, wh}, {wx + ww/2 - 7, wy, 14, wh}, {wx, wy + wh*0.42 - 7, ww, 14}} {
		d.rect(r[0], r[1], r[2], r[3], frame)
	}
	fmt.Fprintf(&d.b, `<rect x="%.0f" y="%.0f" width="%.0f" height="%.0f" fill="none" stroke="%s" stroke-width="4"/>`, wx-22, wy-22, ww+44, wh+44, gray(edge))
	d.rect(wx-48, wy+wh+20, ww+96, 20, frame)
	fmt.Fprintf(&d.b, `<rect x="%.0f" y="%.0f" width="%.0f" height="20" fill="none" stroke="%s" stroke-width="4"/>`, wx-48, wy+wh+20, ww+96, gray(edge))
	cloth := map[bool]float64{true: 78, false: 176}[d.night]
	for _, m := range []float64{-1, 1} { // curtains
		x := 500 + m*(ww/2+74)
		fmt.Fprintf(&d.b, `<path d="M%.1f 104H%.1fC%.1f 420 %.1f 640 %.1f 880H%.1fC%.1f 640 %.1f 380 %.1f 104Z" fill="%s"/>`, x+m*70, x-m*96, x-m*84, x-m*6, x+m*2, x+m*66, x+m*62, x+m*72, x+m*70, gray(cloth))
		for i := range 4 {
			f := float64(i)
			fmt.Fprintf(&d.b, `<path d="M%.1f 104C%.1f 420 %.1f 640 %.1f 880" fill="none" stroke="%s" stroke-width="4"/>`, x+m*(44-f*36), x+m*(44-f*32), x+m*(50-f*14), x+m*(56-f*13), gray(cloth*0.72))
		}
	}
	d.line(90, 98, 910, 98, 14, edge, 1)
	d.circle(90, 98, 16, edge, 1)
	d.circle(910, 98, 16, edge, 1)
	// the table
	wood := map[bool]float64{true: 24, false: 96}[d.night]
	d.rect(0, 1068, sceneW, sceneH, wood)
	d.rect(0, 1068, sceneW, 12, wood+50)
	for range 26 {
		x, y, l := d.in(-60, sceneW), d.in(1100, sceneH), d.in(80, 320)
		d.line(x, y, x+l, y+d.in(-2, 2), 2.4, wood+22, 0.6)
	}
	d.back = d.curve(1072, 0)
	d.base = d.curve(1140, 0)
	d.things()
}

func (d *drawing) space() {
	d.night, d.ink, d.mid, d.lit = true, 92, 150, 244
	d.rect(0, 0, sceneW, sceneH, 6)
	x0, slope := d.in(250, 750), d.in(-0.5, 0.5)
	for range 900 {
		y := d.in(-20, 1370)
		d.star(x0+(y-675)*slope+d.r.NormFloat64()*130, y, d.in(0.6, 1.6), d.in(0.12, 0.5))
	}
	for range 300 {
		d.star(d.in(0, sceneW), d.in(0, sceneH), 0.9+3*math.Pow(d.r.Float64(), 7), d.in(0.4, 1))
	}
	d.hor, d.mx, d.my, d.mr = sceneH, d.in(260, 740), 330, 110
	if d.w.Moon != "" {
		d.moon(d.mx, d.my, d.mr, 0.5)
	}
	if d.w.is("comet") {
		x, y, l := d.in(250, 500), d.in(500, 700), 420.0
		for j := range 40 {
			f := float64(j) / 40
			d.line(x+l*f, y-l*0.5*f, x+l*(f+0.03), y-l*0.5*(f+0.03), 16*(1-f)+0.6, 255, 0.8*(1-f))
		}
		d.star(x, y, 12, 1)
	}
	if d.w.is("sun") {
		(&pen{s: d.sheet, night: true}).glow(d.mx, d.my, 420)
		d.circle(d.mx, d.my, 90, 255, 1)
	}
	if !(len(d.w.Things) > 0) && d.w.Moon == "" {
		d.w.Things = append(d.w.Things, wishThing{ID: "planet", N: 2, Size: 1.2})
	}
	// ground of a moon, for whoever stands
	d.base = d.curve(1180, 22)
	for _, t := range d.w.Things {
		if at := drawPart[t.ID].where; at != atSky {
			d.sheet.land(d.base, 168)
			for range 18 {
				x := d.in(0, sceneW)
				d.ellipse(x, d.in(1230, 1350), d.in(14, 50), d.in(5, 14), 126, 0.8)
			}
			break
		}
	}
	d.back = d.base
	d.things()
}

func (d *drawing) under() {
	d.night = false
	d.sheet.sky(0, sceneH, 226, 74)
	for range 7 { // light from above
		x, w := d.in(-100, 1000), d.in(40, 120)
		d.shape([][2]float64{{x, 0}, {x + w, 0}, {x + w*2 + 190, 1100}, {x + 60, 1100}}, 255, 0.09)
	}
	d.ink, d.mid, d.lit = 22, 118, 246
	d.base = d.curve(1190, 22)
	d.sheet.land(d.base, 146)
	for i := range 11 {
		x, h := float64(i)*96+d.in(-30, 30), d.in(130, 330)
		y := lineAt(d.base, x) + 10
		for j := range 3 {
			b := d.in(-34, 34)
			fmt.Fprintf(&d.b, `<path d="M%.1f %.1fC%.1f %.1f %.1f %.1f %.1f %.1fC%.1f %.1f %.1f %.1f %.1f %.1fZ" fill="%s"/>`, x+float64(j)*13, y, x+b+30, y-h*0.35, x-b, y-h*0.7, x+b*0.6, y-h*(0.7+float64(j)*0.15),
				x-b+14, y-h*0.62, x+b+44, y-h*0.3, x+float64(j)*13+11, y, gray(38+float64(j)*14))
		}
	}
	for range 26 {
		x, y, r := d.in(60, 940), d.in(120, 1080), d.in(5, 17)
		fmt.Fprintf(&d.b, `<circle cx="%.1f" cy="%.1f" r="%.1f" fill="none" stroke="#ffffff" stroke-width="3" opacity="0.8"/>`, x, y, r)
		d.circle(x-r*0.35, y-r*0.35, r*0.25, 255, 0.9)
	}
	d.back, d.water, d.hor = d.base, [2]float64{260, 1000}, 0
	d.things()
}

// ---- the things

// put draws one of them with its foot at x y; m -1: the other way round.
func (d *drawing) put(id string, x, y, k, ink float64, n int) {
	m := k
	if d.r.Intn(2) == 0 && id != "train" && id != "openbook" {
		m = -k
	}
	d.set(id, x, y, k, m, ink, n)
}

func (d *drawing) set(id string, x, y, k, m, ink float64, n int) {
	fmt.Fprintf(&d.b, `<g transform="translate(%.1f %.1f) scale(%.3f %.3f)">`, x, y, m, k)
	mid := d.mid
	if ink > d.mid-40 {
		mid = ink + 40
	}
	drawPart[id].draw(&pen{s: d.sheet, ink: ink, mid: mid, lit: d.lit, night: d.night, n: n})
	d.b.WriteString("</g>")
}

func (d *drawing) things() {
	w, rows := d.w, map[string][]wishThing{}
	all, solid := 0, 0
	for _, t := range w.Things {
		p := drawPart[t.ID]
		rows[p.where] = append(rows[p.where], t)
		if t.ID != "birds" {
			all += t.N
			if p.where != atSky {
				solid += t.N
			}
		}
	}
	// ---- on the water, far ones first
	l := []wishThing{}
	for _, t := range rows[atWater] {
		for range t.N {
			l = append(l, t)
		}
	}
	d.r.Shuffle(len(l), func(i, j int) { l[i], l[j] = l[j], l[i] })
	y0, y1 := d.water[0]+70, d.water[1]-60
	if y1 > 1200 {
		y1 = 1200
	}
	for i, t := range l {
		p, f := drawPart[t.ID], (float64(i)+0.5)/float64(len(l))
		k := p.h / 100 * t.Size
		if len(l) == 1 {
			f = 0.55
			if t.Far {
				f = 0.05
			}
			k *= 1.5
		} else {
			k *= 0.55 + f*0.75
		}
		if t.Far {
			k *= 0.5
		}
		if d.hor == 0 { // under water: all of the sheet is theirs
			k *= 1.7
		}
		k = math.Min(k, 760/(p.w*100))
		x := 130 + 740*math.Mod(0.31+float64(i)*0.618+d.r.Float64()*0.12, 1)
		if len(l) == 1 {
			x = 500 + d.in(-90, 90)
			if len(d.placed) == 2 { // beside the cliff
				x = map[bool]float64{true: 270, false: 730}[d.placed[0][1] > 300]
				k *= 0.8
			}
		}
		x += float64(t.Side) * 220
		wide := p.w * k * 52
		x = math.Max(wide+20, math.Min(sceneW-wide-20, x))
		y := y0 + f*(y1-y0)
		ink := d.ink
		if !d.night && !w.is("storm") {
			ink += 14
		}
		if d.hor > 0 { // what the water shows of it
			for j := range 9 {
				g := float64(j) / 9
				s := wide * (1 - g*0.4)
				d.line(x-s*d.in(0.4, 1), y+7+float64(j)*6*k, x+s*d.in(0.4, 1), y+7+float64(j)*6*k, 3.2, ink, 0.5-g*0.4)
			}
		}
		d.stand = append(d.stand, [4]float64{x - p.w*k*50, y - 100*k, x + p.w*k*50, y})
		d.put(t.ID, x, y, k, ink, 0)
	}
	// ---- on the land behind, and in front
	d.row(rows[atLand], d.back, true, all)
	front := append(append([]wishThing{}, rows[atFront]...), rows[atTable]...)
	d.row(front, d.base, false, all)
	// ---- in the sky, where nothing on land hides it
	l = l[:0]
	for _, t := range rows[atSky] {
		if t.ID == "birds" {
			l = append(l, wishThing{ID: "birds", N: 1, Size: t.Size * float64(100+t.N)}) // (how many of them: see below)
			continue
		}
		for range t.N {
			l = append(l, t)
		}
	}
	d.r.Shuffle(len(l), func(i, j int) { l[i], l[j] = l[j], l[i] })
	high := d.hor - 90
	if w.on("space") {
		high = 1180
	}
	for i, t := range l {
		p, n, size := drawPart[t.ID], 0, t.Size
		if t.ID == "birds" {
			n = int(math.Round(math.Mod(size, 100)))
			size = 1
		}
		k := p.h / 100 * size * d.in(0.85, 1.1)
		switch {
		case len(l) == 1 && solid == 0:
			k *= 1.75
		case len(l) == 2 && solid == 0:
			k *= 1.4
		case len(l) > 3:
			k *= 0.72
		}
		x := sceneW * (float64(i) + 0.5) / float64(len(l))
		if len(l) == 1 {
			x = 500 + d.in(-60, 60)
			if (w.Moon != "" || w.is("sun")) && math.Abs(d.mx-x) < 260 {
				x = map[bool]float64{true: d.mx - 330, false: d.mx + 330}[d.mx > 500]
			}
		}
		x += float64(t.Side) * 230
		wide := p.h / 100 * 55 * p.w * k / (p.h / 100)
		x = math.Max(wide+30, math.Min(sceneW-wide-30, x+d.in(-24, 24)))
		foot := math.Max(k*108+50, d.in(0.34, 0.62)*high+k*50)
		if len(l) > 1 {
			foot = 130 + k*100 + float64((i*3)%5)/4*math.Max(40, high*0.72-k*100-60)
		} else if solid == 0 {
			foot = high*0.5 + k*52
		}
		ink := d.ink
		if d.night && !w.on("space") {
			ink = 8
		}
		if d.night && (t.ID == "birds" || t.ID == "plane" || t.ID == "kite" || t.ID == "butterfly") {
			ink = 176 // (black on a black sky)
		}
		x, foot, k = d.free(x, foot, k, p, high)
		d.put(t.ID, x, foot, k, ink, n)
	}
}

// free is the place nearest to x and foot where a thing in the sky meets
// nothing else, smaller where it must. ("Two robins and a birch": the birds
// stood behind the crown, 30 Dec 2026.)
func (d *drawing) free(x, foot, k float64, p *part, high float64) (float64, float64, float64) {
	box := func(x, foot, k float64) [4]float64 {
		wide := p.w * k * 50
		return [4]float64{x - wide, foot - 100*k, x + wide, foot}
	}
	meets := func(b [4]float64) bool {
		for _, l := range [][][4]float64{d.stand, d.fly} {
			for _, o := range l {
				if b[0] < o[2]+14 && b[2] > o[0]-14 && b[1] < o[3] && b[3] > o[1]-14 {
					return true
				}
			}
		}
		return false
	}
	bx, by, bk := x, foot, k
	if meets(box(x, foot, k)) {
	look:
		for _, less := range []float64{1, 0.82, 0.66, 0.52, 0.4} {
			near := math.Inf(1)
			kk := k * less
			wide := p.w*kk*50 + 24
			for tx := wide; tx <= sceneW-wide; tx += 20 {
				for ty := kk*104 + 30; ty <= math.Max(high, kk*104+31); ty += 20 {
					if far := math.Hypot(tx-x, ty-foot); far < near && !meets(box(tx, ty, kk)) {
						near, bx, by, bk = far, tx, ty, kk
					}
				}
			}
			if !math.IsInf(near, 1) {
				break look
			}
		}
	}
	d.fly = append(d.fly, box(bx, by, bk))
	return bx, by, bk
}

func (d *drawing) row(ts []wishThing, line []float64, behind bool, all int) {
	if len(ts) == 0 || line == nil {
		return
	}
	type one struct {
		t       wishThing
		k, wide float64
	}
	l, sum := []one{}, 0.0
	// how many share the sheet: flowers and grass don't count, those of the other row do as one
	few, small := 0, map[string]bool{"tulip": true, "daisy": true, "reeds": true, "mushroom": true, "fence": true}
	for _, t := range ts {
		if !small[t.ID] {
			few += t.N
		}
	}
	for _, t := range d.w.Things {
		if at := drawPart[t.ID].where; at != atSky && (at == atLand) != behind && !small[t.ID] {
			few++
			break
		}
	}
	for _, t := range ts {
		p := drawPart[t.ID]
		for i := range t.N {
			k := p.h / 100 * t.Size
			switch {
			case few == 1:
				k *= 1.9
			case few == 2:
				k *= 1.5
			case few <= 4:
				k *= 1.25
			}
			if i > 0 || t.N > 2 {
				k *= d.in(0.82, 1.08)
			}
			if t.Far {
				k *= 0.42
			}
			if behind && few > 1 {
				k *= 0.86
			}
			k = math.Min(k, math.Min(820/(p.w*100), 700.0/100))
			l = append(l, one{t, k, p.w * k * 100})
			sum += p.w * k * 100
		}
	}
	d.r.Shuffle(len(l), func(i, j int) { l[i], l[j] = l[j], l[i] })
	// where there is room: all of the width, or an island's back
	x0, x1 := 40.0, sceneW-40
	if len(d.placed) == 2 {
		x0, x1 = d.placed[0][1], d.placed[1][0]
		for i := range l {
			l[i].k *= 0.8
			l[i].wide *= 0.8
		}
		sum *= 0.8
	}
	room := x1 - x0
	if limit := room * map[bool]float64{true: 1.25, false: 1.0}[len(l) > 5]; sum > limit {
		for i := range l {
			l[i].k *= limit / sum
			l[i].wide *= limit / sum
		}
		sum = limit
	}
	gap := (room - sum) / float64(len(l)+1)
	x := x0 + gap
	if len(l) == 1 {
		free := math.Max(0, gap-60)
		x = x0 + gap + d.in(-0.6, 0.6)*free
		if d.w.Moon == "full" && all == 1 || d.w.Time == "dusk" && all == 1 {
			x = d.mx - l[0].wide/2
		}
		if l[0].t.Side != 0 {
			x = x0 + gap + float64(l[0].t.Side)*free
		}
	}
	for _, o := range l {
		id, cx := o.t.ID, x+o.wide/2
		y := lineAt(line, cx)
		for _, e := range []float64{-0.32, 0.32} { // (not in the air at one side)
			y = math.Max(y, lineAt(line, cx+o.wide*e))
		}
		y += 5 * o.k / 2
		d.stand = append(d.stand, [4]float64{x, y - 100*o.k, x + o.wide, y})
		ink := d.ink
		if behind && !d.night {
			ink = d.ink + 16
		}
		if id == "owl" && d.w.Ground[0] != "room" { // it sits on a branch
			y -= 60
			d.set("owl", cx, y, o.k, o.k, ink, 0)
			fmt.Fprintf(&d.b, `<g transform="translate(%.1f %.1f) scale(%.3f)">`, cx, y+5*o.k, o.k)
			branchShape(&pen{s: d.sheet, ink: ink, mid: d.mid, lit: d.lit, night: d.night})
			d.b.WriteString("</g>")
		} else {
			d.put(id, cx, y, o.k, ink, 0)
			if id == "person" && (d.w.is("rain") || d.w.is("snow") || d.w.is("held")) {
				fmt.Fprintf(&d.b, `<g transform="translate(%.1f %.1f) scale(%.3f)">`, cx, y, o.k)
				umbrellaOver(&pen{s: d.sheet, ink: ink, mid: d.mid, lit: d.lit, night: d.night})
				d.b.WriteString("</g>")
			}
		}
		x += o.wide + gap
	}
}

// ---- what falls

func (d *drawing) weather() {
	if d.w.is("fog") {
		d.sheet.mist(math.Min(1010, d.hor+60), 240, map[bool]float64{true: 150, false: 252}[d.night])
	}
	if d.w.is("rain") {
		for range 430 {
			x, y, l := d.in(-40, sceneW+40), d.in(-40, sceneH), d.in(24, 66)
			d.line(x, y, x-l*0.2, y+l, 1.7, map[bool]float64{true: 220, false: 250}[d.night], d.in(0.25, 0.6))
		}
	}
	if d.w.is("snow") {
		for range 330 {
			f := math.Pow(d.r.Float64(), 3)
			d.circle(d.in(0, sceneW), d.in(0, sceneH), 1.8+f*7, 255, 0.95)
		}
	}
	if d.w.is("autumn") {
		p := &pen{s: d.sheet, ink: d.ink, mid: d.mid, lit: d.lit, night: true}
		for range 46 {
			p.at(func() { leaf(p, d.in(0, 6.28), 24, 8, d.in(d.ink+10, d.mid)) }, d.in(0, sceneW), d.in(200, sceneH-40), d.in(0.7, 1.7))
		}
	}
}
