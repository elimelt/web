#!/bin/sh
# Experiment 1: how long one durable flush takes on this disk.
# Run from a directory on the same filesystem as the PostgreSQL cluster.
#   flock /tmp/locks/bench.lock taskset -c 2,3 sh fsync.sh <dir> > fsync.txt
D=${1:-.}
BIN=${FSYNC_LAT:-./fsync_lat}
for run in 1 2 3; do
  echo "## run $run"
  for m in fdatasync fsync odsync; do $BIN "$D/fsync_lat.tmp" 3000 $m; done
  echo "## pg_test_fsync run $run"
  /usr/lib/postgresql/16/bin/pg_test_fsync -s 2 -f "$D/pg_test_fsync.tmp"
done
