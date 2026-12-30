module github.com/AndryTheBeast/KindleOS/bridge

go 1.27.5

require (
	github.com/AndryTheBeast/KindleOS/kernel v0.0.0
	golang.org/x/image v0.49.0
	golang.org/x/net v0.41.0
	golang.org/x/text v0.45.0
)

// the same code reads a book on the Kindle and on the computer
replace github.com/AndryTheBeast/KindleOS/kernel => ../kernel
