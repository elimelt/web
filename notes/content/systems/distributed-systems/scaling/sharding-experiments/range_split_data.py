"""Writes range-split-data.json for the range sharding figure (RangeSplitLoad)
and the fixture its test checks against.

    sh fetch_trace.sh
    python3 range_split_data.py      # or TRACE=path/to/twitter_cluster52.csv

The trace's first 500,000 requests fix the key order and the places a split
can go; the last 500,000 requests are the load the ranges receive. Keys are
put in order two ways:

- "trace": the trace's own (anonymized) 64-bit key ids, compared as integers;
- "time": each key replaced by the index of its first request, as a key that
  begins with a creation timestamp would be, so every new key sorts last.

Each segment is [first-half keys, first-half requests, second-half requests
to those keys, new keys that fall in it, second-half requests to them, 1 if
it is a single hot key]; the tail is [new keys, their requests].

In each order the first-half keys are cut into segments: one segment for each
of the HOT keys with the most first-half requests, and bins of about BIN keys
in between. A split can fall only on a segment boundary. A segment covers the
key interval from its first key up to the next segment's first key, so a key
first seen in the second half falls into whichever segment its value lands
in; the first segment also takes everything below it, and in "time" order
every new key lands after the last segment, in the tail.

The fixture holds, for a few sets of split points, the per-range request and
key counts computed straight from the trace by comparing each key with the
split keys (bisect), without the segments. The figure's model gets the same
numbers by adding up segments.
"""

import bisect
import collections
import json
import os
import random

HERE = os.path.dirname(os.path.abspath(__file__))
TRACE = os.environ.get("TRACE") or os.path.join(HERE, "../../../../../work/notebook-data/sharding/twitter_cluster52.csv")
OUT = os.path.join(HERE, "range-split-data.json")
FIXTURE = os.path.join(HERE, "../../../../../quartz-site/plugins/mdx/test/range-split-load.fixture.json")
HALF = 500_000
HOT = 12
BINS = 96


def read(path):
    first = {}
    c1 = collections.Counter()
    c2 = collections.Counter()
    with open(path) as f:
        next(f)
        for i, line in enumerate(f):
            k = int(line.split(",", 2)[1])
            if k not in first:
                first[k] = i
            (c1 if i < HALF else c2)[k] += 1
    return first, c1, c2


def segments(order, c1, c2, hot, time_mode):
    """order maps key -> sort value. Returns the segments and each one's first sort value."""
    old = sorted(c1, key=lambda k: order[k])
    target = (len(old) - len(hot)) / BINS
    starts, is_hot = [], []
    run = 0  # keys in the open ordinary bin
    for i, k in enumerate(old):
        if k in hot:
            starts.append(i)
            is_hot.append(True)
            run = 0
            continue
        if run == 0 or run >= target:
            starts.append(i)
            is_hot.append(False)
            run = 0
        run += 1
    lows = [order[old[s]] for s in starts]
    segs = []
    for j, s in enumerate(starts):
        e = starts[j + 1] if j + 1 < len(starts) else len(old)
        keys = old[s:e]
        segs.append({
            "keys": len(keys),
            "req1": sum(c1[k] for k in keys),
            "req2": sum(c2[k] for k in keys),
            "newKeys": 0,
            "newReq": 0,
            "hot": is_hot[j],
        })
    tail = {"newKeys": 0, "newReq": 0}
    last = order[old[-1]]
    for k, n in c2.items():
        if k in c1:
            continue
        v = order[k]
        seg = tail if time_mode and v > last else segs[max(0, bisect.bisect_right(lows, v) - 1)]
        seg["newKeys"] += 1
        seg["newReq"] += n
    return segs, lows, tail


def direct(order, c1, c2, split_values):
    """Per-range counts from the raw keys, for splits given as sort values."""
    r = len(split_values) + 1
    out = {"req2": [0] * r, "keys1": [0] * r, "newKeys": [0] * r, "req1": [0] * r}
    for k, n in c1.items():
        out["keys1"][bisect.bisect_right(split_values, order[k])] += 1
        out["req1"][bisect.bisect_right(split_values, order[k])] += n
    for k, n in c2.items():
        j = bisect.bisect_right(split_values, order[k])
        out["req2"][j] += n
        if k not in c1:
            out["newKeys"][j] += 1
    return out


def main():
    first, c1, c2 = read(TRACE)
    hot = {k for k, _ in c1.most_common(HOT)}
    orders = {
        "trace": {k: k for k in first},
        "time": first,
    }
    data = {
        "source": "Twitter cache trace, cluster 52, first 1M requests (libCacheSim sample)",
        "half": HALF,
        "req2": sum(c2.values()),
        "keys1": len(c1),
        "newKeys": sum(1 for k in c2 if k not in c1),
        "hottest": c2[c1.most_common(1)[0][0]],
        "orders": {},
    }
    fixture = {"cases": []}
    rng = random.Random(52)
    for name, order in orders.items():
        segs, lows, tail = segments(order, c1, c2, hot, name == "time")
        data["orders"][name] = {
            "segments": [[g["keys"], g["req1"], g["req2"], g["newKeys"], g["newReq"], int(g["hot"])] for g in segs],
            "tail": [tail["newKeys"], tail["newReq"]],
        }
        n = len(segs)
        hot_idx = [i for i, s in enumerate(segs) if s["hot"]]
        cases = [[n // 4, n // 2, 3 * n // 4], [hot_idx[0], hot_idx[0] + 1], [1], [n - 1]]
        for _ in range(6):
            cases.append(sorted(rng.sample(range(1, n), rng.randint(1, 7))))
        for cut in cases:
            cut = sorted({c for c in cut if 1 <= c <= n - 1})
            split_values = [lows[i] for i in cut]
            d = direct(order, c1, c2, split_values)
            fixture["cases"].append({"order": name, "splits": cut, **d})
    with open(OUT, "w") as f:
        json.dump(data, f, separators=(",", ":"))
    with open(FIXTURE, "w") as f:
        json.dump(fixture, f, separators=(",", ":"))
    for name in orders:
        o = data["orders"][name]
        print(name, len(o["segments"]), "segments; tail (new keys, requests)", o["tail"])


if __name__ == "__main__":
    main()
