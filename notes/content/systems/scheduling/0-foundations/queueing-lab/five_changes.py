#!/usr/bin/env python3
"""Five ways to lower the p99 of one service, simulated.

The service: requests arrive at random (Poisson) and keep 12.8 workers busy on
average. One request in 200 takes 40 ms, the others 0.8 ms (mean 0.996 ms).
Today 16 workers each have a queue of their own and a request goes to a random
one, so each worker is busy 80% of the time. All times are in ms.

    python3 five_changes.py                # everything, writes five_changes.json
    python3 five_changes.py --jobs 100000  # a quick look

A run is a million requests, the first tenth dropped. The changes are averaged
over seeds 0 to 19, the pool sizes and the smaller questions in checks() over
seeds 0 to 4. With queues of their own
the workers don't affect each other, so that case is also computed exactly.
The page's figures are drawn from five_changes.json. A second simulator, in
the page's TypeScript, is tested against it.
"""
import argparse, heapq, json, math, os
from collections import deque
from concurrent.futures import ProcessPoolExecutor

import numpy as np

SHORT, LONG, P_LONG = 0.8, 40.0, 0.005
MEAN = (1 - P_LONG) * SHORT + P_LONG * LONG
BUSY = 12.8                      # workers' worth of work arriving
T95 = {5: 2.776, 20: 2.093}      # t quantile by number of seeds


def workload(kind, n, seed, busy=BUSY):
    rng = np.random.default_rng(seed)
    arrive = np.cumsum(rng.exponential(MEAN / busy, n))
    if kind == "rare":           # one in 200 is long
        size = np.where(rng.random(n) < P_LONG, LONG, SHORT)
    else:                        # "smooth": exponential, same mean
        size = rng.exponential(MEAN, n)
    return rng, arrive, size


def fifo(rule, workers, arrive, size, rng, reserved=4):
    """Every rule under which a request, once started, runs to its end."""
    n, a, s = len(arrive), arrive.tolist(), size.tolist()
    out = np.empty(n)
    if rule == "one":
        free = [0.0] * workers
        for k in range(n):
            end = max(a[k], free[0]) + s[k]
            heapq.heapreplace(free, end)
            out[k] = end - a[k]
        return out
    first = rng.integers(0, workers, n).tolist()
    other = rng.integers(1, workers, n).tolist()
    u = rng.random(n).tolist()
    free = [0.0] * workers
    ends = [deque() for _ in range(workers)]
    for k in range(n):
        t, w = a[k], first[k]
        if rule == "two":
            v = (w + other[k]) % workers
            for q in (ends[w], ends[v]):
                while q and q[0] <= t:
                    q.popleft()
            if len(ends[v]) < len(ends[w]):
                w = v
        elif rule == "shortest":
            for q in ends:
                while q and q[0] <= t:
                    q.popleft()
            least = min(map(len, ends))
            ties = [i for i in range(workers) if len(ends[i]) == least]
            w = ties[int(u[k] * len(ties))]
        elif rule == "reserve":
            general = workers - reserved
            w = general + int(u[k] * reserved) if s[k] == LONG else int(u[k] * general)
        end = max(t, free[w]) + s[k]
        free[w] = end
        ends[w].append(end)
        out[k] = end - t
    return out


def turns(shared, workers, arrive, size, rng, slice_ms=1.0):
    """A request runs for at most slice_ms, then goes to the back of its queue.
    shared: one queue for all workers, otherwise one queue each, chosen at random."""
    n, a = len(arrive), arrive.tolist()
    left = size.tolist()
    out = np.empty(n)
    where = [0] * n if shared else rng.integers(0, workers, n).tolist()
    waiting = [deque() for _ in range(1 if shared else workers)]
    idle = [workers] if shared else [1] * workers
    ends = []                    # (time a slice ends, request)
    k = 0
    while k < n or ends:
        if k < n and (not ends or a[k] <= ends[0][0]):
            now, q = a[k], where[k]
            waiting[q].append(k)
            k += 1
        else:
            now, j = heapq.heappop(ends)
            q = where[j]
            idle[q] += 1
            if left[j] <= 1e-9:
                out[j] = now - a[j]
            else:
                waiting[q].append(j)
        while idle[q] and waiting[q]:
            j = waiting[q].popleft()
            run = min(slice_ms, left[j])
            left[j] -= run
            idle[q] -= 1
            heapq.heappush(ends, (now + run, j))
    return out


def hedge(after, cancel, workers, arrive, size, rng):
    """A request not finished `after` ms gets a second copy on another worker.
    Both copies need the same time. cancel: the loser is dropped when one finishes."""
    n, a, s = len(arrive), arrive.tolist(), size.tolist()
    first = rng.integers(0, workers, n).tolist()
    other = rng.integers(1, workers, n).tolist()
    done = [math.inf] * n
    queue = [deque() for _ in range(workers)]
    running, since, run_id = [None] * workers, [0.0] * workers, [0] * workers
    events = []                  # (time, worker or -1, run id or request)
    work, on_long, hedged, k = 0.0, 0.0, 0, 0

    def start(w, now):
        running[w] = None
        while queue[w]:
            j = queue[w].popleft()
            if cancel and done[j] < math.inf:
                continue
            running[w], since[w] = j, now
            run_id[w] += 1
            heapq.heappush(events, (now + s[j], w, run_id[w]))
            return

    while k < n or events:
        if k < n and (not events or a[k] <= events[0][0]):
            now, w = a[k], first[k]
            queue[w].append(k)
            if running[w] is None:
                start(w, now)
            heapq.heappush(events, (now + after, -1, k))
            k += 1
            continue
        now, w, x = heapq.heappop(events)
        if w < 0:
            if done[x] == math.inf:
                hedged += 1
                v = (first[x] + other[x]) % workers
                queue[v].append(x)
                if running[v] is None:
                    start(v, now)
            continue
        if x != run_id[w] or running[w] is None:
            continue
        j = running[w]
        work += now - since[w]
        on_long += (now - since[w]) * (s[j] == LONG)
        if done[j] == math.inf:
            done[j] = now
            if cancel:
                for v in (first[j], (first[j] + other[j]) % workers):
                    if v != w and running[v] == j:
                        work += now - since[v]
                        on_long += (now - since[v]) * (s[j] == LONG)
                        run_id[v] += 1
                        start(v, now)
        start(w, now)
    return np.array(done) - arrive, hedged / n, work / float(size.sum()), on_long / float(size.sum())


# name: (function, workers, extra arguments)
CHANGES = {
    "today": ("random", 16), "more": ("random", 20), "two": ("two", 16),
    "one": ("one", 16), "turns": ("turns", 16), "hedge": ("hedge", 16),
    "hedge_no_cancel": ("hedge_no_cancel", 16), "shortest": ("shortest", 16),
    "reserve": ("reserve", 16), "one_and_turns": ("one_and_turns", 16),
}


def cell(args):
    name, kind, n, seed = args
    rule, workers = CHANGES[name]
    rng, arrive, size = workload(kind, n, seed)
    more = {}
    if rule == "turns" or rule == "one_and_turns":
        t = turns(rule != "turns", workers, arrive, size, rng)
    elif rule.startswith("hedge"):
        t, share, work, _ = hedge(10.0, rule == "hedge", workers, arrive, size, rng)
        more = {"hedged": share, "work": work,
                "drift": float(t[-n // 4:].mean() / t[n // 10: n // 10 + n // 4].mean())}
    else:
        t = fifo(rule, workers, arrive, size, rng)
    t, size = t[n // 10:], size[n // 10:]
    q = np.quantile(t, [0.5, 0.9, 0.99, 0.999])
    out = {"mean": t.mean(), "p50": q[0], "p90": q[1], "p99": q[2], "p999": q[3], **more}
    if kind == "rare":
        out["long_mean"] = t[size == LONG].mean()
        out["short_p99"] = np.quantile(t[size == SHORT], 0.99)
    return {k: float(v) for k, v in out.items()}


def spread(runs):
    return {k: {"mean": float(np.mean([r[k] for r in runs])),
                "ci95": float(T95[len(runs)] * np.std([r[k] for r in runs], ddof=1) / math.sqrt(len(runs))),
                "seeds": [r[k] for r in runs]} for k in runs[0]}


def own_queues(workers, step=0.004, top=300.0):
    """Exact, but for the step: the same work spread over `workers` queues of their own.
    F(x), the chance of waiting at most x, obeys Takacs's equation
        F(x) = 1 - load + rate * integral of F(x - u) P(size > u) du,
    which is solved from x = 0 upwards."""
    load = BUSY / workers
    rate = load / MEAN
    a, b, n = round(SHORT / step), round(LONG / step), int(top / step)
    F, area = [1 - load], [0.0]
    for k in range(1, n + 1):
        half = area[-1] + step / 2 * F[-1]
        A = area[k - a] if k >= a else 0.0
        B = area[k - b] if k >= b else 0.0
        F.append((1 - load + rate * (half - A + P_LONG * (A - B))) / (1 - rate * step / 2))
        area.append(half + step / 2 * F[-1])
    out, want = {}, [("p50", 0.5), ("p99", 0.99), ("p999", 0.999)]
    for k in range(a, n + 1):    # response = wait + size
        while want and (1 - P_LONG) * F[k - a] + P_LONG * (F[k - b] if k >= b else 0.0) >= want[0][1]:
            out[want.pop(0)[0]] = k * step
    return out


def jams(args):
    """One worker's own queue. For the slowest 1% of requests: how many long ones
    had come, before them, since the worker was last idle?"""
    workers, n, seed = args
    rng, arrive, size = workload("rare", n, seed, BUSY / workers)
    free, longs, took, met = 0.0, 0, np.empty(n), np.empty(n, int)
    for k, (t, s) in enumerate(zip(arrive.tolist(), size.tolist())):
        if free <= t:
            free, longs = t, 0
        met[k] = longs
        free += s
        took[k] = free - t
        longs += s == LONG
    slow = took >= np.quantile(took, 0.99)
    return {"in_a_jam": float((met > 0).mean()), "slow_met_4_or_more": float((met[slow] >= 4).mean()),
            "slow_are_long": float((size[slow] == LONG).mean()),
            "alone_p999": float(np.quantile(took[(met == 1) & (size == SHORT)], 0.999))}


def check(args):
    """Smaller questions the page answers with a number."""
    what, n, seed = args
    if what == "jams":
        return jams((16, n, seed))
    if what == "smooth_turns":   # who is slow when turns are taken and sizes are exponential
        rng, arrive, size = workload("smooth", n, seed)
        t = turns(False, 16, arrive, size, rng)
        return {"size_of_slowest": float(np.median(size[t >= np.quantile(t, 0.99)]))}
    rng, arrive, size = workload("rare", n, seed)
    if what.startswith("slice"):
        return {"p99": float(np.quantile(turns(False, 16, arrive, size, rng, float(what[6:]))[n // 10:], 0.99))}
    if what == "hedge":
        _, _, work, on_long = hedge(10.0, True, 16, arrive, size, rng)
        return {"extra": work - 1, "extra_long": on_long - float(size[size == LONG].sum() / size.sum())}
    rule = what[5:]              # "held_...": short requests that wait more than 5 ms
    t = turns(False, 16, arrive, size, rng) if rule == "turns" else fifo(rule, 16, arrive, size, rng)
    return {"held": float(((t - size)[size == SHORT] > 5).mean())}


CHECKS = ["jams", "smooth_turns", "hedge", "slice_0.5", "slice_0.8", "slice_1", "slice_2",
          "held_random", "held_two", "held_one", "held_turns"]


def pool_p99(args):
    workers, load, n, seed = args
    rng, arrive, size = workload("rare", n, seed, load * workers)
    return float(np.quantile(fifo("one", workers, arrive, size, rng)[n // 10:], 0.99))


def busiest(pool, workers, n, target=20.0):
    """Highest load at which one queue for `workers` workers has a p99 within target."""
    lo, hi = 0.005, 0.995
    for _ in range(9):
        mid = (lo + hi) / 2
        p = np.mean(list(pool.map(pool_p99, [(workers, mid, n, s) for s in range(5)])))
        lo, hi = (mid, hi) if p <= target else (lo, mid)
    return lo


def busiest_smooth(workers, target=20.0):
    """The same for exponential times, from the exact M/M/c formulas."""
    def slower(load):            # P(response > target), in units of the mean time
        a, t, b = load * workers, target / MEAN, 1.0
        for k in range(1, workers + 1):
            b = a * b / (k + a * b)
        wait, rate = b / (1 - load + load * b), workers - a
        if abs(rate - 1) < 1e-9:
            return (1 - wait) * math.exp(-t) + wait * (1 + t) * math.exp(-t)
        return (1 - wait) * math.exp(-t) + wait * (rate * math.exp(-t) - math.exp(-rate * t)) / (rate - 1)
    lo, hi = 0.0, 0.99999
    for _ in range(50):
        mid = (lo + hi) / 2
        lo, hi = (mid, hi) if slower(mid) <= 0.01 else (lo, mid)
    return lo


def main():
    here = os.path.dirname(os.path.abspath(__file__))
    ap = argparse.ArgumentParser()
    ap.add_argument("--jobs", type=int, default=1_000_000)
    ap.add_argument("--procs", type=int, default=2)
    ap.add_argument("--only", choices=["changes", "buying", "busiest", "checks"])
    ap.add_argument("--out", default=os.path.join(here, "five_changes.json"))
    args = ap.parse_args()
    n = args.jobs
    res = {}
    if os.path.exists(args.out):
        with open(args.out) as f:
            res = json.load(f)
    res |= {"jobs": n, "short_ms": SHORT, "long_ms": LONG, "p_long": P_LONG,
            "mean_ms": MEAN, "slice_ms": 1.0, "hedge_after_ms": 10.0}
    with ProcessPoolExecutor(args.procs) as pool:
        if args.only in (None, "changes"):
            res["changes"] = {"rare": {}, "smooth": {}}
            for kind, out in res["changes"].items():
                for name in CHANGES:
                    if name == "reserve" and kind == "smooth":
                        continue
                    # Without cancelling, the queues grow for as long as the run lasts.
                    seeds = 5 if name == "hedge_no_cancel" else 20
                    out[name] = spread(list(pool.map(cell, [(name, kind, n, s) for s in range(seeds)])))
                    print(kind, name, {k: round(v["mean"], 2) for k, v in out[name].items()}, flush=True)
        if args.only in (None, "buying"):
            sizes = (16, 20, 32, 64, 128, 250, 275, 279, 280, 300)
            res["buying"] = dict(zip(map(str, sizes), pool.map(own_queues, sizes)))
            print(res["buying"], flush=True)
        if args.only in (None, "busiest"):
            sizes = (1, 2, 4, 8, 16, 32, 64)
            res["busiest"] = {"rare": {w: busiest(pool, w, n) for w in sizes},
                              "smooth": {w: busiest_smooth(w) for w in sizes}}
            print(res["busiest"], flush=True)
        if args.only in (None, "checks"):
            res["checks"] = {c: spread(list(pool.map(check, [(c, n, s) for s in range(5)]))) for c in CHECKS}
            print({c: {k: round(v["mean"], 4) for k, v in r.items()} for c, r in res["checks"].items()}, flush=True)
    with open(args.out, "w") as f:
        json.dump(res, f, indent=1)


if __name__ == "__main__":
    main()
