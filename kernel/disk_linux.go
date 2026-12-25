//go:build linux

package main

import "syscall"

func diskSpace(path string) (freeMB, totalMB int64) {
	var st syscall.Statfs_t
	if err := syscall.Statfs(path, &st); err != nil {
		return 0, 0
	}
	bs := int64(st.Bsize)
	return int64(st.Bavail) * bs >> 20, int64(st.Blocks) * bs >> 20
}
