package pdf

import (
	"sort"
	"strings"
	"unicode/utf16"
)

// CMaps: from the bytes of a text to its characters (cid), or to letters.

type cmapRange struct {
	lo, hi uint32
	n      int // how many bytes a code has
	to     int
	text   string
	list   []string
}

type cmap struct {
	codes  []cmapRange // which codes there are
	ranges []cmapRange
	wide   bool // every code has two bytes and is its own cid
	vert   bool
}

func code(s Str) uint32 {
	v := uint32(0)
	for i := 0; i < len(s) && i < 4; i++ {
		v = v<<8 | uint32(s[i])
	}
	return v
}

func utf16BE(s Str) string {
	var u []uint16
	for i := 0; i+1 < len(s); i += 2 {
		u = append(u, uint16(s[i])<<8|uint16(s[i+1]))
	}
	if len(s) == 1 {
		return string(rune(s[0]))
	}
	return string(utf16.Decode(u))
}

func (d *Doc) cmap(v any, deep int) *cmap {
	v = d.get(v)
	if n, ok := v.(Name); ok {
		// (the lists of Chinese, Japanese and Korean codes aren't in KindleOS)
		return &cmap{wide: true, vert: strings.HasSuffix(string(n), "V")}
	}
	s, ok := v.(*Stream)
	if !ok || deep > 4 {
		return nil
	}
	b, _ := d.unpack(s, 8<<20, true)
	c := &cmap{vert: d.int(s.D["WMode"]) == 1}
	if u := s.D["UseCMap"]; u != nil {
		if o := d.cmap(u, deep+1); o != nil {
			c.codes, c.ranges, c.wide = append(c.codes, o.codes...), append(c.ranges, o.ranges...), o.wide
		}
	}
	l := &lexer{b: b}
	var last any
	for len(c.ranges) < 200000 {
		t := l.token()
		if _, end := t.(eof); end {
			break
		}
		if t == cmd("usecmap") {
			if n, ok := last.(Name); ok && strings.HasPrefix(string(n), "Identity") {
				c.wide = true
			}
		}
		k, _ := t.(cmd)
		last = t
		switch k {
		case "begincodespacerange", "begincidrange", "begincidchar", "beginbfrange", "beginbfchar", "beginnotdefrange":
		default:
			continue
		}
		for len(c.ranges) < 200000 {
			a, ok := l.token().(Str)
			if !ok {
				break
			}
			r := cmapRange{lo: code(a), hi: code(a), n: len(a)}
			if k != "begincidchar" && k != "beginbfchar" {
				z, ok := l.token().(Str)
				if !ok {
					break
				}
				r.hi = code(z)
			}
			if k == "begincodespacerange" {
				c.codes = append(c.codes, r)
				continue
			}
			switch t := l.token().(type) {
			case int:
				r.to = t
			case Str:
				r.text = utf16BE(t)
			case Arr:
				for _, x := range t {
					s, _ := x.(Str)
					r.list = append(r.list, utf16BE(s))
				}
			}
			if k != "beginnotdefrange" && r.hi >= r.lo {
				c.ranges = append(c.ranges, r)
			}
		}
	}
	sort.SliceStable(c.ranges, func(i, j int) bool { return c.ranges[i].lo < c.ranges[j].lo })
	return c
}

// next takes one code off s.
func (c *cmap) next(s Str) (code uint32, n int) {
	if len(c.codes) == 0 {
		if len(s) < 2 {
			return uint32(s[0]), 1
		}
		return uint32(s[0])<<8 | uint32(s[1]), 2
	}
	for k := 1; k <= 4 && k <= len(s); k++ {
		code = code<<8 | uint32(s[k-1])
		for _, r := range c.codes {
			if r.n != k {
				continue
			}
			ok := true
			for i := 0; i < k; i++ { // each byte in its own bounds
				b, lo, hi := code>>(8*i)&255, r.lo>>(8*i)&255, r.hi>>(8*i)&255
				ok = ok && b >= lo && b <= hi
			}
			if ok {
				return code, k
			}
		}
	}
	n = min(len(s), c.codes[0].n)
	code = 0
	for i := 0; i < n; i++ {
		code = code<<8 | uint32(s[i])
	}
	return code, max(1, n)
}

func (c *cmap) find(v uint32, n int) *cmapRange {
	i := sort.Search(len(c.ranges), func(i int) bool { return c.ranges[i].lo > v })
	for k := i - 1; k >= 0 && k > i-40; k-- {
		if r := &c.ranges[k]; v <= r.hi && (n == 0 || r.n == n) {
			return r
		}
	}
	return nil
}

func (c *cmap) cid(v uint32, n int) int {
	if r := c.find(v, n); r != nil {
		return r.to + int(v-r.lo)
	}
	if c.wide {
		return int(v)
	}
	return 0
}

// text is the letters a code stands for, "" when it doesn't say.
func (c *cmap) text(v uint32, n int) string {
	r := c.find(v, n)
	if r == nil {
		r = c.find(v, 0)
	}
	if r == nil {
		return ""
	}
	k := int(v - r.lo)
	if r.list != nil {
		if k < len(r.list) {
			return r.list[k]
		}
		return ""
	}
	if k == 0 || r.text == "" {
		return r.text
	}
	u := []rune(r.text)
	u[len(u)-1] += rune(k)
	return string(u)
}
