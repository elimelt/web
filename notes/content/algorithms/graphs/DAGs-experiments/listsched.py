"""Structure of a build DAG and list schedules of it on p workers.

    python3 -I listsched.py graph.json [--seeds 50] > summary.json

graph.json comes from dag.py. For each recorded -j1 build (one duration per
task per build) the script computes the total work W, the critical path L
(the largest sum of durations along a dependency chain), and the makespan of
a non-preemptive list schedule on p = 1..8 identical workers under four
priority rules for choosing among ready tasks:

  manifest    lowest statement number first (Ninja up to 1.11)
  edge-count  most commands on the longest chain to a target first, ties by
              statement number (Ninja 1.12 and later)
  duration    largest remaining critical path in measured time first
  random      a random fixed priority per task, over --seeds seeds

Phony statements take no time and no worker, as in Ninja.
"""

import argparse
import heapq
import json
import random
import statistics
import sys


def topo(n, succ, pred_count):
    indeg = list(pred_count)
    order, stack = [], [v for v in range(n) if indeg[v] == 0]
    while stack:
        v = stack.pop()
        order.append(v)
        for w in succ[v]:
            indeg[w] -= 1
            if indeg[w] == 0:
                stack.append(w)
    assert len(order) == n, "graph has a cycle"
    return order


def bottom_level(order, succ, weight):
    """Largest sum of weights on a path from v to a sink, v included."""
    bl = [0] * len(order)
    for v in reversed(order):
        bl[v] = weight[v] + max((bl[w] for w in succ[v]), default=0)
    return bl


def list_schedule(n, succ, npred, dur, p, key):
    """Makespan, start times and worker of a list schedule; smaller key runs first."""
    indeg = list(npred)
    ready = [(key[v], v) for v in range(n) if indeg[v] == 0]
    heapq.heapify(ready)
    running = []  # (finish, seq, v)
    start = [None] * n
    worker = [None] * n
    free = list(range(p))
    t, seq, done = 0, 0, 0

    def release(v):
        nonlocal done
        done += 1
        for w in succ[v]:
            indeg[w] -= 1
            if indeg[w] == 0:
                heapq.heappush(ready, (key[w], w))

    while done < n:
        while ready and free:
            # as in Ninja, a task is taken only when a worker is free, and a
            # zero-duration (phony) task finishes at once without holding it
            _, v = heapq.heappop(ready)
            start[v] = t
            if dur[v] == 0:
                release(v)
                continue
            worker[v] = free.pop(0)
            heapq.heappush(running, (t + dur[v], seq, v))
            seq += 1
        if done == n:
            break
        f, _, v = heapq.heappop(running)
        t = f
        free.append(worker[v])
        free.sort()
        release(v)
    return t, start, worker


def max_antichain(n, succ, order, real):
    """Width of the DAG restricted to `real` vertices (Dilworth: |V| - maximum matching in the comparability graph)."""
    reach = [0] * n  # bitsets of real vertices reachable by a nonempty path
    for v in reversed(order):
        r = 0
        for w in succ[v]:
            r |= reach[w] | ((1 << w) if real[w] else 0)
        reach[v] = r
    vs = [v for v in range(n) if real[v]]
    adj = {v: [w for w in vs if reach[v] >> w & 1] for v in vs}
    match = {}

    def augment(v, seen):
        for w in adj[v]:
            if w in seen:
                continue
            seen.add(w)
            if w not in match or augment(match[w], seen):
                match[w] = v
                return True
        return False

    sys.setrecursionlimit(10000)
    m = sum(1 for v in vs if augment(v, set()))
    return len(vs) - m


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("graph")
    ap.add_argument("--seeds", type=int, default=50)
    ap.add_argument("--pmax", type=int, default=8)
    args = ap.parse_args()
    g = json.load(open(args.graph))
    tasks = g["tasks"]
    n = len(tasks)
    succ = [[] for _ in range(n)]
    npred = [0] * n
    for a, b in g["deps"]:
        succ[a].append(b)
        npred[b] += 1
    order = topo(n, succ, npred)
    phony = [t["rule"] == "phony" for t in tasks]
    real = [not x for x in phony]
    runs = len(tasks[0]["ms"])

    # structure (independent of durations)
    ninja_w = bottom_level(order, succ, [0 if x else 1 for x in phony])
    depth_cmds = max(ninja_w)  # commands on the longest chain
    width = max_antichain(n, succ, order, real)
    # commands per level, level = commands on the longest chain ending at v
    level = [0] * n
    for v in order:
        for w in succ[v]:
            level[w] = max(level[w], level[v] + (0 if phony[v] else 1))
    per_level = {}
    for v in range(n):
        if real[v]:
            per_level[level[v]] = per_level.get(level[v], 0) + 1
    # dependency pairs between commands, through phony statements
    cmd_pairs = set()
    for v in range(n):
        if not real[v]:
            continue
        stack, seen = list(succ[v]), set()
        while stack:
            w = stack.pop()
            if w in seen:
                continue
            seen.add(w)
            if real[w]:
                cmd_pairs.add((v, w))
            else:
                stack += succ[w]

    by_rule = {}
    out = {"build": g["build_dir"], "statements": n, "commands": sum(real), "command_dependencies": len(cmd_pairs),
           "depth_commands": depth_cmds, "width_antichain": width,
           "commands_per_level": [per_level[k] for k in sorted(per_level)], "runs": []}
    for r in range(runs):
        dur = [t["ms"][r] for t in tasks]
        W = sum(dur)
        bl = bottom_level(order, succ, dur)
        L = max(bl)
        # one critical path
        v = max(range(n), key=lambda x: (bl[x], -x))
        path = []
        cur = [x for x in range(n) if npred[x] == 0]
        v = max(cur, key=lambda x: bl[x])
        while True:
            if real[v]:
                path.append(tasks[v]["output"])
            nxt = [w for w in succ[v] if bl[w] == bl[v] - dur[v]]
            if not nxt:
                break
            v = nxt[0]
        keys = {
            "manifest": [t["id"] for t in tasks],
            "edge-count": [(-ninja_w[v], tasks[v]["id"]) for v in range(n)],
            "duration": [(-bl[v], tasks[v]["id"]) for v in range(n)],
        }
        res = {"W_ms": W, "L_ms": L, "critical_path": path, "makespan": {}}
        for name, key in keys.items():
            res["makespan"][name] = [list_schedule(n, succ, npred, dur, p, key)[0] for p in range(1, args.pmax + 1)]
        rnd = []
        for s in range(args.seeds):
            rng = random.Random(s)
            key = [rng.random() for _ in range(n)]
            rnd.append([list_schedule(n, succ, npred, dur, p, key)[0] for p in range(1, args.pmax + 1)])
        res["makespan"]["random_min"] = [min(x[i] for x in rnd) for i in range(args.pmax)]
        res["makespan"]["random_median"] = [statistics.median(x[i] for x in rnd) for i in range(args.pmax)]
        res["makespan"]["random_max"] = [max(x[i] for x in rnd) for i in range(args.pmax)]
        res["lower_bound"] = [max(W / p, L) for p in range(1, args.pmax + 1)]
        res["graham_bound"] = [W / p + (1 - 1 / p) * L for p in range(1, args.pmax + 1)]
        for t in tasks:
            if t["rule"] != "phony":
                k = t["rule"].split("__")[0]
                by_rule.setdefault(k, [0, 0])
        out["runs"].append(res)
    for t in tasks:
        if t["rule"] != "phony":
            k = t["rule"].split("__")[0]
            by_rule[k][0] += 1
            by_rule[k][1] += statistics.median(t["ms"])
    out["by_rule"] = by_rule
    json.dump(out, sys.stdout, indent=1)


if __name__ == "__main__":
    main()
