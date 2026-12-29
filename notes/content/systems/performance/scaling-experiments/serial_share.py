#!/usr/bin/env python3
"""The serial share of a program from two stopwatch readings, tried on the
kernel in scaling_bench.c, which is 5% serial by construction."""
import json
from pathlib import Path
from statistics import median


def serial_share(t1, tn, n):
    # Core-seconds beyond the work.
    idle = n * tn - t1
    # A serial second idles n - 1 cores.
    return idle / (n - 1) / t1


def speedup(share, n):
    return 1 / (share + (1 - share) / n)


def kernel_seconds(n):
    path = Path(__file__).with_name("raw.jsonl")
    runs = map(json.loads, path.open())
    return median(r["seconds"] for r in runs
                  if (r["workload"], r["n"]) == ("amdahl", n))


if __name__ == "__main__":
    for n in (2, 3, 4):
        s = serial_share(kernel_seconds(1), kernel_seconds(n), n)
        print(f"{n} threads: {s:.1%} serial, "
              f"{speedup(s, 64):.1f}x on 64")
