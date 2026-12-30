"""A stream of jobs on a simulated cluster whose machines have slow spells.

Same cluster, jobs and policies as cluster.py's stream mode (12 machines, jobs
of 24 tasks, Poisson arrivals, a job's copies ahead of later jobs' tasks), plus
the rule in copy_rule.py, twice: "rule" copies ahead of waiting tasks when the
rule says so, and "idle" only when no task is waiting. One tick is a hundredth of a normal task. A machine
in a spell runs at a fifth of its speed. Spells take 8% of the time whatever
their mean length, so every setting loses the same capacity (6.4%).

    python3 spells.py replay          the recorded streams, simulated
    python3 spells.py > spells.json   the sweep, in C: 10 minutes on 3 busy cores
    python3 spells.py idle            one policy's rows again, put into spells.json

On a nearly full cluster a queue takes hundreds of jobs to reach its usual
length, so the sweep runs 2,000 jobs a stream and leaves out the first 500. It
uses spells_fast.c, which test_spells.py compares with run() below.
"""

from __future__ import annotations

import json
import multiprocessing
import os
import random
import statistics as st
import subprocess
import sys
import tempfile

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
    spec = None if policy in ("rule", "idle") else Speculator(policy, W, min_age=33)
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
            waiting = any(j.pending for j in active)
            if spec is None and len(speeds) >= 10 and not (waiting and policy == "idle"):
                task = by_rule(active, w, t, st.median(speeds[-100:]), waiting)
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


POLICIES = ("none", "backup", "late", "rule", "idle")


def build(where: str) -> str:
    """Compiles spells_fast.c, the same scheduler in C."""
    exe = os.path.join(where, "spells_fast")
    subprocess.run(["cc", "-O2", "-o", exe, os.path.join(HERE, "spells_fast.c"), "-lm"], check=True)
    return exe


def run_fast(exe: str, policy: str, jobs: list[Job], eps) -> tuple[list[float], dict]:
    """Every job's time in task times, and the totals run() gives."""
    lines = [f"{POLICIES.index(policy)} {len(jobs)}"]
    lines += [f"{j.arrival!r} " + " ".join(str(int(x.units)) for x in j.tasks) for j in jobs]
    lines += [f"{len(m)} " + " ".join(f"{a!r} {b!r}" for a, b in m) for m in eps]
    out = subprocess.run([exe], input="\n".join(lines), capture_output=True, text=True, check=True).stdout
    units, copies, won, *done = map(int, out.split())
    need = sum(int(x.units) for j in jobs for x in j.tasks)
    times = [(d - j.arrival) / TICKS for d, j in zip(done, jobs)]
    return times, {"extra": units / need - 1, "copies": copies, "won": won}


def cell(args):
    """One load and spell length: every policy on the same streams."""
    exe, load, spell, seeds, jobs, skip, policies = args
    res = {p: [] for p in ("none", *policies)}
    for s in range(seeds):
        js, eps = world(random.Random(s), load, jobs, spell)
        for p in res:
            times, totals = run_fast(exe, p, js, eps)
            late = len(times) - (len(times) - skip) // 3
            res[p].append({**totals, "mean": st.mean(times[skip:]), "end": st.mean(times[late:])})
    base, out = [r["mean"] for r in res["none"]], []
    for p in policies:
        m = [r["mean"] for r in res[p]]
        ratio = sum(m) / sum(base)
        # Standard error of a ratio of means over paired runs.
        se = st.stdev(x - ratio * b for x, b in zip(m, base)) / len(m) ** 0.5 / st.mean(base)
        out.append({"load": load, "spell": spell, "policy": p, "ratio": round(ratio, 4), "se": round(se, 4),
                    "end": round(sum(r["end"] for r in res[p]) / sum(r["end"] for r in res["none"]), 3),
                    "extra": round(st.mean(r["extra"] for r in res[p]), 4),
                    "won": round(sum(r["won"] for r in res[p]) / max(1, sum(r["copies"] for r in res[p])), 3)})
        print(out[-1], file=sys.stderr, flush=True)
    return out


def sweep(policies=POLICIES[1:], seeds: int = 100, jobs: int = 2000, skip: int = 500, workers: int = 3) -> dict:
    with tempfile.TemporaryDirectory() as d, multiprocessing.Pool(workers) as pool:
        exe = build(d)
        cells = [(exe, load, spell, seeds, jobs, skip, policies) for load in (0.5, 0.7, 0.85) for spell in (0.5, 1, 2, 4, 8, 16, 32)]
        rows = [r for c in pool.imap(cell, cells) for r in c]
    return {"seeds": seeds, "jobs": jobs, "skipped": skip, "rows": rows}


def again(policy: str):
    """Runs one policy and puts its rows into spells.json, in the sweep's order."""
    path = os.path.join(HERE, "spells.json")
    old, new = json.load(open(path)), sweep((policy,))
    rows = [r for r in old["rows"] if r["policy"] != policy] + new["rows"]
    rows.sort(key=lambda r: (r["load"], r["spell"], POLICIES.index(r["policy"])))
    with open(path, "w") as f:
        json.dump({**new, "rows": rows}, f, indent=1)


if __name__ == "__main__":
    if sys.argv[1:] == ["replay"]:
        replay()
    elif sys.argv[1:]:
        again(sys.argv[1])
    else:
        json.dump(sweep(), sys.stdout, indent=1)
