"""Reference outputs for the topo-order figure's tests.

    python3 -I figure_reference.py zstd-graph.json httpx-deps.json > figure_fixtures.json

Recomputes, independently of the figure's TypeScript, what the figure shows:
the order Kahn's algorithm outputs on the httpx dependency DAG with a queue,
a stack and a smallest-name-first ready set, and, for the zstd build with
median durations, W, L and the list-schedule makespans of the three priority
rules on p = 1..8 workers (with listsched.py's simulator).
"""

import heapq
import json
import os
import statistics
import sys
from collections import deque

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # listsched.py, also under python3 -I
from listsched import bottom_level, list_schedule, topo


def kahn(names, edges, discipline):
    n = len(names)
    succ = [[] for _ in range(n)]
    indeg = [0] * n
    for a, b in edges:
        succ[a].append(b)
        indeg[b] += 1
    src = [v for v in range(n) if indeg[v] == 0]
    if discipline == "fifo":
        q = deque(src)
        take, put = q.popleft, q.append
    elif discipline == "lifo":
        q = list(src)
        take, put = q.pop, q.append
    else:
        q = [(names[v], v) for v in src]
        heapq.heapify(q)
        take = lambda: heapq.heappop(q)[1]
        put = lambda v: heapq.heappush(q, (names[v], v))
    order = []
    while q:
        v = take()
        order.append(v)
        for w in succ[v]:
            indeg[w] -= 1
            if indeg[w] == 0:
                put(w)
    return order


def main():
    g = json.load(open(sys.argv[1]))
    pk = json.load(open(sys.argv[2]))
    tasks = g["tasks"]
    n = len(tasks)
    succ = [[] for _ in range(n)]
    npred = [0] * n
    for a, b in g["deps"]:
        succ[a].append(b)
        npred[b] += 1
    order = topo(n, succ, npred)
    dur = [int(statistics.median(t["ms"])) for t in tasks]
    phony = [t["rule"] == "phony" for t in tasks]
    bl_ms = bottom_level(order, succ, dur)
    bl_cmd = bottom_level(order, succ, [0 if x else 1 for x in phony])
    keys = {"manifest": list(range(n)), "chain": [(-bl_cmd[v], v) for v in range(n)], "critical": [(-bl_ms[v], v) for v in range(n)]}
    out = {
        "kahn": {d: kahn(pk["names"], pk["edges"], d) for d in ("fifo", "lifo", "name")},
        "W": sum(dur),
        "L": max(bl_ms),
        "makespan": {k: [list_schedule(n, succ, npred, dur, p, key)[0] for p in range(1, 9)] for k, key in keys.items()},
    }
    json.dump(out, sys.stdout, indent=1)
    print()


if __name__ == "__main__":
    main()
