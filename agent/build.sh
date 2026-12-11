#!/bin/sh
# Test en bouwt de agent in de officiële Go-image; op deze pc hoeft geen Go te staan. Uitvoer: agent/dist/.
# Gebruik: sh agent/build.sh
set -eu
cd "$(dirname "$0")"
root=$(pwd -W 2>/dev/null || pwd)
mkdir -p dist
MSYS_NO_PATHCONV=1 docker run --rm -v "$root:/src" -w /src -e GOFLAGS=-mod=readonly \
  golang:1.27.5@sha256:a9a48511c94092783cd3f8021dc1588e1a8c38c7a1a1365dc14014785c9da7bc sh -euc '
  test -z "$(gofmt -l .)" || { echo "Niet volgens gofmt:"; gofmt -l .; exit 1; }
  go vet ./core ./discovery
  go test -race ./core ./discovery
  export GOOS=windows GOARCH=amd64 CGO_ENABLED=0
  go vet ./...
  go test -c -o dist/agent-tests.exe .
  go build -trimpath -buildvcs=false -ldflags="-s -w" -o dist/nexora-agent.exe .
  cd dist && sha256sum nexora-agent.exe | tee nexora-agent.exe.sha256
'
