#!/usr/bin/env bash
# Guard rails for database migrations, run on every branch before any
# database is touched. A DBA would check the same things in a review.
set -euo pipefail

dir=db/migrations
fail=0

# 1. Every file follows Flyway's naming rule: V<version>__<description>.sql
for f in "$dir"/*.sql; do
  name=$(basename "$f")
  if [[ ! $name =~ ^V[0-9]+__[a-z0-9_]+\.sql$ ]]; then
    echo "BAD NAME: $name (expected V<number>__<lower_snake_description>.sql)"
    fail=1
  fi
done

# 2. No two files share a version number.
dupes=$(ls "$dir" | sed -E 's/^V([0-9]+)__.*/\1/' | sort | uniq -d)
if [[ -n $dupes ]]; then
  echo "DUPLICATE VERSION(S): $dupes"
  fail=1
fi

# 3. A migration that already ran must never change. Compare with main
#    when main is available (on a feature branch or pull request).
if git rev-parse --verify -q origin/main >/dev/null; then
  changed=$(git diff --name-status origin/main...HEAD -- "$dir" | grep -E '^(M|D|R)' || true)
  if [[ -n $changed ]]; then
    echo "EDITED OR DELETED MIGRATIONS (add a new V<n> file instead):"
    echo "$changed"
    fail=1
  fi
else
  echo "origin/main not fetched, skipping the 'no edits' check"
fi

# 4. Destructive statements need a human to look at them.
if grep -niE '\b(drop[[:space:]]+table|truncate)\b' "$dir"/*.sql; then
  echo "WARNING: destructive SQL found above. Make sure it was reviewed."
fi

if [[ $fail -ne 0 ]]; then
  echo "Migration checks failed"
  exit 1
fi
echo "Migration checks passed: $(ls "$dir" | wc -l) files"
