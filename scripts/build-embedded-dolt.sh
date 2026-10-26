#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
if ! command -v go >/dev/null 2>&1; then
  printf 'Go 1.26.5+ is required to build the embedded Dolt helper.\n' >&2
  exit 1
fi
if ! command -v pkg-config >/dev/null 2>&1 || ! pkg-config --exists icu-i18n; then
  printf 'ICU development headers and libraries are required (for example, libicu-dev).\n' >&2
  exit 1
fi

go_bin="$(command -v go)"
goroot="$(go env GOROOT 2>/dev/null || true)"
if [[ ! -d "$goroot/src" ]]; then
  while [[ -L "$go_bin" ]]; do
    link="$(readlink "$go_bin")"
    if [[ "$link" = /* ]]; then go_bin="$link"; else go_bin="$(dirname "$go_bin")/$link"; fi
  done
  goroot="$(cd "$(dirname "$go_bin")/.." && pwd -P)"
fi
if [[ ! -d "$goroot/src" ]]; then
  printf 'Could not locate the Go installation root; set GOROOT.\n' >&2
  exit 1
fi
export GOROOT="$goroot"
export GOPROXY="${GOPROXY:-https://proxy.golang.org,direct}"
export GOSUMDB="${GOSUMDB:-sum.golang.org}"
export GOTOOLCHAIN=local

version="$(go version | awk '{print $3}')"
version_number="${version#go1.}"
minor="${version_number%%.*}"
patch="${version_number#*.}"
patch="${patch%%.*}"
if (( minor < 26 || (minor == 26 && patch < 5) )); then
  printf 'Go 1.26.5 or newer is required, found %s.\n' "$version" >&2
  exit 1
fi

os="$(go env GOOS)"
arch="$(go env GOARCH)"
case "$os-$arch" in
  linux-amd64|linux-arm64|darwin-amd64|darwin-arm64) ;;
  *) printf 'Unsupported embedded Dolt platform: %s-%s\n' "$os" "$arch" >&2; exit 1 ;;
esac
export CGO_ENABLED=1
export CGO_CFLAGS="$(pkg-config --cflags icu-i18n) ${CGO_CFLAGS:-}"
export CGO_LDFLAGS="$(pkg-config --libs-only-L icu-i18n) ${CGO_LDFLAGS:-}"

destination="$root/vendor/embedded-dolt/$os-$arch/source-explainer-dolt"
mkdir -p "$(dirname "$destination")"
cd "$root/embedded"
go build -trimpath -ldflags='-s -w' -o "$destination" .
printf 'Built embedded Dolt helper for %s-%s; host ICU is required at runtime.\n' "$os" "$arch"
