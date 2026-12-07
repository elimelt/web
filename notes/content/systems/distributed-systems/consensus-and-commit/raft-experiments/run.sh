#!/bin/sh
# The measurements reported in the note (run ./setup.sh first). Each chunk
# holds the shared bench lock for under ten minutes and runs on CPUs 2 and 3.
# Raw per-trial results go to $OUT/*.jsonl; summarize.py reduces them to
# results.json.
set -eu
cd "$(dirname "$0")"
OUT=${OUT:-raw}
DATA=${DATA:-/tmp/raftbench/data}
mkdir -p "$OUT"
BIN=${BIN:-/tmp/raftbench/raftbench}
B="flock /tmp/locks/bench.lock taskset -c 2,3 $BIN coord -data $DATA"

# 1. Leader crash with uneven logs (section 8.3 of the paper), stock etcd.
$B -exp election -modes none -jitters 0,1,5 -trials 100 -seed 1 -out "$OUT/election.jsonl"
$B -exp election -modes none -jitters 25,50,150 -trials 100 -seed 2 -out "$OUT/election.jsonl"
# 2. The same with PreVote.
$B -exp election -modes prevote -jitters 0,1,5,25,50,150 -trials 100 -seed 3 -out "$OUT/election.jsonl"
# 3. The same without PreVote, with the election timer of the paper's Figure 2.
$B -exp election -modes none -keep-timer -jitters 0,1,5 -trials 100 -seed 4 -out "$OUT/election.jsonl"
$B -exp election -modes none -keep-timer -jitters 25,50,150 -trials 100 -seed 5 -out "$OUT/election.jsonl"
# 4. One follower isolated for 2 s, then healed.
$B -exp partition -modes none,prevote,checkquorum,both -trials 25 -seed 6 -out "$OUT/partition.jsonl"
