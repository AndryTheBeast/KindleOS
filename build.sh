#!/bin/sh
# Builds KindleOS for the Kindle: dist/KindleOS-<version>.zip  (Linux/macOS/Git Bash)
set -e
cd "$(dirname "$0")"
VERSION=$(tr -d '[:space:]' < ui/VERSION)
[ -d tools/node_modules ] || (cd tools && npm install --silent)
node tools/check-es5.js ui store/apps
node tools/check-selftest.js
cd kernel
GOOS=linux GOARCH=arm GOARM=7 CGO_ENABLED=0 go build -trimpath -ldflags "-s -w -X main.Version=$VERSION" -o kosd-arm .
go run ./cmd/mkcover ../ui/img/cover.png
go run ./cmd/package -kosd kosd-arm -out "../dist/KindleOS-$VERSION.zip"
rm -f kosd-arm
cd ../bridge
for target in windows/amd64 darwin/arm64 darwin/amd64 linux/amd64 linux/arm64; do
  os=${target%/*}; arch=${target#*/}; ext=""
  [ "$os" = windows ] && ext=.exe
  GOOS=$os GOARCH=$arch CGO_ENABLED=0 go build -trimpath -ldflags "-s -w" -o "../dist/kosbridge-$os-$arch$ext" .
done
echo "Done: dist/KindleOS-$VERSION.zip and dist/kosbridge-*"
