#!/usr/bin/env bash
# Saves the database to backups/ and keeps the newest 14.
# Restore: docker compose exec -T db pg_restore -U workera -d workera --clean --if-exists < backups/FILE
set -euo pipefail
cd "$(dirname "$0")"
umask 077
file="backups/$(date +%Y-%m-%d_%H%M%S).dump"
docker compose exec -T db pg_dump -U workera -Fc workera > "$file.part"
mv "$file.part" "$file"
ls -1t backups/*.dump | tail -n +15 | xargs -r rm --
echo "$(date -Is) saved $file"
