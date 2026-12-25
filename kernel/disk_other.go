//go:build !linux

package main

func diskSpace(string) (freeMB, totalMB int64) { return 0, 0 }
