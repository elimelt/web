"""Summarize results/*.jsonl: mean and range over seeds for each configuration.

  python summarize.py > results/summary.txt
"""

import json
import os
from collections import defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))


def rows(name):
    path = os.path.join(HERE, "results", name)
    if not os.path.exists(path):
        return []
    return [json.loads(line) for line in open(path) if line.strip()]


def agg(values):
    return sum(values) / len(values), min(values), max(values)


def show(title, data, keys, metrics):
    print(f"== {title}")
    groups = defaultdict(list)
    for r in data:
        groups[tuple(r[k] for k in keys)].append(r)
    for g, rs in sorted(groups.items()):
        cells = []
        for m, fmt in metrics:
            mean, lo, hi = agg([r[m] for r in rs])
            cells.append(f"{m}={mean:{fmt}} [{lo:{fmt}}, {hi:{fmt}}]")
        print("  " + ", ".join(f"{k}={v}" for k, v in zip(keys, g)) + f" (n={len(rs)}): " + "; ".join(cells))
    print()


bloom = rows("bloom.jsonl")
for r in bloom:
    looked = r["filter_useful"] + r["filter_positive"]
    false_pos = r["filter_positive"] - r["filter_true_positive"]
    r["false_positive_rate"] = false_pos / max(1, looked - r["filter_true_positive"])
show("bloom: data blocks read per lookup", bloom, ["kind", "sstables", "bloom_bits"],
     [("data_blocks_per_get", ".3f"), ("false_positive_rate", ".4f")])
show("block: bytes read per 1000-byte lookup", rows("block.jsonl"), ["direct_io", "block_size"],
     [("sst_bytes_per_get", ".0f"), ("syscall_bytes_per_get", ".0f"), ("gets_per_sec", ".0f")])
show("recovery: open time", rows("recovery.jsonl"), ["minor_compaction_first", "data_mb"],
     [("log_mb", ".1f"), ("sst_mb", ".1f"), ("open_readonly_seconds", ".4f"), ("open_readwrite_seconds", ".4f")])
versions = {r["rocksdb"] for r in bloom + rows("block.jsonl") + rows("recovery.jsonl")}
print("rocksdb versions:", ", ".join(sorted(versions)))
