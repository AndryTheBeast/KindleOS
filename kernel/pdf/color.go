package pdf

import (
	"math"
)

// Colours are gray from the start: the screen has 16 grays.

type space struct {
	n      int
	gray   func(c []float64) float64 // 0 black to 1 white
	kind   string                    // "gray", "rgb", "cmyk", "index", "lab", "pattern", ""
	base   *space
	table  []byte // Indexed
	hi     int
	first  []float64 // the colour to begin with
	limits []float64 // Lab
}

func luma(r, g, b float64) float64 { return 0.299*r + 0.587*g + 0.114*b }

func unit(v float64) float64 {
	if v != v {
		return 0
	}
	return max(0, min(1, v))
}

func at(c []float64, i int) float64 {
	if i < len(c) {
		return c[i]
	}
	return 0
}

var (
	spGray = &space{n: 1, kind: "gray", first: []float64{0}, gray: func(c []float64) float64 { return unit(at(c, 0)) }}
	spRGB  = &space{n: 3, kind: "rgb", first: []float64{0, 0, 0}, gray: func(c []float64) float64 { return luma(unit(at(c, 0)), unit(at(c, 1)), unit(at(c, 2))) }}
	spCMYK = &space{n: 4, kind: "cmyk", first: []float64{0, 0, 0, 1}, gray: func(c []float64) float64 {
		k := 1 - unit(at(c, 3))
		return luma((1-unit(at(c, 0)))*k, (1-unit(at(c, 1)))*k, (1-unit(at(c, 2)))*k)
	}}
	spPattern = &space{n: 0, kind: "pattern", gray: func([]float64) float64 { return 0.5 }}
)

func (d *Doc) space(v any, res Dict, deep int) *space {
	if deep > 8 {
		return spGray
	}
	v = d.get(v)
	if n, ok := v.(Name); ok {
		switch n {
		case "DeviceGray", "G", "CalGray":
			return spGray
		case "DeviceRGB", "RGB", "CalRGB":
			return spRGB
		case "DeviceCMYK", "CMYK":
			return spCMYK
		case "Pattern":
			return spPattern
		}
		if s := d.dict(res["ColorSpace"])[string(n)]; s != nil {
			if m, same := d.get(s).(Name); same && m == n {
				return spGray
			}
			return d.space(s, res, deep+1)
		}
		return spGray
	}
	a, _ := v.(Arr)
	if len(a) == 0 {
		return spGray
	}
	kind := d.name(a[0])
	switch kind {
	case "ICCBased":
		if len(a) < 2 {
			return spGray
		}
		switch d.int(d.dict(a[1])["N"]) {
		case 1:
			return spGray
		case 4:
			return spCMYK
		}
		return spRGB
	case "Lab":
		lim := []float64{-100, 100, -100, 100}
		if len(a) > 1 {
			if r := d.floats(d.dict(a[1])["Range"]); len(r) == 4 {
				lim = r
			}
		}
		return &space{n: 3, kind: "lab", limits: lim, first: []float64{0, 0, 0}, gray: func(c []float64) float64 {
			l := (at(c, 0) + 16) / 116 // its brightness is all there is to see
			y := l * l * l
			if l < 6.0/29 {
				y = 3 * (6.0 / 29) * (6.0 / 29) * (l - 4.0/29)
			}
			return math.Pow(unit(y), 1/2.2)
		}}
	case "Indexed", "I":
		if len(a) < 4 {
			return spGray
		}
		s := &space{n: 1, kind: "index", base: d.space(a[1], res, deep+1), hi: d.int(a[2]), first: []float64{0}}
		switch t := d.get(a[3]).(type) {
		case Str:
			s.table = []byte(t)
		case *Stream:
			s.table, _ = d.unpack(t, 1<<20, true)
		}
		s.gray = func(c []float64) float64 {
			i := max(0, min(int(at(c, 0)), s.hi))
			n := s.base.n
			v := make([]float64, n)
			for k := range v {
				if i*n+k < len(s.table) {
					v[k] = float64(s.table[i*n+k]) / 255
				}
			}
			if s.base.kind == "lab" {
				s.base.spread(v)
			}
			return s.base.gray(v)
		}
		return s
	case "Separation", "DeviceN":
		if len(a) < 4 {
			return spGray
		}
		n := 1
		if kind == "DeviceN" {
			n = len(d.arr(a[1]))
		}
		alt, f := d.space(a[2], res, deep+1), d.function(a[3], 0)
		s := &space{n: n, first: make([]float64, n)}
		for i := range s.first {
			s.first[i] = 1
		}
		none := kind == "Separation" && d.name(a[1]) == "None"
		s.gray = func(c []float64) float64 {
			if none {
				return 1
			}
			if f == nil {
				return 1 - unit(at(c, 0))
			}
			return alt.gray(f(c))
		}
		return s
	case "Pattern":
		if len(a) > 1 {
			return &space{kind: "pattern", base: d.space(a[1], res, deep+1), gray: spPattern.gray}
		}
		return spPattern
	}
	return d.space(a[0], res, deep+1)
}

// spread turns 0..1 into Lab's own ranges.
func (s *space) spread(v []float64) {
	if s.kind == "lab" && len(v) == 3 {
		v[0] *= 100
		v[1] = s.limits[0] + v[1]*(s.limits[1]-s.limits[0])
		v[2] = s.limits[2] + v[2]*(s.limits[3]-s.limits[2])
	}
}

// ---------------------------------------------------------------- functions

type function func(in []float64) []float64

func (d *Doc) function(v any, deep int) function {
	if deep > 8 {
		return nil
	}
	v = d.get(v)
	if a, ok := v.(Arr); ok { // one for each colour
		var fs []function
		for _, x := range a {
			f := d.function(x, deep+1)
			if f == nil || len(fs) > 32 {
				return nil
			}
			fs = append(fs, f)
		}
		return func(in []float64) []float64 {
			var out []float64
			for _, f := range fs {
				out = append(out, at(f(in), 0))
			}
			return out
		}
	}
	dic := d.dict(v)
	if dic == nil {
		return nil
	}
	dom, rng := d.floats(dic["Domain"]), d.floats(dic["Range"])
	hold := func(v, lim []float64) []float64 {
		for i := range v {
			if 2*i+1 < len(lim) {
				v[i] = max(lim[2*i], min(lim[2*i+1], v[i]))
			}
		}
		return v
	}
	var f function
	switch d.int(dic["FunctionType"]) {
	case 0:
		s, _ := v.(*Stream)
		if s == nil {
			return nil
		}
		b, _ := d.unpack(s, 16<<20, true)
		size, bps := d.floats(dic["Size"]), d.int(dic["BitsPerSample"])
		n, m := len(rng)/2, len(dom)/2
		if m == 0 || n == 0 || m > 4 || n > 32 || len(size) < m || bps < 1 || bps > 32 {
			return nil
		}
		enc, dec := d.floats(dic["Encode"]), d.floats(dic["Decode"])
		if len(dec) < 2*n {
			dec = rng
		}
		sample := func(at int) float64 {
			v := 0.0
			bit := at * bps
			for left := bps; left > 0; {
				i := bit / 8
				if i >= len(b) {
					return 0
				}
				k := min(left, 8-bit%8)
				v = v*float64(int(1)<<k) + float64(int(b[i])>>(8-bit%8-k)&(1<<k-1))
				bit += k
				left -= k
			}
			return v / (math.Pow(2, float64(bps)) - 1)
		}
		f = func(in []float64) []float64 {
			lo, fr := make([]int, m), make([]float64, m)
			for i := 0; i < m; i++ {
				a, z := dom[2*i], dom[2*i+1]
				e0, e1 := 0.0, size[i]-1
				if len(enc) >= 2*m {
					e0, e1 = enc[2*i], enc[2*i+1]
				}
				x := e0
				if z > a {
					x = e0 + (at(in, i)-a)*(e1-e0)/(z-a)
				}
				x = max(0, min(size[i]-1, x))
				lo[i] = int(x)
				fr[i] = x - float64(lo[i])
			}
			out := make([]float64, n)
			for c := 0; c < 1<<m; c++ {
				w, idx, step := 1.0, 0, 1
				for i := 0; i < m; i++ {
					p := lo[i]
					if c>>i&1 == 1 {
						w *= fr[i]
						p = min(p+1, int(size[i])-1)
					} else {
						w *= 1 - fr[i]
					}
					idx += p * step
					step *= int(size[i])
				}
				if w == 0 {
					continue
				}
				for j := range out {
					out[j] += w * sample(idx*n+j)
				}
			}
			for j := range out {
				out[j] = dec[2*j] + out[j]*(dec[2*j+1]-dec[2*j])
			}
			return out
		}
	case 2:
		c0, c1, e := d.floats(dic["C0"]), d.floats(dic["C1"]), d.float(dic["N"])
		if c0 == nil {
			c0 = []float64{0}
		}
		if c1 == nil {
			c1 = []float64{1}
		}
		f = func(in []float64) []float64 {
			t := at(in, 0)
			if e != 1 {
				t = math.Pow(t, e)
			}
			out := make([]float64, min(len(c0), len(c1)))
			for i := range out {
				out[i] = c0[i] + t*(c1[i]-c0[i])
			}
			return out
		}
	case 3:
		var fs []function
		for _, x := range d.arr(dic["Functions"]) {
			g := d.function(x, deep+1)
			if g == nil || len(fs) > 1000 {
				return nil
			}
			fs = append(fs, g)
		}
		bounds, enc := d.floats(dic["Bounds"]), d.floats(dic["Encode"])
		if len(fs) == 0 || len(bounds) < len(fs)-1 || len(dom) < 2 {
			return nil
		}
		f = func(in []float64) []float64 {
			x, k := at(in, 0), 0
			for k < len(fs)-1 && x >= bounds[k] {
				k++
			}
			a, z := dom[0], dom[1]
			if k > 0 {
				a = bounds[k-1]
			}
			if k < len(fs)-1 {
				z = bounds[k]
			}
			e0, e1 := 0.0, 1.0
			if 2*k+1 < len(enc) {
				e0, e1 = enc[2*k], enc[2*k+1]
			}
			t := e0
			if z != a {
				t = e0 + (x-a)*(e1-e0)/(z-a)
			}
			return fs[k]([]float64{t})
		}
	case 4:
		s, _ := v.(*Stream)
		if s == nil {
			return nil
		}
		b, _ := d.unpack(s, 1<<20, true)
		l := &lexer{b: b}
		if l.token() != cmd("{") {
			return nil
		}
		prog := calcBlock(l, 0)
		f = func(in []float64) []float64 {
			st := &calc{s: append([]float64(nil), in...)}
			st.run(prog)
			n := len(rng) / 2
			if len(st.s) > n {
				st.s = st.s[len(st.s)-n:]
			}
			return st.s
		}
	default:
		return nil
	}
	return func(in []float64) []float64 {
		return hold(f(hold(append([]float64(nil), in...), dom)), rng)
	}
}

// the little calculator of type 4 functions
type calc struct {
	s     []float64
	steps int
}

func calcBlock(l *lexer, deep int) []any {
	var out []any
	for deep < 20 {
		switch t := l.token().(type) {
		case eof, closer:
			return out
		case cmd:
			if t == "{" {
				out = append(out, calcBlock(l, deep+1))
			} else {
				out = append(out, t)
			}
		case bool:
			if t {
				out = append(out, 1.0)
			} else {
				out = append(out, 0.0)
			}
		default:
			if v, ok := num(t); ok {
				out = append(out, v)
			}
		}
	}
	return out
}

func (c *calc) pop() float64 {
	if len(c.s) == 0 {
		return 0
	}
	v := c.s[len(c.s)-1]
	c.s = c.s[:len(c.s)-1]
	return v
}

func (c *calc) run(p []any) {
	truth := func(b bool) float64 {
		if b {
			return 1
		}
		return 0
	}
	for i, x := range p {
		if c.steps++; c.steps > 100000 || len(c.s) > 200 {
			return
		}
		op, ok := x.(cmd)
		if !ok {
			if v, ok := x.(float64); ok {
				c.s = append(c.s, v)
			}
			continue
		}
		push := func(v float64) { c.s = append(c.s, v) }
		switch op {
		case "if":
			if b, ok := p[max(0, i-1)].([]any); ok && c.pop() != 0 {
				c.run(b)
			}
		case "ifelse":
			if i < 2 {
				return
			}
			a, _ := p[i-2].([]any)
			b, _ := p[i-1].([]any)
			if c.pop() != 0 {
				c.run(a)
			} else {
				c.run(b)
			}
		case "add":
			b, a := c.pop(), c.pop()
			push(a + b)
		case "sub":
			b, a := c.pop(), c.pop()
			push(a - b)
		case "mul":
			b, a := c.pop(), c.pop()
			push(a * b)
		case "div":
			b, a := c.pop(), c.pop()
			if b == 0 {
				push(0)
			} else {
				push(a / b)
			}
		case "idiv":
			b, a := int(c.pop()), int(c.pop())
			if b == 0 {
				push(0)
			} else {
				push(float64(a / b))
			}
		case "mod":
			b, a := int(c.pop()), int(c.pop())
			if b == 0 {
				push(0)
			} else {
				push(float64(a % b))
			}
		case "neg":
			push(-c.pop())
		case "abs":
			push(math.Abs(c.pop()))
		case "ceiling":
			push(math.Ceil(c.pop()))
		case "floor":
			push(math.Floor(c.pop()))
		case "round":
			push(math.Floor(c.pop() + 0.5))
		case "truncate", "cvi":
			push(math.Trunc(c.pop()))
		case "cvr":
		case "sqrt":
			push(math.Sqrt(max(0, c.pop())))
		case "sin":
			push(math.Sin(c.pop() * math.Pi / 180))
		case "cos":
			push(math.Cos(c.pop() * math.Pi / 180))
		case "atan":
			b, a := c.pop(), c.pop()
			v := math.Atan2(a, b) * 180 / math.Pi
			if v < 0 {
				v += 360
			}
			push(v)
		case "exp":
			b, a := c.pop(), c.pop()
			push(math.Pow(a, b))
		case "ln":
			push(math.Log(max(1e-30, c.pop())))
		case "log":
			push(math.Log10(max(1e-30, c.pop())))
		case "eq":
			push(truth(c.pop() == c.pop()))
		case "ne":
			push(truth(c.pop() != c.pop()))
		case "gt":
			b, a := c.pop(), c.pop()
			push(truth(a > b))
		case "ge":
			b, a := c.pop(), c.pop()
			push(truth(a >= b))
		case "lt":
			b, a := c.pop(), c.pop()
			push(truth(a < b))
		case "le":
			b, a := c.pop(), c.pop()
			push(truth(a <= b))
		case "and":
			b, a := int(c.pop()), int(c.pop())
			push(float64(a & b))
		case "or":
			b, a := int(c.pop()), int(c.pop())
			push(float64(a | b))
		case "xor":
			b, a := int(c.pop()), int(c.pop())
			push(float64(a ^ b))
		case "not":
			push(truth(c.pop() == 0))
		case "bitshift":
			b, a := int(c.pop()), int(c.pop())
			if b >= 0 {
				push(float64(a << min(b, 31)))
			} else {
				push(float64(a >> min(-b, 31)))
			}
		case "pop":
			c.pop()
		case "exch":
			b, a := c.pop(), c.pop()
			push(b)
			push(a)
		case "dup":
			v := c.pop()
			push(v)
			push(v)
		case "copy":
			n := int(c.pop())
			if n > 0 && n <= len(c.s) {
				c.s = append(c.s, c.s[len(c.s)-n:]...)
			}
		case "index":
			n := int(c.pop())
			if n >= 0 && n < len(c.s) {
				push(c.s[len(c.s)-1-n])
			}
		case "roll":
			j, n := int(c.pop()), int(c.pop())
			if n > 0 && n <= len(c.s) {
				w := c.s[len(c.s)-n:]
				j = ((j % n) + n) % n
				copy(w, append(append([]float64(nil), w[n-j:]...), w[:n-j]...))
			}
		}
	}
}
