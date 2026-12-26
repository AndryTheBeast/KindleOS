//go:build !windows

package main

import "errors"

func makeLink(path, target, args, about string) error { return errors.New("only Windows has these") }
