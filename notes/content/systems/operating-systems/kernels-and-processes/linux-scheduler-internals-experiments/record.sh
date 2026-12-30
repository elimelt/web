#!/bin/sh
# The recordings in logs/. Linux 6.18.44, HZ=250, 4 CPUs, autogroup on.
# Other work was running on the machine, which moves the times but not the rule.
cd "$(dirname "$0")"
cc -O2 -Wall picklog.c -o picklog && mkdir -p logs
for c in 0 1 2 3; do
  ./picklog $c 3000 logs/probe-0.1ms-cpu$c.jsonl a:hog:0:0 b:hog:0:0 p:nap:0:100:500:10000
  ./picklog $c 3000 logs/probe-default-cpu$c.jsonl a:hog:0:0 b:hog:0:0 p:nap:0:0:500:10000
  ./picklog $c 3000 logs/three-slices-cpu$c.jsonl build:hog:0:8000 encode:hog:0:0 editor:nap:0:500:1500:20000
done
gzip -9f logs/*.jsonl
