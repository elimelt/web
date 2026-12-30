#!/usr/bin/env python3
"""Does the flat-out row time the markers or Python's threads?

Repeats snapshot_bench.py at --rate 0 with nothing changed but the interval
at which CPython makes a running thread give way to a waiting one
(sys.setswitchinterval, 5 ms unless changed). If the queues on the channels
set the time of a marker snapshot, it should not follow the interval.

The runs come in pairs, 5 ms and 1 ms with the same seed, in alternating
order. Read the direction within the pairs and not the times: the committed
results come from a virtual machine that was busy with other work.

Usage: python3 switch_interval.py > switch-interval.json
"""
import json
import os
import subprocess
import sys
import tempfile

import analyze

HERE = os.path.dirname(os.path.abspath(__file__))
# The setting is inherited by the processes that the benchmark forks.
START = "import sys, runpy; sys.setswitchinterval(float(sys.argv[1])); sys.argv = sys.argv[2:]; runpy.run_path(sys.argv[0], run_name='__main__')"

rows = []
with tempfile.TemporaryDirectory() as tmp:
    for seed in range(1, 7):
        for ms in (5, 1) if seed % 2 else (1, 5):
            out = f"{tmp}/{ms}-{seed}.json"
            bench = [f"{HERE}/snapshot_bench.py", "--procs", "4", "--rate", "0", "--duration", "4", "--snapshots", "50"]
            subprocess.run([sys.executable, "-c", START, str(ms / 1000), *bench, "--seed", str(seed), "--out", out], check=True)
            r = analyze.summarize([out])[0]["seeds"][0]
            rows.append({
                "switch_interval_ms": ms,
                "seed": seed,
                "sends_per_s_per_proc": r["sends_per_s_per_proc"],
                "cl_mean_channel_msgs": r["cl_mean_channel_msgs"],
                "cl_median_latency_ms": round(r["cl_median_latency_us"] / 1000, 2),
            })
rows.sort(key=lambda r: (-r["switch_interval_ms"], r["seed"]))
json.dump(rows, sys.stdout, indent=1)
print()
