package main

// A drawing from the owner's words (drawing.go), as a draft in Backgrounds.
//
//	POST /api/backgrounds/draw {way: "here", prompt, seed}   the draft, and: says (one sentence on
//	                       what is in it and what isn't), seed
//	POST /api/backgrounds/export {id}     the picture as a file in the owner's Pictures: {path}
//
// The Kindle reads the words itself. Only words that it doesn't know go to the
// computer's AI, where it is on: one question, "which of these things is the
// same?", with nothing but names of the list as answers. No cloud is asked,
// and without a computer the same picture comes with those words left out.

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"maps"
	"math/rand"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode"
)

type drawn struct {
	Background
	Says string `json:"says"`
	Seed int64  `json:"seed"`
}

const drawKnows = "It knows animals, trees and flowers, boats, houses, the sea, mountains and the sky. Try “A fox in a forest at night”."

func (b *Backgrounds) FromWords(ctx context.Context, prompt string, seed int64) (drawn, error) {
	prompt = strings.TrimSpace(prompt)
	switch {
	case prompt == "":
		return drawn{}, errors.New("Say what the picture should show.")
	case len(prompt) > 1000:
		return drawn{}, errors.New("That is too long: 1000 letters at most.")
	}
	if seed <= 0 {
		seed = 1 + rand.Int63n(99999)
	}
	w := readWish(prompt)
	took := map[string]string{}
	ask := []string{}
	for _, m := range w.Missing {
		if like := drawLike[strings.ToLower(m)]; like != "" {
			took[m] = like
		} else {
			ask = append(ask, m)
		}
	}
	if len(ask) > 0 && b.k.Door != nil && b.k.Door.computer(ctx, false).Ready {
		maps.Copy(took, b.k.Door.drawMeans(ctx, ask))
	}
	left := []string{}
	text := prompt
	for _, m := range w.Missing {
		if took[m] == "" {
			left = append(left, m)
			continue
		}
		text = regexp.MustCompile(`(?i)(^|[^\p{L}])`+regexp.QuoteMeta(m)+`($|[^\p{L}])`).ReplaceAllString(text, "${1}"+took[m]+"${2}")
	}
	if len(took) > 0 { // (read once more with the words that it knows: "three collies" are three dogs)
		w = readWish(text)
	}
	if w.empty() {
		if len(left) == 0 {
			return drawn{}, errors.New("Say what the picture should show. " + drawKnows)
		}
		return drawn{}, errors.New("KindleOS can’t draw " + inQuotes(left) + ". " + drawKnows)
	}
	svg := drawWish(w, seed)
	w.settle(rand.New(rand.NewSource(seed*6151 + 17))) // (as drawWish settles it)
	says := w.says()
	name := bgNameFrom(wishAsked.ReplaceAllString(" "+prompt, ""))
	if len(left) > 0 { // (no "Zeppelin over a lake" where only the lake is)
		name = bgNameFrom(says)
	}
	x, err := b.Add([]byte(svg), Background{Maker: "kindleos", Prompt: prompt, Name: name}, true)
	if err != nil {
		return drawn{}, errors.New("The drawing didn’t work. Try other words.")
	}
	says = strings.ToUpper(says[:1]) + says[1:] + "."
	wrote := func(w string) string { // ("Rita", not "rita")
		if m := regexp.MustCompile(`(?i)` + regexp.QuoteMeta(w)).FindString(prompt); m != "" {
			return m
		}
		return w
	}
	for i, m := range left {
		left[i] = wrote(m)
	}
	for _, m := range slices.Sorted(maps.Keys(took)) {
		says += " “" + wrote(m) + "” is drawn as " + strings.TrimPrefix(took[m], "a ") + "."
	}
	if len(left) > 0 {
		says += " It has no shape for " + inQuotes(left) + ", so that is left out."
	}
	log.Printf("backgrounds: drawn from words: %d things, %d words not known, %d of them explained", len(w.Things), len(left)+len(took), len(took))
	return drawn{x, says, seed}, nil
}

func inQuotes(l []string) string {
	s := ""
	for i, w := range l {
		if i > 0 && i == len(l)-1 {
			s += " and "
		} else if i > 0 {
			s += ", "
		}
		s += "“" + w + "”"
	}
	return s
}

// drawLike: what a word is drawn as that has no shape of its own, one of its
// kind and many: it is said under the picture ("“spaniel” is drawn as dog").
var drawLike = func() map[string]string {
	m := map[string]string{}
	for _, l := range [][3]string{ // one, many, the words (a plural is made: "robins", "poppies")
		{"dog", "dogs", "spaniel terrier labrador retriever poodle husky beagle dachshund bulldog greyhound sheepdog hound dalmatian corgi mastiff chihuahua whippet cadela cadelinha"},
		{"cat", "cats", "tabby siamese"},
		{"horse", "horses", "stallion mare foal colt steed donkey mule zebra égua potro garanhão burro"},
		{"deer", "deer", "fawn moose antelope gazelle caribou alce gamo"},
		{"bear", "bears", "grizzly panda"},
		{"mouse", "mice", "rat hamster gerbil vole dormouse ratazana"},
		{"bird", "birds", "robin sparrow finch blackbird crow raven magpie starling tern albatross heron stork eagle hawk falcon kestrel nightingale lark thrush pigeon dove kingfisher pisco melro corvo pega águia falcão cegonha garça pombo pomba pardal rouxinol"},
		{"duck", "ducks", "mallard teal grebe coot moorhen ganso"},
		{"fish", "fish", "salmon trout carp goldfish shark tuna sardine cod atum truta carpa tubarão salmão sardinha"},
		{"whale", "whales", "dolphin orca porpoise narwhal golfinho"},
		{"person", "people", "fisherman farmer shepherd hiker king queen princess prince knight sailor monk pescador pastor marinheiro caminhante rei rainha princesa príncipe"},
		{"butterfly", "butterflies", "moth"},
		{"tree", "trees", "birch beech maple willow elm poplar chestnut linden sycamore bétula faia ácer salgueiro choupo castanheiro oliveira sobreiro olmo plátano nogueira"},
		{"fir", "firs", "larch cedar cypress conifer redwood sequoia cipreste cedro"},
		{"flower", "flowers", "poppy orchid lily daffodil lavender violet iris peony marigold dandelion buttercup bluebell crocus papoila orquídea lírio narciso lavanda violeta malmequer cravo"},
		{"fern", "ferns", "plant ivy planta hera"},
		{"house", "houses", "chalet villa bungalow barn farm lodge shed mansion building celeiro quinta moradia edifício"},
		{"castle", "castles", "tower citadel fort torre fortaleza"},
		{"church", "churches", "cathedral minaret mosque temple abbey monastery shrine catedral templo mosteiro mesquita"},
		{"city", "cities", "skyscraper metropolis arranha-céus metrópole"},
		{"sailing boat", "sailing boats", "schooner sloop catamaran dhow caravel galleon caravela nau galeão"},
		{"ship", "ships", "trawler freighter tanker cruiser cargueiro cruzeiro"},
		{"rowing boat", "rowing boats", "kayak gondola raft punt caiaque gôndola jangada"},
		{"car", "cars", "van taxi jeep carrinha táxi"},
		{"train", "trains", "tram"},
		{"plane", "planes", "jet glider airliner biplane jato planador"},
		{"mountains", "mountains", "canyon cliff ravine gorge crag ridge penhasco falésia desfiladeiro cordilheira"},
		{"sea", "sea", "harbour harbor port bay gulf cove fjord porto baía golfo enseada"},
		{"river", "rivers", "canal torrent rapid estuary ribeira"},
		{"lake", "lakes", "marsh swamp fen pântano"},
		{"field", "fields", "pasture prairie steppe savanna savannah lawn vineyard orchard pasto pradaria savana seara vinha pomar"},
		{"forest", "forests", "grove thicket copse rainforest taiga arvoredo"},
		{"storm", "storm", "gale hurricane typhoon tornado cyclone vendaval furacão ciclone"},
		{"snow", "snow", "frost ice icy glacier geada gelo glaciar"},
		{"fire", "fires", "flame hearth fireplace lareira chama"},
		{"lantern", "lanterns", "lamp candeia"},
		{"mushroom", "mushrooms", "fungus fungi"},
		{"books", "books", "library bookshelf biblioteca estante"},
		{"planet", "planets", "jupiter mars venus neptune uranus júpiter marte vénus neptuno"},
	} {
		for _, w := range strings.Fields(l[2]) {
			m[w] = l[0]
			many := w + "s"
			switch {
			case strings.HasSuffix(w, "ch"), strings.HasSuffix(w, "sh"), strings.HasSuffix(w, "x"), strings.HasSuffix(w, "s"), strings.HasSuffix(w, "r") && w[len(w)-2] == 'o' && strings.Contains(l[2], "pescador"):
				many = w + "es"
			case strings.HasSuffix(w, "y") && !strings.ContainsAny(w[len(w)-2:len(w)-1], "aeiou"):
				many = w[:len(w)-1] + "ies"
			case strings.HasSuffix(w, "man"):
				many = w[:len(w)-2] + "en"
			}
			if m[many] == "" {
				m[many] = l[1]
			}
		}
	}
	return m
}()

// drawKind reads what somebody says a thing is ("a breed of dog", "a large
// fishing boat") for the thing in it that has a shape; "" where none has.
func drawKind(is string) string {
	is = strings.ToLower(is)
	if drawNoThing.MatchString(is) {
		return ""
	}
	if at := drawTail.FindStringIndex(is); at != nil {
		is = is[:at[0]]
	}
	found := ""
	f := strings.FieldsFunc(is, func(r rune) bool { return !unicode.IsLetter(r) && r != '-' })
	for i, w := range f { // (the last one is what it is: "a fishing boat")
		if i > 0 && drawPairs[f[i-1]+" "+w] != "" {
			found = f[i-1] + " " + w
		} else if drawBook[w] != "" {
			found = w
		} else if like := drawLike[w]; like != "" {
			found = like
		}
	}
	return found
}

var (
	drawTail    = regexp.MustCompile(`[(,;.]| (?:with|without|that|which|who|used|for|on|in|near|found|by|at|where|made|from|to|and|or|is|like)\b`)
	drawNoThing = regexp.MustCompile(`\b(?:name|idea|feeling|system|way|quality|word|concept|colou?r|time|person's)\b`)
)

// drawMeans asks the computer's model what these words are, in few words, and
// finds the shape in that. (Asked for the shape itself it said "nothing" of a
// spaniel, a birch and a robin, and drew a castle for democracy: 30 Dec 2026.)
func (d *aiDoor) drawMeans(ctx context.Context, words []string) map[string]string {
	ctx, cancel := context.WithTimeout(ctx, 75*time.Second)
	defer cancel()
	props, req := map[string]any{}, []string{}
	for _, w := range words[:min(4, len(words))] {
		props[w] = map[string]any{"type": "string", "maxLength": 60}
		req = append(req, w)
	}
	shape, _ := json.Marshal(map[string]any{"type": "object", "properties": props, "required": req, "additionalProperties": false})
	system := "You say in few words of English what kind of thing a word stands for, the kind itself last. Examples: collie: \"a breed of dog\". yacht: \"a sailing boat\". orchid: \"a flower\". cegonha: \"a large bird\". justice: \"an idea\". Rita: \"a name\". cosy: \"a quality\"."
	j, _, err := d.ask(aiAsk{Kind: "json", For: "drawing", Brain: aiComputer, System: system, Text: "The words: " + strings.Join(req, ", "), Shape: shape, Max: 40 + 30*len(req)})
	if err != nil {
		return nil
	}
	for ctx.Err() == nil {
		j.wait(ctx, 0, false)
		j.mu.Lock()
		done := j.Done
		j.mu.Unlock()
		if done {
			break
		}
	}
	if ctx.Err() != nil {
		j.cancel()
		return nil
	}
	j.mu.Lock()
	text := j.Text
	j.mu.Unlock()
	var got map[string]string
	if json.Unmarshal([]byte(text), &got) != nil {
		return nil
	}
	out := map[string]string{}
	for _, w := range req {
		if k := drawKind(got[w]); k != "" {
			out[w] = k
		}
	}
	return out
}

// Export writes a kept picture into the owner's Pictures.
func (b *Backgrounds) Export(id string) (string, error) {
	x, ok := b.Get(id)
	if !ok {
		return "", errors.New("This background is no longer on the Kindle.")
	}
	raw, err := os.ReadFile(b.file(id))
	if err != nil {
		return "", errors.New("This background is no longer on the Kindle.")
	}
	dir, err := b.k.userFolder("Pictures")
	if err != nil {
		return "", errors.New("Your folder can’t be written: " + inWords(err))
	}
	name := strings.TrimSuffix(cleanName(x.Name+".png"), ".png")
	for i := 1; ; i++ {
		file := name + ".png"
		if i > 1 {
			file = fmt.Sprintf("%s (%d).png", name, i)
		}
		p := filepath.Join(dir, file)
		if old, err := os.ReadFile(p); err == nil {
			if string(old) == string(raw) { // it is there already
				return userPath("Pictures") + "/" + file, nil
			}
			continue
		}
		if err := os.WriteFile(p+".part", raw, 0o644); err != nil {
			_ = os.Remove(p + ".part")
			return "", errors.New("It couldn’t be saved: " + inWords(err))
		}
		if err := os.Rename(p+".part", p); err != nil {
			_ = os.Remove(p + ".part")
			return "", errors.New("It couldn’t be saved: " + inWords(err))
		}
		return userPath("Pictures") + "/" + file, nil
	}
}

// ------------------------------------------------------------ "Draw me a fox", in the chat

var (
	drawVerb  = regexp.MustCompile(`(?i)^\W*(?:(?:please|hey|ok|okay|and|now|can you|could you|would you|will you|i(?:['’]d| would) like you to|i want you to|por favor|podes|consegues|quero que|e|agora)[\s,]+)*(?:draw|paint|sketch|desenha(?:-me)?|desenhar(?:-me)?|desenhes|pinta(?:-me)?|pintar)\b`)
	drawNoun  = regexp.MustCompile(`(?i)^\W*(?:(?:please|hey|ok|okay|and|now|can you|could you|would you|will you|i(?:['’]d| would) like(?: you to)?|i want(?: you to)?|por favor|podes|consegues|quero(?: que)?|gostava(?: que)? de?)[\s,]+)*(?:make|create|generate|design|give|faz(?:-me)?|fazer|cria(?:-me|r)?|gera(?:-me|r)?|dá-me)?\s*(?:me\s+|us\s+)?(?:(?:a|an|another|some|um|uma|outr[oa])\s+)?(?:(?:new|nice|beautiful|simple|nov[oa]|bonit[oa])\s+)*(?:picture|drawing|image|background|wallpaper|lock ?screen|painting|desenho|imagem|fundo|pintura)\s+(?:of|with|showing|that shows|for|de|do|da|com|para)\s+\S`)
	drawOther = regexp.MustCompile(`(?i)\b(?:graph|plot|curve|function|equation|parabola|chart|diagram|table|flowchart|conclusions?|lines? between|comparison|parallels?|attention|gráfico|função|equação|parábola|tabela|diagrama|conclus(?:ão|ões)|comparação)\b`)
	drawAlong = regexp.MustCompile(`(?i)\bdraw (?:up|on|upon|from|out|near|down|in|back)\b`) // ("draw up a plan"; not "draw a cat on a hill")
	drawAgain = regexp.MustCompile(`(?i)^\W*(?:(?:please|and|now|ok|okay|e|agora)[\s,]+)*(?:(?:draw |make |show me |desenha |faz )?(?:another(?: one| version)?|a different one|outr[oa](?: vez)?)|(?:draw|do) it again|try again|again|de novo)\W*(?:please|por favor)?\W*$`)
	drawSaid  = regexp.MustCompile(`^(?:I drew it\b|I can’t draw\b)`)
)

const drawCan = "Yes, a picture for your lock screen. Say what it should show: “Draw a fox in a forest at night”."

// drawAsked: the message asks for a drawing. The words of it, or "".
func drawAsked(msgs []ChatMessage) string {
	text := strings.TrimSpace(msgs[len(msgs)-1].Text)
	if len(text) > 400 {
		return ""
	}
	if drawAgain.MatchString(text) { // "another one", said of a drawing
		for i := len(msgs) - 2; i >= 1; i -= 2 {
			if msgs[i].Role != "assistant" || !drawSaid.MatchString(msgs[i].Text) || msgs[i-1].Role != "user" {
				return ""
			}
			if before := strings.TrimSpace(msgs[i-1].Text); !drawAgain.MatchString(before) {
				return before
			}
		}
		return ""
	}
	if first := cutWords(text, 6); (drawOther.MatchString(first) || drawAlong.MatchString(first)) && !drawNoun.MatchString(text) {
		return ""
	}
	if strings.Contains(text, "=") || strings.Contains(text, "```") {
		return ""
	}
	if drawVerb.MatchString(text) || drawNoun.MatchString(text) {
		return text
	}
	return ""
}

func cutWords(s string, n int) string {
	f := strings.Fields(s)
	return strings.Join(f[:min(n, len(f))], " ")
}
