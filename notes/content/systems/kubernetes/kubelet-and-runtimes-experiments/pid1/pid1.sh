#!/bin/bash
# What StopContainer does, to any command run as PID 1.
# usage: sudo ./pid1.sh GRACE COMMAND [ARGS...]
grace=$1; shift
unshare --pid --fork --mount-proc "$@" &
sleep 1
pid=$(pgrep -P $!)   # the command, seen from outside

kill -TERM "$pid"
for ((i = 0; i < grace * 10; i++)); do
  sleep 0.1
  [ -d "/proc/$pid" ] && continue
  echo "gone $(((i + 1) * 100)) ms after SIGTERM"
  exit
done
kill -KILL "$pid"
echo "ignored SIGTERM, killed after $grace s"
