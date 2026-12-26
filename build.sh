#!/bin/sh
# Builds KindleOS for the Kindle: dist/KindleOS-<version>.zip  (Linux/macOS/Git Bash)
# To try it out by cable. A release is made with kernel/cmd/release, which signs it.
set -e
cd "$(dirname "$0")"
VERSION=$(tr -d '[:space:]' < ui/VERSION)
[ -d tools/node_modules ] || (cd tools && npm install --silent)
node tools/check-es5.js ui store/apps
node tools/check-selftest.js
cd kernel
GOOS=linux GOARCH=arm GOARM=7 CGO_ENABLED=0 go build -trimpath -ldflags "-s -w -X main.Version=$VERSION -X main.reportKey=$(go run ./cmd/reportkey)" -o kosd-arm .
go run ./cmd/mkcover ../ui/img/cover.png
go run ./cmd/package -kosd kosd-arm -out "../dist/KindleOS-$VERSION.zip"
rm -f kosd-arm
cd ../bridge
go run ./cmd/pack -version "$VERSION" -out ../dist
echo "Done: dist/KindleOS-$VERSION.zip and dist/kosbridge-*"
