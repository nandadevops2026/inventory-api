#!/usr/bin/env bash
# Deploy one image to one environment: back up, migrate the schema, then
# replace the running app container.
#
# Usage: scripts/deploy.sh <staging|prod>
# Needs:  IMAGE    the image to run, e.g. localhost:5000/inventory-api:1.0.12-ab12cd3
#         DB_USER, DB_PASS   from the Jenkins credential for that environment
set -euo pipefail

env_name=${1:?usage: deploy.sh <staging|prod>}
: "${IMAGE:?IMAGE is not set}" "${DB_USER:?}" "${DB_PASS:?}"

case $env_name in
  staging) port=8081 ;;
  prod)    port=8082 ;;
  *) echo "unknown environment: $env_name"; exit 1 ;;
esac

db_host="${env_name}-db"
app_name="inventory-${env_name}"
network=inventory-envs
jdbc="jdbc:postgresql://${db_host}:5432/inventory"

flyway() {
  docker run --rm --network "$network" \
    -v "$PWD/db/migrations:/flyway/sql:ro" \
    flyway/flyway:11 \
    -url="$jdbc" -user="$DB_USER" -password="$DB_PASS" \
    -locations=filesystem:/flyway/sql "$@"
}

echo "== 1. Backup ($env_name) =="
mkdir -p backups
backup="backups/${env_name}-$(date +%Y%m%d-%H%M%S).sql"
docker exec -e PGPASSWORD="$DB_PASS" "$db_host" \
  pg_dump -U "$DB_USER" -d inventory --no-owner > "$backup"
echo "wrote $backup ($(wc -c < "$backup") bytes)"

echo "== 2. Schema before =="
flyway info

echo "== 3. Migrate =="
flyway migrate

echo "== 4. Replace the app container =="
docker pull "$IMAGE" || true   # works when the image is in the registry
docker rm -f "$app_name" 2>/dev/null || true
docker run -d --name "$app_name" --restart unless-stopped \
  --network "$network" -p "${port}:3000" \
  -e DATABASE_URL="postgresql://${DB_USER}:${DB_PASS}@${db_host}:5432/inventory" \
  -e APP_ENV="$env_name" \
  "$IMAGE"

echo "Deployed $IMAGE to $env_name on port $port"
