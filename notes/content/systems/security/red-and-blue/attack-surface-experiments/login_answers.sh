#!/usr/bin/env bash
# What PostgreSQL tells the client and what it writes to its own log after a
# wrong password, for a role that exists and for one that doesn't.
#
#     PGBIN=/usr/lib/postgresql/16/bin bash login_answers.sh
#
# Starts a private server in a temporary folder that listens on a Unix socket
# only, and removes it afterwards. Run as an ordinary user.
set -euo pipefail
export LC_ALL=C
dir=$(mktemp -d)
trap '"$PGBIN/pg_ctl" -D "$dir/data" -m immediate stop >/dev/null; rm -r "$dir"' EXIT
"$PGBIN/initdb" -D "$dir/data" -U postgres --auth-local=trust >/dev/null 2>&1
printf 'local all postgres trust\nlocal all all scram-sha-256\n' > "$dir/data/pg_hba.conf"
"$PGBIN/pg_ctl" -D "$dir/data" -l "$dir/log" -w \
  -o "-k $dir -c listen_addresses= -c log_line_prefix=" start >/dev/null
psql -qh "$dir" -U postgres -d postgres -c "CREATE ROLE app_reader LOGIN PASSWORD 'correct'"
: > "$dir/log"
echo "# client"
for role in app_reader app_missing; do
  PGPASSWORD=wrong psql -h "$dir" -U "$role" -d postgres 2>&1 | sed 's/.*failed: //' || true
done
echo "# server log"
sed "s|$dir/data/||" "$dir/log"
echo "# version"
"$PGBIN/postgres" --version
