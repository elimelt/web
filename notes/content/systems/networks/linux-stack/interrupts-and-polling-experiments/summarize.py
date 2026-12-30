#!/usr/bin/env python3
"""Medians and ranges of the recorded runs, and the points the figure draws."""
import json, sys
from collections import defaultdict
from pathlib import Path
from statistics import median

HERE = Path(__file__).parent
rows = lambda name: [d for f in sorted((HERE / "data").glob(f"{name}*.jsonl")) for l in open(f) for d in [json.loads(l)]
    if d["asked"] == 1 or d["sent"] / d["secs"] > 0.97 * min(d["asked"], 1.9e6 if d["asked"] < 2e6 else 1.8e6)]
def group(items, *keys):
    g = defaultdict(list)
    for d in items: g[tuple(d[k] for k in keys)].append(d)
    return sorted(g.items())
def mid(f, ds):
    v = [f(d) for d in ds]
    return median(v), min(v), max(v)
show = lambda t: f"{t[0]:9.1f} ({t[1]:.1f} to {t[2]:.1f})"
polls = lambda d: d["ipi"] or d["polls"]
def cpu(d):
    """CPU time the clock loop lost, less holes of 40 us and more (other programs)."""
    return sum((int(k) + 0.5) * 100 * n for k, n in d["gap_hist"].items() if int(k) < 400) / d["spun_ns"]

points = {}
if rows("shared"): print("shared: thousand per second offered, received, interrupts; dropped at socket, at card; ksoftirqd % of CPU; median wait us")
for (how, asked), ds in group(rows("shared"), "how", "asked"):
    s = lambda k: mid(lambda d: d[k] / d["secs"] / 1e3, ds)
    print(f"{how:8} {asked/1e3:6.0f} | {show(s('sent'))} | {show(s('got'))} | {show(s('ipi'))} | {s('rcvbuf_drop')[0]:6.0f} {s('ring_drop')[0]:6.0f} | {mid(lambda d: d['ksoftirqd_ms'] / d['secs'] / 10, ds)[0]:4.0f} | {show(mid(lambda d: d['lat_p50'] / 1e3, ds))}")
    if asked <= 1e6 and how != "thread":
        points.setdefault({"kernel": "poll", "program": "ask"}[how], []).append([round(s("sent")[0] * 1e3, -2), round(s("got")[0] * 1e3, -2)])
print("\nprice: offered k/s; interrupts k/s; packets per interrupt; CPU %")
A, y = [], []
for (asked,), ds in group(rows("price"), "asked"):
    r = [mid(lambda d: d["sent"] / d["secs"] / 1e3, ds), mid(lambda d: polls(d) / d["secs"] / 1e3, ds), mid(lambda d: d["sent"] / max(polls(d), 1), ds), mid(lambda d: cpu(d) * 100, ds)]
    print(f"{asked/1e3:6.0f} | " + " | ".join(show(x) for x in r))
    for d in ds:
        A.append([1, polls(d) / d["spun_ns"], d["sent"] / d["spun_ns"]]); y.append(cpu(d))
try:
    import numpy as np
    c, *_ = np.linalg.lstsq(np.array(A), np.array(y), rcond=None)
    print(f"least squares: {c[1]:.0f} ns per interrupt, {c[2]:.0f} ns per packet, {c[0]*100:.1f}% always; largest miss {max(abs(np.array(A) @ c - y))*100:.1f} points")
    miss = np.array(A) @ np.array([0.018, 9500, 400]) - y
    print(f"with 9500 and 400 ns, as in the figure: median miss {np.median(abs(miss))*100:.1f} points, from {min(miss)*100:.1f} to {max(miss)*100:.1f}")
except ImportError: pass
if rows("defer"): print("\ndefer: timer us, offered k/s | polls k/s | packets per poll | CPU % | median wait us")
for (flush, asked), ds in group([d | {"flush": int(d["how"])} for d in rows("defer")], "flush", "asked"):
    r = [mid(lambda d: d["polls"] / d["secs"] / 1e3, ds), mid(lambda d: d["polled"] / max(d["polls"], 1), ds), mid(lambda d: cpu(d) * 100, ds), mid(lambda d: d["lat_p50"] / 1e3, ds)]
    print(f"{flush/1e3:5.0f} {asked/1e3:6.0f} | " + " | ".join(show(x) for x in r))
if rows("same"): print("\nsame: offered k/s | received k/s | CPU % idle | dropped at socket k/s, at card k/s")
for (how, asked), ds in group(rows("same"), "how", "asked"):
    s = lambda k: mid(lambda d: d[k] / d["secs"] / 1e3, ds)
    print(f"{how:8} {asked/1e3:6.0f} | {show(s('got'))} | {show(mid(lambda d: d['idle'] * 100, ds))} | {s('rcvbuf_drop')[0]:6.0f} {s('ring_drop')[0]:6.0f} | {len(ds)} runs")
if len(sys.argv) > 1: json.dump(points, open(sys.argv[1], "w"))
