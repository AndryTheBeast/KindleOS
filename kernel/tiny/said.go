package tiny

import (
	"fmt"
	"os"
	"strings"
)

// Said is one request written by hand, with what it should be understood as
// (testdata/said.txt). A part is checked only where it is given.
type Said struct {
	Intent, Text string
	Parts        map[string]string
}

// ReadSaid reads the hand-written requests.
func ReadSaid(path string) ([]Said, error) {
	b, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	var out []Said
	for n, line := range strings.Split(string(b), "\n") {
		line = strings.TrimSpace(line)
		if line == "" || line[0] == '#' {
			continue
		}
		f := strings.Split(line, " | ")
		if len(f) < 2 {
			return nil, fmt.Errorf("%s:%d: no text", path, n+1)
		}
		s := Said{Intent: strings.TrimSpace(f[0]), Text: strings.TrimSpace(f[1]), Parts: map[string]string{}}
		for _, p := range f[2:] {
			k, v, ok := strings.Cut(strings.TrimSpace(p), "=")
			if !ok {
				return nil, fmt.Errorf("%s:%d: %q is no part", path, n+1, p)
			}
			s.Parts[k] = v
		}
		out = append(out, s)
	}
	return out, nil
}

// Measured is how well the models understood the hand-written requests.
type Measured struct {
	N, Kind, KindOrSecond int
	PartsN, Parts         int
	Wrong                 []string
	// below each of Lines the model would say "I'm not sure" and ask:
	// Asked[i] of the right ones would be asked needlessly, Slips[i] of the
	// wrong ones would be done without a question
	Asked, Slips [len(Lines)]int
}

// Lines are the scores at which "not sure" is tried.
var Lines = [...]float32{0.4, 0.5, 0.6, 0.7}

// Measure asks the models each request.
func Measure(u *Understander, rows []Said) Measured {
	var r Measured
	for _, s := range rows {
		got := u.Understand(s.Text)
		r.N++
		for i, line := range Lines {
			if got.Intent == s.Intent && got.Sure < line {
				r.Asked[i]++
			}
			if got.Intent != s.Intent && got.Sure >= line {
				r.Slips[i]++
			}
		}
		switch {
		case got.Intent == s.Intent:
			r.Kind++
			r.KindOrSecond++
		case got.Second == s.Intent:
			r.KindOrSecond++
			r.Wrong = append(r.Wrong, fmt.Sprintf("%s: %q taken for %s (%.0f %%), second %s", s.Intent, s.Text, got.Intent, got.Sure*100, got.Second))
		default:
			r.Wrong = append(r.Wrong, fmt.Sprintf("%s: %q taken for %s (%.0f %%), second %s", s.Intent, s.Text, got.Intent, got.Sure*100, got.Second))
		}
		if got.Intent != s.Intent { // (the parts are read knowing the kind)
			tags := u.Tags(Tokens(s.Text), s.Intent)
			toks := Tokens(s.Text)
			got = Understood{Intent: s.Intent, What: span(s.Text, toks, tags, TagWhat), When: span(s.Text, toks, tags, TagWhen), Dur: span(s.Text, toks, tags, TagDur), Place: span(s.Text, toks, tags, TagPlace), Lang: span(s.Text, toks, tags, TagLang), List: span(s.Text, toks, tags, TagList)}
		}
		for k, want := range s.Parts {
			have := map[string]string{"what": got.What, "when": got.When, "dur": got.Dur, "place": got.Place, "lang": got.Lang, "list": got.List}[k]
			r.PartsN++
			if Fold(have) == Fold(want) {
				r.Parts++
			} else {
				r.Wrong = append(r.Wrong, fmt.Sprintf("%s of %q: %q, not %q", k, s.Text, have, want))
			}
		}
	}
	return r
}
