"""Reference for column-sort-runs.test.mjs, written independently of model.ts.

Generates lineitem with join-experiments/tpch_gen.py, sorts it with pandas for
several column orders, and counts each column's runs and its run-length and
bitmap sizes. Run: python3 column-sort-runs.gen.py > column-sort-runs.fixture.json
"""
import json, os, random, sys

import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "../../../../content/systems/databases/join-experiments"))
from tpch_gen import generate  # noqa: E402

COLS = ["l_orderkey", "l_shipdate", "l_quantity", "l_shipmode", "l_shipinstruct", "l_returnflag", "l_linestatus"]


def varint(n):
    size = 1
    while n >= 128:
        n >>= 7
        size += 1
    return size


def stats(df, order):
    s = df.sort_values(order, kind="stable").reset_index(drop=True)
    out = {}
    for c in order:
        col = s[c]
        distinct = col.nunique()
        width = 1 if distinct <= 256 else 2
        change = col.ne(col.shift())
        starts = list(change[change].index) + [len(col)]
        runs = [(starts[i], starts[i + 1] - starts[i], col[starts[i]]) for i in range(len(starts) - 1)]
        rle = sum(width + varint(n) for _, n, _ in runs)
        last = {}
        bitmap = 0
        for start, n, v in runs:
            bitmap += varint(start - last.get(v, 0)) + varint(n)
            last[v] = start + n
        out[c] = {"runs": len(runs), "rle": rle, "bitmap": bitmap, "raw": len(col) * width, "distinct": int(distinct)}
    return out


def main():
    li = generate()["lineitem"]
    df = pd.DataFrame({c: li[c] for c in COLS})
    rng = random.Random(7)
    orders = [COLS[:], COLS[::-1],
              ["l_returnflag", "l_linestatus", "l_shipinstruct", "l_shipmode", "l_quantity", "l_shipdate", "l_orderkey"]]
    for _ in range(5):
        o = COLS[:]
        rng.shuffle(o)
        orders.append(o)
    json.dump({"rows": len(df), "cases": [{"order": o, "stats": stats(df, o)} for o in orders]}, sys.stdout, indent=1)
    print()


if __name__ == "__main__":
    main()
