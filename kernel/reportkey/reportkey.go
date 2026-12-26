// Package reportkey hides the key that sends reports (kernel/report.go) from
// anyone who only looks: the build carries it scrambled. It keeps no secret:
// whoever wants the key can dig it out, and it opens nothing but the issues of
// the reports' own repository.
package reportkey

import (
	"crypto/sha256"
	"encoding/base64"
	"os"
	"strings"
)

func mix(b []byte) []byte {
	pad := sha256.Sum256([]byte("KindleOS reports"))
	out := make([]byte, len(b))
	for i := range b {
		out[i] = b[i] ^ pad[i%len(pad)] ^ byte(i*7)
	}
	return out
}

// Scramble makes what the build carries out of the key.
func Scramble(key string) string {
	if key = strings.TrimSpace(key); key == "" {
		return ""
	}
	return base64.RawURLEncoding.EncodeToString(mix([]byte(key)))
}

// Open is the key again; "" for a build that has none.
func Open(s string) string {
	b, err := base64.RawURLEncoding.DecodeString(s)
	if err != nil {
		return ""
	}
	return string(mix(b))
}

// File is the scrambled key of a file that holds the key alone (report.key at
// the top of the project, never in the repository); "" when it isn't there.
func File(p string) string {
	b, err := os.ReadFile(p)
	if err != nil {
		return ""
	}
	return Scramble(string(b))
}
