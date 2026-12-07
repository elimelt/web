#!/bin/sh
# Shows the WAL records of one transaction with pg_waldump: a transfer of 10
# between two rows, run once right after a checkpoint (full-page images) and
# once more (no images). Needs the scratch cluster running on port 18843.
#   sh waldump.sh <datadir> > waldump.txt
D=$1
B=/usr/lib/postgresql/16/bin
P="$B/psql -h 127.0.0.1 -p 18843 -U postgres -d postgres -Atq"
$P -c "DROP TABLE IF EXISTS acct" -c "CREATE TABLE acct (id int PRIMARY KEY, bal int)" \
   -c "INSERT INTO acct VALUES (1, 100), (2, 100)" -c "CHECKPOINT"
echo "relfilenode of acct: $($P -c "SELECT pg_relation_filenode('acct')")"
for run in 1 2; do
  s=$($P -c "SELECT pg_current_wal_insert_lsn()")
  xid=$($P -c "BEGIN" -c "UPDATE acct SET bal = bal - 10 WHERE id = 1" -c "UPDATE acct SET bal = bal + 10 WHERE id = 2" -c "SELECT pg_current_xact_id()" -c "COMMIT")
  e=$($P -c "SELECT pg_current_wal_insert_lsn()")
  echo "## run $run: xid $xid, WAL $s to $e"
  su postgres -c "$B/pg_waldump -p $D/pg_wal -s $s -e $e" 2>&1
done
