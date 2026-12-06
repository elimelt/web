#!/bin/sh
# Sweep used in the note. Raw per-run JSON goes to $RAW (default ./raw).
# Run on 2 cores at low priority:  nice -n 10 taskset -c 0,1 sh run_all.sh
RAW=${RAW:-raw}
mkdir -p "$RAW"
for seed in 1 2 3; do
  for n in 3 7 13 21 31; do
    for algo in central ring lamport lamport-opt ra maekawa; do
      e=$((n * 4)); [ $e -lt 60 ] && e=60
      python3 dme_bench.py run --algo $algo --n $n --mode heavy --entries $e --seed $seed \
        --out "$RAW/heavy-$algo-$n-$seed.json" > /dev/null
      s=20; [ $algo = ring ] && s=8
      python3 dme_bench.py run --algo $algo --n $n --mode solo --entries $s --seed $seed \
        --out "$RAW/solo-$algo-$n-$seed.json" > /dev/null
    done
  done
done
for seed in 1 2 3 4 5; do
  for n in 7 13 21 31; do
    python3 dme_bench.py run --algo maekawa-basic --n $n --mode heavy --entries $((n * 4)) --seed $seed \
      --out "$RAW/heavy-maekawa-basic-$n-$seed.json" > /dev/null
  done
done
# Basic voting with first requests spread over 1 s instead of one delay.
for seed in 1 2 3 4 5; do
  for n in 7 13 31; do
    python3 dme_bench.py run --algo maekawa-basic --n $n --mode heavy --entries $((n * 4)) --seed $seed \
      --stagger-ms 1000 --out "$RAW/stagger-maekawa-basic-$n-$seed.json" > /dev/null
    python3 dme_bench.py run --algo maekawa --n $n --mode heavy --entries $((n * 4)) --seed $seed \
      --stagger-ms 1000 --out "$RAW/stagger-maekawa-$n-$seed.json" > /dev/null
  done
done
