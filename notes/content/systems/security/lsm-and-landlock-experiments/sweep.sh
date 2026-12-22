#!/bin/sh
: > results.jsonl
for run in 1 2 3 4 5; do
  for d in 1 4 16 64; do for l in 0 1 4 16; do for p in root leaf; do
    [ $l -eq 0 ] && [ $p = leaf ] && continue
    ./llbench $d $l $p 100000 | sed "s/}$/,\"run\":$run}/" >> results.jsonl
  done; done; done
done
