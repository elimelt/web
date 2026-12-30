#!/usr/bin/env python3
"""summary.py DIR > results.json: the numbers on the page, from the logs of the lab guest in
DIR (cost74.txt, cost618.txt, hand74.txt, hand618.txt, names74-s*.txt, pair.txt)."""
import gzip, json, re, statistics, subprocess, sys
from pathlib import Path

here, logs = Path(__file__).parent, Path(sys.argv[1])
mean = lambda v: round(sum(v) / len(v), 1)
out = {"calls": {}, "handover": {}, "names": [], "names_arrays_not_emptied": None, "page": {}}
for v, name in (("74", "7.4"), ("618", "6.18")):
    text = gzip.open(here / f"calls-{v}.txt.gz", "rt").read()
    runs = {}
    for part in text.split("@@ ")[1:]:
        lines = part.split("\n")
        rows = [l.split() for l in lines if re.match("[afbg] ", l)]
        if not rows:
            p = [l.split() for l in lines if l.startswith("p ")]
            out["page"][name] = {"alloc_page": int(p[5][1]), "free_page": int(p[5][2])}
            continue
        # a call during which an interrupt came is left out of the costs
        cost = lambda k: [int(r[1]) for r in rows if r[0] == k and r[2] == "0"]
        last_f = [r for r in rows if r[0] == "f"][-1]
        top = max(int(r[4]) for r in rows if r[0] == "a")
        runs[lines[0]] = {"alloc_mean": mean(cost("a")), "alloc_median": statistics.median(cost("a")),
                          "free_mean": mean(cost("f")), "free_median": statistics.median(cost("f")),
                          "slabs_full": top, "slabs_after_all_frees": int(last_f[4])}
    out["calls"][name] = runs
    hand = {}
    for part in (logs / f"hand{v}.txt").read_text().split("@@ ")[1:]:
        r = [list(map(int, l.split()[1:])) for l in part.split("\n") if l.startswith("h ")]
        r = r[len(r) // 4 :]  # the first quarter fills the arrays
        hand[part.split("\n")[0]] = {"alloc_mean": round(sum(x[1] for x in r) / sum(x[2] for x in r), 1),
                                     "free_mean": round(sum(x[3] for x in r) / sum(x[4] for x in r), 1)}
    out["handover"][name] = hand
def pages(log):
    e = subprocess.run([sys.executable, str(here / "name_pages.py"), str(log)], capture_output=True, text=True).stderr
    return [[int(n) for n in re.findall(r"\d+", l)] for l in e.strip().split("\n")]  # step, pages, names, in arrays
for s in range(1, 6):
    p = pages(logs / f"names74-s{s}.txt")
    out["names"].append({"seed": s, "names": [p[0][2], p[-1][2]], "pages": [p[0][1], p[-1][1]]})
p = pages(logs / "names74-s5n.txt")
out["names_arrays_not_emptied"] = {"seed": 5, "names": [p[0][2], p[-1][2]], "pages": [p[0][1], p[-1][1]], "in_arrays": p[-1][3]}
out["pair_time_ns"] = [json.loads(l) for l in (logs / "pair.txt").read_text().split("\n") if l.startswith("{")]
print(json.dumps(out, indent=1))
