#!/bin/sh
# All timed builds, in order: -j1 durations with Ninja 1.13, then -j2 checks
# with Ninja 1.11 and 1.13.
set -eu
cd "$(dirname "$0")/.."
N13=$PWD/venv/bin/ninja
N11=/usr/bin/ninja
sh exp/run.sh $N13 b-lz4 1 2 raw/lz4-j1 3
sh exp/run.sh $N13 b-zstdt 1 2 raw/zstd-j1 3
sh exp/run.sh $N11 b-lz4-111 2 2,3 raw/lz4-j2-n111 3
sh exp/run.sh $N13 b-lz4 2 2,3 raw/lz4-j2-n113 3
sh exp/run.sh $N11 b-zstdt-111 2 2,3 raw/zstd-j2-n111 3
sh exp/run.sh $N13 b-zstdt 2 2,3 raw/zstd-j2-n113 3
echo done
