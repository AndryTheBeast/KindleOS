package pdf

import (
	"golang.org/x/image/font/gofont/gobold"
	"golang.org/x/image/font/gofont/goitalic"
	"golang.org/x/image/font/gofont/gomono"
	"golang.org/x/image/font/gofont/goregular"
)

// GoFonts stand in for fonts a PDF doesn't carry, where the Kindle's own
// aren't there (the simulator).
func GoFonts(_ string, _, bold, italic, mono bool) []byte {
	switch {
	case mono:
		return gomono.TTF
	case bold:
		return gobold.TTF
	case italic:
		return goitalic.TTF
	}
	return goregular.TTF
}
