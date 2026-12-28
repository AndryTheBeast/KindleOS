//go:build !arm

package tiny

func hasNEON() bool { return false }

func dotNEON(w *int8, x *int16, n int) int32 { panic("no hand-written sum on this processor") }
