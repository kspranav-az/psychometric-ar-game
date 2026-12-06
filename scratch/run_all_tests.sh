#!/usr/bin/env bash
# Runs every node suite in scratch/ against freshly reset test containers.
# Several suites use fixed usernames/round ids, so they are not idempotent
# against a reused database — reset first. Containers: see suite headers.
set -u
cd "$(dirname "$0")/.."
docker start psy-auth-test-redis psy-auth-test-pg >/dev/null
docker exec psy-auth-test-pg psql -U psytest -d psytest -qc 'SET client_min_messages=warning; DROP SCHEMA public CASCADE; CREATE SCHEMA public;' >/dev/null
docker exec psy-auth-test-redis redis-cli FLUSHALL >/dev/null
fail=0
for f in scratch/test_*.mjs; do
  out=$(node "$f" 2>&1); code=$?
  printf '%-44s %s\n' "$f" "$(printf '%s\n' "$out" | tail -1)"
  [ $code -ne 0 ] && { fail=1; printf '%s\n' "$out" | grep -E 'FAIL|FATAL' | sed 's/^/    /'; }
done
exit $fail
