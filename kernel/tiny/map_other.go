//go:build !linux && !darwin

package tiny

import "os"

// mapFile, where files can't be mapped as simply (the simulator on Windows):
// the file is read as a whole.
func mapFile(path string) ([]byte, func(), error) {
	b, err := os.ReadFile(path)
	if err != nil {
		return nil, nil, err
	}
	return b, func() {}, nil
}

func warmMap([]byte) {} // (it was read as a whole)
