#!/bin/sh
# Repeats everything here. Root on Linux, with bridge support, iproute2, unshare and Python 3.
# Every run has its own network and mount namespace and can't see the machine's interfaces.
set -e
cd "$(dirname "$0")"
ns() { unshare -nm --propagation private sh -c "mount -t sysfs sysfs /sys && $*"; }
ns python3 events.py 70    # switch.py against the kernel, 980 events
ns python3 storm.py        # frames that circle, and what they leave behind
./stp_all.sh               # the spanning tree, 100 s
./stp_all.sh quiet         # the same with no broadcasts, 7.5 min
python3 test_tree.py       # tree.py against stp_ref.py and the kernel
# then: python3 pick_runs.py ../../../../../src/figures/systems/networks/2-direct-links/switching/repair/runs.json
