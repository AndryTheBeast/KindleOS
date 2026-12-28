package main

// A small SVG rasteriser for backgrounds an assistant draws (backgrounds.go).
// It draws shapes in grays and nothing else: rect, circle, ellipse, line,
// polyline, polygon and path (every path command, arcs too), with fill,
// stroke, stroke-width, opacity and transform, inside nested <g> groups.
//
// It is safe by being small. Nothing is fetched and nothing runs: no scripts,
// no images, no fonts or text, no <use>, no style sheets, no entities, no
// references to anything outside (or inside) the file. What it doesn't know it
// skips. A gradient or pattern ("url(#…)") is drawn as a middle gray. The
// work is bounded: so many elements, so many points, so deep.
//
// kosd's own pictures (the pet's, petdraw.go) are drawn by it too, for the
// lock screen: svgRasterTones knows their dot tones, patterns of a few rects
// on a grid of whole pixels, and fills with the dots themselves.
//
// The picture fills the output: its viewBox is scaled to cover the screen and
// centred (a background has no margins), over white.

import (
	"bytes"
	"encoding/xml"
	"errors"
	"image"
	"image/color"
	"image/draw"
	"math"
	"strconv"
	"strings"

	"golang.org/x/image/vector"
)

const (
	svgMaxBytes    = 2 << 20
	svgMaxElements = 6000
	svgMaxPoints   = 600000
	svgMaxDepth    = 40
)

// a 2-D affine transform: x' = a·x + c·y + e, y' = b·x + d·y + f
type svgMat struct{ a, b, c, d, e, f float64 }

var svgIdent = svgMat{1, 0, 0, 1, 0, 0}

func (m svgMat) mul(n svgMat) svgMat { // n first, then m
	return svgMat{
		m.a*n.a + m.c*n.b, m.b*n.a + m.d*n.b,
		m.a*n.c + m.c*n.d, m.b*n.c + m.d*n.d,
		m.a*n.e + m.c*n.f + m.e, m.b*n.e + m.d*n.f + m.f,
	}
}
func (m svgMat) apply(x, y float64) (float64, float64) {
	return m.a*x + m.c*y + m.e, m.b*x + m.d*y + m.f
}
func (m svgMat) scale() float64 { return math.Sqrt(math.Abs(m.a*m.d - m.b*m.c)) }

type svgPaint struct {
	none bool
	gray uint8
}

type svgState struct {
	m           svgMat
	fill        svgPaint
	fillTile    *image.Gray // a pattern of our own to fill with (svgRasterTones)
	stroke      svgPaint
	strokeW     float64
	opacity     float64 // of the group and its ancestors
	fillOpacity float64
	strokeOp    float64
}

type svgPt struct{ x, y float64 }

type svgDrawer struct {
	dst      *image.RGBA
	W, H     int
	elements int
	points   int
	ras      vector.Rasterizer
	tiles    map[string]*image.Gray // the patterns of a picture of our own, by id; nil: a pattern is a middle gray
}

var errSVGTooBig = errors.New("This drawing is too big to draw (too many shapes or points).")

// svgRaster draws src on a W×H gray picture.
func svgRaster(src []byte, W, H int) (*image.Gray, error) { return svgDraw(src, W, H, nil) }

// svgRasterTones draws a picture of kosd's own, its dot tones as dots: a
// <pattern> of rects, in the picture's own pixels (patternUnits
// "userSpaceOnUse", no transform anywhere), is laid over what it fills.
func svgRasterTones(src []byte, W, H int) (*image.Gray, error) {
	return svgDraw(src, W, H, svgTiles(src))
}

// svgTiles reads a picture's patterns: each one tile of whole pixels, white
// where nothing is drawn, its rects in their grays (black when none is named).
func svgTiles(src []byte) map[string]*image.Gray {
	tiles := map[string]*image.Gray{}
	dec := xml.NewDecoder(bytes.NewReader(src))
	dec.Strict = false
	dec.Entity = map[string]string{}
	var tile *image.Gray
	for {
		tok, err := dec.Token()
		if err != nil {
			break
		}
		switch t := tok.(type) {
		case xml.StartElement:
			at := map[string]string{}
			for _, a := range t.Attr {
				at[strings.ToLower(a.Name.Local)] = a.Value
			}
			switch strings.ToLower(t.Name.Local) {
			case "pattern":
				w, h := int(svgNum(at["width"])), int(svgNum(at["height"]))
				if tile = nil; at["id"] != "" && w > 0 && h > 0 && w <= 64 && h <= 64 && len(tiles) < 64 {
					tile = image.NewGray(image.Rect(0, 0, w, h))
					draw.Draw(tile, tile.Bounds(), image.White, image.Point{}, draw.Src)
					tiles[at["id"]] = tile
				}
			case "rect":
				if tile == nil {
					break
				}
				gray := uint8(0)
				if c, ok := svgColor(at["fill"]); ok && !c.none {
					gray = c.gray
				} else if ok {
					break
				}
				x, y := int(svgNum(at["x"])), int(svgNum(at["y"]))
				r := image.Rect(x, y, x+int(svgNum(at["width"])), y+int(svgNum(at["height"]))).Intersect(tile.Bounds())
				draw.Draw(tile, r, image.NewUniform(color.Gray{gray}), image.Point{}, draw.Src)
			}
		case xml.EndElement:
			if strings.ToLower(t.Name.Local) == "pattern" {
				tile = nil
			}
		}
	}
	return tiles
}

// svgTiled is a tile laid side by side over the whole picture.
type svgTiled struct{ t *image.Gray }

func (s svgTiled) ColorModel() color.Model { return color.GrayModel }
func (s svgTiled) Bounds() image.Rectangle {
	return image.Rect(-1<<20, -1<<20, 1<<20, 1<<20)
}
func (s svgTiled) At(x, y int) color.Color {
	w, h := s.t.Bounds().Dx(), s.t.Bounds().Dy()
	return s.t.GrayAt(((x%w)+w)%w, ((y%h)+h)%h)
}

func svgDraw(src []byte, W, H int, tiles map[string]*image.Gray) (*image.Gray, error) {
	if len(src) > svgMaxBytes {
		return nil, errors.New("This drawing is larger than 2 MB.")
	}
	low := bytes.ToLower(src[:min(len(src), 4096)])
	if bytes.Contains(low, []byte("<!doctype")) || bytes.Contains(low, []byte("<!entity")) {
		return nil, errors.New("This drawing declares a document type; only plain SVG is drawn.")
	}
	d := &svgDrawer{dst: image.NewRGBA(image.Rect(0, 0, W, H)), W: W, H: H, tiles: tiles}
	draw.Draw(d.dst, d.dst.Bounds(), image.White, image.Point{}, draw.Src)

	dec := xml.NewDecoder(bytes.NewReader(src))
	dec.Strict = false // assistants forget to close things; unknown entities stay text
	dec.Entity = map[string]string{}
	stack := []svgState{{m: svgIdent, fill: svgPaint{gray: 0}, stroke: svgPaint{none: true}, strokeW: 1, opacity: 1, fillOpacity: 1, strokeOp: 1}}
	skip := 0 // inside an element whose content is never drawn
	seenRoot := false
	for {
		tok, err := dec.Token()
		if err != nil {
			break // the end, or a broken tail: what was drawn stays
		}
		switch t := tok.(type) {
		case xml.StartElement:
			name := strings.ToLower(t.Name.Local)
			if skip > 0 {
				skip++
				continue
			}
			if len(stack) >= svgMaxDepth {
				return nil, errSVGTooBig
			}
			d.elements++
			if d.elements > svgMaxElements {
				return nil, errSVGTooBig
			}
			at := map[string]string{}
			for _, a := range t.Attr {
				at[strings.ToLower(a.Name.Local)] = a.Value
			}
			// style="fill:#000; stroke:none" counts as attributes
			for _, decl := range strings.Split(at["style"], ";") {
				if k, v, ok := strings.Cut(decl, ":"); ok {
					at[strings.ToLower(strings.TrimSpace(k))] = strings.TrimSpace(v)
				}
			}
			st := stack[len(stack)-1]
			switch name {
			case "svg":
				if !seenRoot {
					seenRoot = true
					st.m = svgCover(at, W, H)
				}
			case "defs", "clippath", "mask", "symbol", "pattern", "marker", "script", "style", "metadata", "title", "desc",
				"lineargradient", "radialgradient", "filter", "foreignobject", "text", "image", "use", "a", "switch", "animate", "set":
				skip = 1
				continue
			}
			if !seenRoot {
				return nil, errors.New("This isn’t an SVG drawing.")
			}
			if at["display"] == "none" || at["visibility"] == "hidden" {
				skip = 1
				continue
			}
			svgApplyAttrs(&st, at)
			if v, ok := at["fill"]; ok && d.tiles != nil { // (a fill of its own takes an inherited pattern's place)
				st.fillTile = d.tiles[strings.TrimSuffix(strings.TrimPrefix(strings.TrimSpace(v), "url(#"), ")")]
			}
			stack = append(stack, st)
			var subs [][]svgPt
			closed := false
			switch name {
			case "rect":
				subs, closed = svgRect(at), true
			case "circle":
				r := svgNum(at["r"])
				subs, closed = svgEllipse(svgNum(at["cx"]), svgNum(at["cy"]), r, r), true
			case "ellipse":
				subs, closed = svgEllipse(svgNum(at["cx"]), svgNum(at["cy"]), svgNum(at["rx"]), svgNum(at["ry"])), true
			case "line":
				subs = [][]svgPt{{{svgNum(at["x1"]), svgNum(at["y1"])}, {svgNum(at["x2"]), svgNum(at["y2"])}}}
				st.fill.none = true
			case "polyline", "polygon":
				n := svgNums(at["points"])
				var p []svgPt
				for i := 0; i+1 < len(n); i += 2 {
					p = append(p, svgPt{n[i], n[i+1]})
				}
				if len(p) > 1 {
					subs = [][]svgPt{p}
				}
				closed = name == "polygon"
			case "path":
				var flags []bool
				subs, flags = svgPath(at["d"], st.m.scale())
				if err := d.shape(st, subs, flags, false); err != nil {
					return nil, err
				}
				subs = nil
			}
			if subs != nil {
				flags := make([]bool, len(subs))
				for i := range flags {
					flags[i] = closed
				}
				if err := d.shape(st, subs, flags, false); err != nil {
					return nil, err
				}
			}
		case xml.EndElement:
			if skip > 0 {
				skip--
				continue
			}
			if len(stack) > 1 {
				stack = stack[:len(stack)-1]
			}
		}
	}
	if !seenRoot {
		return nil, errors.New("This isn’t an SVG drawing.")
	}
	out := image.NewGray(d.dst.Bounds())
	draw.Draw(out, out.Bounds(), d.dst, image.Point{}, draw.Src)
	return out, nil
}

// svgCover maps the drawing's viewBox onto the whole output, scaled to cover
// it and centred.
func svgCover(at map[string]string, W, H int) svgMat {
	vb := svgNums(at["viewbox"])
	var x, y, w, h float64
	if len(vb) == 4 && vb[2] > 0 && vb[3] > 0 {
		x, y, w, h = vb[0], vb[1], vb[2], vb[3]
	} else {
		w, h = svgNum(at["width"]), svgNum(at["height"])
		if w <= 0 || h <= 0 {
			w, h = float64(W), float64(H)
		}
	}
	s := math.Max(float64(W)/w, float64(H)/h)
	return svgMat{s, 0, 0, s, (float64(W)-w*s)/2 - x*s, (float64(H)-h*s)/2 - y*s}
}

func svgApplyAttrs(st *svgState, at map[string]string) {
	if v, ok := at["transform"]; ok {
		st.m = st.m.mul(svgTransform(v))
	}
	if v, ok := at["fill"]; ok {
		if p, ok := svgColor(v); ok {
			st.fill = p
		}
	}
	if v, ok := at["stroke"]; ok {
		if p, ok := svgColor(v); ok {
			st.stroke = p
		}
	}
	if v, ok := at["stroke-width"]; ok {
		if w := svgNum(v); w >= 0 {
			st.strokeW = w
		}
	}
	if v, ok := at["opacity"]; ok {
		st.opacity *= svgUnit(v)
	}
	if v, ok := at["fill-opacity"]; ok {
		st.fillOpacity = svgUnit(v)
	}
	if v, ok := at["stroke-opacity"]; ok {
		st.strokeOp = svgUnit(v)
	}
}

func svgUnit(v string) float64 {
	v = strings.TrimSpace(v)
	f := svgNum(v)
	if strings.HasSuffix(v, "%") {
		f /= 100
	}
	return math.Max(0, math.Min(1, f))
}

// svgNum reads a length: the number, whatever unit follows it.
func svgNum(v string) float64 {
	v = strings.TrimSpace(v)
	end := 0
	for end < len(v) && (v[end] == '+' || v[end] == '-' || v[end] == '.' || v[end] == 'e' && end > 0 && end+1 < len(v) && v[end+1] != 'm' && v[end+1] != 'x' || v[end] >= '0' && v[end] <= '9') {
		end++
	}
	f, err := strconv.ParseFloat(v[:end], 64)
	if err != nil || math.IsNaN(f) || math.IsInf(f, 0) {
		return 0
	}
	return f
}

// svgNums reads a list of numbers separated by spaces, commas or just signs.
func svgNums(v string) []float64 {
	var out []float64
	i := 0
	for i < len(v) {
		c := v[i]
		if !(c == '+' || c == '-' || c == '.' || c >= '0' && c <= '9') {
			i++
			continue
		}
		j := i + 1
		dot := c == '.'
		for j < len(v) {
			c := v[j]
			if c >= '0' && c <= '9' {
				j++
			} else if c == '.' && !dot {
				dot = true
				j++
			} else if (c == 'e' || c == 'E') && j+1 < len(v) && (v[j+1] == '-' || v[j+1] == '+' || v[j+1] >= '0' && v[j+1] <= '9') {
				j += 2
			} else {
				break
			}
		}
		if f, err := strconv.ParseFloat(v[i:j], 64); err == nil && !math.IsNaN(f) && !math.IsInf(f, 0) {
			out = append(out, f)
		}
		i = j
		if len(out) > svgMaxPoints {
			break
		}
	}
	return out
}

var svgNamed = map[string]uint8{"black": 0, "white": 255, "gray": 128, "grey": 128, "silver": 192, "lightgray": 211, "lightgrey": 211,
	"darkgray": 169, "darkgrey": 169, "dimgray": 105, "dimgrey": 105, "gainsboro": 220, "whitesmoke": 245, "currentcolor": 0,
	// colours come out as the gray of their brightness
	"red": 76, "green": 75, "blue": 29, "yellow": 226, "orange": 173, "purple": 53, "brown": 81, "pink": 212, "navy": 15, "teal": 89}

// svgColor reads a paint as a gray (by brightness); ok is false for what it
// can't read, which then changes nothing.
func svgColor(v string) (svgPaint, bool) {
	v = strings.ToLower(strings.TrimSpace(v))
	switch {
	case v == "none" || v == "transparent":
		return svgPaint{none: true}, true
	case strings.HasPrefix(v, "url("):
		return svgPaint{gray: 128}, true
	case strings.HasPrefix(v, "#"):
		hex := v[1:]
		if len(hex) == 3 || len(hex) == 4 {
			hex = string([]byte{hex[0], hex[0], hex[1], hex[1], hex[2], hex[2]})
		}
		if len(hex) < 6 {
			return svgPaint{}, false
		}
		n, err := strconv.ParseUint(hex[:6], 16, 32)
		if err != nil {
			return svgPaint{}, false
		}
		return svgPaint{gray: svgLuma(float64(n>>16&255), float64(n>>8&255), float64(n&255))}, true
	case strings.HasPrefix(v, "rgb"):
		open, shut := strings.Index(v, "("), strings.Index(v, ")")
		if open < 0 || shut < open {
			return svgPaint{}, false
		}
		parts := strings.FieldsFunc(v[open+1:shut], func(r rune) bool { return r == ',' || r == ' ' || r == '/' })
		if len(parts) < 3 {
			return svgPaint{}, false
		}
		var c [3]float64
		for i := 0; i < 3; i++ {
			c[i] = svgNum(parts[i])
			if strings.HasSuffix(parts[i], "%") {
				c[i] *= 2.55
			}
		}
		return svgPaint{gray: svgLuma(c[0], c[1], c[2])}, true
	}
	if g, ok := svgNamed[v]; ok {
		return svgPaint{gray: g}, true
	}
	return svgPaint{}, false
}

func svgLuma(r, g, b float64) uint8 {
	return uint8(math.Max(0, math.Min(255, math.Round(0.299*r+0.587*g+0.114*b))))
}

func svgTransform(v string) svgMat {
	m := svgIdent
	for v != "" {
		open := strings.Index(v, "(")
		if open < 0 {
			break
		}
		shut := strings.Index(v[open:], ")")
		if shut < 0 {
			break
		}
		name := strings.ToLower(strings.Trim(v[:open], " ,\t\n"))
		n := svgNums(v[open+1 : open+shut])
		v = v[open+shut+1:]
		arg := func(i int, def float64) float64 {
			if i < len(n) {
				return n[i]
			}
			return def
		}
		var t svgMat
		switch name {
		case "translate":
			t = svgMat{1, 0, 0, 1, arg(0, 0), arg(1, 0)}
		case "scale":
			t = svgMat{arg(0, 1), 0, 0, arg(1, arg(0, 1)), 0, 0}
		case "rotate":
			a := arg(0, 0) * math.Pi / 180
			r := svgMat{math.Cos(a), math.Sin(a), -math.Sin(a), math.Cos(a), 0, 0}
			cx, cy := arg(1, 0), arg(2, 0)
			t = svgMat{1, 0, 0, 1, cx, cy}.mul(r).mul(svgMat{1, 0, 0, 1, -cx, -cy})
		case "skewx":
			t = svgMat{1, 0, math.Tan(arg(0, 0) * math.Pi / 180), 1, 0, 0}
		case "skewy":
			t = svgMat{1, math.Tan(arg(0, 0) * math.Pi / 180), 0, 1, 0, 0}
		case "matrix":
			if len(n) < 6 {
				continue
			}
			t = svgMat{n[0], n[1], n[2], n[3], n[4], n[5]}
		default:
			continue
		}
		m = m.mul(t)
	}
	return m
}

func svgRect(at map[string]string) [][]svgPt {
	x, y, w, h := svgNum(at["x"]), svgNum(at["y"]), svgNum(at["width"]), svgNum(at["height"])
	// 100% is the usual "fill the picture": far larger than any screen
	if strings.HasSuffix(strings.TrimSpace(at["width"]), "%") {
		x, w = -1e5, 2e5
	}
	if strings.HasSuffix(strings.TrimSpace(at["height"]), "%") {
		y, h = -1e5, 2e5
	}
	if w <= 0 || h <= 0 {
		return nil
	}
	rx, ry := svgNum(at["rx"]), svgNum(at["ry"])
	if _, ok := at["rx"]; !ok {
		rx = ry
	}
	if _, ok := at["ry"]; !ok {
		ry = rx
	}
	rx, ry = math.Min(math.Max(rx, 0), w/2), math.Min(math.Max(ry, 0), h/2)
	if rx == 0 || ry == 0 {
		return [][]svgPt{{{x, y}, {x + w, y}, {x + w, y + h}, {x, y + h}}}
	}
	var p []svgPt
	corner := func(cx, cy, from float64) {
		for i := 0; i <= 8; i++ {
			a := from + float64(i)/8*math.Pi/2
			p = append(p, svgPt{cx + rx*math.Cos(a), cy + ry*math.Sin(a)})
		}
	}
	corner(x+w-rx, y+ry, -math.Pi/2)
	corner(x+w-rx, y+h-ry, 0)
	corner(x+rx, y+h-ry, math.Pi/2)
	corner(x+rx, y+ry, math.Pi)
	return [][]svgPt{p}
}

func svgEllipse(cx, cy, rx, ry float64) [][]svgPt {
	if rx <= 0 || ry <= 0 {
		return nil
	}
	const n = 72
	p := make([]svgPt, n)
	for i := range p {
		a := float64(i) / n * 2 * math.Pi
		p[i] = svgPt{cx + rx*math.Cos(a), cy + ry*math.Sin(a)}
	}
	return [][]svgPt{p}
}

// svgPath flattens a path's d into polylines (in the path's own units) and
// says which are closed. scale is how much the path is enlarged on screen:
// curves get enough points for it.
func svgPath(d string, scale float64) ([][]svgPt, []bool) {
	var subs [][]svgPt
	var closed []bool
	var cur []svgPt
	var x, y, sx, sy float64 // the pen, and where the sub-path began
	var cx, cy float64       // the last control point, for S and T
	var last byte
	total := 0
	end := func(z bool) {
		if len(cur) > 1 {
			subs = append(subs, cur)
			closed = append(closed, z)
		}
		cur = nil
	}
	add := func(px, py float64) {
		if total < svgMaxPoints {
			cur = append(cur, svgPt{px, py})
			total++
		}
	}
	steps := func(length float64) int {
		n := int(math.Ceil(math.Sqrt(length*math.Max(scale, 0.01)) * 0.9))
		return max(4, min(n, 120))
	}
	cubic := func(x1, y1, x2, y2, x3, y3 float64) {
		n := steps(math.Hypot(x1-x, y1-y) + math.Hypot(x2-x1, y2-y1) + math.Hypot(x3-x2, y3-y2))
		x0, y0 := x, y
		for i := 1; i <= n; i++ {
			t := float64(i) / float64(n)
			u := 1 - t
			add(u*u*u*x0+3*u*u*t*x1+3*u*t*t*x2+t*t*t*x3, u*u*u*y0+3*u*u*t*y1+3*u*t*t*y2+t*t*t*y3)
		}
		cx, cy, x, y = x2, y2, x3, y3
	}
	quad := func(x1, y1, x2, y2 float64) {
		n := steps(math.Hypot(x1-x, y1-y) + math.Hypot(x2-x1, y2-y1))
		x0, y0 := x, y
		for i := 1; i <= n; i++ {
			t := float64(i) / float64(n)
			u := 1 - t
			add(u*u*x0+2*u*t*x1+t*t*x2, u*u*y0+2*u*t*y1+t*t*y2)
		}
		cx, cy, x, y = x1, y1, x2, y2
	}
	arc := func(rx, ry, rot float64, large, sweep bool, x2, y2 float64) {
		rx, ry = math.Abs(rx), math.Abs(ry)
		if rx == 0 || ry == 0 || (x == x2 && y == y2) {
			add(x2, y2)
			x, y = x2, y2
			return
		}
		// the endpoint form to the centre form (SVG's implementation notes)
		phi := rot * math.Pi / 180
		cp, sp := math.Cos(phi), math.Sin(phi)
		dx, dy := (x-x2)/2, (y-y2)/2
		x1p, y1p := cp*dx+sp*dy, -sp*dx+cp*dy
		if l := x1p*x1p/(rx*rx) + y1p*y1p/(ry*ry); l > 1 {
			rx, ry = rx*math.Sqrt(l), ry*math.Sqrt(l)
		}
		num := rx*rx*ry*ry - rx*rx*y1p*y1p - ry*ry*x1p*x1p
		den := rx*rx*y1p*y1p + ry*ry*x1p*x1p
		co := 0.0
		if den > 0 && num > 0 {
			co = math.Sqrt(num / den)
		}
		if large == sweep {
			co = -co
		}
		cxp, cyp := co*rx*y1p/ry, -co*ry*x1p/rx
		ccx, ccy := cp*cxp-sp*cyp+(x+x2)/2, sp*cxp+cp*cyp+(y+y2)/2
		ang := func(ux, uy, vx, vy float64) float64 {
			return math.Atan2(ux*vy-uy*vx, ux*vx+uy*vy)
		}
		t1 := ang(1, 0, (x1p-cxp)/rx, (y1p-cyp)/ry)
		dt := ang((x1p-cxp)/rx, (y1p-cyp)/ry, (-x1p-cxp)/rx, (-y1p-cyp)/ry)
		if !sweep && dt > 0 {
			dt -= 2 * math.Pi
		} else if sweep && dt < 0 {
			dt += 2 * math.Pi
		}
		n := steps(math.Abs(dt) * math.Max(rx, ry))
		for i := 1; i <= n; i++ {
			a := t1 + dt*float64(i)/float64(n)
			ex, ey := rx*math.Cos(a), ry*math.Sin(a)
			add(cp*ex-sp*ey+ccx, sp*ex+cp*ey+ccy)
		}
		x, y = x2, y2
	}

	i := 0
	var cmd byte
	next := func() (float64, bool) {
		for i < len(d) && (d[i] == ' ' || d[i] == ',' || d[i] == '\t' || d[i] == '\n' || d[i] == '\r') {
			i++
		}
		if i >= len(d) {
			return 0, false
		}
		c := d[i]
		if !(c == '+' || c == '-' || c == '.' || c >= '0' && c <= '9') {
			return 0, false
		}
		j := i + 1
		dot := c == '.'
		for j < len(d) {
			c := d[j]
			if c >= '0' && c <= '9' {
				j++
			} else if c == '.' && !dot {
				dot = true
				j++
			} else if (c == 'e' || c == 'E') && j+1 < len(d) && (d[j+1] == '-' || d[j+1] == '+' || d[j+1] >= '0' && d[j+1] <= '9') {
				j += 2
			} else {
				break
			}
		}
		f, err := strconv.ParseFloat(d[i:j], 64)
		i = j
		if err != nil || math.IsNaN(f) || math.IsInf(f, 0) {
			return 0, false
		}
		return f, true
	}
	// an arc's two flags may be written without a space after them: "a1 1 0 01 2 2"
	flag := func() (bool, bool) {
		for i < len(d) && (d[i] == ' ' || d[i] == ',' || d[i] == '\t' || d[i] == '\n' || d[i] == '\r') {
			i++
		}
		if i < len(d) && (d[i] == '0' || d[i] == '1') {
			i++
			return d[i-1] == '1', true
		}
		return false, false
	}
	for i < len(d) && total < svgMaxPoints {
		for i < len(d) && (d[i] == ' ' || d[i] == ',' || d[i] == '\t' || d[i] == '\n' || d[i] == '\r') {
			i++
		}
		if i >= len(d) {
			break
		}
		c := d[i]
		if c >= 'A' && c <= 'Z' || c >= 'a' && c <= 'z' {
			cmd = c
			i++
		} else if cmd == 0 {
			break
		} else if cmd == 'M' {
			cmd = 'L' // more pairs after a move are lines
		} else if cmd == 'm' {
			cmd = 'l'
		}
		rel := cmd >= 'a'
		var a [6]float64
		read := func(n int) bool {
			for k := 0; k < n; k++ {
				v, ok := next()
				if !ok {
					return false
				}
				a[k] = v
			}
			return true
		}
		ox, oy := 0.0, 0.0
		if rel {
			ox, oy = x, y
		}
		switch cmd {
		case 'M', 'm':
			if !read(2) {
				i = len(d)
				break
			}
			end(false)
			x, y = a[0]+ox, a[1]+oy
			sx, sy = x, y
			add(x, y)
		case 'L', 'l':
			if !read(2) {
				i = len(d)
				break
			}
			x, y = a[0]+ox, a[1]+oy
			add(x, y)
		case 'H', 'h':
			if !read(1) {
				i = len(d)
				break
			}
			x = a[0] + ox
			add(x, y)
		case 'V', 'v':
			if !read(1) {
				i = len(d)
				break
			}
			y = a[0] + oy
			add(x, y)
		case 'C', 'c':
			if !read(6) {
				i = len(d)
				break
			}
			cubic(a[0]+ox, a[1]+oy, a[2]+ox, a[3]+oy, a[4]+ox, a[5]+oy)
		case 'S', 's':
			if !read(4) {
				i = len(d)
				break
			}
			x1, y1 := x, y
			if last == 'C' || last == 'c' || last == 'S' || last == 's' {
				x1, y1 = 2*x-cx, 2*y-cy
			}
			cubic(x1, y1, a[0]+ox, a[1]+oy, a[2]+ox, a[3]+oy)
		case 'Q', 'q':
			if !read(4) {
				i = len(d)
				break
			}
			quad(a[0]+ox, a[1]+oy, a[2]+ox, a[3]+oy)
		case 'T', 't':
			if !read(2) {
				i = len(d)
				break
			}
			x1, y1 := x, y
			if last == 'Q' || last == 'q' || last == 'T' || last == 't' {
				x1, y1 = 2*x-cx, 2*y-cy
			}
			quad(x1, y1, a[0]+ox, a[1]+oy)
		case 'A', 'a':
			if !read(3) {
				i = len(d)
				break
			}
			large, ok1 := flag()
			sweep, ok2 := flag()
			rx, ry, rot := a[0], a[1], a[2]
			if !ok1 || !ok2 || !read(2) {
				i = len(d)
				break
			}
			arc(rx, ry, rot, large, sweep, a[0]+ox, a[1]+oy)
		case 'Z', 'z':
			end(true)
			x, y = sx, sy
			add(x, y) // a path may go on from where it began
		default:
			i = len(d) // an unknown command ends the path
		}
		last = cmd
	}
	end(false)
	return subs, closed
}

// shape fills and strokes flattened sub-paths (in user units) with a state.
func (d *svgDrawer) shape(st svgState, subs [][]svgPt, closed []bool, _ bool) error {
	if len(subs) == 0 {
		return nil
	}
	// to the screen
	dev := make([][]svgPt, len(subs))
	for i, s := range subs {
		d.points += len(s)
		if d.points > svgMaxPoints {
			return errSVGTooBig
		}
		p := make([]svgPt, len(s))
		for j, q := range s {
			p[j].x, p[j].y = st.m.apply(q.x, q.y)
		}
		dev[i] = p
	}
	if !st.fill.none && st.opacity*st.fillOpacity > 0.004 {
		d.fillPolys(dev, st.fill.gray, st.opacity*st.fillOpacity, st.fillTile)
	}
	w := st.strokeW * st.m.scale()
	if !st.stroke.none && w > 0 && st.opacity*st.strokeOp > 0.004 {
		if w < 1 {
			w = 1 // a hairline is still a line on E-Ink
		}
		var polys [][]svgPt
		for i, p := range dev {
			polys = append(polys, svgStroke(p, closed[i], w)...)
		}
		d.points += len(polys) * 4
		if d.points > svgMaxPoints*4 {
			return errSVGTooBig
		}
		d.fillPolys(polys, st.stroke.gray, st.opacity*st.strokeOp, nil)
	}
	return nil
}

// svgStroke turns a polyline into pieces that cover its stroke: a box along
// each segment and a round dot at each point (round joins and caps), every
// piece wound the same way so that overlaps stay filled.
func svgStroke(p []svgPt, closed bool, w float64) [][]svgPt {
	var out [][]svgPt
	h := w / 2
	n := len(p)
	seg := func(a, b svgPt) {
		dx, dy := b.x-a.x, b.y-a.y
		l := math.Hypot(dx, dy)
		if l < 1e-6 {
			return
		}
		nx, ny := -dy/l*h, dx/l*h
		out = append(out, []svgPt{{a.x + nx, a.y + ny}, {b.x + nx, b.y + ny}, {b.x - nx, b.y - ny}, {a.x - nx, a.y - ny}})
	}
	for i := 0; i+1 < n; i++ {
		seg(p[i], p[i+1])
	}
	if closed && n > 2 {
		seg(p[n-1], p[0])
	}
	if h >= 0.75 { // thinner than that, the boxes meet well enough
		k := max(6, min(int(h*1.5)+4, 24))
		for i := 0; i < n; i++ {
			c := make([]svgPt, k)
			for j := range c {
				a := float64(j) / float64(k) * 2 * math.Pi
				c[j] = svgPt{p[i].x + h*math.Cos(a), p[i].y + h*math.Sin(a)}
			}
			out = append(out, c)
		}
	}
	// the same winding for all
	for _, q := range out {
		area := 0.0
		for i := range q {
			j := (i + 1) % len(q)
			area += q[i].x*q[j].y - q[j].x*q[i].y
		}
		if area < 0 {
			for i, j := 0, len(q)-1; i < j; i, j = i+1, j-1 {
				q[i], q[j] = q[j], q[i]
			}
		}
	}
	return out
}

// fillPolys fills polygons (screen pixels) in one gray, or with a tile laid
// over the picture from its corner, only over the part of the screen they touch.
func (d *svgDrawer) fillPolys(polys [][]svgPt, gray uint8, alpha float64, tile *image.Gray) {
	minX, minY, maxX, maxY := math.Inf(1), math.Inf(1), math.Inf(-1), math.Inf(-1)
	for _, p := range polys {
		for _, q := range p {
			minX, maxX = math.Min(minX, q.x), math.Max(maxX, q.x)
			minY, maxY = math.Min(minY, q.y), math.Max(maxY, q.y)
		}
	}
	x0, y0 := int(math.Max(0, math.Floor(minX))), int(math.Max(0, math.Floor(minY)))
	x1, y1 := int(math.Min(float64(d.W), math.Ceil(maxX))), int(math.Min(float64(d.H), math.Ceil(maxY)))
	if x1 <= x0 || y1 <= y0 {
		return
	}
	w, h := x1-x0, y1-y0
	d.ras.Reset(w, h)
	// far outside the screen a point is brought to its edge's neighbourhood:
	// the part on screen is the same, and the numbers stay small
	clamp := func(v, lo, hi float64) float32 { return float32(math.Max(lo-4, math.Min(hi+4, v))) }
	for _, p := range polys {
		if len(p) < 3 {
			continue
		}
		for i, q := range p {
			px, py := clamp(q.x-float64(x0), 0, float64(w)), clamp(q.y-float64(y0), 0, float64(h))
			if i == 0 {
				d.ras.MoveTo(px, py)
			} else {
				d.ras.LineTo(px, py)
			}
		}
		d.ras.ClosePath()
	}
	a := uint8(math.Round(alpha * 255))
	if tile != nil { // (a picture of our own: no part of it is half there)
		d.ras.Draw(d.dst, image.Rect(x0, y0, x1, y1), svgTiled{tile}, image.Point{X: x0, Y: y0})
		return
	}
	src := image.NewUniform(color.NRGBA{gray, gray, gray, a})
	d.ras.Draw(d.dst, image.Rect(x0, y0, x1, y1), src, image.Point{})
}
