//go:build !linux

package main

// Run: only the Kindle has a panel to read (the simulator's is played: POST
// /api/system/finger {"glass": …}).
func (f *fingerWatch) Run() {}
