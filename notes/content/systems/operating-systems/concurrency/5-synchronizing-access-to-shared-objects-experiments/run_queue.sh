#!/bin/sh
# Three versions of queue.c: as printed (if), with the word corrected (while), and corrected but with one
# condition variable for both sides (bell). How many takes until one goes wrong, or everyone is asleep?
# run_queue.sh > queue-results.csv
set -eu
cd "$(dirname "$0")"
D=$(mktemp -d); trap 'rm -r "$D"' EXIT
cp queue.c "$D/if.c"
sed 's/  if (nextEmpty == front)/  while (nextEmpty == front)/' queue.c > "$D/while.c"
sed 's/&removed/\&added/' "$D/while.c" > "$D/bell.c"
for w in if while bell; do for max in 1 10; do
  gcc -O2 -Wall -Wno-unused-variable -pthread -DMAX=$max -DQUEUE="\"$D/$w.c\"" run_queue.c -o "$D/$w$max"
done; done
echo version,room,producers,consumers,run,takes,ended
run() { # version room producers consumers seconds runs
  for i in $(seq "$6"); do echo "$1,$2,$3,$4,$i,$("$D/$1$2" "$3" "$4" "$5" | tr ' ' ,)"; done
}
run if 10 1 1 5 3
run if 10 1 2 2 200
run while 10 1 2 5 3
run bell 1 1 2 10 20
run while 1 1 2 5 3
