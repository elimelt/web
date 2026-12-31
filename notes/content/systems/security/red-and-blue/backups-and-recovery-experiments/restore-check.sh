#!/usr/bin/env bash
# What pg_verifybackup and one query over the restored data each detect, on pgbench's tables.
# Run as an unprivileged user with PostgreSQL's programs on PATH:  bash restore-check.sh > restore-check.txt
# Everything is in a temporary folder. The servers listen on a Unix socket only.
set -euo pipefail
export LC_ALL=C TZ=UTC PGUSER=postgres
dir=$(mktemp -d); live=$dir/live; export PGHOST=$dir
stop() { for d in "$live" "$dir"/restored; do [ -e "$d/postmaster.pid" ] && pg_ctl -D "$d" -m immediate stop >/dev/null || true; done; rm -rf "$dir"; }
trap stop EXIT

start() { pg_ctl -D "$1" -w -l "$dir/log" -o "-c listen_addresses='' -k $dir -p $2" start >/dev/null; }
sums() { psql -p "$1" -Atq -F ' ' -c "SELECT (SELECT sum(abalance) FROM pgbench_accounts), (SELECT sum(tbalance) FROM pgbench_tellers),
                                            (SELECT sum(bbalance) FROM pgbench_branches), (SELECT sum(delta) FROM pgbench_history)"; }
backup() { pg_basebackup -p 5501 -D "$dir/$1" -c fast; }
verify() { echo "\$ pg_verifybackup $1"; (cd "$dir" && pg_verifybackup "$1" 2>&1) || true; }
restore() {  # start the copy as a server of its own and compare the four sums
  rm -rf "$dir/restored"; cp -a "$dir/$1" "$dir/restored"; start "$dir/restored" 5502
  echo "accounts tellers branches history: $(sums 5502)"; pg_ctl -D "$dir/restored" -m fast -w stop >/dev/null
}

initdb -D "$live" -U postgres -A trust >/dev/null
start "$live" 5501
pgbench -p 5501 -i -s 10 -q postgres 2>/dev/null
pgbench -p 5501 --random-seed=1 -c 1 -t 5000 postgres >/dev/null 2>&1
pg_verifybackup --version

echo; echo "== 1. unchanged"
backup first; verify first; restore first

echo; echo "== 2. one byte of the accounts table changed in the stored copy"
cp -a "$dir/first" "$dir/second"
file=$(psql -p 5501 -Atc "SELECT pg_relation_filepath('pgbench_accounts')")
python3 - "$dir/second/$file" <<'PY'
import sys
with open(sys.argv[1], "r+b") as f:
    f.seek(8000); b = f.read(1)[0]; f.seek(8000); f.write(bytes([b ^ 1]))
PY
verify second

echo; echo "== 3. one balance raised by 1000 in the live database before the copy"
psql -p 5501 -qc "UPDATE pgbench_accounts SET abalance = abalance + 1000 WHERE aid = 1"
backup third; verify third; restore third

echo; echo "== 4. the same 1000 also entered in the other three tables"
psql -p 5501 -q -c "UPDATE pgbench_tellers SET tbalance = tbalance + 1000 WHERE tid = 1" -c "UPDATE pgbench_branches SET bbalance = bbalance + 1000 WHERE bid = 1" \
  -c "INSERT INTO pgbench_history (tid, bid, aid, delta, mtime) VALUES (1, 1, 1, 1000, CURRENT_TIMESTAMP)"
backup fourth; verify fourth; restore fourth
