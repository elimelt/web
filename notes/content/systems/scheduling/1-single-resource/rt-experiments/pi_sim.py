"""Independent simulator for the pi-protocols figure: fixed-priority
preemptive scheduling in unit slots with mutexes A and B under no protocol,
priority inheritance (PIP) and the priority ceiling protocol (PCP). Written
from the rules stated in the figure's model.ts header, without its code.
Prints random task sets and their schedules as JSON for the figure's tests.

usage: python3 pi_sim.py > pi_fixture.json   (under a second)
"""
import json, random

def locks_of(cell):
    return [l for l in "AB" if l in cell]

def simulate(tasks, proto, horizon):
    n = len(tasks)
    ceil = {l: min([i for i, t in enumerate(tasks) if any(l in c for c in t["cells"])], default=None) for l in "AB"}
    jobs = []        # dicts: task, n, release, deadline, finish
    pending = [[] for _ in range(n)]   # per task: list of [job index, position, held set]
    owner = {"A": None, "B": None}     # job index
    slots = []
    for t in range(horizon):
        for i, task in enumerate(tasks):
            if t >= task["offset"] and (t - task["offset"]) % task["period"] == 0:
                jobs.append({"task": i, "n": (t - task["offset"]) // task["period"], "release": t, "deadline": t + task["period"], "finish": None})
                pending[i].append([len(jobs) - 1, 0, set()])
        heads = {i: pending[i][0] for i in range(n) if pending[i]}
        waits_on = {}  # task -> task it is blocked by
        def prio(i):
            if proto == "none":
                return i
            # inherit from every task whose chain of waits ends at i
            best = i
            for b in waits_on:
                x, guard = b, 0
                while x in waits_on and guard < 10:
                    x = waits_on[x]
                    guard += 1
                    if x == i:
                        best = min(best, b)
                        break
            return best
        attempted = set()
        run = None
        while True:
            options = [i for i in heads if i not in attempted]
            if not options:
                break
            i = min(options, key=lambda k: (prio(k), k))
            attempted.add(i)
            job, pos, held = heads[i]
            granted = True
            for l in locks_of(tasks[i]["cells"][pos]):
                if l in held:
                    continue
                own = owner[l]
                own_task = jobs[own]["task"] if own is not None else None
                if own is not None and own != job:
                    waits_on[i] = own_task
                    granted = False
                    break
                if proto == "pcp":
                    others = [(ceil[m], jobs[owner[m]]["task"]) for m in "AB" if owner[m] is not None and owner[m] != job]
                    if others:
                        c, who = min(others)
                        if not prio(i) < c:
                            waits_on[i] = who
                            granted = False
                            break
                held.add(l)
                owner[l] = job
            if granted:
                run = i
                break
        blocked = [i in waits_on for i in range(n)]
        if run is None:
            slots.append({"task": -1, "held": "", "blocked": blocked})
            if heads:
                return {"slots": slots, "jobs": jobs, "deadlock": t}
            continue
        job, pos, held = heads[run]
        slots.append({"task": run, "held": "".join(sorted(held)), "blocked": blocked})
        pos += 1
        cells = tasks[run]["cells"]
        nxt = set(locks_of(cells[pos])) if pos < len(cells) else set()
        for l in list(held):
            if l not in nxt:
                held.discard(l)
                owner[l] = None
        if pos == len(cells):
            jobs[job]["finish"] = t + 1
            pending[run].pop(0)
        else:
            heads[run][1] = pos
    return {"slots": slots, "jobs": jobs, "deadlock": None}

def random_set(rng):
    tasks = []
    for i in range(3):
        c = rng.randint(1, 6)
        cells = [""] * c
        for l in "AB":
            if rng.random() < 0.6:
                a = rng.randrange(c)
                b = rng.randint(a + 1, c)
                for k in range(a, b):
                    cells[k] = "".join(sorted(set(cells[k]) | {l}))
        period = rng.choice([6, 8, 10, 12, 15, 20])
        tasks.append({"name": f"t{i}", "offset": rng.randrange(0, 6), "period": max(period, c + 1), "cells": cells})
    return tasks

def main():
    rng = random.Random(2026)
    out = []
    for _ in range(200):
        tasks = random_set(rng)
        runs = {}
        for p in ("none", "pip", "pcp"):
            r = simulate(tasks, p, 30)
            # compact: one token per slot, task digit (or -) and the locks held
            runs[p] = {
                "slots": " ".join(("-" if s["task"] < 0 else str(s["task"])) + s["held"] for s in r["slots"]),
                "blocked": " ".join("".join("1" if b else "0" for b in s["blocked"]) for s in r["slots"]),
                "finish": [[j["task"], j["release"], j["finish"]] for j in r["jobs"]],
                "deadlock": r["deadlock"],
            }
        out.append({"tasks": [[t["offset"], t["period"], t["cells"]] for t in tasks], "horizon": 30, "runs": runs})
    print(json.dumps(out, separators=(",", ":")))

if __name__ == "__main__":
    main()
