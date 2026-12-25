package main

import (
	"errors"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
)

// The manual, on the Kindle: the pages tools/manual-pages.js cuts out of
// docs/MANUAL.md, one per chapter and one per built-in app (ui/manual/).
//
//	GET /api/manual             the list: [{page, title, app}]
//	GET /api/manual?page=notes  {page, text}, the text in Markdown

var manualPage = regexp.MustCompile(`^[a-z0-9]+(-[a-z0-9]+)*$`)

func (k *Kernel) manualRoute(w http.ResponseWriter, r *http.Request) {
	p := r.URL.Query().Get("page")
	if p == "" {
		b, err := os.ReadFile(filepath.Join(k.ui(), "manual", "index.json"))
		if err != nil {
			writeErr(w, 404, errors.New("the manual isn't on this Kindle"))
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write(b)
		return
	}
	if !manualPage.MatchString(p) {
		writeErr(w, 400, errors.New("no such page"))
		return
	}
	b, err := os.ReadFile(filepath.Join(k.ui(), "manual", p+".md"))
	if err != nil {
		writeErr(w, 404, errors.New("no such page"))
		return
	}
	writeJSON(w, map[string]string{"page": p, "text": string(b)})
}
