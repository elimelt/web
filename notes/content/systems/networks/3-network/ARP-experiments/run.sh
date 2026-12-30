#!/bin/sh
# Reproduces the ARP note's recordings. Linux with iproute2 and tcpdump, as
# root; Ubuntu's ping on PATH (the environment's own ping was a stub). Each
# host is a network namespace; a Linux bridge is the switch. See lab.py.
#
#   sudo sh run.sh
set -e
python3 session.py            # raw/session.txt: the opening transcript (the first pings)
python3 clock.py              # raw/clock.json: the timers and the lock, at Linux's defaults
python3 replay.py 10 18 826   # raw/replay.json: 10 runs, 186 steps, replayed on real hosts
