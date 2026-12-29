"""A stream of jobs on a simulated cluster whose machines have slow spells.

Same cluster, jobs and policies as cluster.py's stream mode (12 machines, jobs
of 24 tasks, Poisson arrivals, a job's copies ahead of later jobs' tasks), plus
the rule in copy_rule.py. One tick is a hundredth of a normal task. A machine
in a spell runs at a fifth of its speed. Spells take 8% of the time whatever
their mean length, so every setting loses the same capacity (6.4%).

    python3 spells.py replay          the nine recorded streams, simulated
    python3 spells.py sweep > spells.json     about 15 minutes on one core
"""

from __future__ import annotations

import json
import os
import random
import statistics as st
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from copy_rule import Running, minutes_left, should_copy  # noqa: E402
from policy import Attempt, Job, Speculator, Task  # noqa: E402

W, K, TICKS = 12, 24, 100  # machines, tasks a job, ticks in a normal task
SIZE, FULL, SLOW = 2000, 20, 4  # units in a task, units a tick
REPORT = 13  # ticks between progress reports (20 ms of 150 on the cluster)


def world(rng: random.Random, load: float, jobs: int, spell: float, stationary: bool = True):
    """Arrivals, sizes and spells, drawn in cluster.py's order."""
    t, js = 0.0, []
    for k in range(jobs):
        t += rng.expovariate(load * W / (K * TICKS))
        js.append(Job(k, t, [Task(i, round(1000 * rng.uniform(0.9, 1.1)) * 2) for i in range(K)]))
    rng.randrange(1)
    eps, horizon, ep = [], t * 3 + 200 * TICKS, spell * TICKS
    for _ in range(W):
        mine = []
        start = 0.0 if stationary and rng.random() < 0.08 else rng.expovariate(0.08 / (ep * 0.92))
        while start < horizon:
            d = rng.expovariate(1 / ep)
            mine.append((start, start + d))
            start += d + rng.expovariate(0.08 / (ep * 0.92))
        eps.append(mine)
    return js, eps


def by_rule(jobs, w, now, usual, waiting):
    """The running task that gains most from a copy on machine w, or None."""
    best, most = None, 0.0
    for j in jobs:
        for x in j.tasks:
            alive = x.alive() if x.finished is None else []
            if len(alive) != 1 or alive[0].worker == w or alive[0].report_t == alive[0].start:
                continue
            a = alive[0]
            r = Running(x.units, a.done_seen, a.report_t - a.start)
            if should_copy(r, usual, idle=not waiting):
                gain = minutes_left(r) - x.units / usual
                if gain > most:
                    best, most = x, gain
    return best


def run(policy: str, jobs: list[Job], eps) -> dict:
    spec = None if policy == "rule" else Speculator(policy, W, min_age=33)
    busy: list[Attempt | None] = [None] * W
    at = [0] * W
    active: list[Job] = []
    speeds: list[float] = []
    arrived = copies = won = units = t = 0
    left = sum(len(j.tasks) for j in jobs)
    while left:
        while arrived < len(jobs) and jobs[arrived].arrival <= t:
            active.append(jobs[arrived])
            arrived += 1
        for w in range(W):
            if busy[w] is not None or not active:
                continue
            task, is_copy = None, False
            if spec is None and len(speeds) >= 10:
                task = by_rule(active, w, t, st.median(speeds[-100:]), any(j.pending for j in active))
                is_copy = task is not None
            for j in active if task is None else ():
                if j.pending:
                    task = j.pending.pop(0)
                elif spec is not None:
                    task = spec.pick(j, w, t)
                    is_copy = task is not None
                if task is not None:
                    break
            if task is None:
                continue
            a = Attempt(task, w, t, is_copy, report_t=t)
            a.real = a.done_seen = 0
            if task.first_start is None:
                task.first_start = t
            task.attempts.append(a)
            if spec is not None:
                spec.record(a)
            busy[w] = a
            copies += is_copy
        t += 1
        ended = []
        for w in range(W):
            e = eps[w]
            while at[w] < len(e) and e[at[w]][1] <= t - 1:
                at[w] += 1
            a = busy[w]
            if a is None:
                continue
            v = SLOW if at[w] < len(e) and e[at[w]][0] <= t - 1 else FULL
            v = min(v, a.task.units - a.real)
            a.real += v
            units += v
            if (t - a.start) % REPORT == 0:
                a.done = a.done_seen = a.real
                a.report_t = t
            if a.real >= a.task.units:
                ended.append(a)
        for a in ended:
            if a.end is not None:
                continue
            a.done, a.end, a.won, a.report_t = a.task.units, t, True, t
            a.task.finished = t
            speeds.append(a.task.units / (t - a.start))
            won += a.spec
            left -= 1
            busy[a.worker] = None
            for o in a.task.alive():
                o.end = t
                busy[o.worker] = None
        if ended:
            for j in active:
                if all(x.finished is not None for x in j.tasks):
                    j.finished = t
            active = [j for j in active if j.finished is None]
    need = sum(x.units for j in jobs for x in j.tasks)
    return {"mean": st.mean(j.finished - j.arrival for j in jobs) / TICKS,
            "extra": units / need - 1, "copies": copies, "won": won}


def replay():
    """The recorded streams: same arrivals, sizes and spells, by seed."""
    rows = [json.loads(s) for s in open(os.path.join(HERE, "stream.jsonl"))]
    nominal = rows[0]["nominal_task_s"]
    for load in (0.5, 0.85, 0.95):
        for pol in ("none", "backup", "late", "hedge"):
            sim, real = [], []
            for r in rows[1:]:
                if r["load"] != load or r["policy"] != pol:
                    continue
                rng = random.Random(1000 + r["rep"] * 10 + int(load * 100))
                js, eps = world(rng, load, 30, 1.0, stationary=False)
                sim.append(run(pol, js, eps)["mean"])
                real.append(st.mean(r["jct"]) / nominal)
            print(f"{load:4.2f} {pol:6s} simulated {st.mean(sim):5.2f}  recorded {st.mean(real):5.2f} task times  "
                  + "  ".join(f"{a:.2f}/{b:.2f}" for a, b in zip(sim, real)))


def sweep(seeds: int = 100, jobs: int = 60):
    out = []
    for load in (0.5, 0.7, 0.85):
        for spell in (0.5, 1, 2, 4, 8, 16, 32):
            res = {}
            for pol in ("none", "backup", "late", "rule"):
                res[pol] = [run(pol, *world(random.Random(s), load, jobs, spell)) for s in range(seeds)]
            base = [r["mean"] for r in res["none"]]
            for pol in ("backup", "late", "rule"):
                m = [r["mean"] for r in res[pol]]
                ratio = sum(m) / sum(base)
                # Standard error of a ratio of means over paired runs.
                dev = [x - ratio * b for x, b in zip(m, base)]
                se = st.stdev(dev) / len(m) ** 0.5 / st.mean(base)
                out.append({"load": load, "spell": spell, "policy": pol, "ratio": round(ratio, 4), "se": round(se, 4),
                            "extra": round(st.mean(r["extra"] for r in res[pol]), 4),
                            "won": round(sum(r["won"] for r in res[pol]) / max(1, sum(r["copies"] for r in res[pol])), 3)})
                print(out[-1], file=sys.stderr, flush=True)
    json.dump({"seeds": seeds, "jobs": jobs, "rows": out}, sys.stdout, indent=1)


if __name__ == "__main__":
    replay() if sys.argv[1:] == ["replay"] else sweep()
