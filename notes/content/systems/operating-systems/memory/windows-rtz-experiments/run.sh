#!/bin/sh
# Builds rtz.c and records three runs of all twelve cases, and one dump.
# Counts, not times: they can run beside other work.
set -eu
cd "$(dirname "$0")"
T=$(mktemp -d)
gcc -O2 -Wall -o "$T/rtz" rtz.c
"$T/rtz" 7 0 > dump.txt
for run in 1 2 3; do
  for c in 0 1 2 3 4 5 6 7 8 9 10 11; do echo "$c $run"; done
done | xargs -P 4 -L 1 sh -c '"$0" "$1" "$2" > "$0.$2.$1"' "$T/rtz"
for run in 1 2 3; do
  for c in 0 1 2 3 4 5 6 7 8 9 10 11; do cat "$T/rtz.$run.$c"; done
done > counts.jsonl
rm -r "$T"
