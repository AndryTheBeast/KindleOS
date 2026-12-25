//go:build kcover

package main

// Only in the kernel tools/function-cover.js builds (go build -cover -tags
// kcover): which functions ran is written every 3 s, as the simulator is
// stopped from outside and never reaches its own end.

import (
	"os"
	"runtime/coverage"
	"time"
)

func init() {
	dir := os.Getenv("GOCOVERDIR")
	if dir == "" {
		return
	}
	go func() {
		_ = coverage.WriteMetaDir(dir)
		for {
			time.Sleep(3 * time.Second)
			_ = coverage.WriteCountersDir(dir)
		}
	}()
}
