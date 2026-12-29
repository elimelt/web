"""How much survives an ordinary Serial collection, counted from a log of GcBench. No times are used.

Logs: java -XX:ActiveProcessorCount=2 -XX:+UseSerialGC -Xms600m -Xmx600m
  "-Xlog:gc,gc+heap,gc+age=trace:file=s600.log:uptime,tags" -cp classes GcBench --live-mb 200
  --threads 2 --reads 4 --garbage 4096 --churn 0.05 --warmup 3 --closed 10 --open 0 --seed 1
and the same with 1200. Prints medians over the last 40 collections: bytes that survived their
first collection, and bytes in the survivor space afterwards (entries stay there for 6 or 7).
Usage: python3 survivors.py s600.log s1200.log > survivors.json
"""
import json
import re
import statistics
import sys

out = {}
for path in sys.argv[1:]:
    text = open(path).read()
    first = [int(b) for b in re.findall(r"- age   1: +(\d+) bytes", text)][-40:]
    kept = [int(k) * 1024 for k in re.findall(r"DefNew: \d+K\(\d+K\)->(\d+)K", text)][-40:]
    out[path] = {"first_time_bytes": statistics.median(first), "survivor_space_bytes": statistics.median(kept)}
print(json.dumps(out, indent=1))
