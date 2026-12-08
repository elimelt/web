#!/bin/sh
# Builds iopath.c and runs every variant once per round, in a fixed order, for
# ROUNDS rounds; prints one JSON line per run. The 1 GiB input file is read
# once first so that every run streams it from the page cache.
#
#   sh run_iopath.sh /path/to/1GiB.bin 7 > iopath-results.jsonl
#
# The runs in the note were taken under a lock that excluded other benchmarks:
#   flock /tmp/locks/bench.lock taskset -c 2,3 sh run_iopath.sh FILE 7
# The sender (and every non-socket mode) runs on the first CPU of the taskset;
# the socket receiver runs on the second.
set -eu
FILE=$1
ROUNDS=${2:-7}
DIR=$(dirname "$0")
BIN=${BIN:-/tmp/iopath-$$}
gcc -O3 -march=native -Wall -o "$BIN" "$DIR/iopath.c"
cat "$FILE" > /dev/null
FIRST=$(taskset -pc $$ | sed 's/.*: //; s/[,-].*//')
r=1
while [ "$r" -le "$ROUNDS" ]; do
  for b in 4096 16384 65536 131072 262144 1048576 4194304 8388608; do
    taskset -c "$FIRST" "$BIN" read "$FILE" "$b"
  done
  for a in none seq rand populate; do
    taskset -c "$FIRST" "$BIN" mmap "$FILE" "$a"
  done
  for d in tcp unix; do
    for p in rw mmapw sendfile splice; do
      "$BIN" send "$FILE" "$p" "$d"
    done
  done
  taskset -c "$FIRST" "$BIN" getpid 2000000
  r=$((r + 1))
done
rm -f "$BIN"
