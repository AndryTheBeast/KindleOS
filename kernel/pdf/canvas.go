package pdf

// canvas is what is drawn on: gray, white to begin with; a is how much of
// each dot is covered, for a piece that is laid over the page later.
type canvas struct {
	w, h int
	pix  []uint8
	a    []uint8
}

func newCanvas(w, h int, clear bool) *canvas {
	c := &canvas{w: w, h: h, pix: make([]uint8, w*h)}
	if clear {
		c.a = make([]uint8, w*h)
	} else {
		for i := range c.pix {
			c.pix[i] = 255
		}
	}
	return c
}

type clip struct {
	box [4]int
	m   *mask // nil: all of the box
}

func (m *mask) at(x, y int) uint8 {
	x -= m.x
	y -= m.y
	if x < 0 || y < 0 || x >= m.w || y >= m.h {
		return 0
	}
	return m.a[y*m.w+x]
}

func (c clip) and(m *mask) clip {
	if m == nil {
		c.box[2] = c.box[0]
		return c
	}
	if c.m != nil {
		if m = m.and(c.m); m == nil {
			c.box[2] = c.box[0]
			return c
		}
	}
	c.box = [4]int{max(c.box[0], m.x), max(c.box[1], m.y), min(c.box[2], m.x+m.w), min(c.box[3], m.y+m.h)}
	c.m = m
	return c
}

func (c clip) empty() bool { return c.box[2] <= c.box[0] || c.box[3] <= c.box[1] }

func mix(blend string, back, src uint32) uint32 {
	switch blend {
	case "Multiply":
		return back * src / 255
	case "Screen":
		return 255 - (255-back)*(255-src)/255
	case "Darken":
		return min(back, src)
	case "Lighten":
		return max(back, src)
	case "Difference", "Exclusion":
		return max(back, src) - min(back, src)
	case "ColorBurn":
		if src == 0 {
			return 0
		}
		return 255 - min(255, (255-back)*255/src)
	case "ColorDodge":
		if src == 255 {
			return 255
		}
		return min(255, back*255/(255-src))
	case "Overlay", "HardLight", "SoftLight":
		a, b := back, src
		if blend == "HardLight" {
			a, b = src, back
		}
		if a < 128 {
			return 2 * a * b / 255
		}
		return 255 - 2*(255-a)*(255-b)/255
	}
	return src
}

// dot lays gray g over a dot, cov of 255 of it.
func (c *canvas) dot(x, y int, g, cov uint32, blend string) {
	i := y*c.w + x
	back := uint32(c.pix[i])
	if c.a == nil {
		if blend != "" {
			g = mix(blend, back, g)
		}
		if cov == 255 {
			c.pix[i] = uint8(g)
			return
		}
		c.pix[i] = uint8((back*(255-cov) + g*cov + 127) / 255)
		return
	}
	ba := uint32(c.a[i])
	if blend != "" && ba > 0 {
		g = (g*(255-ba) + mix(blend, back, g)*ba) / 255
	}
	na := cov + ba*(255-cov)/255
	if na == 0 {
		return
	}
	c.pix[i] = uint8((g*cov + back*(ba*(255-cov)/255)) / na)
	c.a[i] = uint8(na)
}

// paint fills what m covers with one gray.
func (c *canvas) paint(m *mask, cl clip, dx, dy int, g float64, alpha float64, blend string) {
	if m == nil {
		return
	}
	x0, y0 := max(cl.box[0], m.x+dx), max(cl.box[1], m.y+dy)
	x1, y1 := min(cl.box[2], m.x+dx+m.w), min(cl.box[3], m.y+dy+m.h)
	if x1 <= x0 || y1 <= y0 {
		return
	}
	v := uint32(unit(g)*255 + 0.5)
	al := uint32(unit(alpha)*256 + 0.5)
	fast := c.a == nil && blend == "" && cl.m == nil && al == 256
	for y := y0; y < y1; y++ {
		row := m.a[(y-dy-m.y)*m.w+x0-dx-m.x:]
		if fast {
			dst := c.pix[y*c.w+x0 : y*c.w+x1]
			for i := range dst {
				switch k := uint32(row[i]); k {
				case 0:
				case 255:
					dst[i] = uint8(v)
				default:
					dst[i] = uint8((uint32(dst[i])*(255-k) + v*k + 127) / 255)
				}
			}
			continue
		}
		for x := x0; x < x1; x++ {
			k := uint32(row[x-x0])
			if k == 0 {
				continue
			}
			if cl.m != nil {
				k = k * uint32(cl.m.at(x, y)) / 255
			}
			if k = k * al >> 8; k > 0 {
				c.dot(x, y, v, k, blend)
			}
		}
	}
}

// paintBy fills with what at gives for each dot: its gray and how much of it.
func (c *canvas) paintBy(m *mask, cl clip, alpha float64, blend string, at func(x, y int) (g, cov uint32)) {
	if m == nil {
		return
	}
	al := uint32(unit(alpha)*256 + 0.5)
	for y := max(cl.box[1], m.y); y < min(cl.box[3], m.y+m.h); y++ {
		for x := max(cl.box[0], m.x); x < min(cl.box[2], m.x+m.w); x++ {
			k := uint32(m.a[(y-m.y)*m.w+x-m.x])
			if k > 0 && cl.m != nil {
				k = k * uint32(cl.m.at(x, y)) / 255
			}
			if k == 0 {
				continue
			}
			g, cov := at(x, y)
			if k = k * cov / 255 * al >> 8; k > 0 {
				c.dot(x, y, g, k, blend)
			}
		}
	}
}

// boxMask is a box, all of it covered.
func boxMask(b [4]int) *mask {
	if b[2] <= b[0] || b[3] <= b[1] {
		return nil
	}
	m := &mask{x: b[0], y: b[1], w: b[2] - b[0], h: b[3] - b[1]}
	m.a = make([]uint8, m.w*m.h)
	for i := range m.a {
		m.a[i] = 255
	}
	return m
}
