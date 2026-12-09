"""Summarizes the raw results into summary.txt: median, minimum and maximum
of the timed runs for every configuration.

  python3 summarize.py > summary.txt
"""
import json
import os
from collections import defaultdict


def stats(ts):
    ts = sorted(ts)
    return ts[len(ts) // 2], ts[0], ts[-1]


def jsonl(name):
    path = f"results-{name}.jsonl"
    if not os.path.exists(path):
        return []
    return [json.loads(line) for line in open(path)]


print("== Window maximum in C (gcc 13.3 -O2), n = 1,048,576 bytes of the code corpus, 5 runs; ns per element")
c = defaultdict(list)
for line in open("results-winmax-c.txt"):
    k, meth, t, _ = line.split()
    c[(int(k), meth)].append(float(t))
n = 1 << 20
print("%6s %26s %26s %26s" % ("k", "naive med [min, max]", "deque med [min, max]", "vhgw med [min, max]"))
for k in sorted({k for k, _ in c}):
    row = []
    for meth in ("naive", "deque", "vhgw"):
        md, lo, hi = stats(c[(k, meth)])
        row.append("%8.2f [%7.2f, %7.2f]" % (md / n * 1e9, lo / n * 1e9, hi / n * 1e9))
    print("%6d %s" % (k, " ".join(row)))

recs = jsonl("winmax")
if recs:
    n = recs[0]["config"]["n"]
    print("\n== Window maximum in CPython 3.13, n = %d bytes of the code corpus, 5 runs; ns per element" % n)
    print("%6s %26s %26s" % ("k", "naive (slice+max)", "deque"))
    by = {(r["config"]["k"], r["config"]["impl"]): r["times"] for r in recs}
    for k in sorted({k for k, _ in by}):
        row = []
        for impl in ("naive", "deque"):
            if (k, impl) in by:
                md, lo, hi = stats(by[(k, impl)])
                row.append("%8.1f [%7.1f, %7.1f]" % (md / n * 1e9, lo / n * 1e9, hi / n * 1e9))
            else:
                row.append("%26s" % "-")
        print("%6d %s" % (k, " ".join(row)))

recs = jsonl("cover")
if recs:
    print("\n== Minimum window containing t, code corpus prefix of n chars, CPython 3.13, 5 runs; seconds")
    print("%10s %7s %8s %30s %30s" % ("t", "n", "answer", "sliding med [min, max]", "brute med [min, max]"))
    by = defaultdict(dict)
    for r in recs:
        by[(r["config"]["t"], r["config"]["n"])][r["config"]["impl"]] = r
    for (t, n), d in by.items():
        cells = []
        for impl in ("sliding", "brute"):
            if impl in d:
                md, lo, hi = stats(d[impl]["times"])
                cells.append("%10.5f [%8.5f, %8.5f]" % (md, lo, hi))
            else:
                cells.append("%30s" % "-")
        print("%10s %7d %8s %s %s" % (t, n, d["sliding"]["answer"][0], cells[0], cells[1]))

recs = jsonl("unique")
if recs:
    print("\n== Longest substring without a repeated character, CPython 3.13, 5 runs; seconds")
    print("%6s %7s %6s %30s %30s %6s" % ("corpus", "n", "answer", "sliding med [min, max]", "brute med [min, max]", "ratio"))
    by = defaultdict(dict)
    for r in recs:
        by[(r["config"]["corpus"], r["config"]["n"])][r["config"]["impl"]] = r
    for (cp, n), d in by.items():
        ms, ls, hs = stats(d["sliding"]["times"])
        if "brute" in d:
            mb, lb, hb = stats(d["brute"]["times"])
            print("%6s %7d %6s %10.5f [%8.5f, %8.5f] %10.5f [%8.5f, %8.5f] %6.2f" % (cp, n, d["sliding"]["answer"], ms, ls, hs, mb, lb, hb, mb / ms))

chk = json.load(open("results-check.json"))
print("\n== Element touches at n = 65,536 (machine independent)")
for r in chk["touches"]:
    print(r["problem"], r["corpus"], r.get("t", ""), "answer", r["answer"], "brute", r["brute_touches"],
          "sliding", r["sliding_touches"], "brute/n = %.2f" % (r["brute_touches"] / r["n"]))
print("\nCorpora:", chk["corpora"])
