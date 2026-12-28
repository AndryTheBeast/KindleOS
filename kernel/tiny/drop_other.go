//go:build !(linux && arm)

package tiny

func dropFromMemory(string) bool { return false }
