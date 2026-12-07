#!/bin/sh
# Reproduces summary.json and figure_fixtures.json. Run as root on Linux with
# unshare(1) and Python 3 with pyroute2 (pip install pyroute2). Every run
# happens in its own network and mount namespace and touches no host interface.
set -e
cd "$(dirname "$0")"
mkdir -p raw
ns() { unshare -nm --propagation private sh -c "mount -t sysfs sysfs /sys && $*"; }

# spanning tree: three runs per failed link, about 5.5 minutes, links in parallel
for L in S1-S2 S1-S3 S2-S3 S3-S4 S2-S4; do
  ns python3 stp_runs.py --fail $L --reps 3 --out raw/stp-$L.json &
done
wait

# broadcast storm (timing-sensitive: one core for the storm, one for sampling)
for T in triangle diamond; do
  taskset -c 2,3 unshare -nm --propagation private \
    sh -c "mount -t sysfs sysfs /sys && python3 storm.py --topo $T --reps 5 --dur 1.0 --out raw/storm-$T.json"
done

# learning and ageing: default 300 s (three runs in parallel) and 10 s
for i in 1 2 3; do ns python3 learning.py --ageing 30000 --reps 1 --out raw/learning-300-$i.json & done
ns python3 learning.py --ageing 1000 --reps 5 --out raw/learning-10.json
wait

python3 summarize.py
python3 stp_ref.py
