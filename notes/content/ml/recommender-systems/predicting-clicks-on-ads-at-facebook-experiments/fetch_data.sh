#!/bin/sh
# Download the small Open Bandit Dataset sample (Saito et al., arXiv:2008.07146)
# from its authors' repository: 6 files of 10,000 impressions each.
set -eu
dir="${1:-data}"
mkdir -p "$dir"
base=https://raw.githubusercontent.com/st-tech/zr-obp/master/obd
for pol in random bts; do
  for c in all men women; do
    curl -fsS -o "$dir/${pol}_${c}_${c}.csv" "$base/$pol/$c/$c.csv"
    curl -fsS -o "$dir/${pol}_${c}_item_context.csv" "$base/$pol/$c/item_context.csv"
  done
done
