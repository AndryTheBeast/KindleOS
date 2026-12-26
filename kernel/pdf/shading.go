package pdf

import "math"

// shade fills m with a run of colours.
func (p *painter) shade(m *mask, pt *pattern, alpha float64, res Dict) {
	if m == nil {
		return
	}
	v := p.d.get(pt.d["Shading"])
	d := p.d.dict(v)
	if d == nil {
		return
	}
	sp := p.d.space(d["ColorSpace"], res, 0)
	inv, ok := pt.m.inv()
	if !ok {
		return
	}
	cl := p.st.clip
	if p.st.soft != nil {
		cl = cl.and(p.st.soft)
	}
	if bb := p.d.floats(d["BBox"]); len(bb) == 4 {
		var q path
		q.rect(bb[0], bb[1], bb[2]-bb[0], bb[3]-bb[1])
		cl = cl.and(fill(q.flat(pt.m), false, cl.box))
	}
	f := p.d.function(d["Function"], 0)
	ends := p.d.arr(d["Extend"])
	ext := [2]bool{}
	for i := range ext {
		if i < len(ends) {
			ext[i], _ = p.d.get(ends[i]).(bool)
		}
	}
	co, dom := p.d.floats(d["Coords"]), p.d.floats(d["Domain"])
	// the colours along the way, once
	var ramp [256]uint8
	along := func() {
		if len(dom) < 2 {
			dom = []float64{0, 1}
		}
		for i := range ramp {
			t := dom[0] + float64(i)/255*(dom[1]-dom[0])
			c := []float64{t}
			if f != nil {
				c = f(c)
			}
			ramp[i] = uint8(unit(sp.gray(c))*255 + 0.5)
		}
	}
	switch kind := p.d.int(d["ShadingType"]); kind {
	case 1:
		if f == nil {
			return
		}
		fm := identity
		if a := p.d.floats(d["Matrix"]); len(a) == 6 {
			fm = toMatrix(a)
		}
		fi, ok := fm.inv()
		if !ok {
			return
		}
		if len(dom) < 4 {
			dom = []float64{0, 1, 0, 1}
		}
		p.c.paintBy(m, cl, alpha, p.st.blend, func(x, y int) (uint32, uint32) {
			u, v := inv.at(float64(x)+0.5, float64(y)+0.5)
			u, v = fi.at(u, v)
			if u < dom[0] || u > dom[1] || v < dom[2] || v > dom[3] {
				return 0, 0
			}
			return uint32(unit(sp.gray(f([]float64{u, v})))*255 + 0.5), 255
		})
	case 2:
		if len(co) < 4 {
			return
		}
		along()
		dx, dy := co[2]-co[0], co[3]-co[1]
		l := dx*dx + dy*dy
		p.c.paintBy(m, cl, alpha, p.st.blend, func(x, y int) (uint32, uint32) {
			u, v := inv.at(float64(x)+0.5, float64(y)+0.5)
			t := 0.0
			if l > 0 {
				t = ((u-co[0])*dx + (v-co[1])*dy) / l
			}
			if t < 0 && !ext[0] || t > 1 && !ext[1] {
				return 0, 0
			}
			return uint32(ramp[int(unit(t)*255+0.5)]), 255
		})
	case 3:
		if len(co) < 6 {
			return
		}
		along()
		x0, y0, r0, x1, y1, r1 := co[0], co[1], co[2], co[3], co[4], co[5]
		dx, dy, dr := x1-x0, y1-y0, r1-r0
		a := dx*dx + dy*dy - dr*dr
		p.c.paintBy(m, cl, alpha, p.st.blend, func(x, y int) (uint32, uint32) {
			u, v := inv.at(float64(x)+0.5, float64(y)+0.5)
			u, v = u-x0, v-y0
			b := u*dx + v*dy + r0*dr
			c := u*u + v*v - r0*r0
			good := func(t float64) bool {
				return r0+t*dr >= 0 && (t >= 0 || ext[0]) && (t <= 1 || ext[1])
			}
			var t float64
			if math.Abs(a) < 1e-9 {
				if b == 0 {
					return 0, 0
				}
				if t = c / (2 * b); !good(t) {
					return 0, 0
				}
			} else {
				q := b*b - a*c
				if q < 0 {
					return 0, 0
				}
				q = math.Sqrt(q)
				t1, t2 := (b+q)/a, (b-q)/a
				if t1 < t2 {
					t1, t2 = t2, t1
				}
				if t = t1; !good(t) {
					if t = t2; !good(t) {
						return 0, 0
					}
				}
			}
			return uint32(ramp[int(unit(t)*255+0.5)]), 255
		})
	case 4, 5, 6, 7:
		if s, ok := v.(*Stream); ok {
			p.mesh(s, d, kind, sp, f, pt.m, m, cl, alpha)
		}
	}
}

type corner struct {
	x, y float64
	g    float64
}

// mesh: triangles and patches, each as triangles between its corners.
func (p *painter) mesh(s *Stream, d Dict, kind int, sp *space, f function, to matrix, m *mask, cl clip, alpha float64) {
	b, _ := p.d.unpack(s, 32<<20, true)
	bx, bc, bf := p.d.int(d["BitsPerCoordinate"]), p.d.int(d["BitsPerComponent"]), p.d.int(d["BitsPerFlag"])
	dec := p.d.floats(d["Decode"])
	n := sp.n
	if f != nil {
		n = 1
	}
	if bx < 1 || bx > 32 || bc < 1 || bc > 16 || bf > 8 || len(dec) < 4+2*n {
		return
	}
	bit := 0
	read := func(k int) float64 {
		v := 0.0
		for i := 0; i < k; i++ {
			v *= 2
			if bit>>3 < len(b) && b[bit>>3]>>(7-uint(bit)&7)&1 == 1 {
				v++
			}
			bit++
		}
		return v
	}
	more := func() bool { return bit/8 < len(b) && !p.stop }
	xy := func() (float64, float64) {
		t := math.Pow(2, float64(bx)) - 1
		x := dec[0] + read(bx)/t*(dec[1]-dec[0])
		y := dec[2] + read(bx)/t*(dec[3]-dec[2])
		return to.at(x, y)
	}
	gray := func() float64 {
		c := make([]float64, n)
		for i := range c {
			c[i] = dec[4+2*i] + read(bc)/float64(int(1)<<bc-1)*(dec[5+2*i]-dec[4+2*i])
		}
		if f != nil {
			c = f(c)
		}
		return unit(sp.gray(c))
	}
	part := 0
	tri := func(a, b, c corner) {
		if part++; part > 200000 {
			p.stop = true
			return
		}
		area := (b.x-a.x)*(c.y-a.y) - (c.x-a.x)*(b.y-a.y)
		if area == 0 {
			return
		}
		x0, y0 := max(cl.box[0], int(math.Floor(min(a.x, b.x, c.x)))), max(cl.box[1], int(math.Floor(min(a.y, b.y, c.y))))
		x1, y1 := min(cl.box[2], int(math.Ceil(max(a.x, b.x, c.x)))), min(cl.box[3], int(math.Ceil(max(a.y, b.y, c.y))))
		for y := y0; y < y1; y++ {
			for x := x0; x < x1; x++ {
				px, py := float64(x)+0.5, float64(y)+0.5
				u := ((b.x-px)*(c.y-py) - (c.x-px)*(b.y-py)) / area
				v := ((c.x-px)*(a.y-py) - (a.x-px)*(c.y-py)) / area
				if w := 1 - u - v; u >= -1e-6 && v >= -1e-6 && w >= -1e-6 {
					k := uint32(m.at(x, y))
					if cl.m != nil {
						k = k * uint32(cl.m.at(x, y)) / 255
					}
					if k = uint32(float64(k) * unit(alpha)); k > 0 {
						p.c.dot(x, y, uint32(unit(u*a.g+v*b.g+w*c.g)*255+0.5), k, p.st.blend)
					}
				}
			}
		}
	}
	switch kind {
	case 4:
		var a, b, c corner
		for more() {
			flag := int(read(bf))
			one := func() corner {
				x, y := xy()
				q := corner{x, y, gray()}
				bit = (bit + 7) &^ 7
				return q
			}
			switch flag & 3 {
			case 1:
				a, b, c = b, c, one()
			case 2:
				b, c = c, one()
			default:
				a = one()
				read(bf)
				b = one()
				read(bf)
				c = one()
			}
			tri(a, b, c)
		}
	case 5:
		w := p.d.int(d["VerticesPerRow"])
		if w < 2 || w > 10000 {
			return
		}
		var prev []corner
		for more() {
			row := make([]corner, w)
			for i := range row {
				x, y := xy()
				row[i] = corner{x, y, gray()}
			}
			for i := 0; prev != nil && i+1 < w; i++ {
				tri(prev[i], prev[i+1], row[i])
				tri(prev[i+1], row[i+1], row[i])
			}
			prev = row
		}
	default:
		var q [12]point // the edge, from corner to corner
		var g [4]float64
		for more() {
			flag := int(read(bf)) & 3
			from, gf := 0, 0
			if flag > 0 {
				o, og := q, g
				k := 3 * flag
				for i := 0; i < 4; i++ {
					q[i] = o[(k+i)%12]
				}
				g[0], g[1] = og[flag], og[(flag+1)%4]
				from, gf = 4, 2
			}
			for i := from; i < 12; i++ {
				q[i].x, q[i].y = xy()
			}
			if kind == 7 {
				for i := 0; i < 4; i++ {
					xy()
				}
			}
			for i := gf; i < 4; i++ {
				g[i] = gray()
			}
			bit = (bit + 7) &^ 7
			bez := func(a, b, c, d point, t float64) point {
				u := 1 - t
				k0, k1, k2, k3 := u*u*u, 3*u*u*t, 3*u*t*t, t*t*t
				return point{k0*a.x + k1*b.x + k2*c.x + k3*d.x, k0*a.y + k1*b.y + k2*c.y + k3*d.y}
			}
			const N = 8
			var net [N + 1][N + 1]corner
			for i := 0; i <= N; i++ {
				v := float64(i) / N
				l, r := bez(q[0], q[1], q[2], q[3], v), bez(q[9], q[8], q[7], q[6], v)
				for j := 0; j <= N; j++ {
					u := float64(j) / N
					lo, hi := bez(q[0], q[11], q[10], q[9], u), bez(q[3], q[4], q[5], q[6], u)
					x := (1-v)*lo.x + v*hi.x + (1-u)*l.x + u*r.x - ((1-u)*(1-v)*q[0].x + (1-u)*v*q[3].x + u*(1-v)*q[9].x + u*v*q[6].x)
					y := (1-v)*lo.y + v*hi.y + (1-u)*l.y + u*r.y - ((1-u)*(1-v)*q[0].y + (1-u)*v*q[3].y + u*(1-v)*q[9].y + u*v*q[6].y)
					net[i][j] = corner{x, y, (1-u)*((1-v)*g[0]+v*g[1]) + u*((1-v)*g[3]+v*g[2])}
				}
			}
			for i := 0; i < N; i++ {
				for j := 0; j < N; j++ {
					tri(net[i][j], net[i][j+1], net[i+1][j])
					tri(net[i][j+1], net[i+1][j+1], net[i+1][j])
				}
			}
		}
	}
}
