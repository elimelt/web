#!/bin/sh
# Runs every graph, both orientations, seeds 1-5, 5 repetitions each.
#   sh run.sh ./matching GRAPH_DIR > results.jsonl
bin=$1; dir=$2
for g in maintainers cpython linux; do
  for sw in keep swap; do
    for seed in 1 2 3 4 5; do
      "$bin" "$dir/$g.txt" $seed 5 $sw | sed "s/^{/{\"graph\":\"$g\",/"
    done
  done
done
