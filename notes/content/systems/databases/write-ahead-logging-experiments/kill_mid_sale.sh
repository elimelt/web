#!/bin/bash
# Two sales on a real PostgreSQL 16, and two kills.
# 1. Noor's sale commits and its page is not written. SIGKILL ends every server process.
# 2. After the restart Leo's sale starts, a CHECKPOINT writes his uncommitted change to disk,
#    and SIGKILL ends every process again.
#   sudo -u postgres bash kill_mid_sale.sh <empty dir> <port> > kill_mid_sale.txt
set -e
HERE=$(cd "$(dirname "$0")" && pwd); D=$1; PORT=$2; B=/usr/lib/postgresql/16/bin
$B/initdb -D $D/data -A trust >/dev/null
echo "port=$PORT
unix_socket_directories='$D'
listen_addresses=''
autovacuum=off
bgwriter_lru_maxpages=0
log_line_prefix=''" >> $D/data/postgresql.conf
start() { $B/pg_ctl -D $D/data -l $D/log.txt -w start >/dev/null; }
P="$B/psql -X -h $D -p $PORT -d postgres"
kill_and_restart() {
  local pm=$(head -1 $D/data/postmaster.pid); local kids=$(pgrep -P $pm | tr '\n' ' ')
  echo "## kill -9 of $(echo $pm $kids | wc -w) server processes"
  kill -9 $pm $kids; exec 3>&- || true
  while kill -0 $pm 2>/dev/null; do sleep 0.1; done
  echo "## the file on disk while the server is down"
  python3 -I $HERE/pages.py show "$FILE"
  local before=$(wc -l < $D/log.txt)
  start
  echo "## server log after the restart"
  tail -n +$((before + 1)) $D/log.txt
  echo "## after recovery"
  $P -e -c "SELECT * FROM shop"
}
start
$P -q -c "CREATE EXTENSION pageinspect" -c "CREATE TABLE shop (what text, n int)" \
  -c "INSERT INTO shop VALUES ('stock', 10), ('sold', 0)" -c "CHECKPOINT"
FILE=$D/data/$($P -Atc "SELECT pg_relation_filepath('shop')")

echo "## Noor takes 2 and commits"
$P -e -c "BEGIN" -c "UPDATE shop SET n = n - 2 WHERE what = 'stock'" -c "UPDATE shop SET n = n + 2 WHERE what = 'sold'" -c "COMMIT"
kill_and_restart

echo "## Leo takes 3 and has not committed"
# A session that stays open, fed through a pipe.
mkfifo $D/in; $P -e < $D/in > $D/leo.txt 2>&1 & exec 3> $D/in
echo "BEGIN; UPDATE shop SET n = n - 3 WHERE what = 'stock'; SELECT pg_current_xact_id();" >&3
until grep -q "1 row" $D/leo.txt; do sleep 0.1; done
cat $D/leo.txt; LEO=$(grep -A2 pg_current $D/leo.txt | tail -1 | tr -d ' ')
echo "## another session"
$P -e -c "CHECKPOINT"
kill_and_restart
$P -e -c "SELECT pg_xact_status('$LEO')"
$P -e -c "SELECT lp, t_xmin, t_xmax, t_ctid FROM heap_page_items(get_raw_page('shop', 0))"
$P -e -c "VACUUM shop"
$P -e -c "SELECT lp, t_xmin, t_xmax, t_ctid FROM heap_page_items(get_raw_page('shop', 0))"
$B/pg_ctl -D $D/data -w -m fast stop >/dev/null
$B/postgres --version
