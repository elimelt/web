"""Efficiency against window size for the figure, from the slot model.

One-way delay 4 slots (round trip 9), timer 12 slots after a frame starts, 50,000 slots,
mean of seeds 1 to 3. Writes window_curves.json.
"""

import json
import os
from multiprocessing import Pool

from arq_model import efficiency

A, TIMEOUT, HORIZON, SEEDS = 4, 11, 50_000, (1, 2, 3)
LOSSES = (0.0, 0.02, 0.05, 0.1, 0.2)
WINDOWS = range(1, 33)


def cell(job):
    proto, p, w = job
    return round(sum(efficiency(proto, w, A, p, s, HORIZON, TIMEOUT) for s in SEEDS) / len(SEEDS), 4)


if __name__ == "__main__":
    jobs = [(proto, p, w) for proto in ("gbn", "sr") for p in LOSSES for w in WINDOWS]
    with Pool(2) as pool:
        got = dict(zip(jobs, pool.map(cell, jobs, chunksize=4)))
    out = {proto: {str(p): [got[proto, p, w] for w in WINDOWS] for p in LOSSES} for proto in ("gbn", "sr")}
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "window_curves.json"), "w") as f:
        f.write(json.dumps(out).replace("], ", "],\n ") + "\n")
