package pdf

import (
	"math"
	"sort"
)

// matrix is a b c d e f: x' = a·x + c·y + e, y' = b·x + d·y + f.
type matrix [6]float64

var identity = matrix{1, 0, 0, 1, 0, 0}

// mul: first m, then n.
func (m matrix) mul(n matrix) matrix {
	return matrix{
		m[0]*n[0] + m[1]*n[2], m[0]*n[1] + m[1]*n[3],
		m[2]*n[0] + m[3]*n[2], m[2]*n[1] + m[3]*n[3],
		m[4]*n[0] + m[5]*n[2] + n[4], m[4]*n[1] + m[5]*n[3] + n[5],
	}
}
func (m matrix) at(x, y float64) (float64, float64) {
	return m[0]*x + m[2]*y + m[4], m[1]*x + m[3]*y + m[5]
}
func (m matrix) det() float64 { return m[0]*m[3] - m[1]*m[2] }
func (m matrix) inv() (matrix, bool) {
	k := m.det()
	if math.Abs(k) < 1e-12 || math.IsNaN(k) || math.IsInf(k, 0) {
		return identity, false
	}
	return matrix{m[3] / k, -m[1] / k, -m[2] / k, m[0] / k, (m[2]*m[5] - m[3]*m[4]) / k, (m[1]*m[4] - m[0]*m[5]) / k}, true
}

// scale is how much larger things get.
func (m matrix) scale() float64 { return math.Sqrt(math.Abs(m.det())) }

func toMatrix(a []float64) matrix {
	if len(a) < 6 {
		return identity
	}
	return matrix{a[0], a[1], a[2], a[3], a[4], a[5]}
}

type point struct{ x, y float64 }

// path is a list of lines and curves: op 'm', 'l', 'c', 'h' (closed).
type path struct {
	op []byte
	pt []point
}

func (p *path) move(x, y float64) { p.op, p.pt = append(p.op, 'm'), append(p.pt, point{x, y}) }
func (p *path) line(x, y float64) {
	if len(p.op) == 0 {
		p.move(x, y)
		return
	}
	p.op, p.pt = append(p.op, 'l'), append(p.pt, point{x, y})
}
func (p *path) curve(a, b, c, d, e, f float64) {
	if len(p.op) == 0 {
		p.move(a, b)
	}
	p.op, p.pt = append(p.op, 'c'), append(p.pt, point{a, b}, point{c, d}, point{e, f})
}
func (p *path) close() {
	if len(p.op) > 0 {
		p.op = append(p.op, 'h')
	}
}
func (p *path) rect(x, y, w, h float64) {
	p.move(x, y)
	p.line(x+w, y)
	p.line(x+w, y+h)
	p.line(x, y+h)
	p.close()
}

// poly is a line of points, closed or not.
type poly struct {
	p      []point
	closed bool
}

const huge = 1e6 // no point lies further away: what is outside the page is cut anyway

func tame(v float64) float64 {
	if v != v {
		return 0
	}
	return max(-huge, min(huge, v))
}

// flat turns the path into lines, on the page.
func (p *path) flat(m matrix) []poly {
	var out []poly
	var cur poly
	i := 0
	var start point
	done := func() {
		if len(cur.p) > 0 {
			out = append(out, cur)
		}
		cur = poly{}
	}
	to := func(q point) point {
		x, y := m.at(q.x, q.y)
		return point{tame(x), tame(y)}
	}
	for _, op := range p.op {
		switch op {
		case 'm':
			done()
			start = to(p.pt[i])
			cur.p = append(cur.p, start)
			i++
		case 'l':
			if len(cur.p) == 0 {
				cur.p = append(cur.p, start)
			}
			cur.p = append(cur.p, to(p.pt[i]))
			i++
		case 'c':
			if len(cur.p) == 0 {
				cur.p = append(cur.p, start)
			}
			a, b, c, d := cur.p[len(cur.p)-1], to(p.pt[i]), to(p.pt[i+1]), to(p.pt[i+2])
			i += 3
			// steps by how bent it is: off by a tenth of a dot at most
			dd := math.Max(math.Hypot(a.x-2*b.x+c.x, a.y-2*b.y+c.y), math.Hypot(b.x-2*c.x+d.x, b.y-2*c.y+d.y))
			n := int(math.Ceil(math.Sqrt(dd * 0.75 / 0.1)))
			n = max(1, min(n, 200))
			for k := 1; k <= n; k++ {
				t := float64(k) / float64(n)
				u := 1 - t
				b0, b1, b2, b3 := u*u*u, 3*u*u*t, 3*u*t*t, t*t*t
				cur.p = append(cur.p, point{b0*a.x + b1*b.x + b2*c.x + b3*d.x, b0*a.y + b1*b.y + b2*c.y + b3*d.y})
			}
		case 'h':
			if len(cur.p) > 0 {
				cur.closed = true
				done()
			}
		}
	}
	done()
	return out
}

// ---------------------------------------------------------------- filling

// mask is how much of each dot is covered, 0 to 255, in a box of the page.
type mask struct {
	x, y, w, h int
	a          []uint8
}

const sub = 4 // lines looked at in one row of dots

type edge struct {
	x0, y0, x1, y1 float64
	dir            int8
}

type cross struct {
	x   float64
	dir int8
}

// fill covers what is inside the lines, cut to the box clip (x0, y0, x1, y1).
// Each row is looked at in four lines; along a line the edge is exact.
func fill(ps []poly, evenOdd bool, clip [4]int) *mask {
	lx, ly, hx, hy := math.Inf(1), math.Inf(1), math.Inf(-1), math.Inf(-1)
	n := 0
	for _, p := range ps {
		n += len(p.p)
		for _, q := range p.p {
			lx, hx = math.Min(lx, q.x), math.Max(hx, q.x)
			ly, hy = math.Min(ly, q.y), math.Max(hy, q.y)
		}
	}
	if n < 2 {
		return nil
	}
	x0, y0 := max(clip[0], int(math.Floor(lx))), max(clip[1], int(math.Floor(ly)))
	x1, y1 := min(clip[2], int(math.Ceil(hx))), min(clip[3], int(math.Ceil(hy)))
	if x1 <= x0 || y1 <= y0 {
		return nil
	}
	m := &mask{x: x0, y: y0, w: x1 - x0, h: y1 - y0}
	m.a = make([]uint8, m.w*m.h)
	edges := make([]edge, 0, n)
	add := func(a, b point) {
		if a.y == b.y {
			return
		}
		if a.y < b.y {
			edges = append(edges, edge{a.x, a.y, b.x, b.y, 1})
		} else {
			edges = append(edges, edge{b.x, b.y, a.x, a.y, -1})
		}
	}
	for _, p := range ps {
		for i := 1; i < len(p.p); i++ {
			add(p.p[i-1], p.p[i])
		}
		if len(p.p) > 1 {
			add(p.p[len(p.p)-1], p.p[0])
		}
	}
	if len(edges) == 0 {
		return nil
	}
	sort.Slice(edges, func(i, j int) bool { return edges[i].y0 < edges[j].y0 })
	acc := make([]float32, m.w+2)
	var live []edge
	var xs []cross
	next := 0
	for y := 0; y < m.h; y++ {
		used := false
		for s := 0; s < sub; s++ {
			sy := float64(y0+y) + (float64(s)+0.5)/sub
			for next < len(edges) && edges[next].y0 <= sy {
				live = append(live, edges[next])
				next++
			}
			xs = xs[:0]
			k := 0
			for _, e := range live {
				if e.y1 <= sy {
					continue
				}
				live[k] = e
				k++
				xs = append(xs, cross{e.x0 + (e.x1-e.x0)*(sy-e.y0)/(e.y1-e.y0) - float64(x0), e.dir})
			}
			live = live[:k]
			if len(xs) < 2 {
				continue
			}
			for i := 1; i < len(xs); i++ { // nearly in order: put each in its place
				for j := i; j > 0 && xs[j].x < xs[j-1].x; j-- {
					xs[j], xs[j-1] = xs[j-1], xs[j]
				}
			}
			w := 0
			for i := 0; i+1 < len(xs); i++ {
				if evenOdd {
					w ^= 1
				} else {
					w += int(xs[i].dir)
				}
				if w != 0 {
					span(acc, xs[i].x, xs[i+1].x, m.w)
					used = true
				}
			}
		}
		if !used {
			continue
		}
		row := m.a[y*m.w : (y+1)*m.w]
		var sum float32
		for x := range row {
			sum += acc[x]
			acc[x] = 0
			v := sum * (255.0 / sub)
			if v > 0 {
				row[x] = uint8(min(v+0.5, 255))
			}
		}
		acc[m.w], acc[m.w+1] = 0, 0
	}
	return m
}

// span adds the stretch a..b of one line: acc holds differences, so a long
// stretch costs no more than a short one.
func span(acc []float32, a, b float64, w int) {
	a, b = max(0, a), min(float64(w), b)
	if b <= a {
		return
	}
	i, j := int(a), int(b)
	fa, fb := float32(a-float64(i)), float32(b-float64(j))
	// what is covered from a on, less what is covered from b on
	acc[i] += 1 - fa
	acc[i+1] += fa
	acc[j] -= 1 - fb
	acc[j+1] -= fb
}

// and keeps of m what is also in o.
func (m *mask) and(o *mask) *mask {
	if m == nil || o == nil {
		return nil
	}
	x0, y0 := max(m.x, o.x), max(m.y, o.y)
	x1, y1 := min(m.x+m.w, o.x+o.w), min(m.y+m.h, o.y+o.h)
	if x1 <= x0 || y1 <= y0 {
		return nil
	}
	out := &mask{x: x0, y: y0, w: x1 - x0, h: y1 - y0}
	out.a = make([]uint8, out.w*out.h)
	for y := y0; y < y1; y++ {
		a := m.a[(y-m.y)*m.w+x0-m.x:]
		b := o.a[(y-o.y)*o.w+x0-o.x:]
		c := out.a[(y-y0)*out.w : (y-y0+1)*out.w]
		for i := range c {
			c[i] = uint8(uint32(a[i]) * uint32(b[i]) / 255)
		}
	}
	return out
}

// ---------------------------------------------------------------- lines

type pen struct {
	width     float64
	cap, join int
	miter     float64
	dash      []float64
	phase     float64
}

// stroke is the outline of a line drawn along ps: one shape for each piece,
// each corner and each end. ps are on the page already; m turns the pen's
// round shape into its shape there.
func stroke(p *path, m matrix, pn pen) []poly {
	k := m.scale()
	w := pn.width
	if w*k < 1 { // never thinner than a dot
		if k < 1e-9 {
			return nil
		}
		w = 1 / k
	}
	// the pen in the path's own space, so that a stretched page stretches it
	big := matrix{k, 0, 0, k, 0, 0}
	inv, ok := big.inv()
	if !ok {
		return nil
	}
	ps := p.flat(big)
	r := w * k / 2
	if len(pn.dash) > 0 {
		ps = dashed(ps, pn, k)
	}
	back := inv.mul(m)
	var out []poly
	add := func(q ...point) {
		// always the same way round, so that pieces lying over each other add up
		a := 0.0
		for i := range q {
			j := (i + 1) % len(q)
			a += q[i].x*q[j].y - q[j].x*q[i].y
		}
		if a < 0 {
			for i, j := 0, len(q)-1; i < j; i, j = i+1, j-1 {
				q[i], q[j] = q[j], q[i]
			}
		}
		for i := range q {
			x, y := back.at(q[i].x, q[i].y)
			q[i] = point{tame(x), tame(y)}
		}
		out = append(out, poly{q, true})
	}
	round := func(c point) {
		n := max(8, min(64, int(math.Sqrt(r)*8)))
		q := make([]point, n)
		for i := range q {
			s, co := math.Sincos(2 * math.Pi * float64(i) / float64(n))
			q[i] = point{c.x + r*co, c.y + r*s}
		}
		add(q...)
	}
	for _, l := range ps {
		pts := l.p[:0:0]
		for _, q := range l.p {
			if len(pts) == 0 || math.Hypot(q.x-pts[len(pts)-1].x, q.y-pts[len(pts)-1].y) > 1e-6 {
				pts = append(pts, q)
			}
		}
		closed := l.closed
		if closed && len(pts) > 1 && math.Hypot(pts[0].x-pts[len(pts)-1].x, pts[0].y-pts[len(pts)-1].y) < 1e-6 {
			pts = pts[:len(pts)-1]
		}
		if len(pts) == 1 {
			switch c := pts[0]; pn.cap {
			case 1:
				round(c)
			case 2:
				add(point{c.x - r, c.y - r}, point{c.x + r, c.y - r}, point{c.x + r, c.y + r}, point{c.x - r, c.y + r})
			}
			continue
		}
		if len(out) > 400000 {
			break
		}
		n := len(pts) - 1
		if closed {
			n++
		}
		dir := func(i int) point {
			a, b := pts[i%len(pts)], pts[(i+1)%len(pts)]
			d := math.Hypot(b.x-a.x, b.y-a.y)
			if d == 0 {
				return point{1, 0}
			}
			return point{(b.x - a.x) / d, (b.y - a.y) / d}
		}
		for i := 0; i < n; i++ {
			a, b, u := pts[i%len(pts)], pts[(i+1)%len(pts)], dir(i)
			if !closed && pn.cap == 2 {
				if i == 0 {
					a = point{a.x - u.x*r, a.y - u.y*r}
				}
				if i == n-1 {
					b = point{b.x + u.x*r, b.y + u.y*r}
				}
			}
			nx, ny := -u.y*r, u.x*r
			add(point{a.x + nx, a.y + ny}, point{b.x + nx, b.y + ny}, point{b.x - nx, b.y - ny}, point{a.x - nx, a.y - ny})
		}
		if !closed && pn.cap == 1 {
			round(pts[0])
			round(pts[len(pts)-1])
		}
		if r < 0.6 { // thinner than the eye sees a corner
			continue
		}
		for i := 0; i < n; i++ {
			if !closed && i == n-1 {
				break
			}
			u, v, c := dir(i), dir(i+1), pts[(i+1)%len(pts)]
			turn := u.x*v.y - u.y*v.x
			dot := u.x*v.x + u.y*v.y
			if math.Abs(turn) < 1e-3 && dot > 0 {
				continue
			}
			if pn.join == 1 {
				if dot < 0.95 || r > 3 {
					round(c)
				}
				continue
			}
			s := 1.0
			if turn > 0 {
				s = -1
			}
			a := point{c.x - u.y*r*s, c.y + u.x*r*s}
			b := point{c.x - v.y*r*s, c.y + v.x*r*s}
			if pn.join == 0 {
				// 1/sin(half the angle) is how long the corner is
				if h := math.Sqrt(max(0, (1+dot)/2)); h > 1e-6 && 1/h <= pn.miter {
					mx, my := (a.x+b.x)/2-c.x, (a.y+b.y)/2-c.y
					if d := math.Hypot(mx, my); d > 1e-9 {
						l := r / h / d
						add(c, a, point{c.x + mx*l, c.y + my*l}, b)
						continue
					}
				}
			}
			add(c, a, b)
		}
	}
	return out
}

func dashed(ps []poly, pn pen, k float64) []poly {
	total := 0.0
	for _, d := range pn.dash {
		if d < 0 {
			return ps
		}
		total += d * k
	}
	if total <= 0.05 {
		return ps
	}
	var out []poly
	for _, l := range ps {
		pts := l.p
		if l.closed && len(pts) > 1 {
			pts = append(append([]point(nil), pts...), pts[0])
		}
		i, on := 0, true
		left := pn.dash[0] * k
		for skip := math.Mod(math.Abs(pn.phase)*k, total*2); skip > 0; {
			if skip < left {
				left -= skip
				break
			}
			skip -= left
			i, on = (i+1)%len(pn.dash), !on
			left = pn.dash[i] * k
		}
		var cur poly
		for j := 0; j+1 < len(pts); j++ {
			a, b := pts[j], pts[j+1]
			d := math.Hypot(b.x-a.x, b.y-a.y)
			if on && len(cur.p) == 0 {
				cur.p = append(cur.p, a)
			}
			at := 0.0
			for d-at > left {
				at += left
				q := point{a.x + (b.x-a.x)*at/d, a.y + (b.y-a.y)*at/d}
				if on {
					cur.p = append(cur.p, q)
					out = append(out, cur)
					cur = poly{}
				} else {
					cur = poly{p: []point{q}}
				}
				i, on = (i+1)%len(pn.dash), !on
				left = max(pn.dash[i]*k, 1e-3)
				if len(out) > 100000 {
					return out
				}
			}
			left -= d - at
			if on {
				cur.p = append(cur.p, b)
			}
		}
		if on && len(cur.p) > 1 {
			out = append(out, cur)
		}
	}
	return out
}
