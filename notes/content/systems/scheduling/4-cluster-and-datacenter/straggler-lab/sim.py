"""Tick-based simulator of one job under the policies in policy.py.

Time is in ticks; a normal worker does 20 work units per tick, so a nominal
task of 2000 units takes 100 ticks. A worker's speed per tick is an integer
(20 normal, 5 on a slow node, 4 during a contention episode, 1 for both), so
the simulation is exact and the page's TypeScript port can be checked against
it number for number. Progress is reported every tick.

    python3 sim.py fixture > ../../../../../quartz-site/plugins/mdx/test/straggler-timeline.fixture.json

writes the reference cases the figure's test replays; `python3 sim.py demo`
prints one case per scenario and policy.
"""

from __future__ import annotations

import json
import random
import sys
import os

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from policy import POLICIES, Attempt, Job, Speculator, Task  # noqa: E402

NORMAL = 20
TASK = 2000


def speed(w: int, t: int, slow: set[int], episodes: dict[int, list[tuple[int, int]]]) -> int:
    v = 5 if w in slow else NORMAL
    for a, b in episodes.get(w, []):
        if a <= t < b:
            return max(1, v // 5)
    return v


def simulate(policy: str, sizes: list[int], workers: int, slow: set[int],
             episodes: dict[int, list[tuple[int, int]]], min_age: int = 30):
    spec = Speculator(policy, workers, min_age=min_age)
    tasks = [Task(i, s) for i, s in enumerate(sizes)]
    job = Job(0, 0, tasks)
    busy: dict[int, Attempt | None] = {w: None for w in range(workers)}
    t = 0
    log = []
    while job.finished is None:
        # Free slots at the start of tick t, in worker order.
        for w in range(workers):
            if busy[w] is not None:
                continue
            if job.pending:
                task, is_spec = job.pending.pop(0), False
            else:
                task = spec.pick(job, w, t)
                is_spec = task is not None
            if task is None:
                continue
            a = Attempt(task, w, t, is_spec, report_t=t)
            if task.first_start is None:
                task.first_start = t
            task.attempts.append(a)
            spec.record(a)
            busy[w] = a
        # Run one tick.
        t += 1
        finished = []
        for w in range(workers):
            a = busy[w]
            if a is None:
                continue
            a.done = min(a.task.units, a.done + speed(w, t - 1, slow, episodes))
            a.report_t = t
            if a.done >= a.task.units:
                finished.append(a)
        for a in finished:
            if a.end is not None:
                continue  # its twin finished in the same tick, earlier worker
            a.end, a.won = t, True
            a.task.finished = t
            busy[a.worker] = None
            for o in a.task.alive():
                o.end = t
                busy[o.worker] = None
        if all(x.finished is not None for x in tasks):
            job.finished = t
    atts = [a for x in tasks for a in x.attempts]
    work = sum(a.done for a in atts)
    for a in atts:
        log.append([a.task.tid, a.worker, a.start, a.end, int(a.spec), int(a.won)])
    return {"makespan": job.finished, "work": work, "need": sum(sizes),
            "backups": sum(a.spec for a in atts), "won": sum(a.spec and a.won for a in atts),
            "attempts": log}


def scenario(name: str, seed: int, workers: int = 10, ntasks: int = 40):
    rng = random.Random(seed)
    sizes = [round(TASK * rng.uniform(0.9, 1.1)) for _ in range(ntasks)]
    slow: set[int] = set()
    eps: dict[int, list[tuple[int, int]]] = {}
    if name == "slow-node":
        slow = {rng.randrange(workers)}
    elif name == "skew":
        for i in rng.sample(range(ntasks), max(1, ntasks // 12)):
            sizes[i] *= 4
    elif name == "noisy":
        for w in range(workers):
            # Episodes last a nominal task on average; 8% of time is in one.
            t = rng.expovariate(0.08 / (100 * 0.92))
            while t < 2000:
                d = rng.expovariate(1 / 100)
                eps.setdefault(w, []).append((int(t), int(t + d) + 1))
                t += d + rng.expovariate(0.08 / (100 * 0.92))
    return sizes, slow, eps


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else "demo"
    if mode == "demo":
        for name in ("slow-node", "noisy", "skew"):
            for pol in POLICIES:
                ms, ex = [], []
                for seed in range(200):
                    s, sl, ep = scenario(name, seed)
                    r = simulate(pol, s, 10, sl, ep)
                    ms.append(r["makespan"])
                    ex.append(r["work"] / r["need"] - 1)
                ms.sort()
                print(f"{name:9s} {pol:6s} median makespan {ms[100]:4d}  mean {sum(ms)/len(ms):6.1f}  "
                      f"extra work {100*sum(ex)/len(ex):5.1f}%")
        return
    cases = []
    for name in ("slow-node", "noisy", "skew"):
        for seed in range(4):
            sizes, slow, eps = scenario(name, seed)
            for pol in POLICIES:
                r = simulate(pol, sizes, 10, slow, eps)
                cases.append({"scenario": name, "seed": seed, "policy": pol, "sizes": sizes,
                              "slow": sorted(slow), "episodes": {str(k): v for k, v in eps.items()},
                              "workers": 10, **r})
    json.dump(cases, sys.stdout, separators=(",", ":"))


if __name__ == "__main__":
    main()
