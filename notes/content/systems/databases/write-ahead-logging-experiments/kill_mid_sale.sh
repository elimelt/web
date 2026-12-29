#!/bin/bash
# Two sales on a real PostgreSQL 16, one of them unfinished when the server is killed.
# Ana's sale commits and its pages are not written. Then Ben's sale starts, a CHECKPOINT
# writes his uncommitted change to disk, and SIGKILL ends every server process.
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
start
$P -q -c "CREATE EXTENSION pageinspect" -c "CREATE TABLE shop (what text, n int)" \
  -c "INSERT INTO shop VALUES ('stock', 10), ('sold', 0)" -c "CHECKPOINT"
FILE=$D/data/$($P -Atc "SELECT pg_relation_filepath('shop')")
echo "## Ana takes 2 and commits"
$P -e -c "BEGIN" -c "UPDATE shop SET n = n - 2 WHERE what = 'stock'" -c "UPDATE shop SET n = n + 2 WHERE what = 'sold'" -c "COMMIT"
echo "## the file on disk after her COMMIT"
python3 -I $HERE/pages.py show "$FILE"
echo "## Ben takes 3 and has not committed"
# A session that stays open, fed through a pipe.
mkfifo $D/in; $P -e < $D/in > $D/ben.txt 2>&1 & exec 3> $D/in
echo "BEGIN; UPDATE shop SET n = n - 3 WHERE what = 'stock'; SELECT pg_current_xact_id();" >&3
until grep -q "1 row" $D/ben.txt; do sleep 0.1; done
cat $D/ben.txt; BEN=$(grep -A2 pg_current $D/ben.txt | tail -1 | tr -d ' ')
echo "## another session"
$P -e -c "CHECKPOINT"
PM=$(head -1 $D/data/postmaster.pid); KIDS=$(pgrep -P $PM | tr '\n' ' ')
echo "## kill -9 of $(echo $PM $KIDS | wc -w) server processes"
kill -9 $PM $KIDS; exec 3>&-
while kill -0 $PM 2>/dev/null; do sleep 0.1; done
echo "## the file on disk while the server is down"
python3 -I $HERE/pages.py show "$FILE"
cp $D/log.txt $D/before.txt
start
echo "## server log after the restart"
tail -n +$(($(wc -l < $D/before.txt) + 1)) $D/log.txt
echo "## after recovery"
$P -e -c "SELECT * FROM shop"
$P -e -c "SELECT pg_xact_status('$BEN')"
$P -e -c "SELECT lp, t_xmin, t_xmax, t_ctid FROM heap_page_items(get_raw_page('shop', 0))"
$P -e -c "VACUUM shop"
$P -e -c "SELECT lp, t_xmin, t_xmax, t_ctid FROM heap_page_items(get_raw_page('shop', 0))"
$B/pg_ctl -D $D/data -w -m fast stop >/dev/null
$B/postgres --version
