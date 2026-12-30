"""Turns raw/ into results.json: medians and spreads, nothing left out."""
import json, os
from collections import defaultdict
from statistics import median

here = os.path.dirname(os.path.abspath(__file__))
raw = lambda name: open(os.path.join(here, "raw", name)).read().split("\n")[:-1]
at = lambda xs, q: sorted(xs)[int(q * (len(xs) - 1))]

times = defaultdict(lambda: defaultdict(list))
for line in raw("wake.txt"):
    mode, r, ns = line.split()
    times[mode][r].append(int(ns) / 1000)
wake = {}
for mode, rounds in times.items():
    every = [t for ts in rounds.values() for t in ts]
    wake[mode] = {
        "median_us": round(median(every), 1),
        "p10_us": round(at(every, 0.1), 1),
        "p90_us": round(at(every, 0.9), 1),
        "medians_by_round_us": [round(median(ts), 1) for ts in rounds.values()],
        "messages": len(every),
    }

rows = [json.loads(line) for line in raw("herd.jsonl")]
herd = {r["setup"]: {k: r[k] for k in ("connections", "cpu_us", "woke", "returned", "got")} for r in rows if r.get("connections") == 1000}
scale = defaultdict(dict)
for r in rows:
    if r.get("connections") != 200:
        continue
    cell = scale[r["setup"]].setdefault(str(r["workers"]), {"cpu_us": [], "woke": []})
    cell["cpu_us"].append(r["cpu_us"])
    cell["woke"].append(sum(r["woke"]) / 200)
for cells in scale.values():
    for c in cells.values():
        c["median_cpu_us"], c["median_woke"] = round(median(c["cpu_us"]), 1), round(median(c["woke"]), 2)

pieces = defaultdict(list)
for line in raw("lowat.jsonl"):
    r = json.loads(line)
    pieces[r["lowat"]].append(r)
lowat = {str(k): {f: [round(x, 1) for x in (median(r[f] for r in rs), min(r[f] for r in rs), max(r[f] for r in rs))] for f in ("returns", "cpu_us", "after_last_us", "last_read_us")} for k, rs in pieces.items()}

link = defaultdict(lambda: {"requests": 0, "hung": 0, "hung_by_round": []})
for line in raw("link.jsonl"):
    r = json.loads(line)
    link[r["link"]]["requests"] += r["requests"]
    link[r["link"]]["hung"] += r["hung"]
    link[r["link"]]["hung_by_round"].append(r["hung"])

out = {
    "link": link,
    "wake": wake,
    "herd": herd,
    "herd_by_workers": scale,
    "bursts": [r for r in rows if r.get("burst") == 3],
    "bursts_one_accept_an_event": [json.loads(line) for line in raw("bursts.jsonl")],
    "lowat_median_min_max": lowat,
}
json.dump(out, open(os.path.join(here, "results.json"), "w"), indent=1)
