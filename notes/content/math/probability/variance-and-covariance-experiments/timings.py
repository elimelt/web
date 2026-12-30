"""Times two programs in pairs on a machine that is busy with other work.

The pairs share whatever the machine is doing at that moment, and that is what
is measured here. A hashes 1 MiB thirty times, B 2% fewer bytes, so the truth is
known. A fair coin decides which of the two goes first. Takes about a minute.

    python3 timings.py > timings.json
"""
import hashlib
import json
import os
import random
import time

PAIRS, REPEATS = 800, 30
whole = memoryview(os.urandom(1 << 20))
less = whole[: round(len(whole) * 0.98)]


def milliseconds(data):
    start = time.perf_counter_ns()
    for _ in range(REPEATS):
        hashlib.sha256(data).digest()
    return round((time.perf_counter_ns() - start) / 1e6, 3)


coin = random.Random(1)
load = [round(v, 2) for v in os.getloadavg()]
a, b = [], []
for _ in range(PAIRS):
    if coin.random() < 0.5:
        a.append(milliseconds(whole))
        b.append(milliseconds(less))
    else:
        b.append(milliseconds(less))
        a.append(milliseconds(whole))

print(json.dumps({
    "measured_utc": time.strftime("%Y-%m-%dT%H:%MZ", time.gmtime()),
    "cpus": os.cpu_count(),
    "load_before": load,
    "load_after": [round(v, 2) for v in os.getloadavg()],
    "unit": "ms",
    "a": a,
    "b": b,
}))
