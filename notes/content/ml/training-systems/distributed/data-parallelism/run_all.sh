#!/bin/sh
# Every experiment of the data-parallelism note, then the summaries and the
# figure's replay data. From notes/:
#   sh content/ml/training-systems/distributed/data-parallelism/run_all.sh
# The timed part takes about 6 minutes under /tmp/dt-bench.lock; the untimed
# part about 15 minutes, mostly the 18 short training runs.
set -e
D=content/ml/training-systems/distributed/data-parallelism
sh $D/run_counts.sh
sh $D/run_timing.sh
cd $D
python3 summarize.py > /dev/null
python3 summarize_compress.py > /dev/null
python3 combine.py
