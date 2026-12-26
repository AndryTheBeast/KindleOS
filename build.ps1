# Builds KindleOS for the Kindle: dist/KindleOS-<version>.zip
# To try it out by cable. A release is made with kernel/cmd/release, which signs it.
# Needs Go (winget install GoLang.Go) and Node.js (for the ES5 check).
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$version = (Get-Content ui/VERSION).Trim()

Write-Host "Checking the shell is ES5 (the Kindle's web engine is old)..."
if (-not (Test-Path tools/node_modules)) { Push-Location tools; npm install --silent; Pop-Location }
node tools/check-es5.js ui store/apps
if ($LASTEXITCODE -ne 0) { throw "ES5 check failed" }
node tools/check-selftest.js
if ($LASTEXITCODE -ne 0) { throw "Self-test check lint failed" }
node tools/check-css.js
if ($LASTEXITCODE -ne 0) { throw "App styles check failed" }
node tools/check-maths.js
if ($LASTEXITCODE -ne 0) { throw "Maths check failed" }
node tools/check-store.js
if ($LASTEXITCODE -ne 0) { throw "Store check failed" }
node tools/manual-pages.js --check
if ($LASTEXITCODE -ne 0) { throw "The manual's pages on the Kindle (ui/manual) are out of date" }

Write-Host "Building kosd for the Kindle (linux/arm, ARMv7)..."
Push-Location kernel
$reports = go run ./cmd/reportkey
$env:GOOS = 'linux'; $env:GOARCH = 'arm'; $env:GOARM = '7'; $env:CGO_ENABLED = '0'
go build -trimpath -ldflags "-s -w -X main.Version=$version -X main.reportKey=$reports" -o kosd-arm .
if ($LASTEXITCODE -ne 0) { throw "kosd build failed" }
Remove-Item Env:GOOS, Env:GOARCH, Env:GOARM, Env:CGO_ENABLED

Write-Host "Packaging..."
go run ./cmd/mkcover ../ui/img/cover.png
go run ./cmd/package -kosd kosd-arm -out "../dist/KindleOS-$version.zip"
Remove-Item kosd-arm
Pop-Location

Write-Host "Building kosbridge (the Claude bridge for the computer)..."
Push-Location bridge
go run ./cmd/pack -version $version -out ../dist
if ($LASTEXITCODE -ne 0) { throw "kosbridge build failed" }
Pop-Location
Write-Host "Done: dist/KindleOS-$version.zip and dist/kosbridge-*"
