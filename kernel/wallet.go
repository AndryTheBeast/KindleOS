package main

// Wallet's QR codes: the shell draws passes itself (Code 128 and EAN-13 in
// wallet.js), but a QR code needs Reed-Solomon, which the kernel already has
// for the lock screen's "If found" card (qr.go, checked by decoding its own
// pixels in TestLockscreenQRScans). The passes live in kv wallet/items.

import (
	"errors"
	"net/http"
	"strings"
)

func (k *Kernel) walletRoutes(mux *routeMux) {
	// POST {text} → {size, rows: ["1010…", …]} (1 = a dark module), no quiet
	// zone: Wallet's codes, and any QR code the shell shows (KOS.qrView: a
	// note or a link from Notes).
	mux.HandleFunc("/api/wallet/qr", qrHandler)
	mux.HandleFunc("/api/qr", qrHandler)
}

func qrHandler(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeErr(w, 405, errors.New("POST only"))
		return
	}
	var in struct{ Text string }
	if err := readJSON(r, &in); err != nil {
		writeErr(w, 400, err)
		return
	}
	if in.Text == "" {
		writeErr(w, 400, errors.New("nothing to encode"))
		return
	}
	q, err := EncodeQR(in.Text)
	if err != nil {
		writeErr(w, 400, err)
		return
	}
	writeJSON(w, map[string]any{"size": q.Size, "rows": qrRows(q)})
}

// qrRows is a symbol as rows of "1" (dark) and "0".
func qrRows(q *QR) []string {
	rows := make([]string, q.Size)
	var b strings.Builder
	for y := 0; y < q.Size; y++ {
		b.Reset()
		for x := 0; x < q.Size; x++ {
			if q.Dark(x, y) {
				b.WriteByte('1')
			} else {
				b.WriteByte('0')
			}
		}
		rows[y] = b.String()
	}
	return rows
}
