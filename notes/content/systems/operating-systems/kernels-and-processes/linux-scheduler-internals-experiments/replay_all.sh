#!/bin/sh
# Judge every recording in logs/ with pick(). Output kept in replay.txt.
#   ./record.sh wrote the logs: 3 s on each of 4 CPUs per setting.
cd "$(dirname "$0")"
echo "two hogs and a probe that asks for 0.1 ms"
python3 replay.py logs/probe-0.1ms-cpu?.jsonl.gz a:2.1:1024 b:2.1:1024 p:0.1:1024
echo "two hogs and a probe with the default 2.1 ms"
python3 replay.py logs/probe-default-cpu?.jsonl.gz a:2.1:1024 b:2.1:1024 p:2.1:1024
echo "build 8 ms, encode 2.1 ms, editor 0.5 ms"
python3 replay.py logs/three-slices-cpu?.jsonl.gz build:8:1024 encode:2.1:1024 editor:0.5:1024
