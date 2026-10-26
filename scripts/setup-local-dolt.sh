#!/usr/bin/env bash
set -euo pipefail

root="$(git rev-parse --show-toplevel)"
dolt_dir="$root/.dolt"
database="source_explainer"
database_dir="$dolt_dir/$database"

if ! command -v dolt >/dev/null 2>&1; then
  printf 'Dolt is required; install it from https://www.dolthub.com/docs/introduction/installation/linux/\n' >&2
  exit 1
fi
if [[ -f "$root/.env" ]]; then
  printf '.env already exists; keeping its database credentials unchanged.\n'
  exit 0
fi

mkdir -p "$database_dir"
if [[ ! -d "$database_dir/.dolt" ]]; then
  (cd "$database_dir" && dolt init --name='Source Explainer Wiki' --email='wiki@localhost')
fi

password="$(openssl rand -hex 24)"
dolt --data-dir="$dolt_dir" --use-db="$database" sql -q "CREATE USER IF NOT EXISTS 'wiki'@'%' IDENTIFIED BY '$password'; ALTER USER 'wiki'@'%' IDENTIFIED BY '$password'; GRANT ALL PRIVILEGES ON $database.* TO 'wiki'@'%';"
umask 077
printf 'DATABASE_URL="mysql://wiki:%s@127.0.0.1:3306/%s"\n' "$password" "$database" > "$root/.env"
printf 'Initialized local Dolt database %s and wrote private credentials to .env.\n' "$database"
