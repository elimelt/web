#!/bin/sh
# Reproduces every number in the note. From notes/:
#   sh content/ml/training-systems/distributed/pipeline-schedules/run_all.sh
# Timed runs hold /tmp/dt-bench.lock so they never overlap other benchmarks on
# the machine; gradient checks and the analysis do not need it.
set -e
D=$(cd "$(dirname "$0")" && pwd)
RAW="$D/raw"
mkdir -p "$RAW"
cd /tmp
RUN="python3 -m torch.distributed.run --nproc_per_node 4 $D/pp_bench.py"
export OMP_NUM_THREADS=1

# 1. Gradients of every schedule against a single-process reference (float64).
for s in gpipe 1f1b zb1p interleaved loopedbfs interleavedzb zbv dualpipev; do
  $RUN --schedule $s --check --out "$RAW" > "$RAW/log-check-$s.txt" 2>&1
done
$RUN --schedule 1f1b --check --head --layout 4,4,4,3 --tag=-head4443 --out "$RAW" > "$RAW/log-check-head.txt" 2>&1

# 2. Timelines: every schedule at p = 4, m = 8, 2 warm-up and 5 measured steps.
for s in gpipe 1f1b zb1p interleaved loopedbfs interleavedzb zbv dualpipev; do
  flock /tmp/dt-bench.lock $RUN --schedule $s --m 8 --out "$RAW" > "$RAW/log-$s-m8.txt" 2>&1
done
# 3. Microbatch count: 1F1B, ZB-H1 and ZB-V at m = 4 and 16.
for m in 4 16; do
  for s in 1f1b zb1p zbv; do
    flock /tmp/dt-bench.lock $RUN --schedule $s --m $m --out "$RAW" > "$RAW/log-$s-m$m.txt" 2>&1
  done
done
# 4. Stage imbalance: an LM head on the last stage, then one block moved off it.
flock /tmp/dt-bench.lock $RUN --schedule 1f1b --m 8 --head --layout 4,4,4,4 --tag=-head4444 --out "$RAW" > "$RAW/log-head4444.txt" 2>&1
flock /tmp/dt-bench.lock $RUN --schedule 1f1b --m 8 --head --layout 4,4,4,3 --tag=-head4443 --out "$RAW" > "$RAW/log-head4443.txt" 2>&1

# 5. Cost of the B/W split on one thread, outside the pipeline.
flock /tmp/dt-bench.lock python3 "$D/split_cost.py" --out "$RAW/split-cost.json" > "$RAW/log-split-cost.txt" 2>&1

# 6. Analysis: results.json and the figure's data.
[ -n "$SKIP_ANALYSIS" ] || python3 "$D/analyze.py"
