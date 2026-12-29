"""The four numbers and the late compile in the note's section on Ninja.

    python3 -I ninja_rules.py

List schedules of zstd's 124 build commands on 8 workers, from the command
times recorded in raw/zstd-graph.json (three builds, December 2026). It is a
simulation: no build ran with 8 workers.
"""

import json
import os
import statistics
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from listsched import bottom_level, list_schedule, topo

graph = json.load(open(os.path.join(HERE, "raw", "zstd-graph.json")))
tasks = graph["tasks"]
n = len(tasks)
succ, npred = [[] for _ in tasks], [0] * n
for a, b in graph["deps"]:
    succ[a].append(b)
    npred[b] += 1
seq = topo(n, succ, npred)
real = [t["rule"] != "phony" for t in tasks]
commands = bottom_level(seq, succ, [int(r) for r in real])
fuzzer = next(i for i, t in enumerate(tasks) if t["output"].endswith("tests/fuzzer.c.o"))

rows = []
for run in range(3):
    ms = [t["ms"][run] for t in tasks]
    chain = bottom_level(seq, succ, ms)
    keys = {
        "file order": list(range(n)),
        "most commands to come": [(-commands[v], v) for v in range(n)],
        "most seconds to come": [(-chain[v], v) for v in range(n)],
    }
    row = {"no order is faster": max(sum(ms) / 8, max(chain)) / 1000}
    for name, key in keys.items():
        end, start, _ = list_schedule(n, succ, npred, ms, 8, key)
        row[name] = end / 1000
        row[f"{name}, fuzzer.c starts"] = start[fuzzer] / 1000
        last = max(range(n), key=lambda v: start[v] + ms[v])
        print(run + 1, name, "ends with", tasks[last]["output"])
    row["fuzzer.c takes"] = ms[fuzzer] / 1000
    row["slower commands"] = sum(x > ms[fuzzer] for x in ms)
    row["seconds from the start of fuzzer.c to the end of its chain"] = chain[fuzzer] / 1000
    rows.append(row)
print(sum(real), "commands; chain from fuzzer.c:", commands[fuzzer], "commands")
for name in rows[0]:
    print(f"{statistics.median(r[name] for r in rows):8.2f}  {name}   {[round(r[name], 2) for r in rows]}")
