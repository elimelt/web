"""Shares of slow pages in the recorded histograms (../tail-latency-fanout).

python3 slow_pages.py -> for each fan-out k, one server's p99 and the share of
root requests slower than (a) the p99 of a server asked alone and (b) the p99
of the servers at that same fan-out, beside 1 - 0.99^k. Three runs pooled.
"""
import json
from bisect import bisect_right
from itertools import accumulate
from pathlib import Path

DATA = Path(__file__).parent / "../tail-latency-fanout/fanout-figure.json"
fig = json.loads(DATA.read_text())
edges = [fig["lo"] * 10 ** (i / fig["perDecade"]) for i in range(fig["bins"] + 1)]


def cdf(hist):
    total = sum(hist)
    return [0, *(c / total for c in accumulate(hist))]


def quantile(hist, q):
    c = cdf(hist)
    i = bisect_right(c, q)
    return edges[i - 1] + (q - c[i - 1]) / (c[i] - c[i - 1]) * (edges[i] - edges[i - 1])


def share_over(hist, t):
    c = cdf(hist)
    i = bisect_right(edges, t)
    return 1 - (c[i - 1] + (t - edges[i - 1]) / (edges[i] - edges[i - 1]) * (c[i] - c[i - 1]))


if __name__ == "__main__":
    alone = quantile(fig["fanouts"]["1"]["leaf"], 0.99)
    print(f"{'k':>3} {'own p99':>8} {'over ' + format(alone, '.0f'):>9} {'over own':>9} {'formula':>8} {'slow calls per slow page':>25}")
    for k in (1, 4, 16, 64):
        f = fig["fanouts"][str(k)]
        own = quantile(f["leaf"], 0.99)
        over = share_over(f["root"], own)
        # A page can be over the line without a slow call (the client adds
        # about 10 us), so this is the least the average can be.
        print(f"{k:3} {own:8.0f} {share_over(f['root'], alone):9.2%} {over:9.2%} {1 - 0.99 ** k:8.1%} {'at least %.1f' % (k * 0.01 / over):>25}")
