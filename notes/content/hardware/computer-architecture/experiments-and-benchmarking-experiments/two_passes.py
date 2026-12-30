"""Medians of the two recorded passes of the MLP benchmark, configuration by
configuration, from their raw rows.

    python3 two_passes.py > two_passes.json
"""
import json, re
from pathlib import Path
from statistics import median

HERE = Path(__file__).resolve().parent
RAW = HERE.parents[2] / "systems/performance/microbenchmarks"


def medians(name):
    samples, pages = {}, None
    for line in (RAW / name).read_text().splitlines():
        if line.startswith("process="):
            pages = line.split("pages=")[1]
        elif re.fullmatch(r"\d+,\d+,\d+,[\d.]+", line):
            _, chains, _, ns = line.split(",")
            samples.setdefault((pages, int(chains)), []).append(float(ns))
    return {k: (median(v), len(v)) for k, v in samples.items()}


first = medians("mlp_bench-results-pass1.txt")
second = medians("mlp_bench-results.txt")
rows = [
    {"pages": p, "chains": c, "first": round(first[p, c][0], 4), "second": round(second[p, c][0], 4)}
    for p, c in sorted(first)
]
print(json.dumps({"samples": [first["2m", 1][1], second["2m", 1][1]], "rows": rows}))
