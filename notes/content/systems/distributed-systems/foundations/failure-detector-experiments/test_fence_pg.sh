#!/bin/sh
# Work on another row under fence.sql's token, on PostgreSQL. A (33) has read 5
# from the row `other` and writes 6 late. B (34) claims the token in between and
# then reads `other`. If B sees 5 and A's 6 still commits, B works on stale data.
# Starts its own server in a temporary folder. Run as a user PostgreSQL accepts.
# Usage: sh test_fence_pg.sh [folder with initdb and pg_ctl]
set -eu
export PGOPTIONS='-c client_min_messages=warning'
bin=${1:-/usr/lib/postgresql/16/bin}
d=$(mktemp -d)
trap '"$bin/pg_ctl" -D "$d/db" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$d"' EXIT
"$bin/initdb" -D "$d/db" -A trust >/dev/null
"$bin/pg_ctl" -D "$d/db" -o "-k $d -c listen_addresses=''" -l "$d/log" -w start >/dev/null
sql() { psql -h "$d" -d postgres -qAtX -v ON_ERROR_STOP=1 "$@"; }
sql -c "SELECT version()"

try() { # name, isolation of A, A's first statement
  sql -c "DROP TABLE IF EXISTS counter, other;
    CREATE TABLE counter (id int, value int, token int); INSERT INTO counter VALUES (1, 0, 33);
    CREATE TABLE other (v int); INSERT INTO other VALUES (5);"
  sql >"$d/a" 2>&1 <<SQL &
BEGIN ISOLATION LEVEL $2;
$3;
SELECT pg_sleep(2);
UPDATE other SET v = 6;
COMMIT;
SELECT 'committed';
SQL
  a=$!
  sleep 1
  b=$(sql -c "UPDATE counter SET token = 34 WHERE id = 1 AND token <= 34" -c "SELECT v FROM other")
  wait $a || true
  echo "$1, $2: B read $b, A $(tail -n 1 "$d/a"), other is $(sql -c 'SELECT v FROM other')"
}
for level in "READ COMMITTED" "REPEATABLE READ" "SERIALIZABLE"; do
  try "SELECT the token" "$level" "SELECT 1 FROM counter WHERE id = 1 AND token = 33"
  try "first UPDATE of fence.sql" "$level" "UPDATE counter SET token = 33 WHERE id = 1 AND token <= 33"
done
