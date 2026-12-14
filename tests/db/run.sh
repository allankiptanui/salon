#!/usr/bin/env bash
# Runs the inventory database tests against a DISPOSABLE local Postgres. Never point this at Supabase.
# Usage: PGHOST=/tmp PGPORT=54329 PGUSER=postgres tests/db/run.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
export PGHOST="${PGHOST:-/tmp}" PGPORT="${PGPORT:-54329}" PGUSER="${PGUSER:-postgres}"
DB="inventory_test_$$"
case "$PGHOST" in *supabase*|*.co|*.com) echo "refusing to run against a remote host: $PGHOST" >&2; exit 2;; esac
psql -qAt -d postgres -c "create database $DB" >/dev/null
trap 'psql -qAt -d postgres -c "drop database if exists $DB with (force)" >/dev/null' EXIT
psql -q -v ON_ERROR_STOP=1 -d "$DB" -f tests/db/stub_schema.sql
psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "${MIGRATION:-supabase/migrations/20261214100000_inventory_foundation.sql}"
OUT="$(psql -q -d "$DB" -f tests/db/inventory_foundation.test.sql 2>&1 >/dev/null | sed 's/^psql:[^ ]* //; s/^NOTICE:  //' | grep -v '^$' || true)"
echo "$OUT"
PASS=$(echo "$OUT" | grep -c '^PASS:' || true); FAILS=$(echo "$OUT" | grep -c 'FAIL\|ERROR' || true)
echo "single-transaction tests: $PASS passed, $FAILS failed"
[ "$FAILS" -eq 0 ] && [ "$PASS" -gt 0 ] || exit 1
if [ -x tests/db/concurrency.sh ]; then DB="$DB" tests/db/concurrency.sh; fi
