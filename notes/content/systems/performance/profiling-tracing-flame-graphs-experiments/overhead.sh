#!/bin/sh
# One round of the overhead comparison: every variant once, in a fixed order.
# Run several rounds, each under the benchmark lock:
#   for i in 1 2 3 4 5; do flock /tmp/locks/bench.lock taskset -c 2,3 sh overhead.sh VENV CORPUS >> overhead.txt; done
VENV=$1; CORPUS=$2; N=4
HERE=$(cd "$(dirname "$0")" && pwd)
PY="$VENV/bin/python"; SPY="$VENV/bin/py-spy"
T=$(mktemp -d /tmp/r8-flame-oh.XXXX)
run() { name=$1; shift; line=$("$@" 2>"$T/err" | grep files=); echo "$name $line $(grep -E 'calls=|events=|samples=' "$T/err" | tr '\n' ' ')"; }
run base           "$PY" "$HERE/workload.py" "$CORPUS" $N
run pyspy10        "$SPY" record -r 10   -F -f raw -o "$T/p" -- "$PY" "$HERE/workload.py" "$CORPUS" $N
run pyspy100       "$SPY" record -r 100  -F -f raw -o "$T/p" -- "$PY" "$HERE/workload.py" "$CORPUS" $N
run pyspy1000      "$SPY" record -r 1000 -F -f raw -o "$T/p" -- "$PY" "$HERE/workload.py" "$CORPUS" $N
run pyspy1000nb    "$SPY" record -r 1000 -F -f raw --nonblocking -o "$T/p" -- "$PY" "$HERE/workload.py" "$CORPUS" $N
run itimer1000     "$PY" "$HERE/inproc.py" itimer   "$CORPUS" $N
run cprofile       "$PY" "$HERE/inproc.py" cprofile "$CORPUS" $N
run pyhook         "$PY" "$HERE/inproc.py" pyhook   "$CORPUS" $N
rm -rf "$T"
