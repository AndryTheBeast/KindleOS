//go:build !linux

package main

import (
	"errors"
	"time"
)

// Only the Kindle has a panel to look at and glass to touch; the tests put their own in.
func (k *Kernel) paceEye() (paceEye, error) {
	if k.eye != nil {
		return k.eye, nil
	}
	return nil, errors.New("the simulator’s computer isn’t a Kindle")
}

func (k *Kernel) paceTouch(pts [][2]float64, d time.Duration, screen []int, down, up paceMark) error {
	if k.touchFor != nil {
		return k.touchFor(pts, d, down, up)
	}
	return errors.New("real touches need the Kindle")
}
