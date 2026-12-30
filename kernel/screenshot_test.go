package main

import (
	"image/png"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestSimScreenshotWritesPNG(t *testing.T) {
	k := newTestKernel(t)
	rel, err := k.takeScreenshot()
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(rel, "kindleos/user/Screenshots/") || !strings.HasSuffix(rel, ".png") {
		t.Fatalf("unexpected path %q", rel)
	}
	f, err := os.Open(filepath.Join(k.userRoot(), filepath.FromSlash(rel)))
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	img, err := png.Decode(f)
	if err != nil {
		t.Fatal(err)
	}
	if b := img.Bounds(); b.Dx() != 1072 || b.Dy() != 1448 {
		t.Fatalf("size %v, want the Kindle's 1072x1448", b)
	}
}

func TestScreenshotNamesNeverClash(t *testing.T) {
	dir := t.TempDir()
	at := time.Date(2026, 12, 15, 9, 41, 5, 0, time.UTC)
	a := screenshotName(dir, at)
	if a != "2026-12-15 09-41-05.png" {
		t.Fatalf("name %q", a)
	}
	_ = os.WriteFile(filepath.Join(dir, a), nil, 0o644)
	if b := screenshotName(dir, at); b != "2026-12-15 09-41-05 (2).png" {
		t.Fatalf("second name %q", b)
	}
}

func TestScreenshotRouteNeedsPost(t *testing.T) {
	k := newTestKernel(t)
	h := k.Routes()
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/system/screenshot", nil))
	if rec.Code != 405 {
		t.Fatalf("GET answered %d, want 405", rec.Code)
	}
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/api/system/screenshot", strings.NewReader("{}")))
	if rec.Code != 200 || !strings.Contains(rec.Body.String(), "/Screenshots/") {
		t.Fatalf("POST answered %d: %s", rec.Code, rec.Body.String())
	}
}
