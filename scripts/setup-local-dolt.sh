#!/usr/bin/env bash
set -euo pipefail

root="$(git rev-parse --show-toplevel)"
tool_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
dolt_dir="$root/.dolt"
database="source_explainer"
database_dir="$dolt_dir/$database"
os="$(uname -s | tr '[:upper:]' '[:lower:]')"
arch="$(uname -m)"
case "$arch" in x86_64) arch=amd64 ;; aarch64|arm64) arch=arm64 ;; esac
if [[ ! -x "$tool_root/vendor/dolt/$os-$arch/dolt" ]]; then
  bash "$tool_root/scripts/bundle-dolt.sh"
fi
dolt="$tool_root/vendor/dolt/$os-$arch/dolt"

if [[ -f "$root/.env" ]]; then
  printf '.env already exists; keeping its database credentials unchanged.\n'
  exit 0
fi

mkdir -p "$database_dir"
if [[ ! -d "$database_dir/.dolt" ]]; then
  (cd "$database_dir" && "$dolt" init --name='Source Explainer Wiki' --email='wiki@localhost')
fi

password="$(openssl rand -hex 24)"
"$dolt" --data-dir="$dolt_dir" --use-db="$database" sql -q "CREATE USER IF NOT EXISTS 'wiki'@'%' IDENTIFIED BY '$password'; ALTER USER 'wiki'@'%' IDENTIFIED BY '$password'; GRANT ALL PRIVILEGES ON $database.* TO 'wiki'@'%';"
umask 077
printf 'DATABASE_URL="mysql://wiki:%s@127.0.0.1:3306/%s"\n' "$password" "$database" > "$root/.env"
printf 'Initialized local Dolt database %s and wrote private credentials to .env.\n' "$database"
