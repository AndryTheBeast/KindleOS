// Package pdf reads PDF files for KindleOS's own reader: it draws a page in
// gray for the E-Ink screen, and gives a page's text with where it stands.
//
// Written for this Kindle: gray only, one page (or a part of one) at a time,
// nothing kept that can be read again from the file, plain Go. A PDF is
// somebody else's file: nothing in it runs (no JavaScript, no actions),
// nothing outside it is read, and every size, depth and step is limited.
package pdf

import (
	"bytes"
	"math"
	"strconv"
)

type (
	Name string
	Str  string
	Arr  []any
	Dict map[string]any
	Ref  struct{ N, G int }
)

// Stream is a stream's dictionary and where its bytes are.
type Stream struct {
	D   Dict
	ref Ref
	at  int64
	n   int64
	raw []byte // already in memory (an inline picture)
}

type cmd string // a word that is no object: obj, R, a drawing command

// lexer reads objects from b. For the file itself b is a window of it.
type lexer struct {
	b     []byte
	i     int
	depth int
}

func isSpace(c byte) bool {
	return c == ' ' || c == '\n' || c == '\r' || c == '\t' || c == 0 || c == '\f'
}

func isDelim(c byte) bool {
	switch c {
	case '(', ')', '<', '>', '[', ']', '{', '}', '/', '%':
		return true
	}
	return false
}

func (l *lexer) space() {
	for l.i < len(l.b) {
		c := l.b[l.i]
		if c == '%' {
			for l.i < len(l.b) && l.b[l.i] != '\n' && l.b[l.i] != '\r' {
				l.i++
			}
		} else if !isSpace(c) {
			return
		} else {
			l.i++
		}
	}
}

type eof struct{}
type closer byte // ] or > (of >>) or }

// token gives the next object without looking at references.
func (l *lexer) token() any {
	l.space()
	if l.i >= len(l.b) {
		return eof{}
	}
	c := l.b[l.i]
	switch c {
	case '/':
		return l.name()
	case '(':
		return l.str()
	case '<':
		if l.i+1 < len(l.b) && l.b[l.i+1] == '<' {
			l.i += 2
			return l.dict()
		}
		return l.hex()
	case '>':
		l.i++
		if l.i < len(l.b) && l.b[l.i] == '>' {
			l.i++
		}
		return closer('>')
	case '[':
		l.i++
		return l.array(']')
	case ']', '}':
		l.i++
		return closer(c)
	case '{':
		l.i++
		return cmd("{")
	case ')':
		l.i++
		return l.token()
	}
	from := l.i
	for l.i < len(l.b) && !isSpace(l.b[l.i]) && !isDelim(l.b[l.i]) {
		l.i++
	}
	w := l.b[from:l.i]
	if c >= '0' && c <= '9' || c == '-' || c == '+' || c == '.' {
		if v, ok := number(w); ok {
			return v
		}
	}
	switch string(w) {
	case "true":
		return true
	case "false":
		return false
	case "null":
		return nil
	}
	return cmd(w)
}

func number(w []byte) (any, bool) {
	i, neg := 0, false
	for i < len(w) && (w[i] == '-' || w[i] == '+') { // "--5" is found in real files
		neg = neg || w[i] == '-'
		i++
	}
	v, digits := 0.0, 0
	whole := true
	scale := 1.0
	for ; i < len(w); i++ {
		c := w[i]
		switch {
		case c >= '0' && c <= '9':
			digits++
			if whole {
				v = v*10 + float64(c-'0')
			} else {
				scale /= 10
				v += float64(c-'0') * scale
			}
		case c == '.' && whole:
			whole = false
		case c == '-' && digits > 0: // "12-34": the rest is rubbish
			i = len(w)
		default:
			return nil, false
		}
	}
	if digits == 0 && whole {
		return nil, false
	}
	if neg {
		v = -v
	}
	if whole && math.Abs(v) < 1<<53 {
		return int(v), true
	}
	return v, true
}

func (l *lexer) name() any {
	l.i++
	from := l.i
	hash := false
	for l.i < len(l.b) && !isSpace(l.b[l.i]) && !isDelim(l.b[l.i]) {
		hash = hash || l.b[l.i] == '#'
		l.i++
	}
	w := l.b[from:l.i]
	if !hash {
		return Name(w)
	}
	var out []byte
	for i := 0; i < len(w); i++ {
		if w[i] == '#' && i+2 < len(w) && unhex(w[i+1]) >= 0 && unhex(w[i+2]) >= 0 {
			out = append(out, byte(unhex(w[i+1])<<4|unhex(w[i+2])))
			i += 2
		} else {
			out = append(out, w[i])
		}
	}
	return Name(out)
}

func unhex(c byte) int {
	switch {
	case c >= '0' && c <= '9':
		return int(c - '0')
	case c >= 'a' && c <= 'f':
		return int(c-'a') + 10
	case c >= 'A' && c <= 'F':
		return int(c-'A') + 10
	}
	return -1
}

func (l *lexer) hex() any {
	l.i++
	var out []byte
	half, have := 0, false
	for l.i < len(l.b) {
		c := l.b[l.i]
		l.i++
		if c == '>' {
			break
		}
		if v := unhex(c); v >= 0 {
			if have {
				out = append(out, byte(half<<4|v))
			} else {
				half = v
			}
			have = !have
		}
	}
	if have {
		out = append(out, byte(half<<4))
	}
	return Str(out)
}

func (l *lexer) str() any {
	l.i++
	var out []byte
	deep := 1
	for l.i < len(l.b) {
		c := l.b[l.i]
		l.i++
		switch c {
		case '(':
			deep++
		case ')':
			if deep--; deep == 0 {
				return Str(out)
			}
		case '\r':
			if l.i < len(l.b) && l.b[l.i] == '\n' {
				l.i++
			}
			c = '\n'
		case '\\':
			if l.i >= len(l.b) {
				return Str(out)
			}
			c = l.b[l.i]
			l.i++
			switch c {
			case 'n':
				c = '\n'
			case 'r':
				c = '\r'
			case 't':
				c = '\t'
			case 'b':
				c = '\b'
			case 'f':
				c = '\f'
			case '\r':
				if l.i < len(l.b) && l.b[l.i] == '\n' {
					l.i++
				}
				continue
			case '\n':
				continue
			case '0', '1', '2', '3', '4', '5', '6', '7':
				v := int(c - '0')
				for k := 0; k < 2 && l.i < len(l.b) && l.b[l.i] >= '0' && l.b[l.i] <= '7'; k++ {
					v = v<<3 | int(l.b[l.i]-'0')
					l.i++
				}
				c = byte(v)
			}
		}
		out = append(out, c)
	}
	return Str(out)
}

const maxDeep = 100

func (l *lexer) array(end byte) any {
	a := Arr{}
	if l.depth++; l.depth > maxDeep {
		l.i = len(l.b)
		return a
	}
	defer func() { l.depth-- }()
	for {
		switch t := l.token().(type) {
		case eof:
			return a
		case closer:
			return a
		case cmd:
			if t == "R" && len(a) >= 2 {
				n, ok1 := a[len(a)-2].(int)
				g, ok2 := a[len(a)-1].(int)
				if ok1 && ok2 {
					a = append(a[:len(a)-2], Ref{n, g})
					continue
				}
			}
			if t == "endobj" || t == "endstream" {
				return a
			}
		default:
			a = append(a, t)
		}
	}
}

func (l *lexer) dict() any {
	d := Dict{}
	if l.depth++; l.depth > maxDeep {
		l.i = len(l.b)
		return d
	}
	defer func() { l.depth-- }()
	var vals []any
	key, have := "", false
	flush := func() {
		if have && len(vals) > 0 {
			d[key] = vals[0]
		}
		vals, have = vals[:0], false
	}
	for {
		switch t := l.token().(type) {
		case eof, closer:
			flush()
			return d
		case Name:
			if !have {
				key, have = string(t), true
			} else if len(vals) == 0 {
				vals = append(vals, t)
			} else {
				flush()
				key, have = string(t), true
			}
		case cmd:
			if t == "R" && len(vals) >= 2 {
				n, ok1 := vals[len(vals)-2].(int)
				g, ok2 := vals[len(vals)-1].(int)
				if ok1 && ok2 {
					vals = append(vals[:len(vals)-2], Ref{n, g})
				}
			} else if t == "endobj" || t == "stream" {
				flush()
				l.i -= len(t)
				return d
			}
		default:
			if have {
				vals = append(vals, t)
			}
		}
	}
}

func num(v any) (float64, bool) {
	switch v := v.(type) {
	case int:
		return float64(v), true
	case float64:
		return v, true
	}
	return 0, false
}

func itoa(n int) string { return strconv.Itoa(n) }

func trimEOL(b []byte) []byte {
	b = bytes.TrimSuffix(b, []byte("\n"))
	return bytes.TrimSuffix(b, []byte("\r"))
}
