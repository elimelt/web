#!/bin/sh
# Reserve CPU 3 for the experiment: cgroup v1 cpuset "rt" holds CPU 3, every
# movable task goes to "sys" on CPUs 0-2. Per-CPU kernel threads stay on CPU 3.
set -e
cd /sys/fs/cgroup/cpuset
mkdir -p sys rt
echo 0-2 > sys/cpuset.cpus; echo 0 > sys/cpuset.mems; echo 1 > sys/cpuset.cpu_exclusive
echo 3 > rt/cpuset.cpus;    echo 0 > rt/cpuset.mems;  echo 1 > rt/cpuset.cpu_exclusive
echo 0 > cpuset.sched_load_balance
for p in $(cat tasks); do echo "$p" > sys/tasks 2>/dev/null || true; done
