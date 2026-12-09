#!/bin/bash
# Runs every BSP scenario on CPUs 2 and 3. Call it under the benchmark lock:
#   flock /tmp/locks/bench.lock taskset -c 2,3 ./run_bsp.sh <bin-dir> <steps> <iters> <reps>
# <iters> loop iterations take about 1 ms per million on the test machine.
# Prints: scenario barrier rep program <bsp output>
set -u
BIN=$1; STEPS=$2; IT=$3; REPS=$4
two() { # run programs A and B at once
  "$BIN/bsp" $1 > /tmp/r10-mpsched-a.out & a=$!
  "$BIN/bsp" $2 > /tmp/r10-mpsched-b.out & b=$!
  wait $a $b
  echo "$3 A $(cat /tmp/r10-mpsched-a.out)"; echo "$3 B $(cat /tmp/r10-mpsched-b.out)"
}
for rep in $(seq 1 $REPS); do
  for bar in block spin; do
    echo "alone $bar $rep A $("$BIN/bsp" 2 $STEPS $IT $bar 2,3)"
    "$BIN/hog" & h=$!; taskset -pc 3 $h > /dev/null
    echo "hog $bar $rep A $("$BIN/bsp" 2 $STEPS $IT $bar 2,3)"
    kill $h; wait $h 2>/dev/null
    two "2 $STEPS $IT $bar 2,3" "2 $STEPS $IT $bar 2,3" "pinned $bar $rep"
    two "2 $STEPS $IT $bar any" "2 $STEPS $IT $bar any" "unpinned $bar $rep"
  done
  two "1 $STEPS $((2*IT)) block 2" "1 $STEPS $((2*IT)) block 3" "space none $rep"
done
