#!/bin/bash
# Schema tests on a throwaway local Postgres (never the live project).
#   initdb -D <dir>/pg -U postgres -A trust
#   pg_ctl -D <dir>/pg -o "-c listen_addresses='' -k <short socket dir>" -w start
#   PGHOST=<short socket dir> bash supabase/tests/run_local.sh
# The harness drops what an older local Postgres cannot take (security_invoker views, pgcrypto), so a few
# unrelated migrations (trial, vault, pricing) report FAIL; everything up to 0056's own checks must pass.
# Runs twice: as live will be first (0055, the site-wide admin code rule, not applied yet), then with 0055 applied last.
set -euo pipefail
cd "$(dirname "$0")/.."
export PGUSER=postgres
P="psql -d wip255 -q -v ON_ERROR_STOP=1"
apply() { sed -E 's/with *\(security_invoker *= *[a-z]+\)//Ig; /create extension .*pgcrypto/Id' "$1" | $P >/dev/null 2>&1; }
for mode in without-0055 with-0055-last; do
  echo "== $mode"
  psql -q -d postgres -c 'drop database if exists wip255' -c 'create database wip255' >/dev/null 2>&1
  $P -f tests/supabase_stubs.sql >/dev/null
  for f in migrations/0*.sql; do
    case "$f" in *0055*|*0059*) continue;; esac
    apply "$f" || { echo "FAIL (local harness) $f"; case "$f" in *0056*|*0057*|*0058*) exit 1;; esac; }
  done
  for n in 0056 0057 0058; do apply migrations/${n}_*.sql || { echo "$n is not idempotent"; exit 1; }; done
  if [ $mode = with-0055-last ]; then
    $P -f migrations/0055_admin_aal2_gate.sql >/dev/null || { echo "0055 does not apply after 0058"; exit 1; }
  fi
  $P -t -f tests/script_reports.sql | grep -v '^\s*$'
  $P -t -f tests/script_review.sql | grep -v '^\s*$'
  $P -t -f tests/script_wording.sql | grep -v '^\s*$'
done
