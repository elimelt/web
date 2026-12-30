"""Replays run 1 of the recorded heartbeats through accrual.py, compares its
timeouts with the independent reference.py, and writes accrual-check.json,
which the tests of the page's figures compare with their own model.
Usage: python3 test_accrual.py [TRACEDIR]"""
import gzip
import json
import os
import sys

import reference
from accrual import Accrual

here = os.path.dirname(os.path.abspath(__file__))
traces = sys.argv[1] if len(sys.argv) > 1 else os.path.join(here, "traces")
FULL = 1000  # judged once the window is full


def arrivals(run):
    with gzip.open(os.path.join(traces, f"run{run}.csv.gz"), "rt") as f:
        next(f)
        return [int(line.split(",")[2]) / 1e6 for line in f]


out = []
for run in (1, 2, 3):
    at = arrivals(run)
    gaps = [b - a for a, b in zip(at, at[1:])]
    for phi, floor in ((1, 0), (3, 0), (8, 0), (16, 0), (8, 50)):
        d = Accrual(phi, floor=floor)
        alarms, sample = 0, []
        for k, gap in enumerate(gaps):
            if k >= FULL:
                t = d.timeout()
                alarms += gap > t
                if (k - FULL) % 500 == 0:
                    sample.append(round(t, 4))
                    ref = reference.tau("phiNormal", phi, at, k, 1000, floor)
                    assert abs(t - ref) < 1e-5 * ref, (run, phi, k, t, ref)
            d.heartbeat(gap)
        out.append({"run": run, "phi": phi, "floor": floor, "judged": len(gaps) - FULL, "alarms": alarms, "timeouts": sample})
        print(run, phi, floor, alarms)
with open(os.path.join(here, "accrual-check.json"), "w") as f:
    json.dump(out, f)
    f.write("\n")
