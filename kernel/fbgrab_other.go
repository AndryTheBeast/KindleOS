//go:build !linux

package main

import "errors"

// grabFramebuffer: only Linux has /dev/fb0 (the simulator draws a stand-in).
func grabFramebuffer(dev, path string) error {
	return errors.New("no framebuffer on this system")
}
