#!/bin/sh
# Start the scratch cluster pinned to CPUs 2,3, run one command, stop it.
# Usage: flock /tmp/locks/bench.lock sh run_bench.sh <datadir> <command...>
D=$1; shift
taskset -c 2,3 su postgres -c "/usr/lib/postgresql/16/bin/pg_ctl -D $D -l $D/../log.txt -w start" >/dev/null
taskset -c 2,3 "$@"
su postgres -c "/usr/lib/postgresql/16/bin/pg_ctl -D $D -m fast -w stop" >/dev/null
