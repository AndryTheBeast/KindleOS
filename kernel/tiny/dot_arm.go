package tiny

import (
	"os"
	"strings"
)

//go:noescape
func dotNEON(w *int8, x *int16, n int) int32

// hasNEON asks the processor itself: the instructions of dot_arm.s exist
// only where it lists them (KOS_AI_PLAIN=1 leaves them unused, for measuring).
func hasNEON() bool {
	if os.Getenv("KOS_AI_PLAIN") != "" {
		return false
	}
	b, err := os.ReadFile("/proc/cpuinfo")
	if err != nil {
		return false
	}
	for _, line := range strings.Split(string(b), "\n") {
		if strings.HasPrefix(line, "Features") {
			f := " " + strings.ReplaceAll(line, "\t", " ") + " "
			return strings.Contains(f, " neon ") || strings.Contains(f, " asimd ")
		}
	}
	return false
}
