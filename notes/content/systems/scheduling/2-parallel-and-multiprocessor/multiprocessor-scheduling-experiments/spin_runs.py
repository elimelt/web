"""The runs of two spinning programs, against running them in turn.

A run's time is that of the later program; in turn takes twice the median
time of one program alone with a sleeping barrier, as in summary.txt.

Run from this directory:  python3 -I spin_runs.py > spin_runs.json
"""
import json
from statistics import median

out = {}
for name in ("1ms", "10ms"):
    rows = [line.split() for line in open(f"raw/bsp-{name}.txt") if " wall=" in line]
    wall = lambda r: float(r[4].removeprefix("wall="))
    alone = median(wall(r) for r in rows if r[:2] == ["alone", "block"])
    runs = lambda how: [
        round(max(wall(r) for r in rows if r[:3] == [how, "spin", str(rep)]) / (2 * alone), 3)
        for rep in range(1, 6)
    ]
    out[name] = {"pinned": runs("pinned"), "free": runs("unpinned")}
print(json.dumps(out, indent=1))
