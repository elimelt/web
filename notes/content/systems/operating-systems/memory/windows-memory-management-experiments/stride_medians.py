"""stride_medians.py: medians of the three runs in stride_times.txt.

Usage: python3 -I stride_medians.py stride_times.txt CURVE.json TIMES.json
CURVE.json: seconds at strides 2^0 to 2^26 over 1 GiB, 4 KiB and 2 MiB pages
TIMES.json: milliseconds at strides 700 to 777 over 64 MiB
Prints the other medians that the text uses, with the range of the runs.
"""
import json
import statistics
import sys

runs = {}
for line in open(sys.argv[1]):
    what, run, stride, seconds = line.replace(",", " ").split()
    runs.setdefault((what, int(stride)), []).append(float(seconds))
mid = {k: statistics.median(v) for k, v in runs.items()}

curve = {p: [round(mid[f"double-{p}", 2**e], 3) for e in range(27)] for p in ("4k", "2m")}
times = {p: [round(mid[f"blips-{p}", s] * 1000) for s in range(700, 778)] for p in ("4k", "2m")}
json.dump(curve, open(sys.argv[2], "w"))
json.dump(times, open(sys.argv[3], "w"))
for (what, stride), v in sorted(runs.items()):
    print(f"{what:10} {stride:9} median {statistics.median(v):7.3f}  {min(v):7.3f} to {max(v):7.3f}  n={len(v)}")
