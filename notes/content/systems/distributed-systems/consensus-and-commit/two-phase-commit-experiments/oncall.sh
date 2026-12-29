#!/bin/sh
# What someone on call at Elko sees after the program has died and the server
# has been killed (kill -9) and restarted. Prints a psql session.
# Run as root or as the postgres account:  sh oncall.sh > oncall.txt
B=${BIN:-/usr/lib/postgresql/16/bin}; D=$(mktemp -d /tmp/two-phase-commit-oncall.XXXX); P=5713
if [ "$(id -u)" = 0 ]; then chown postgres "$D"; as() { runuser -u postgres -- "$@"; }; else as() { "$@"; }; fi
cd /
as "$B/initdb" -D "$D/db" -U postgres -A trust -E UTF8 >/dev/null
printf "port=%s\nlisten_addresses='127.0.0.1'\nunix_socket_directories=''\nmax_prepared_transactions=4\n" $P | as tee -a "$D/db/postgresql.conf" >/dev/null
as "$B/pg_ctl" -D "$D/db" -w -l "$D/log" start >/dev/null
q() { as "$B/psql" -X -h 127.0.0.1 -p $P -U postgres "$@" 2>&1; }
q -q -c "CREATE TABLE stock (crates int)" -c "INSERT INTO stock VALUES (40)"
q -q -c "BEGIN" -c "UPDATE stock SET crates = crates + 12" -c "PREPARE TRANSACTION 'move-7'"
top=$(head -1 "$D/db/postmaster.pid"); kill -9 "$top" $(cat /proc/"$top"/task/"$top"/children); sleep 1
rm -f "$D/db/postmaster.pid"; as "$B/pg_ctl" -D "$D/db" -w -l "$D/log" start >/dev/null
show() { echo "elko=# $1"; q -c "$1"; }
show "SELECT gid FROM pg_prepared_xacts;"
show "SELECT crates FROM stock;"
echo "elko=# SET lock_timeout = '2s';"
echo "elko=# UPDATE stock SET crates = crates - 1;"
q -q -c "SET lock_timeout = '2s'" -c "UPDATE stock SET crates = crates - 1"
as "$B/pg_ctl" -D "$D/db" -m immediate stop >/dev/null; rm -rf "$D"
