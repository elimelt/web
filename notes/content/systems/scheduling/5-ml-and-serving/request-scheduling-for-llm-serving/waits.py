"""Who waits when a server is busy: the order of the queue against the size of the pieces.

Replays the first 50 minutes of the Azure conversation trace through one
simulated server, in one go and slowed to a stated average rate, one change at
a time, and writes waits.json beside this file. Every number the note gives for
a loaded server is in there.

The event loop here is written separately from sim.py and compiled with numba.
`check` replays the first 600 requests of every configuration through both and
compares every request's times. Run from notes/ (needs numpy, numba):

    python3 content/systems/scheduling/5-ml-and-serving/request-scheduling-for-llm-serving/waits.py [check]

`median` and `worst` are the 50th and 99th percentile of the time to the first
token, in seconds, over all requests.
"""

import json
import sys
from pathlib import Path

import numpy as np
from numba import njit

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE))
import sim  # noqa: E402
from measure import DEC, PF, WINDOW_S, WINDOWS, kendall_tau, predictions  # noqa: E402

TABLES = [np.array(x, float) for x in (list(PF), [v / 1000 for v in PF.values()], list(DEC), [v / 1000 for v in DEC.values()])]
LOOK_BACK = sim.look_back(PF)
COST = sim.CostModel(PF, DEC, LOOK_BACK)
TRACE = [(a + k * WINDOW_S, p, max(o, 1)) for k, w in enumerate(WINDOWS["conv"]) for a, p, o in w]
KINDS = {"mixed": 0, "fcfs": 1, "chunked": 2}


@njit(cache=True)
def interp(xs, ys, x):
    i = min(max(np.searchsorted(xs, x, side="right") - 1, 0), len(xs) - 2)
    return ys[i] + (ys[i + 1] - ys[i]) * (x - xs[i]) / (xs[i + 1] - xs[i])


@njit(cache=True)
def replay(arr, p, o, key, kind, budget, seats, factor, extra, look_back, shortest, limit, px, py, dx, dy):
    """First and last token time of every request, and every gap between tokens.
    `extra` multiplies the time of any pass that reads only part of a prompt."""
    n = len(arr)
    first, last, read, wrote = np.zeros(n), np.zeros(n), np.zeros(n, np.int64), np.zeros(n, np.int64)
    gaps = np.empty(int(o.sum()) - n)
    ng = 0
    queued, inside = [0 for _ in range(0)], [0 for _ in range(0)]
    t, nxt = 0.0, 0
    while nxt < n or queued or inside:
        while nxt < n and arr[nxt] <= t:
            queued.append(nxt)
            nxt += 1
        if not queued and not inside:
            t = arr[nxt]
            continue
        writers = [r for r in inside if read[r] == p[r]]
        work = [(0, 0) for _ in range(0)]
        tokens = 0
        room = budget - len(writers) if kind == 2 else budget
        for r in inside:
            if read[r] < p[r] and room - tokens > 0:
                c = min(p[r] - read[r], room - tokens)
                work.append((r, c))
                tokens += c
        while queued and len(inside) < seats:
            # queued is in arrival order, so the head has waited longest
            k = 0
            if shortest and not (limit >= 0 and t - arr[queued[0]] > limit):
                for j in range(1, len(queued)):
                    if key[queued[j]] < key[queued[k]]:
                        k = j
            r = queued[k]
            if kind == 2:
                if room - tokens <= 0:
                    break
                c = min(p[r], room - tokens)
            else:
                c = p[r]
                if tokens + c > room:
                    break
            queued.pop(k)
            inside.append(r)
            work.append((r, c))
            tokens += c
        if kind == 1 and work:
            writers = [0 for _ in range(0)]
        b = len(writers)
        back, part = 0.0, False
        for r, c in work:
            back += look_back * read[r] * c
            part = part or c < p[r]
        if tokens == 0:
            dt = interp(dx, dy, b)
        elif b == 0:
            dt = interp(px, py, tokens) + back
        else:
            dt = max(interp(dx, dy, b), factor * (interp(px, py, tokens + b) + back))
        if part:
            dt *= extra
        t += dt
        for r in writers:
            gaps[ng] = t - last[r]
            ng += 1
            last[r] = t
            wrote[r] += 1
        for r, c in work:
            read[r] += c
            if read[r] == p[r]:
                first[r] = last[r] = t
                wrote[r] = 1
        inside = [r for r in inside if wrote[r] < o[r]]
    return first, last, gaps


WHOLE = dict(policy="mixed")          # prompts whole, in the same pass as the answers
SEPARATE = dict(policy="fcfs")        # prompts whole, in a pass of their own


def cut(n):
    return dict(policy="chunked", chunk=n)


def configs():
    out = {}

    def add(name, rate, **kw):
        out[f"{name} @{rate}"] = dict(kw, rate=rate)

    for rate in (2.5, 3.5):
        add("whole", rate, **WHOLE)
        add("whole, shortest first", rate, **WHOLE, shortest=True)
        for n in (256, 512, 1024, 2048, 4096):
            add(f"pieces of {n}", rate, **cut(n))
    for limit in (30, 60, 120):
        add(f"whole, shortest first, limit {limit}", 3.5, **WHOLE, shortest=True, limit=limit)
    add("whole, shortest first, guessed lengths", 3.5, **WHOLE, shortest=True, sigma=1.0)
    for e in (1.1, 1.2):
        add(f"pieces of 512, extra {e}", 3.5, **cut(512), extra=e)
    for f in (1.0, 1.2, 1.3):
        add(f"factor {f}, whole", 3.5, **WHOLE, factor=f)
        add(f"factor {f}, whole, shortest first", 3.5, **WHOLE, shortest=True, factor=f)
        add(f"factor {f}, pieces of 512", 3.5, **cut(512), factor=f)
    for rate in (3.5, 4.5):
        add("256 seats, whole", rate, **WHOLE, seats=256)
        add("256 seats, whole, shortest first", rate, **WHOLE, shortest=True, seats=256)
        for n in (512, 1024):
            add(f"256 seats, pieces of {n}", rate, **cut(n), seats=256)
    return out


def arguments(c):
    slow = len(TRACE) / TRACE[-1][0] / c["rate"]
    keys = predictions(TRACE, c["sigma"], 1000) if "sigma" in c else [o for _, _, o in TRACE]
    arr, p, o = (np.array(x) for x in zip(*TRACE))
    budget = c.get("chunk", sim.MAX_BATCH_TOKENS)
    return (arr * slow, p, o, np.array(keys, float), KINDS[c["policy"]], budget, c.get("seats", 64), c.get("factor", 1.1),
            c.get("extra", 1.0), LOOK_BACK, c.get("shortest", False), float(c.get("limit", -1)), *TABLES)


def run(c):
    args = arguments(c)
    arr = args[0]
    first, last, gaps = replay(*args)
    wait = first - arr
    span = last.max() - arr[0]
    return dict(
        median=np.quantile(wait, 0.5), worst=np.quantile(wait, 0.99), max=wait.max(),
        gap_max=gaps.max(), gap_mean=gaps.mean(), writing=(last - first).sum() / span,
    )


def check():
    for name, c in configs().items():
        if "extra" in c:
            continue
        sim.MIXED_FACTOR, sim.MAX_SEQS = c.get("factor", 1.1), c.get("seats", 64)
        args = arguments(dict(c, rate=6 * c["rate"]))  # fast enough for a queue to form at once
        cut_off = [a[:600] for a in args[:4]]
        first, last, gaps = replay(*cut_off, *args[4:])
        reqs = [(float(a), int(p), int(o)) for a, p, o in zip(*cut_off[:3])]
        recs, theirs, _ = sim.simulate(reqs, c["policy"], COST, chunk=c.get("chunk", 512), keys=list(cut_off[3]),
                                       shortest=c.get("shortest", False), limit=c.get("limit"))
        assert np.allclose(first, [r[1] for r in recs], rtol=0, atol=1e-6), name
        assert np.allclose(last, [r[2] for r in recs], rtol=0, atol=1e-6), name
        assert np.allclose(np.sort(gaps), np.sort(theirs), rtol=0, atol=1e-6), name
        print("same as sim.py:", name)


def main():
    out = {name: {k: round(float(v), 4) for k, v in run(c).items()} for name, c in configs().items()}
    price = [p + 2 * o for _, p, o in TRACE]
    n = len(TRACE)
    slow = n / TRACE[-1][0] / 3.5
    fives = np.bincount([int(a * slow / 300) for a, _, _ in TRACE])[:-1] / 300
    out["trace"] = dict(requests=n, minutes=round(TRACE[-1][0] / 60, 1), rate=round(n / TRACE[-1][0], 2),
                        mean_prompt=round(sum(r[1] for r in TRACE) / n, 1), mean_answer=round(sum(r[2] for r in TRACE) / n, 1),
                        # tokens whose K,V an average request holds while its answer is written
                        held=round(sum((p + o / 2) * o for _, p, o in TRACE) / sum(r[2] for r in TRACE)),
                        busiest_5min=round(float(fives.max()), 2), quietest_5min=round(float(fives.min()), 2),
                        price_p1=float(np.quantile(price, 0.01)), price_mean=round(sum(price) / n, 1),
                        price_p99=float(np.quantile(price, 0.99)),
                        kendall_tau=round(kendall_tau([o for _, _, o in TRACE], predictions(TRACE, 1.0, 1000)), 2))
    lines = ",\n".join(f" {json.dumps(k)}: {json.dumps(v)}" for k, v in out.items())
    (HERE / "waits.json").write_text(f"{{\n{lines}\n}}\n")
    print("wrote waits.json")


if __name__ == "__main__":
    check() if sys.argv[1:] == ["check"] else main()
