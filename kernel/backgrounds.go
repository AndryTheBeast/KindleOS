package main

// Backgrounds: pictures for the lock screen's "Picture" style, made by the
// assistants or sent in by the user. Every source takes one path:
//
//	a PNG, a JPEG or an SVG  →  scaled and cropped to the panel's exact size,
//	in grays  →  data/backgrounds/<id>.png (+ a small <id>.t.png)
//
// Gemini makes a picture with an image model of the user's key (Generate);
// Claude can't make bitmaps, so it draws an SVG, which the kernel's own small
// rasteriser draws (svgdraw.go: no scripts, nothing fetched). What an
// assistant makes arrives as a draft: it is shown to the user first and is
// kept only with their OK (Keep); a draft nobody kept is thrown away.
//
// The stored picture has all its grays. The lock screen shows it in the
// panel's 16 real grays, or in pure black and white (lockscreen.pictureMode),
// dithered either way so that a sky has no bands.

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"image"
	"image/draw"
	_ "image/jpeg"
	"image/png"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"

	xdraw "golang.org/x/image/draw"
	"golang.org/x/image/font"
)

const (
	bgMax       = 20        // kept pictures
	bgMaxBytes  = 8 << 20   // a picture sent in
	bgMaxPixels = 12 << 20  // the Kindle has little memory: 12 megapixels at most
	bgDraftLife = time.Hour // a draft nobody answered
	bgStyle     = "Black and white with soft grays, high contrast, no text or letters, portrait format 3:4, the picture fills the whole frame."
)

type Background struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	Maker   string `json:"maker"` // you | gemini | claude | kindleos | commons
	Prompt  string `json:"prompt,omitempty"`
	Model   string `json:"model,omitempty"`
	Credit  string `json:"credit,omitempty"` // who made a photo, and its licence
	Kind    string `json:"kind"`             // drawing (an SVG) | picture
	Created int64  `json:"created"`
	W       int    `json:"w"`
	H       int    `json:"h"`
	Draft   bool   `json:"draft,omitempty"`
}

type Backgrounds struct {
	k    *Kernel
	mu   sync.Mutex
	http *http.Client

	cmu      sync.Mutex // the picture the lock screen drew last, ready to draw again
	cacheKey string
	cache    *image.Gray

	pmu   sync.Mutex // where the photos found last can be looked at (commons.go)
	looks map[string]string
}

func NewBackgrounds(k *Kernel) *Backgrounds {
	return &Backgrounds{k: k, http: &http.Client{Timeout: 3 * time.Minute}}
}

func (b *Backgrounds) dir() string { return filepath.Join(b.k.Root, "data", "backgrounds") }
func (b *Backgrounds) file(id string) string {
	return filepath.Join(b.dir(), id+".png")
}
func (b *Backgrounds) thumb(id string) string { return filepath.Join(b.dir(), id+".t.png") }

func bgValidID(id string) bool {
	if len(id) < 4 || len(id) > 40 {
		return false
	}
	for _, c := range id {
		if !(c >= 'a' && c <= 'z' || c >= '0' && c <= '9') {
			return false
		}
	}
	return true
}

// load reads the list (lock held); a picture whose file is gone (a restored
// backup carries the list, not the pictures) is left out.
func (b *Backgrounds) load() []Background {
	var all []Background
	raw, err := os.ReadFile(filepath.Join(b.dir(), "index.json"))
	if err != nil || json.Unmarshal(raw, &all) != nil {
		return []Background{}
	}
	out := all[:0]
	for _, x := range all {
		if !bgValidID(x.ID) {
			continue
		}
		if _, err := os.Stat(b.file(x.ID)); err != nil {
			continue
		}
		if x.Draft && time.Since(time.UnixMilli(x.Created)) > bgDraftLife {
			_ = os.Remove(b.file(x.ID))
			_ = os.Remove(b.thumb(x.ID))
			continue
		}
		out = append(out, x)
	}
	return out
}

func (b *Backgrounds) save(all []Background) error {
	raw, _ := json.MarshalIndent(all, "", " ")
	if err := os.MkdirAll(b.dir(), 0o755); err != nil {
		return err
	}
	return writeFileAtomic(filepath.Join(b.dir(), "index.json"), raw, 0o644)
}

// List returns the kept pictures, newest first (drafts too when asked).
func (b *Backgrounds) List(drafts bool) []Background {
	b.mu.Lock()
	defer b.mu.Unlock()
	all := b.load()
	out := []Background{}
	for i := len(all) - 1; i >= 0; i-- {
		if drafts || !all[i].Draft {
			out = append(out, all[i])
		}
	}
	return out
}

func (b *Backgrounds) Get(id string) (Background, bool) {
	b.mu.Lock()
	defer b.mu.Unlock()
	for _, x := range b.load() {
		if x.ID == id {
			return x, true
		}
	}
	return Background{}, false
}

// Has: a kept picture (not a draft) with this id.
func (b *Backgrounds) Has(id string) bool {
	x, ok := b.Get(id)
	return ok && !x.Draft
}

func (b *Backgrounds) size() (int, int) {
	if b.k.Lock != nil && b.k.Lock.w > 0 && b.k.Lock.h > 0 {
		return b.k.Lock.w, b.k.Lock.h
	}
	return 1072, 1448
}

// Add converts a PNG, JPEG or SVG and stores it. A draft waits for the
// user's OK (Keep).
func (b *Backgrounds) Add(src []byte, meta Background, draft bool) (Background, error) {
	if len(src) == 0 {
		return Background{}, errors.New("There is no picture in this.")
	}
	if len(src) > bgMaxBytes {
		return Background{}, errors.New("This picture is larger than 8 MB.")
	}
	W, H := b.size()
	img, kind, err := bgConvert(src, W, H)
	if err != nil {
		return Background{}, err
	}
	meta.Name = cut(strings.TrimSpace(strings.Join(strings.Fields(meta.Name), " ")), 60)
	meta.Prompt = cut(strings.TrimSpace(meta.Prompt), 1000)
	switch meta.Maker {
	case "gemini", "claude", "kindleos", "commons":
	default:
		meta.Maker = "you"
	}
	if meta.Name == "" {
		meta.Name = map[string]string{"you": "My picture", "gemini": "Gemini’s picture", "claude": "Claude’s drawing", "kindleos": "A drawing", "commons": "A photo"}[meta.Maker]
	}
	rnd := make([]byte, 3)
	_, _ = rand.Read(rnd)
	meta.ID = "bg" + strconv.FormatInt(time.Now().UnixMilli(), 36) + hex.EncodeToString(rnd)
	meta.Kind, meta.Created, meta.W, meta.H, meta.Draft = kind, time.Now().UnixMilli(), W, H, draft

	var full, small bytes.Buffer
	if err := png.Encode(&full, img); err != nil {
		return Background{}, err
	}
	tw := 268
	th := tw * H / W
	t := image.NewGray(image.Rect(0, 0, tw, th))
	xdraw.BiLinear.Scale(t, t.Bounds(), img, img.Bounds(), xdraw.Src, nil)
	if err := png.Encode(&small, t); err != nil {
		return Background{}, err
	}

	b.mu.Lock()
	defer b.mu.Unlock()
	all := b.load()
	kept, drafts := 0, 0
	for _, x := range all {
		if x.Draft {
			drafts++
		} else {
			kept++
		}
	}
	if !draft && kept >= bgMax {
		return Background{}, fmt.Errorf("You keep %d backgrounds already: delete one first.", bgMax)
	}
	// a few drafts at most: the oldest goes
	for drafts >= 4 && draft {
		for i, x := range all {
			if x.Draft {
				_ = os.Remove(b.file(x.ID))
				_ = os.Remove(b.thumb(x.ID))
				all = append(all[:i:i], all[i+1:]...)
				drafts--
				break
			}
		}
	}
	if err := os.MkdirAll(b.dir(), 0o755); err != nil {
		return Background{}, err
	}
	if err := writeFileAtomic(b.file(meta.ID), full.Bytes(), 0o644); err != nil {
		return Background{}, err
	}
	if err := writeFileAtomic(b.thumb(meta.ID), small.Bytes(), 0o644); err != nil {
		return Background{}, err
	}
	all = append(all, meta)
	return meta, b.save(all)
}

// change edits one entry under the lock.
func (b *Backgrounds) change(id string, fn func(x *Background) error) (Background, error) {
	b.mu.Lock()
	defer b.mu.Unlock()
	all := b.load()
	for i := range all {
		if all[i].ID == id {
			if err := fn(&all[i]); err != nil {
				return Background{}, err
			}
			return all[i], b.save(all)
		}
	}
	return Background{}, errors.New("This background is no longer on the Kindle.")
}

// Keep turns a draft into a kept picture: the user said yes.
func (b *Backgrounds) Keep(id string) (Background, error) {
	b.mu.Lock()
	kept := 0
	for _, x := range b.load() {
		if !x.Draft {
			kept++
		}
	}
	b.mu.Unlock()
	return b.change(id, func(x *Background) error {
		if x.Draft && kept >= bgMax {
			return fmt.Errorf("You keep %d backgrounds already: delete one first.", bgMax)
		}
		x.Draft = false
		return nil
	})
}

func (b *Backgrounds) Rename(id, name string) (Background, error) {
	name = cut(strings.TrimSpace(strings.Join(strings.Fields(name), " ")), 60)
	if name == "" {
		return Background{}, errors.New("A background needs a name.")
	}
	return b.change(id, func(x *Background) error { x.Name = name; return nil })
}

// Remove deletes a picture or a draft. The lock screen's own picture gone,
// the lock screen goes back to the Tab style.
func (b *Backgrounds) Remove(id string) error {
	b.mu.Lock()
	all := b.load()
	found := false
	for i, x := range all {
		if x.ID == id {
			all = append(all[:i:i], all[i+1:]...)
			found = true
			break
		}
	}
	var err error
	if found {
		_ = os.Remove(b.file(id))
		_ = os.Remove(b.thumb(id))
		err = b.save(all)
	}
	b.mu.Unlock()
	if !found {
		return errors.New("This background is no longer on the Kindle.")
	}
	if b.k.Settings.String("lockscreen.picture") == id {
		patch := map[string]any{"picture": ""}
		if b.k.Settings.String("lockscreen.style") == "picture" {
			patch["style"] = "tab"
		}
		_ = b.k.Settings.Merge(map[string]any{"lockscreen": patch})
		b.k.Events.Publish("settings", map[string]any{"lockscreen": patch})
	}
	return err
}

// Use makes a kept picture the lock screen.
func (b *Backgrounds) Use(id string) error {
	if !b.Has(id) {
		return errors.New("This background is no longer on the Kindle.")
	}
	patch := map[string]any{"style": "picture", "picture": id}
	if err := b.k.Settings.Merge(map[string]any{"lockscreen": patch}); err != nil {
		return err
	}
	b.k.Events.Publish("settings", map[string]any{"lockscreen": patch})
	return nil
}

// Picture is a kept picture as the lock screen shows it: W×H, in 16 grays or
// in black and white. nil when there is none.
func (b *Backgrounds) Picture(id string, W, H int, mode string) *image.Gray {
	if !bgValidID(id) {
		return nil
	}
	st, err := os.Stat(b.file(id))
	if err != nil {
		return nil
	}
	key := fmt.Sprintf("%s|%d|%d|%s|%d", id, W, H, mode, st.ModTime().UnixNano())
	b.cmu.Lock()
	defer b.cmu.Unlock()
	if b.cacheKey == key && b.cache != nil {
		return b.cache
	}
	f, err := os.Open(b.file(id))
	if err != nil {
		return nil
	}
	src, err := png.Decode(f)
	_ = f.Close()
	if err != nil {
		return nil
	}
	g := image.NewGray(image.Rect(0, 0, W, H))
	if src.Bounds().Dx() == W && src.Bounds().Dy() == H {
		draw.Draw(g, g.Bounds(), src, src.Bounds().Min, draw.Src)
	} else {
		bgCover(g, src, xdraw.BiLinear)
	}
	levels := 16
	if mode == "bw" {
		levels = 2
	}
	bgDither(g, levels)
	b.cacheKey, b.cache = key, g
	return g
}

// ---------------------------------------------------------------- converting

// bgConvert turns a PNG, a JPEG or an SVG into a W×H gray picture: scaled to
// cover the screen and cropped at the centre, over white.
func bgConvert(src []byte, W, H int) (*image.Gray, string, error) {
	head := src[:min(len(src), 2048)]
	isPNG := bytes.HasPrefix(src, []byte("\x89PNG\r\n\x1a\n"))
	isJPEG := bytes.HasPrefix(src, []byte{0xff, 0xd8, 0xff})
	if !isPNG && !isJPEG {
		if bytes.Contains(bytes.ToLower(head), []byte("<svg")) {
			g, err := svgRaster(src, W, H)
			return g, "drawing", err
		}
		return nil, "", errors.New("This is not a PNG, a JPEG or an SVG picture.")
	}
	cfg, _, err := image.DecodeConfig(bytes.NewReader(src))
	if err != nil {
		return nil, "", errors.New("This picture can’t be read.")
	}
	if cfg.Width < 16 || cfg.Height < 16 {
		return nil, "", errors.New("This picture is too small.")
	}
	if cfg.Width*cfg.Height > bgMaxPixels {
		return nil, "", errors.New("This picture is too large (12 megapixels at most).")
	}
	img, _, err := image.Decode(bytes.NewReader(src))
	if err != nil {
		return nil, "", errors.New("This picture can’t be read.")
	}
	g := image.NewGray(image.Rect(0, 0, W, H))
	bgCover(g, img, xdraw.CatmullRom)
	bgStretch(g)
	return g, "picture", nil
}

// bgCover scales src to cover dst and crops it at the centre, over white.
func bgCover(dst *image.Gray, src image.Image, how xdraw.Scaler) {
	W, H := dst.Bounds().Dx(), dst.Bounds().Dy()
	sb := src.Bounds()
	sw, sh := float64(sb.Dx()), float64(sb.Dy())
	s := float64(W) / sw
	if v := float64(H) / sh; v > s {
		s = v
	}
	cw, ch := int(float64(W)/s+0.5), int(float64(H)/s+0.5)
	cw, ch = max(1, min(cw, sb.Dx())), max(1, min(ch, sb.Dy()))
	x0, y0 := sb.Min.X+(sb.Dx()-cw)/2, sb.Min.Y+(sb.Dy()-ch)/2
	// through RGBA: the scaler's quick path, and see-through parts over white
	rgba := image.NewRGBA(dst.Bounds())
	draw.Draw(rgba, rgba.Bounds(), image.White, image.Point{}, draw.Src)
	how.Scale(rgba, rgba.Bounds(), src, image.Rect(x0, y0, x0+cw, y0+ch), xdraw.Over, nil)
	draw.Draw(dst, dst.Bounds(), rgba, image.Point{}, draw.Src)
}

// bgStretch uses the whole range from black to white: a flat, gray photo is
// poor on E-Ink. The darkest and the lightest half percent are let go.
func bgStretch(g *image.Gray) {
	var hist [256]int
	for _, v := range g.Pix {
		hist[v]++
	}
	cutoff := len(g.Pix) / 200
	lo, hi := 0, 255
	for n := 0; lo < 255; lo++ {
		if n += hist[lo]; n > cutoff {
			break
		}
	}
	for n := 0; hi > 0; hi-- {
		if n += hist[hi]; n > cutoff {
			break
		}
	}
	if hi-lo < 32 || (lo < 6 && hi > 249) {
		return // nearly one tone (nothing to stretch), or wide already
	}
	var lut [256]uint8
	for i := range lut {
		v := (i - lo) * 255 / (hi - lo)
		lut[i] = uint8(max(0, min(255, v)))
	}
	for i, v := range g.Pix {
		g.Pix[i] = lut[v]
	}
}

// bgDither brings a gray picture to so many even levels (16: the panel's real
// grays; 2: black and white) with Floyd–Steinberg dithering, row by row in
// alternating directions. A tone that is one of the levels stays flat.
func bgDither(g *image.Gray, levels int) {
	W, H := g.Bounds().Dx(), g.Bounds().Dy()
	step := 255.0 / float64(levels-1)
	cur, next := make([]float32, W+2), make([]float32, W+2)
	for y := 0; y < H; y++ {
		row := g.Pix[y*g.Stride : y*g.Stride+W]
		for i := range next {
			next[i] = 0
		}
		ltr := y%2 == 0
		for i := 0; i < W; i++ {
			x := i
			if !ltr {
				x = W - 1 - i
			}
			want := float32(row[x]) + cur[x+1]
			q := float32(int(want/float32(step)+0.5)) * float32(step)
			if q < 0 {
				q = 0
			} else if q > 255 {
				q = 255
			}
			row[x] = uint8(q + 0.5)
			e := want - q
			d := 1
			if !ltr {
				d = -1
			}
			cur[x+1+d] += e * 7 / 16
			next[x+1-d] += e * 3 / 16
			next[x+1] += e * 5 / 16
			next[x+1+d] += e * 1 / 16
		}
		cur, next = next, cur
	}
}

// ---------------------------------------------------------------- Gemini

// imageModels lists the image models of the user's key (an id with "image" or
// "banana" in it: Google's own name for them), the default first.
func (b *Backgrounds) imageModels() ([]geminiModel, error) {
	all, err := b.k.AI.geminiModels()
	if err != nil {
		return nil, err
	}
	out := []geminiModel{}
	for _, m := range all {
		if geminiMakesPictures(m.ID) {
			out = append(out, m)
		}
	}
	// the one to use unless told otherwise: the setting, else the newest
	// quick one that isn't a preview
	want := b.k.Settings.String("ai.geminiImageModel")
	best := -1
	rank := func(id string) int {
		switch {
		case id == want:
			return 100
		case strings.Contains(id, "preview") || strings.Contains(id, "exp"):
			return 1
		case id == "gemini-3.1-flash-image":
			return 50
		case strings.Contains(id, "flash") && !strings.Contains(id, "lite"):
			return 30
		case strings.Contains(id, "lite"):
			return 20
		}
		return 10
	}
	for i, m := range out {
		if best < 0 || rank(m.ID) > rank(out[best].ID) {
			best = i
		}
	}
	if best > 0 {
		out[0], out[best] = out[best], out[0]
	}
	return out, nil
}

// Generate asks an image model for a picture and keeps it as a draft.
func (b *Backgrounds) Generate(ctx context.Context, prompt, model string) (Background, error) {
	prompt = strings.TrimSpace(prompt)
	if prompt == "" {
		return Background{}, errors.New("Say what the picture should show.")
	}
	if len(prompt) > 1000 {
		return Background{}, errors.New("That is too long: 1000 letters at most.")
	}
	key, _ := b.k.Secrets.Get("gemini").(string)
	if key == "" {
		return Background{}, errors.New("Add your Gemini API key in Gemini › Settings first.")
	}
	if model == "" {
		ms, err := b.imageModels()
		if err != nil {
			return Background{}, err
		}
		if len(ms) == 0 {
			return Background{}, errors.New("Your Gemini key has no model that makes pictures. Claude can draw one instead.")
		}
		model = ms[0].ID
	}
	text := "A background picture for an E-Ink screen: " + prompt + ". " + bgStyle
	ask := func(shape bool) (*http.Response, error) {
		cfg := map[string]any{"responseModalities": []string{"TEXT", "IMAGE"}}
		if shape {
			cfg["imageConfig"] = map[string]any{"aspectRatio": "3:4"}
		}
		body, _ := json.Marshal(map[string]any{
			"contents":         []any{map[string]any{"role": "user", "parts": []any{map[string]any{"text": text}}}},
			"generationConfig": cfg,
		})
		u := b.k.endpoint("gemini", "https://generativelanguage.googleapis.com") + "/v1beta/models/" + url.PathEscape(model) + ":generateContent"
		hr, _ := http.NewRequestWithContext(ctx, "POST", u, bytes.NewReader(body))
		hr.Header.Set("Content-Type", "application/json")
		hr.Header.Set("x-goog-api-key", key)
		return b.http.Do(hr)
	}
	b.k.AI.asked(model, 0)
	resp, err := ask(true)
	if err == nil && resp.StatusCode == 400 {
		// a model that doesn't know the shape setting: the words ask for 3:4 too
		_ = resp.Body.Close()
		resp, err = ask(false)
	}
	if err != nil {
		return Background{}, errors.New("Couldn’t reach Gemini: " + err.Error())
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		err := b.k.AI.refused(model, resp)
		if strings.HasPrefix(err.Error(), "Google’s free plan") {
			err = errors.New(err.Error() + " Claude can draw a background instead: ask it in the Claude app.")
		}
		return Background{}, err
	}
	var out struct {
		Candidates []struct {
			Content struct {
				Parts []struct {
					Text   string `json:"text"`
					Inline *struct {
						Mime string `json:"mimeType"`
						Data string `json:"data"`
					} `json:"inlineData"`
				} `json:"parts"`
			} `json:"content"`
			FinishReason string `json:"finishReason"`
		} `json:"candidates"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 40<<20)).Decode(&out); err != nil {
		return Background{}, errors.New("Gemini’s answer couldn’t be read.")
	}
	said, why := "", ""
	for _, c := range out.Candidates {
		why = c.FinishReason
		for _, p := range c.Content.Parts {
			if p.Inline != nil && p.Inline.Data != "" {
				raw, err := base64.StdEncoding.DecodeString(p.Inline.Data)
				if err != nil {
					return Background{}, errors.New("Gemini’s picture couldn’t be read.")
				}
				b.k.AI.asked(model, 1)
				return b.Add(raw, Background{Maker: "gemini", Prompt: prompt, Model: model, Name: bgNameFrom(prompt)}, true)
			}
			said += p.Text
		}
	}
	if said = strings.TrimSpace(said); said != "" {
		return Background{}, errors.New("Gemini sent no picture. It said: " + cut(said, 200))
	}
	if why != "" && why != "STOP" {
		return Background{}, errors.New("Gemini sent no picture (" + strings.ToLower(why) + "). Try other words.")
	}
	return Background{}, errors.New("Gemini sent no picture. Try other words.")
}

var bgSmallEnd = regexp.MustCompile(`(?i)([\s,]+(?:a|an|the|on|in|at|of|with|and|or|under|over|by|to|from|near|um|uma|o|os|as|e|com|de|do|da|no|na|em|sob|sobre))+$`)

// bgNameFrom makes a short name of a prompt: its first words, capitalised. It
// ends with a whole part of the sentence: of "Three swans, a lake and the full
// Moon, at night" it is "Three swans, a lake", not "… and the full".
func bgNameFrom(prompt string) string {
	words := strings.Fields(prompt)
	small := func(i int) bool { return bgSmallEnd.MatchString(" " + words[i]) }
	ends := func(i int) bool { return strings.ContainsAny(words[i][len(words[i])-1:], ".,;:!?") }
	n, long := 0, 0
	for n < len(words) && long+len([]rune(words[n])) <= 32 {
		long += len([]rune(words[n])) + 1
		n++
	}
	if n > 0 && n < len(words) && !small(n) && !ends(n-1) {
		for i := n - 1; i > 0; i-- {
			if small(i) || ends(i-1) {
				n = i
				break
			}
		}
	}
	name := strings.Join(words[:n], " ")
	if n < len(words) { // cut: not after "on a"
		name = bgSmallEnd.ReplaceAllString(name, "")
	}
	name = strings.TrimRight(name, ".,;:!?")
	if name == "" {
		return ""
	}
	r := []rune(name)
	return strings.ToUpper(string(r[:1])) + string(r[1:])
}

// ---------------------------------------------------------------- routes

func (b *Backgrounds) Routes(mux *routeMux) {
	k := b.k
	// GET → the list; POST → add a picture: JSON {svg | image (base64), name,
	// maker, prompt, draft}, or the picture itself as the body (?name=).
	mux.HandleFunc("/api/backgrounds", func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodGet {
			W, H := b.size()
			writeJSON(w, map[string]any{"items": b.List(r.URL.Query().Get("drafts") == "1"), "max": bgMax,
				"current": k.Settings.String("lockscreen.picture"), "width": W, "height": H})
			return
		}
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("GET or POST"))
			return
		}
		if k.kidsOn() {
			writeErr(w, 403, errors.New("Backgrounds are not part of the Kids profile."))
			return
		}
		raw, err := io.ReadAll(io.LimitReader(r.Body, bgMaxBytes*3/2+4096))
		if err != nil {
			writeErr(w, 400, err)
			return
		}
		meta, draft, src := Background{Name: r.URL.Query().Get("name"), Maker: r.URL.Query().Get("maker")}, false, raw
		if strings.HasPrefix(r.Header.Get("Content-Type"), "application/json") || bytes.HasPrefix(bytes.TrimSpace(raw), []byte("{")) {
			var in struct {
				SVG    string `json:"svg"`
				Image  string `json:"image"`
				Name   string `json:"name"`
				Maker  string `json:"maker"`
				Prompt string `json:"prompt"`
				Draft  bool   `json:"draft"`
			}
			if err := json.Unmarshal(raw, &in); err != nil {
				writeErr(w, 400, errors.New("This couldn’t be read."))
				return
			}
			meta, draft = Background{Name: in.Name, Maker: in.Maker, Prompt: in.Prompt}, in.Draft
			src = []byte(in.SVG)
			if in.Image != "" {
				if i := strings.Index(in.Image, "base64,"); i >= 0 && i < 64 {
					in.Image = in.Image[i+7:]
				}
				if src, err = base64.StdEncoding.DecodeString(in.Image); err != nil {
					writeErr(w, 400, errors.New("This picture can’t be read."))
					return
				}
			}
		}
		x, err := b.Add(src, meta, draft)
		if err != nil {
			writeErr(w, 400, err)
			return
		}
		writeJSON(w, x)
	})
	// /api/backgrounds/<id>.png (?thumb=1, ?w=N), DELETE /api/backgrounds/<id>,
	// and POST use | keep | rename | generate | export, GET models
	mux.HandleFunc("/api/backgrounds/", func(w http.ResponseWriter, r *http.Request) {
		rest := strings.TrimPrefix(r.URL.Path, "/api/backgrounds/")
		if b.sceneRoute(w, r, rest) {
			return
		}
		var in struct {
			ID     string `json:"id"`
			Name   string `json:"name"`
			Prompt string `json:"prompt"`
			Model  string `json:"model"`
		}
		post := func() bool {
			if r.Method != http.MethodPost {
				writeErr(w, 405, errors.New("POST"))
				return false
			}
			if k.kidsOn() {
				writeErr(w, 403, errors.New("Backgrounds are not part of the Kids profile."))
				return false
			}
			if err := readJSON(r, &in); err != nil {
				writeErr(w, 400, err)
				return false
			}
			return true
		}
		answer := func(x Background, err error) {
			if err != nil {
				writeErr(w, 400, err)
				return
			}
			writeJSON(w, x)
		}
		switch {
		case rest == "models":
			ms, err := b.imageModels()
			if err != nil {
				writeErr(w, 502, err)
				return
			}
			writeJSON(w, map[string]any{"models": ms})
		case rest == "generate":
			if post() {
				ctx, cancel := context.WithTimeout(r.Context(), 150*time.Second)
				defer cancel()
				answer(b.Generate(ctx, in.Prompt, in.Model))
			}
		case rest == "use":
			if post() {
				if err := b.Use(in.ID); err != nil {
					writeErr(w, 404, err)
					return
				}
				writeJSON(w, map[string]any{"ok": true})
			}
		case rest == "keep":
			if post() {
				answer(b.Keep(in.ID))
			}
		case rest == "rename":
			if post() {
				answer(b.Rename(in.ID, in.Name))
			}
		case rest == "export":
			if post() {
				p, err := b.Export(in.ID)
				if err != nil {
					writeErr(w, 400, err)
					return
				}
				writeJSON(w, map[string]any{"path": p})
			}
		case strings.HasSuffix(rest, ".png"):
			id := strings.TrimSuffix(rest, ".png")
			if !bgValidID(id) {
				writeErr(w, 404, errors.New("no such background"))
				return
			}
			p := b.file(id)
			q := r.URL.Query()
			if q.Get("thumb") == "1" {
				p = b.thumb(id)
			}
			raw, err := os.ReadFile(p)
			if err != nil {
				writeErr(w, 404, errors.New("no such background"))
				return
			}
			w.Header().Set("Content-Type", "image/png")
			w.Header().Set("Cache-Control", "no-store")
			if v, _ := strconv.Atoi(q.Get("w")); v >= 100 && v < 2000 && q.Get("thumb") != "1" {
				if src, err := png.Decode(bytes.NewReader(raw)); err == nil {
					g := image.NewGray(image.Rect(0, 0, v, v*src.Bounds().Dy()/src.Bounds().Dx()))
					xdraw.BiLinear.Scale(g, g.Bounds(), src, src.Bounds(), xdraw.Src, nil)
					_ = lockPNG.Encode(w, g)
					return
				}
			}
			_, _ = w.Write(raw)
		case r.Method == http.MethodDelete && bgValidID(rest):
			if err := b.Remove(rest); err != nil {
				writeErr(w, 404, err)
				return
			}
			writeJSON(w, map[string]any{"ok": true})
		default:
			writeErr(w, 404, errors.New("no such background"))
		}
	})
}

// ---------------------------------------------------------------- the lock screen

// pictureStyle: the lock screen is a picture, and which one ("" when the
// style is another, or its picture is gone: then the Tab style is drawn).
func (l *Lockscreen) pictureStyle() string {
	if l.k.Settings.String("lockscreen.style") != "picture" || l.k.Backgrounds == nil {
		return ""
	}
	id := l.k.Settings.String("lockscreen.picture")
	if !l.k.Backgrounds.Has(id) {
		return ""
	}
	return id
}

// liveClock: the lock screen shows a clock that must be kept right. A
// picture with no clock on it never changes: the Kindle sleeps through.
func (l *Lockscreen) liveClock() bool {
	if !l.k.Settings.Bool("lockscreen.liveClock", true) {
		return false
	}
	return l.pictureStyle() == "" || l.k.Settings.Bool("lockscreen.pictureClock", false)
}

// renderPicture draws the Picture style: the picture alone, edge to edge,
// and with "Show the clock" the time and date on a white card.
func (l *Lockscreen) renderPicture(c *canvas, pic *image.Gray, W, H int, now time.Time, u float64) image.Image {
	draw.Draw(c.img, c.img.Bounds(), pic, image.Point{}, draw.Src)
	if !l.k.Settings.Bool("lockscreen.pictureClock", false) {
		return c.img
	}
	px := func(v float64) int { return int(v*u + 0.5) }
	h24, dateStr := l.k.Settings.Bool("clock24h", true), now.Format("Monday, 2 January")
	timeStr, ampm := clockWords(now, h24)
	tSize, dSize := 150*u, 40*u
	// the card is built around the ink: the same space above the digits'
	// tops, under the date's baseline and beside the wider of the two lines
	digitH := c.inkHeight("0123456789", "bold", tSize)
	dateH := c.inkHeight("M", "regular", dSize)
	pad, gap, line := px(40), px(30), px(5)
	_, tw := c.clockSpan(timeStr, ampm, "bold", tSize, px(36))
	dw := c.width(dateStr, "regular", dSize)
	cw := max(tw, dw) + 2*(pad+px(8)) + 2*line
	ch := line + pad + digitH + gap + dateH + pad + line
	x, y := (W-cw)/2, H-px(132)-ch
	c.rect(x, y, cw, ch, 0)
	c.rect(x+line, y+line, cw-2*line, ch-2*line, 255)
	base := y + line + pad + digitH
	c.clock(now, h24, W, base, "bold", tSize, px(36), cw, 0, 0)
	c.text(dateStr, W/2, base+gap+dateH, "regular", dSize, 0, "c")
	// the letters' soft edges, brought to the panel's 16 grays like the rest
	// (or to black and white)
	bw := l.k.Settings.String("lockscreen.pictureMode") == "bw"
	for yy := y; yy < y+ch; yy++ {
		row := c.img.Pix[yy*c.img.Stride+x : yy*c.img.Stride+x+cw]
		for i, v := range row {
			if bw {
				row[i] = uint8(int(v) / 128 * 255)
			} else {
				row[i] = uint8((int(v) + 8) / 17 * 17)
			}
		}
	}
	return c.img
}

// inkHeight is how far the tallest of these letters rises above the baseline.
func (c *canvas) inkHeight(s, weight string, size float64) int {
	b, _ := font.BoundString(c.face(weight, size), s)
	return -b.Min.Y.Floor()
}
