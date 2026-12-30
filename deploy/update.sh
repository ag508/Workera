#!/usr/bin/env bash
# Starts a newer backend image if there is one, and goes back to the old one if it does not run.
set -euo pipefail
cd "$(dirname "$0")"
exec 9>.update.lock
flock -n 9 || exit 0

image=$(docker compose config --images api | grep -v -e postgres -e cloudflared | head -1)
running=$(docker inspect --format '{{.Image}}' "$(docker compose ps -q api)" 2>/dev/null || true)
docker pull --quiet "$image" >/dev/null
newest=$(docker image inspect --format '{{.Id}}' "$image")
[ "$newest" = "$running" ] && exit 0
# One that failed before is not tried again; the name keeps pointing at the one that runs.
if [ "$newest" = "$(cat .failed 2>/dev/null || true)" ]; then
  [ -z "$running" ] || docker tag "$running" "$image"
  exit 0
fi

echo "$(date -Is) new image $newest"
./backup.sh
if docker compose up -d --wait --wait-timeout 180 api; then
  echo "$(date -Is) running"
  docker image prune -f >/dev/null
  exit 0
fi

echo "$(date -Is) it does not run, going back"
docker compose logs --tail 40 api || true
echo "$newest" > .failed
[ -n "$running" ] || exit 1
docker tag "$running" "$image"
docker compose up -d --wait --wait-timeout 180 api
exit 1
