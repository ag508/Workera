#!/usr/bin/env bash
# Prepares ~/workera on the server. Safe to run again: it never replaces .env or data.
set -euo pipefail
cd "$(dirname "$0")"
docker compose version >/dev/null || { echo "Docker with the compose plugin is needed, usable without sudo."; exit 1; }
chmod +x ./*.sh
mkdir -p backups && chmod 700 backups

if [ ! -f .env ]; then
  (umask 077 && cp .env.example .env)
  for name in DB_PASSWORD JWT_SECRET SETTINGS_SECRET; do
    sed -i "s|^$name=.*|$name=$(openssl rand -hex 32)|" .env
  done
  echo "Created .env. Fill in WORKERA_IMAGE and the keys, then run this again."
  exit 0
fi

# Looks for a new release every five minutes, and saves the database every night.
jobs="*/5 * * * * $PWD/update.sh >> $PWD/update.log 2>&1
17 3 * * * $PWD/backup.sh >> $PWD/update.log 2>&1"
{ crontab -l 2>/dev/null | grep -vF "$PWD/" || true; echo "$jobs"; } | crontab -

docker compose pull --quiet
docker compose up -d --wait
docker compose ps
