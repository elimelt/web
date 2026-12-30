#!/bin/bash
# What a half-written page does to redo, on a real PostgreSQL 16 with full_page_writes off and on.
# After Noor's COMMIT the server is killed with her page still in memory, so the file holds the old page.
# The first run stops there, as a control. In the others the first 512 bytes of the new page are put into the file, as if power had failed during its write.
#   sudo -u postgres bash tear_a_page.sh <empty dir> <port> > tear_a_page.txt
set -e
HERE=$(cd "$(dirname "$0")" && pwd); TOP=$1; PORT=$2; B=/usr/lib/postgresql/16/bin
for RUN in "off whole" "off torn" "on torn"; do
  set -- $RUN; FPW=$1; WRITE=$2; D=$TOP/$FPW-$WRITE; mkdir $D; $B/initdb -D $D/data -A trust >/dev/null
  echo "port=$PORT
unix_socket_directories='$D'
listen_addresses=''
autovacuum=off
bgwriter_lru_maxpages=0
full_page_writes=$FPW
log_line_prefix=''" >> $D/data/postgresql.conf
  P="$B/psql -X -h $D -p $PORT -d postgres"
  $B/pg_ctl -D $D/data -l $D/log.txt -w start >/dev/null
  $P -q -c "CREATE EXTENSION pageinspect" -c "CREATE TABLE shop (what text, n int)" \
    -c "INSERT INTO shop VALUES ('stock', 10), ('sold', 0)" -c "CHECKPOINT"
  FILE=$D/data/$($P -Atc "SELECT pg_relation_filepath('shop')")
  echo "### full_page_writes = $FPW, $([ $WRITE = torn ] && echo "page half written" || echo "page not written")"
  $P -q -c "BEGIN" -c "UPDATE shop SET n = n - 2 WHERE what = 'stock'" -c "UPDATE shop SET n = n + 2 WHERE what = 'sold'" -c "COMMIT"
  $P -Atc "SELECT encode(get_raw_page('shop', 0), 'hex')" > $D/new.hex
  PM=$(head -1 $D/data/postmaster.pid); kill -9 $PM $(pgrep -P $PM)
  while kill -0 $PM 2>/dev/null; do sleep 0.1; done
  echo "## file at the crash"; python3 -I $HERE/pages.py show "$FILE"
  if [ $WRITE = torn ]; then
    python3 -I $HERE/pages.py tear "$FILE" $D/new.hex
    echo "## file with the first of its 16 sectors new"; python3 -I $HERE/pages.py show "$FILE"
  fi
  $B/pg_ctl -D $D/data -l $D/log.txt -w start >/dev/null 2>&1
  echo "## server log: $(grep -cE "WARNING|ERROR|FATAL|PANIC" $D/log.txt || true) warnings or errors"; grep -E "redo|ready" $D/log.txt | tail -3
  $P -e -c "SELECT * FROM shop"
  $B/pg_ctl -D $D/data -w -m fast stop >/dev/null
done
$B/postgres --version
