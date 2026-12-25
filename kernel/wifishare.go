package main

// Share Wi-Fi as a QR code (Settings › Wi-Fi › Share this Wi-Fi): a phone
// scans it and joins the network. The network's name and security are kept in
// settings (wifiShare.ssid, .security, .hidden); its password in secrets
// (wifiPassword): typed once, never sent back. Only the QR code's modules leave
// the kernel, made here from both:
//
//	WIFI:T:WPA;S:<name>;P:<password>;H:true;;   (\ ; , : " escaped with \)
//
//   GET  /api/wifi/share   {ssid, security, hidden, saved, current}
//   POST /api/wifi/share   {ssid, security, hidden, password?} (a blank
//                          password keeps the one kept) or {forget: true}
//   POST /api/wifi/qr      {size, rows, ssid}
//
// The Kids profile can't reach any of it (kids.go).

import (
	"errors"
	"net/http"
	"strings"
	"unicode/utf8"
)

const wifiSecret = "wifiPassword"

func wifiEscape(s string) string {
	return strings.NewReplacer(`\`, `\\`, `;`, `\;`, `,`, `\,`, `:`, `\:`, `"`, `\"`).Replace(s)
}

// wifiQRText is what the QR code holds.
func wifiQRText(ssid, security, password string, hidden bool) string {
	t := "WIFI:T:" + security + ";S:" + wifiEscape(ssid) + ";"
	if security != "nopass" {
		t += "P:" + wifiEscape(password) + ";"
	}
	if hidden {
		t += "H:true;"
	}
	return t + ";"
}

func (k *Kernel) wifiShareRoutes(mux *routeMux) {
	mux.HandleFunc("/api/wifi/share", func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodGet {
			pw, _ := k.Secrets.Get(wifiSecret).(string)
			sec := k.Settings.String("wifiShare.security")
			if sec == "" {
				sec = "WPA"
			}
			ssid := k.Settings.String("wifiShare.ssid")
			writeJSON(w, map[string]any{"ssid": ssid, "security": sec, "hidden": k.Settings.Bool("wifiShare.hidden", false),
				"saved": ssid != "" && (pw != "" || sec == "nopass"), "current": k.Dev.Status().SSID})
			return
		}
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("GET or POST"))
			return
		}
		var in struct {
			SSID, Security, Password string
			Hidden, Forget           bool
		}
		if err := readJSON(r, &in); err != nil {
			writeErr(w, 400, err)
			return
		}
		if in.Forget {
			_ = k.Secrets.Set(wifiSecret, nil)
			_ = k.Settings.Merge(map[string]any{"wifiShare": map[string]any{"ssid": "", "security": "WPA", "hidden": false}})
			writeJSON(w, map[string]any{"ok": true})
			return
		}
		ssid := strings.TrimSpace(in.SSID)
		if ssid == "" || len(ssid) > 32 {
			writeErr(w, 400, errors.New("A network name has 1 to 32 characters"))
			return
		}
		switch in.Security {
		case "WPA", "WEP", "nopass":
		default:
			writeErr(w, 400, errors.New("Choose WPA, WEP or None"))
			return
		}
		old, _ := k.Secrets.Get(wifiSecret).(string)
		pw := in.Password
		if pw == "" && ssid == k.Settings.String("wifiShare.ssid") {
			pw = old // left blank: the one kept for this network
		}
		switch {
		case in.Security == "nopass":
			pw = ""
		case pw == "":
			writeErr(w, 400, errors.New("Type the network’s password"))
			return
		case in.Security == "WPA" && (utf8.RuneCountInString(pw) < 8 || len(pw) > 63):
			writeErr(w, 400, errors.New("A WPA password has 8 to 63 characters"))
			return
		case len(pw) > 63:
			writeErr(w, 400, errors.New("That password is too long"))
			return
		}
		if pw == "" {
			_ = k.Secrets.Set(wifiSecret, nil)
		} else {
			_ = k.Secrets.Set(wifiSecret, pw)
		}
		_ = k.Settings.Merge(map[string]any{"wifiShare": map[string]any{"ssid": ssid, "security": in.Security, "hidden": in.Hidden}})
		writeJSON(w, map[string]any{"ok": true})
	})
	mux.HandleFunc("/api/wifi/qr", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, 405, errors.New("POST only"))
			return
		}
		ssid, sec := k.Settings.String("wifiShare.ssid"), k.Settings.String("wifiShare.security")
		pw, _ := k.Secrets.Get(wifiSecret).(string)
		if sec == "" {
			sec = "WPA"
		}
		if ssid == "" || (pw == "" && sec != "nopass") {
			writeErr(w, 409, errors.New("Type the network’s name and password first"))
			return
		}
		q, err := EncodeQR(wifiQRText(ssid, sec, pw, k.Settings.Bool("wifiShare.hidden", false)))
		if err != nil {
			writeErr(w, 400, err)
			return
		}
		writeJSON(w, map[string]any{"size": q.Size, "rows": qrRows(q), "ssid": ssid})
	})
}
