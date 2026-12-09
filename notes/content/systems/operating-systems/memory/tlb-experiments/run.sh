#!/bin/sh
# Runs every configuration of shootdown.c five times, interleaved, with the
# calling thread on CPU 2 and the other CPU's work on CPU 3. Appends one JSON
# line per run to results.jsonl.
#
# gcc -O2 -pthread -o shootdown shootdown.c
# flock /tmp/locks/bench.lock taskset -c 2,3 ./run.sh > results.jsonl
set -e
B=./shootdown
for run in 1 2 3 4 5; do
  # 1. One page, each operation, each state of CPU 3.
  for op in munmap mprotect madvise; do
    for mode in alone spin sleep otherproc; do
      echo "$($B $op $mode 1 10000 1 2 3)" | sed "s/^{/{\"run\":$run,\"part\":\"ops\",/"
    done
  done
  # 2. Several spinning threads of the process, all on CPU 3.
  for k in 1 2 4 8; do
    echo "$($B munmap spin 1 10000 $k 2 3)" | sed "s/^{/{\"run\":$run,\"part\":\"threads\",/"
  done
  # 3. Region size, around the 33-page single-page-flush ceiling.
  for n in 1 4 16 32 33 34 64 256 512; do
    for mode in alone spin; do
      echo "$($B munmap $mode $n 3000 1 2 3)" | sed "s/^{/{\"run\":$run,\"part\":\"pages\",/"
    done
  done
done
