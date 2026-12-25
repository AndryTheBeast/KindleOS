//go:build !linux

package main

import (
	"errors"
	"time"
)

// injectTouch: only a Linux kernel (the Kindle's) has /dev/input to write to.
func injectTouch(pts [][2]float64, d time.Duration, screen []int, cal map[string]bool) (string, error) {
	return "", errors.New("real touches need the Kindle")
}

// recordTouch: only the Kindle has a touchscreen to read.
func recordTouch(d time.Duration) (map[string]any, error) {
	return nil, errors.New("recording touches needs the Kindle")
}
