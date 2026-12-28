package tiny

import (
	"os"
	"syscall"
)

// dropFromMemory has the system forget what it holds of a file in memory, so
// that the next reading comes from the flash (to measure a true first start;
// only the trial uses it, on a model it wrote itself). True when it was done.
func dropFromMemory(path string) bool {
	f, err := os.Open(path)
	if err != nil {
		return false
	}
	defer f.Close()
	_ = f.Sync()
	const dontNeed = 4 // POSIX_FADV_DONTNEED
	// arm_fadvise64_64(fd, advice, offset (two words), length (two words)): all of it
	_, _, e := syscall.Syscall6(syscall.SYS_ARM_FADVISE64_64, f.Fd(), dontNeed, 0, 0, 0, 0)
	return e == 0
}
