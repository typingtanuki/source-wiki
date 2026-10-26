#!/usr/bin/env bash
set -euo pipefail

# Pin to Beads' Dolt engine release and verify the upstream GitHub asset digest.
version=2.6.0
os="$(uname -s | tr '[:upper:]' '[:lower:]')"
arch="$(uname -m)"
case "$arch" in
  x86_64) arch=amd64 ;;
  aarch64|arm64) arch=arm64 ;;
  *) printf 'Unsupported Dolt build architecture: %s\n' "$arch" >&2; exit 1 ;;
esac
case "$os-$arch" in
  linux-amd64) sha256=a8d4c2e2e94b85fd3592cb80748044f846ccfd03d25a536ed1f754baf7da6401 ;;
  linux-arm64) sha256=6ca5cba6af38e6b52acd66fa23471e392f054f6bd15c0004498c491b9ba6ecde ;;
  darwin-amd64) sha256=f20ed1ec96d06d627f601176e80cf630140a063ede0ebf125c28cf0ed4e789a2 ;;
  darwin-arm64) sha256=018d14904b5a644b3fa88ca2c6b5b940756cace592c69b05a8587a94587e17dd ;;
  *) printf 'Unsupported Dolt build platform: %s-%s\n' "$os" "$arch" >&2; exit 1 ;;
esac

root="$(git rev-parse --show-toplevel)"
destination="$root/vendor/dolt/$os-$arch/dolt"
if [[ -x "$destination" ]] && "$destination" version | grep -q " $version$"; then
  exit 0
fi

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
archive="dolt-$os-$arch.tar.gz"
curl -fsSL "https://github.com/dolthub/dolt/releases/download/v$version/$archive" -o "$work/$archive"
if command -v sha256sum >/dev/null 2>&1; then
  printf '%s  %s\n' "$sha256" "$work/$archive" | sha256sum --check --status
else
  actual="$(shasum -a 256 "$work/$archive" | cut -d ' ' -f 1)"
  [[ "$actual" == "$sha256" ]] || { printf 'Dolt archive checksum mismatch\n' >&2; exit 1; }
fi
member="dolt-$os-$arch/bin/dolt"
tar -xzf "$work/$archive" -C "$work" "$member"
mkdir -p "$(dirname "$destination")"
install -m 0755 "$work/$member" "$destination"
"$destination" version | grep -q " $version$"
printf 'Bundled Dolt %s for %s-%s.\n' "$version" "$os" "$arch"
