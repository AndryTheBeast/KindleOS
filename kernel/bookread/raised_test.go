package bookread

import (
	"testing"
)

func TestRaised(t *testing.T) {
	for _, x := range []struct {
		in       string
		variable bool
		want     string
	}{{"6", false, "⁶"}, {"−3", false, "⁻³"}, {"-3", false, "⁻³"}, {"2+", false, "²⁺"}, {"n", true, "ⁿ"}, {"n − 1", true, "ⁿ⁻¹"},
		{"th", false, "th"}, {"e", false, "e"}, {"k", true, "^k"}, {"2k", true, "^(2k)"}, {"3/2", false, "^(3/2)"}, {"[a]", false, "[a]"}, {"", false, ""}, {" 2 ", false, "²"}} {
		if got := raised(x.in, x.variable); got != x.want {
			t.Errorf("%q: %q, not %q", x.in, got, x.want)
		}
	}
}
