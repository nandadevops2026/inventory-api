#!/usr/bin/env bash
# Is the freshly deployed app up, connected to its database, and running
# the build we just made?
#
# Usage: scripts/smoke-test.sh <staging|prod> [expected_git_commit]
set -euo pipefail

app_name="inventory-${1:?usage: smoke-test.sh <staging|prod> [commit]}"
expected_commit=${2:-}

get() {
  docker exec "$app_name" node -e \
    "fetch('http://localhost:3000$1').then(async r => { if (!r.ok) process.exit(1); console.log(await r.text()); }).catch(() => process.exit(1))"
}

for i in $(seq 1 30); do
  if ready=$(get /ready 2>/dev/null); then
    echo "ready: $ready"
    break
  fi
  echo "waiting for $app_name ($i/30)"
  sleep 2
done
[[ -n ${ready:-} ]] || { echo "$app_name never became ready"; docker logs --tail 50 "$app_name"; exit 1; }

version=$(get /version)
echo "version: $version"
if [[ -n $expected_commit && $version != *"$expected_commit"* ]]; then
  echo "running build is not $expected_commit"
  exit 1
fi

get /api/products >/dev/null
echo "smoke test passed for $app_name"
