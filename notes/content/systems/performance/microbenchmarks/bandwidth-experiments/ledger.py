"""Counts the DRAM runs of bandwidth_bench.c in three ways: what the code asks
for (STREAM's count), every line on the bus, and reads alone.

python3 ledger.py                 prints GB/s, all threads together
python3 ledger.py ledger.json     also writes what the note's figures draw

A sample is one timing. Each process gives the median of its 7 samples, each
array size the median of its 5 processes, and each number printed here the
median of the five sizes from 1 to 4 GiB. Standard library only.
"""
import json
import statistics as st
import sys
from collections import defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
LATENCY = 163.2  # ns, bandwidth_bench-latency.txt

# Cache lines per eight elements: read by the loop, fetched only because the
# loop is about to write them, written.
LINES = {
    "read": (1, 0, 0),
    "copy": (1, 1, 1),
    "triad": (2, 1, 1),
    "copy-nt": (1, 0, 1),
    "triad-nt": (2, 0, 1),
}


def nominal(ws):
    """The sweep's size, a power of two or 1.5 times one. A run rounds it down
    to whole lines per thread."""
    sizes = [(1 << p) * m // 2 for p in range(14, 33) for m in (2, 3)]
    return min(sizes, key=lambda s: abs(s - ws))


def load():
    runs = defaultdict(list)
    with open(HERE.parent / "bandwidth_bench-results.jsonl") as f:
        for r in map(json.loads, f):
            at = r["kernel"], r["threads"], nominal(r["ws_bytes"])
            runs[at].append(st.median(r["samples_gbs"]))
    return runs


def main():
    runs = load()
    by_size = {at: st.median(v) for at, v in runs.items()}
    out = {"dram": {}, "streaming": {}}
    print("threads kernel     asked  every  reads   lines being read per core")
    for t in range(1, 5):
        for k, (loads, fetches, writes) in LINES.items():
            dram = [s for (kk, tt, s) in by_size if (kk, tt) == (k, t) and s >= 1 << 30]
            asked = st.median(by_size[k, t, s] for s in dram)
            spread = [v for s in dram for v in runs[k, t, s]]
            line = asked / (loads + writes)
            reads = line * (loads + fetches)
            print(f"{t:7} {k:9} {asked:6.1f} {reads + line * writes:6.1f} {reads:6.1f}"
                  f" {reads / t * LATENCY / 64:6.1f}")
            out["dram"][f"{k}/{t}"] = [round(x, 2) for x in (asked, min(spread), max(spread))]
    sizes = sorted({s for (_, _, s) in by_size})
    out["streaming"]["kib"] = [s >> 10 for s in sizes]
    for t in (1, 4):
        ratio = [by_size["copy-nt", t, s] / by_size["copy", t, s] for s in sizes]
        out["streaming"][str(t)] = [round(r, 3) for r in ratio]
    if len(sys.argv) > 1:
        Path(sys.argv[1]).write_text(json.dumps(out) + "\n")


if __name__ == "__main__":
    main()
