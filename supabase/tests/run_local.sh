#!/bin/bash
# Schema tests on a throwaway local Postgres (never the live project).
#   initdb -D <dir>/pg -U postgres -A trust
#   pg_ctl -D <dir>/pg -o "-c listen_addresses='' -k <short socket dir>" -w start
#   PGHOST=<short socket dir> bash supabase/tests/run_local.sh
# The harness drops what an older local Postgres cannot take (security_invoker views, pgcrypto), so a few
# unrelated migrations (trial, vault, pricing) report FAIL; everything up to 0056's own checks must pass.
set -eu
cd "$(dirname "$0")/.."
export PGUSER=postgres
psql -q -d postgres -c 'drop database if exists wip255' -c 'create database wip255' >/dev/null 2>&1
P="psql -d wip255 -q -v ON_ERROR_STOP=1"
$P -f tests/supabase_stubs.sql >/dev/null
for f in migrations/0*.sql; do
  sed -E 's/with *\(security_invoker *= *[a-z]+\)//Ig; /create extension .*pgcrypto/Id' "$f" | $P >/dev/null 2>&1 \
    || { echo "FAIL (local harness) $f"; case "$f" in *0056*|*0057*) exit 1;; esac; }
done
$P -f migrations/0056_wip255_script_reports.sql >/dev/null 2>&1 || { echo "0056 is not idempotent"; exit 1; }
$P -t -f tests/script_reports.sql | grep -v '^\s*$'
$P -f migrations/0057_wip255_script_review.sql >/dev/null 2>&1 || { echo "0057 is not idempotent"; exit 1; }
$P -t -f tests/script_review.sql | grep -v '^\s*$'
