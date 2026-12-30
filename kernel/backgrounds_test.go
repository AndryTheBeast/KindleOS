package main

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"golang.org/x/image/font"
)

func grayAt(g *image.Gray, x, y int) int { return int(g.GrayAt(x, y).Y) }

func TestSVGRaster(t *testing.T) {
	// a white page, a black square on the left half, a gray circle, a stroke
	svg := `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 400">
	  <rect width="100%" height="100%" fill="#fff"/>
	  <rect x="0" y="0" width="150" height="400" fill="black"/>
	  <circle cx="225" cy="100" r="50" fill="#808080"/>
	  <g transform="translate(150 300)"><path d="M0 0 h100" stroke="#000" stroke-width="20" fill="none"/></g>
	  <path d="M200 200 a30 30 0 1 0 60 0 a30 30 0 1 0 -60 0 z" fill="rgb(0,0,0)" opacity="0.5"/>
	</svg>`
	g, err := svgRaster([]byte(svg), 600, 800)
	if err != nil {
		t.Fatal(err)
	}
	for _, c := range []struct {
		name       string
		x, y, want int
	}{
		{"the black half", 100, 400, 0}, {"the white half", 500, 700, 255}, {"the gray circle", 450, 200, 128},
		{"the stroke", 400, 600, 0}, {"above the stroke", 400, 570, 255}, {"the half-seen arc circle", 460, 400, 128},
	} {
		if got := grayAt(g, c.x, c.y); got < c.want-2 || got > c.want+2 {
			t.Errorf("%s at %d,%d: %d, want %d", c.name, c.x, c.y, got, c.want)
		}
	}
	// a wide drawing on a tall screen: it covers the screen, cropped at the sides
	wide, err := svgRaster([]byte(`<svg viewBox="0 0 400 100"><rect width="400" height="100" fill="#000"/><rect x="150" width="100" height="100" fill="#fff"/></svg>`), 300, 400)
	if err != nil {
		t.Fatal(err)
	}
	if grayAt(wide, 150, 5) != 255 || grayAt(wide, 150, 395) != 255 || grayAt(wide, 2, 200) != 255 {
		t.Errorf("cover: the middle band should fill the screen: %d %d %d", grayAt(wide, 150, 5), grayAt(wide, 150, 395), grayAt(wide, 2, 200))
	}
}

func TestSVGRasterIsSafe(t *testing.T) {
	// nothing here may be fetched, run or expanded; what isn't a shape is skipped
	hostile := `<?xml version="1.0"?>
	<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 100 100">
	  <script>fetch('http://127.0.0.1:1/steal')</script>
	  <image href="http://127.0.0.1:1/x.png" width="100" height="100"/>
	  <use xlink:href="http://127.0.0.1:1/x.svg#a"/>
	  <foreignObject><iframe src="file:///etc/passwd"/></foreignObject>
	  <style>@import url(http://127.0.0.1:1/x.css);</style>
	  <text x="10" y="50">no fonts here</text>
	  <rect width="100" height="100" fill="url(http://127.0.0.1:1/p)"/>
	  <path d="M10 10 L 90 90 Q nonsense"/>
	  <path d="A"/><polygon points="1,2,3"/><circle r="-5"/><rect width="1e308" height="NaN"/>
	</svg>`
	t0 := time.Now()
	g, err := svgRaster([]byte(hostile), 200, 200)
	if err != nil {
		t.Fatalf("a drawing with things to skip: %v", err)
	}
	if v := grayAt(g, 100, 20); v != 128 {
		t.Errorf("a fill by reference is a middle gray: %d", v)
	}
	if time.Since(t0) > 2*time.Second {
		t.Errorf("took %v", time.Since(t0))
	}
	for name, bad := range map[string]string{
		"a document type": `<!DOCTYPE svg [<!ENTITY a "aaaa"><!ENTITY b "&a;&a;&a;">]><svg viewBox="0 0 1 1"><rect width="1" height="1"/></svg>`,
		"not an SVG":      `<html><body>hello</body></html>`,
		"too many shapes": `<svg viewBox="0 0 10 10">` + strings.Repeat(`<rect width="1" height="1"/>`, svgMaxElements+1) + `</svg>`,
		"too deep":        `<svg viewBox="0 0 10 10">` + strings.Repeat(`<g>`, svgMaxDepth+2) + `</svg>`,
		"too large":       `<svg viewBox="0 0 10 10">` + strings.Repeat(" ", svgMaxBytes) + `</svg>`,
	} {
		if _, err := svgRaster([]byte(bad), 100, 100); err == nil {
			t.Errorf("%s was drawn", name)
		}
	}
	// a huge path is cut off, not drawn for ever
	t0 = time.Now()
	big := `<svg viewBox="0 0 10 10"><path d="M0 0` + strings.Repeat(" c1 1 2 2 3 3", 200000) + `"/></svg>`
	if len(big) < svgMaxBytes {
		if _, err := svgRaster([]byte(big), 100, 100); err == nil {
			t.Log("a path of 200000 curves was cut short and drawn")
		}
	}
	if time.Since(t0) > 10*time.Second {
		t.Errorf("the huge path took %v", time.Since(t0))
	}
}

func TestBackgroundConvert(t *testing.T) {
	// a wide colour photo with a see-through corner: cover, crop, over white
	src := image.NewNRGBA(image.Rect(0, 0, 800, 400))
	for y := 0; y < 400; y++ {
		for x := 0; x < 800; x++ {
			c := color.NRGBA{uint8(x * 255 / 799), uint8(x * 255 / 799), uint8(x * 255 / 799), 255}
			if x >= 395 && x < 405 && y < 10 {
				c.A = 0
			}
			src.SetNRGBA(x, y, c)
		}
	}
	var buf bytes.Buffer
	_ = png.Encode(&buf, src)
	g, kind, err := bgConvert(buf.Bytes(), 300, 400)
	if err != nil || kind != "picture" {
		t.Fatal(kind, err)
	}
	if g.Bounds().Dx() != 300 || g.Bounds().Dy() != 400 {
		t.Fatalf("size %v", g.Bounds())
	}
	// the crop is the middle 300 of 800 wide: about 31% to 69% gray, stretched to the full range
	if l, r := grayAt(g, 2, 200), grayAt(g, 297, 200); l > 12 || r < 243 {
		t.Errorf("stretched ends: %d, %d", l, r)
	}
	if v := grayAt(g, 150, 4); v != 255 {
		t.Errorf("see-through over white: %d", v)
	}
	// a JPEG
	buf.Reset()
	_ = jpeg.Encode(&buf, src, nil)
	if _, kind, err := bgConvert(buf.Bytes(), 300, 400); err != nil || kind != "picture" {
		t.Errorf("jpeg: %v %v", kind, err)
	}
	for name, bad := range map[string][]byte{"text": []byte("hello"), "a broken PNG": append([]byte("\x89PNG\r\n\x1a\n"), 1, 2, 3)} {
		if _, _, err := bgConvert(bad, 300, 400); err == nil {
			t.Errorf("%s was converted", name)
		}
	}
	// too many pixels is refused from the header alone
	huge := image.NewGray(image.Rect(0, 0, 4200, 3200))
	buf.Reset()
	_ = (&png.Encoder{CompressionLevel: png.BestSpeed}).Encode(&buf, huge)
	if _, _, err := bgConvert(buf.Bytes(), 300, 400); err == nil || !strings.Contains(err.Error(), "megapixels") {
		t.Errorf("13 megapixels: %v", err)
	}
}

func TestBackgroundDither(t *testing.T) {
	// a smooth ramp in 16 grays: only the 16 levels, every one of them, and
	// the average tone of each part kept (no banding: neighbours mix)
	ramp := func() *image.Gray {
		g := image.NewGray(image.Rect(0, 0, 512, 64))
		for y := 0; y < 64; y++ {
			for x := 0; x < 512; x++ {
				g.Pix[y*g.Stride+x] = uint8(x / 2)
			}
		}
		return g
	}
	g := ramp()
	bgDither(g, 16)
	seen := map[uint8]bool{}
	for _, v := range g.Pix {
		if v%17 != 0 {
			t.Fatalf("a gray that isn't one of the 16: %d", v)
		}
		seen[v] = true
	}
	if len(seen) != 16 {
		t.Errorf("%d of 16 grays used", len(seen))
	}
	for _, x0 := range []int{40, 200, 333, 470} {
		sum, n := 0, 0
		for y := 0; y < 64; y++ {
			for x := x0; x < x0+16; x++ {
				sum += int(g.Pix[y*g.Stride+x])
				n++
			}
		}
		want := (x0 + 8) / 2
		if got := sum / n; got < want-4 || got > want+4 {
			t.Errorf("the tone around x=%d: %d, want about %d", x0, got, want)
		}
	}
	// a flat level stays flat
	flat := image.NewGray(image.Rect(0, 0, 32, 32))
	for i := range flat.Pix {
		flat.Pix[i] = 136
	}
	bgDither(flat, 16)
	for _, v := range flat.Pix {
		if v != 136 {
			t.Fatalf("a flat level was dithered: %d", v)
		}
	}
	// black and white
	g = ramp()
	bgDither(g, 2)
	black := 0
	for _, v := range g.Pix {
		if v != 0 && v != 255 {
			t.Fatalf("not black or white: %d", v)
		}
		if v == 0 {
			black++
		}
	}
	if share := black * 100 / len(g.Pix); share < 45 || share > 55 {
		t.Errorf("a ramp from black to white should be half black: %d%%", share)
	}
}

func TestBackgroundRoutes(t *testing.T) {
	k := newTestKernel(t)
	h := k.Routes()
	svg := `<svg viewBox="0 0 30 40"><rect width="30" height="40" fill="#fff"/><circle cx="15" cy="20" r="10" fill="#000"/></svg>`
	post := func(path string, body any) (int, map[string]any) {
		b, _ := json.Marshal(body)
		return kidsCall(t, h, k.Token, "POST", path, string(b))
	}
	list := func(q string) []any {
		_, out := kidsCall(t, h, k.Token, "GET", "/api/backgrounds"+q, "")
		l, _ := out["items"].([]any)
		return l
	}
	// Claude's drawing arrives as a draft
	c, d := post("/api/backgrounds", map[string]any{"svg": svg, "maker": "claude", "name": "  A   dot ", "draft": true})
	id, _ := d["id"].(string)
	if c != 200 || !bgValidID(id) || d["name"] != "A dot" || d["maker"] != "claude" || d["kind"] != "drawing" || d["draft"] != true || d["w"] != float64(1072) || d["h"] != float64(1448) {
		t.Fatalf("draft: %d %v", c, d)
	}
	if len(list("")) != 0 || len(list("?drafts=1")) != 1 {
		t.Fatalf("a draft is not in the list: %v / %v", list(""), list("?drafts=1"))
	}
	// it can't be the lock screen before the user's OK
	if c, _ := post("/api/backgrounds/use", map[string]any{"id": id}); c != 404 {
		t.Errorf("use a draft: %d", c)
	}
	// the picture and its thumbnail
	for q, wantW := range map[string]int{"": 1072, "?thumb=1": 268, "?w=500": 500} {
		req := httptest.NewRequest("GET", "/api/backgrounds/"+id+".png"+q, nil)
		req.Header.Set("X-KOS-Token", k.Token)
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		img, err := png.Decode(rec.Body)
		if rec.Code != 200 || err != nil || img.Bounds().Dx() != wantW || img.Bounds().Dy() != wantW*1448/1072 {
			t.Fatalf("png%s: %d %v", q, rec.Code, err)
		}
	}
	if c, d := post("/api/backgrounds/keep", map[string]any{"id": id}); c != 200 || d["draft"] == true {
		t.Fatalf("keep: %d %v", c, d)
	}
	if c, d := post("/api/backgrounds/rename", map[string]any{"id": id, "name": "Dot"}); c != 200 || d["name"] != "Dot" {
		t.Fatalf("rename: %d %v", c, d)
	}
	if c, _ := post("/api/backgrounds/rename", map[string]any{"id": id, "name": "  "}); c != 400 {
		t.Errorf("an empty name: %d", c)
	}
	if c, _ := post("/api/backgrounds/use", map[string]any{"id": id}); c != 200 {
		t.Fatalf("use: %d", c)
	}
	if k.Settings.String("lockscreen.style") != "picture" || k.Settings.String("lockscreen.picture") != id {
		t.Fatalf("settings after use: %s %s", k.Settings.String("lockscreen.style"), k.Settings.String("lockscreen.picture"))
	}

	// the lock screen is the picture: white corner, black middle, 16 grays only
	img := k.Lock.Render(1072, 1448).(*image.Gray)
	if grayAt(img, 20, 20) != 255 || grayAt(img, 536, 724) != 0 {
		t.Errorf("the picture on the lock screen: corner %d, middle %d", grayAt(img, 20, 20), grayAt(img, 536, 724))
	}
	for _, v := range img.Pix {
		if v%17 != 0 {
			t.Fatalf("the lock screen has a gray that isn't one of the 16: %d", v)
		}
	}
	// no clock on it: no minute wake-ups; with the clock: they are back, and
	// the card is white with the time on it
	if k.Lock.liveClock() {
		t.Error("a picture with no clock still keeps a live clock")
	}
	if _, ok := k.Lock.wakeSeconds(time.Now()); ok {
		t.Error("a picture with no clock still sets a wake-up")
	}
	_ = k.Settings.Merge(map[string]any{"lockscreen": map[string]any{"pictureClock": true}})
	if _, ok := k.Lock.wakeSeconds(time.Now()); !ok || !k.Lock.liveClock() {
		t.Error("the picture's clock needs its wake-up")
	}
	img = k.Lock.Render(1072, 1448).(*image.Gray)
	dark, light := 0, 0
	for y := 1448 - 420; y < 1448-140; y++ {
		for x := 300; x < 772; x++ {
			if v := grayAt(img, x, y); v < 60 {
				dark++
			} else if v > 200 {
				light++
			}
		}
	}
	if dark < 4000 || light < 20000 {
		t.Errorf("the clock card: %d dark and %d light pixels", dark, light)
	}
	// a smaller preview of it
	if p := k.Lock.Render(500, 675).(*image.Gray); grayAt(p, 10, 10) != 255 || grayAt(p, 250, 300) != 0 {
		t.Errorf("the preview: %d %d", grayAt(p, 10, 10), grayAt(p, 250, 300))
	}

	// a bitmap sent in as the body, kept at once; and base64 in JSON
	var buf bytes.Buffer
	_ = png.Encode(&buf, image.NewGray(image.Rect(0, 0, 60, 80)))
	req := httptest.NewRequest("POST", "/api/backgrounds?name=Night", bytes.NewReader(buf.Bytes()))
	req.Header.Set("X-KOS-Token", k.Token)
	req.Header.Set("Content-Type", "image/png")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != 200 || !strings.Contains(rec.Body.String(), `"name":"Night"`) || !strings.Contains(rec.Body.String(), `"maker":"you"`) {
		t.Fatalf("a PNG body: %d %s", rec.Code, rec.Body.String())
	}
	if c, d := post("/api/backgrounds", map[string]any{"image": "data:image/png;base64," + base64.StdEncoding.EncodeToString(buf.Bytes())}); c != 200 || d["name"] != "My picture" {
		t.Fatalf("base64: %d %v", c, d)
	}
	if c, d := post("/api/backgrounds", map[string]any{"svg": "<p>no</p>"}); c != 400 || d["error"] == nil {
		t.Errorf("not a picture: %d %v", c, d)
	}
	if len(list("")) != 3 {
		t.Fatalf("three kept: %v", list(""))
	}
	// twenty at most
	for i := 3; i < bgMax; i++ {
		if c, d := post("/api/backgrounds", map[string]any{"svg": svg}); c != 200 {
			t.Fatalf("picture %d: %d %v", i, c, d)
		}
	}
	if c, d := post("/api/backgrounds", map[string]any{"svg": svg}); c != 400 || !strings.Contains(d["error"].(string), "delete one first") {
		t.Errorf("the 21st: %d %v", c, d)
	}
	// a draft too many can't be kept either, but drafts still come
	_, d = post("/api/backgrounds", map[string]any{"svg": svg, "draft": true})
	if c, _ := post("/api/backgrounds/keep", map[string]any{"id": d["id"]}); c != 400 {
		t.Errorf("keeping a 21st: %d", c)
	}
	// deleting the lock screen's picture: back to the Tab style
	if c, _ := kidsCall(t, h, k.Token, "DELETE", "/api/backgrounds/"+id, ""); c != 200 {
		t.Fatalf("delete: %d", c)
	}
	if k.Settings.String("lockscreen.style") != "tab" || k.Settings.String("lockscreen.picture") != "" {
		t.Errorf("after deleting the lock screen's picture: %s %q", k.Settings.String("lockscreen.style"), k.Settings.String("lockscreen.picture"))
	}
	if _, err := os.Stat(k.Backgrounds.file(id)); err == nil {
		t.Error("the file is still there")
	}
	if c, _ := kidsCall(t, h, k.Token, "DELETE", "/api/backgrounds/"+id, ""); c != 404 {
		t.Errorf("delete twice: %d", c)
	}
	if c, _ := kidsCall(t, h, k.Token, "GET", "/api/backgrounds/..%2f..%2fconfig%2fsecrets.png", ""); c == 200 {
		t.Error("a path as an id was served")
	}
	// the style without its picture draws the Tab lock screen (and wakes for its clock)
	_ = k.Settings.Merge(map[string]any{"lockscreen": map[string]any{"style": "picture", "picture": "bgnothere", "pictureClock": false}})
	if !k.Lock.liveClock() {
		t.Error("with its picture gone the lock screen has a clock again")
	}
	// an old draft is thrown away
	k.Backgrounds.mu.Lock()
	all := k.Backgrounds.load()
	for i := range all {
		if all[i].Draft {
			all[i].Created = time.Now().Add(-2 * bgDraftLife).UnixMilli()
		}
	}
	_ = k.Backgrounds.save(all)
	k.Backgrounds.mu.Unlock()
	if n := len(list("?drafts=1")); n != bgMax-1 {
		t.Errorf("after the draft's hour: %d", n)
	}
}

func TestBackgroundGenerate(t *testing.T) {
	k := newTestKernel(t)
	h := k.Routes()
	fix := &fixtures{}
	var asked []map[string]any
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/v1beta/models" {
			fix.geminiModels(w, r)
			return
		}
		var in map[string]any
		_ = json.NewDecoder(r.Body).Decode(&in)
		asked = append(asked, map[string]any{"path": r.URL.Path, "body": in})
		cfg, _ := in["generationConfig"].(map[string]any)
		if _, shaped := cfg["imageConfig"]; shaped && strings.Contains(r.URL.Path, "old-image") {
			fixJSON(w, 400, map[string]any{"error": map[string]any{"message": "Unknown name imageConfig"}})
			return
		}
		fix.geminiPicture(w, in)
	}))
	defer srv.Close()
	k.ext = map[string]string{"gemini": srv.URL}
	post := func(path string, body any) (int, map[string]any) {
		b, _ := json.Marshal(body)
		return kidsCall(t, h, k.Token, "POST", path, string(b))
	}
	if c, d := post("/api/backgrounds/generate", map[string]any{"prompt": "a hill"}); c != 400 || !strings.Contains(d["error"].(string), "Gemini API key") {
		t.Fatalf("no key: %d %v", c, d)
	}
	_ = k.Secrets.Merge(map[string]any{"gemini": fixGeminiKey})
	_, ms := kidsCall(t, h, k.Token, "GET", "/api/backgrounds/models", "")
	if l, _ := ms["models"].([]any); len(l) != 1 || l[0].(map[string]any)["id"] != "gemini-3.1-flash-image" {
		t.Fatalf("image models: %v", ms)
	}
	c, d := post("/api/backgrounds/generate", map[string]any{"prompt": "a hill under the sun, quiet"})
	if c != 200 || d["draft"] != true || d["maker"] != "gemini" || d["model"] != "gemini-3.1-flash-image" || d["name"] != "A hill under the sun, quiet" || d["kind"] != "picture" {
		t.Fatalf("generate: %d %v", c, d)
	}
	body, _ := json.Marshal(asked[len(asked)-1])
	for _, want := range []string{"a hill under the sun", "no text", "3:4", `"IMAGE"`, "gemini-3.1-flash-image:generateContent"} {
		if !strings.Contains(string(body), want) {
			t.Errorf("the request lacks %q: %s", want, body)
		}
	}
	// the picture: sky above, the dark hill below, stretched to the full range
	g := k.Backgrounds.Picture(d["id"].(string), 1072, 1448, "gray")
	if g == nil || grayAt(g, 536, 1400) > 20 || grayAt(g, 100, 60) < 90 {
		t.Fatalf("the picture: %v", g == nil)
	}
	// a model that refuses the shape setting is asked again without it
	n := len(asked)
	if c, d := post("/api/backgrounds/generate", map[string]any{"prompt": "a hill", "model": "old-image"}); c != 200 || len(asked) != n+2 {
		t.Errorf("the second try: %d %v, %d requests", c, d, len(asked)-n)
	}
	if c, d := post("/api/backgrounds/generate", map[string]any{"prompt": "nothing to draw"}); c != 400 || !strings.Contains(d["error"].(string), "It said: I can only describe") {
		t.Errorf("words only: %d %v", c, d)
	}
	// a key on Google's free plan: a sentence, not twenty lines
	c, d = post("/api/backgrounds/generate", map[string]any{"prompt": "a hill on the free plan"})
	if said := d["error"].(string); c != 400 || !strings.HasPrefix(said, "Google’s free plan makes no pictures: this key’s limit for gemini-3.1-flash-image is 0.") || !strings.HasSuffix(said, "ask it in the Claude app.") || strings.Contains(said, "googleapis") {
		t.Errorf("the free plan: %d %v", c, d)
	}
	if c, _ := post("/api/backgrounds/generate", map[string]any{"prompt": " "}); c != 400 {
		t.Errorf("no prompt: %d", c)
	}
	// the chat's model list has no image model
	req := httptest.NewRequest("GET", "/api/ai/models?provider=gemini", nil)
	req.Header.Set("X-KOS-Token", k.Token)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if strings.Contains(rec.Body.String(), "image") || !strings.Contains(rec.Body.String(), "gemini-3.8-flash") {
		t.Errorf("the chat's models: %s", rec.Body.String())
	}
	// not in the Kids profile
	_ = k.Settings.Merge(map[string]any{"kids": map[string]any{"on": true}})
	if c, _ := post("/api/backgrounds/generate", map[string]any{"prompt": "a hill"}); c != 403 {
		t.Errorf("generate in Kids: %d", c)
	}
	if c, _ := post("/api/backgrounds", map[string]any{"svg": "<svg/>"}); c != 403 {
		t.Errorf("add in Kids: %d", c)
	}
}

// The clock's colon has its middle on the digits' middle, in every weight
// and size the lock screen uses (asked by the user, 2026-12-21).
func TestLockClockColonCentred(t *testing.T) {
	k := newTestKernel(t)
	for _, c := range []struct {
		weight string
		size   float64
	}{{"light", 250}, {"light", 300}, {"bold", 380}, {"light", 220}, {"light", 200}, {"bold", 150}, {"bold", 70}} {
		cv := &canvas{img: image.NewGray(image.Rect(0, 0, 1200, 500)), fonts: k.Lock.fonts, faces: map[string]font.Face{}}
		for i := range cv.img.Pix {
			cv.img.Pix[i] = 255
		}
		cv.clock(time.Date(2026, 12, 24, 10, 8, 0, 0, time.UTC), true, 1200, 400, c.weight, c.size, 40, 1200, 0, 0)
		// the colon's column: between the 0 and the next 0, found from the widths
		ink, wide := cv.clockSpan("10:08", "", c.weight, c.size, 40)
		left := (1200-wide)/2 - ink + cv.width("10", c.weight, c.size)
		right := left + cv.width(":", c.weight, c.size)
		span := func(x0, x1 int) (int, int) {
			top, bottom := -1, -1
			for y := 0; y < 500; y++ {
				for x := x0; x < x1; x++ {
					if cv.img.Pix[y*cv.img.Stride+x] < 128 {
						if top < 0 {
							top = y
						}
						bottom = y
						break
					}
				}
			}
			return top, bottom
		}
		ct, cb := span(left+2, right-2)
		dt, db := span(left-cv.width("0", c.weight, c.size)+4, left-4)
		if ct < 0 || dt < 0 {
			t.Fatalf("%s %.0f: no ink found", c.weight, c.size)
		}
		if d := (ct + cb) - (dt + db); d < -2 || d > 2 {
			t.Errorf("%s %.0f: the colon's middle is %.1f px from the digits' middle (colon %d to %d, digit %d to %d)", c.weight, c.size, float64(d)/2, ct, cb, dt, db)
		}
	}
}

// A picture's name ends with a whole part of what was asked for ("Three swans,
// a lake and the full" stood under one, 30 Dec 2026).
func TestBackgroundName(t *testing.T) {
	for in, want := range map[string]string{
		"three swans, a lake and the full Moon, at night":     "Three swans, a lake",
		"a fox in a forest in winter":                         "A fox in a forest in winter",
		"A quiet lake at dawn with mist over the water":       "A quiet lake at dawn with mist",
		"a lighthouse in a storm, very dark":                  "A lighthouse in a storm",
		"a small red house on a very long street by the sea":  "A small red house",
		"extraordinarily magnificent mountainous landscapes":  "Extraordinarily magnificent",
		"boats, houses, unbelievably tall trees everywhere":   "Boats, houses",
		"Um barco no mar com uma lua muito grande e estrelas": "Um barco no mar",
		"a cat.": "A cat",
		"":       "",
		"on a":   "On a",
	} {
		if got := bgNameFrom(in); got != want {
			t.Errorf("%q: %q, not %q", in, got, want)
		}
	}
}
