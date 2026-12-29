"""Data of the two-rulers figure, from stream.u16.gz.  python3 rulers.py > data.json

Sixty marks over the sorted values, spaced evenly by position (each the middle
of an equal share of the values) and by value (each the middle of a stretch
gamma times as high as the one below). Everything is counted in values, so
q = 99500 is p99.5 of the 100,000. The figure's tests build the same marks
again in TypeScript. With --cost it instead prints the fewest marks between
the median and p99.5 that get every answer there within 1% of the value.
"""
import gzip
import json
import math
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
raw = gzip.open(os.path.join(HERE, "stream.u16.gz")).read()
s = np.sort(np.frombuffer(raw, "<u2")).astype(int)
n, low, high, M = len(s), int(s[0]), int(s[-1]), 60


def span(v):
    """How many values are below v, and how many at or below it."""
    return [int(np.searchsorted(s, v, "left")), int(np.searchsorted(s, v, "right"))]


def by_position(m):
    return [int(s[math.ceil((i + .5) / m * n) - 1]) for i in range(m)]


if "--cost" in sys.argv:
    q = np.arange(n // 2, math.ceil(.995 * n) + 1)
    for m in range(1000, 40001):
        marks = np.array(by_position(m))
        got = marks[np.ceil(q * m / n - 1e-9).astype(int) - 1]
        if np.abs(got / s[q - 1] - 1).max() <= .01:
            print("by position:", m, "of them", math.floor(m * .495), "in between")
            break
    print("by value:", math.ceil(math.log(s[q[-1] - 1] / s[q[0] - 1]) / math.log(1.01 / .99)))
    x = s[q[-1] - 1]
    print("requests within 1% of p99.5:", int(((s >= .99 * x) & (s <= 1.01 * x)).sum()))
    sys.exit()

growth = (high / low) ** (1 / M)
alpha = (growth - 1) / (growth + 1)
edges = [low * growth**i for i in range(M + 1)]
bars = []
for i in range(M):
    top = n if i == M - 1 else span(edges[i + 1])[1]
    bars.append(top - sum(bars))
values = [2 * low * growth**(i + 1) / (growth + 1) for i in range(M)]


def percentile(v):
    """The roundest percentile whose answer is v."""
    below, upto = span(v)
    for step in (1000, 500, 100, 50, 10, 5, 1):
        q = min(upto, n - 1) // step * step
        if q > below:
            return q
    return upto


# What the slider can ask: the value nearest to each of 601 places on the axis,
# and the percentiles people name.
distinct = np.unique(s)
places = low * (high / low) ** (np.arange(601) / 600)
asks = {int(distinct[np.abs(np.log(distinct / x)).argmin()]) for x in places}
asks |= {int(s[math.ceil(q * n - 1e-9) - 1]) for q in (.01, .05, .1, .25, .5, .75, .9, .95, .99, .995, .999)}
asks = [[v, percentile(v)] for v in sorted(asks)]
json.dump({"n": n, "low": low, "high": high, "alpha": round(alpha, 6), "bars": bars,
           "position": [[v, *span(v)] for v in by_position(M)],
           "value": [[round(v, 5), *span(v)] for v in values], "asks": asks},
          sys.stdout, separators=(",", ":"))
