#!/bin/sh
# Runs counter.py the ways the note describes and compares what it prints.
# ./check.sh   (root; everything happens in throwaway namespaces)
cd "$(dirname "$0")" || exit 1
got=$(./sandbox.sh sh -c '
  python3 counter.py; python3 counter.py prog; ls /sys/fs/bpf | grep -v debug
  rm /sys/fs/bpf/prog; python3 counter.py link; python3 counter.py 2>&1 | tail -1')
want="20 packets
20 packets
prog
20 packets
OSError: [Errno 16] Device or resource busy"
[ "$got" = "$want" ] && echo ok || { echo "$got"; exit 1; }
