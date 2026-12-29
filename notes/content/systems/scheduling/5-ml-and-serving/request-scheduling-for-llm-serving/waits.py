"""Who waits near overload: the order of the queue against the size of the pieces.

Replays the five 10-minute windows of the Azure conversation trace through one
simulated server, one change at a time, and writes waits.json beside this file.
Every number the note gives for a loaded server is in there.

The event loop here is written separately from sim.py and compiled with numba.
`check` replays every configuration that sim.py can run on one window through
both and compares every request's times. Run from notes/ (needs numpy, numba):

    python3 content/systems/scheduling/5-ml-and-serving/request-scheduling-for-llm-serving/waits.py [check]

Each entry is the median over the five windows. `median` and `worst` are the
50th and 99th percentile of the time to the first token, in seconds.
"""

import json
import statistics as st
import sys
from pathlib import Path

import numpy as np
from numba import njit

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE))
import sim  # noqa: E402
from measure import DEC, PF, WINDOWS, COST, predictions, scale  # noqa: E402

TABLES = [np.array(x, float) for x in (list(PF), [v / 1000 for v in PF.values()], list(DEC), [v / 1000 for v in DEC.values()])]
KINDS = {"mixed": 0, "fcfs": 1, "chunked": 2}


@njit(cache=True)
def interp(xs, ys, x):
    i = min(max(np.searchsorted(xs, x, side="right") - 1, 0), len(xs) - 2)
    return ys[i] + (ys[i + 1] - ys[i]) * (x - xs[i]) / (xs[i + 1] - xs[i])


@njit(cache=True)
def replay(arr, p, o, key, kind, budget, seats, factor, shortest, limit, px, py, dx, dy):
    """First and last token time of every request, and every gap between tokens."""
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
        if tokens == 0:
            dt = interp(dx, dy, b)
        elif b == 0:
            dt = interp(px, py, tokens)
        else:
            dt = max(interp(dx, dy, b), factor * interp(px, py, tokens + b))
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

    for rate in (2.5, 3.5, 4.0, 4.5):
        add("whole", rate, **WHOLE)
        add("whole, shortest first", rate, **WHOLE, shortest=True)
        add("pieces of 512", rate, **cut(512))
        add("pieces of 512, shortest first", rate, **cut(512), shortest=True)
    for limit in (5, 10, 20, 30, 60, 120):
        add(f"whole, shortest first, limit {limit}", 3.5, **WHOLE, shortest=True, limit=limit)
    add("whole, shortest first, limit 20", 4.5, **WHOLE, shortest=True, limit=20)
    add("whole, shortest first, guessed lengths", 3.5, **WHOLE, shortest=True, sigma=1.0)
    for n in (128, 256, 1024, 2048, 4096, 8192):
        add(f"pieces of {n}", 3.5, **cut(n))
    add("separate passes", 3.5, **SEPARATE)
    add("separate passes, shortest first", 3.5, **SEPARATE, shortest=True)
    for f in (1.0, 1.2, 1.3, 1.5):
        add(f"factor {f}, whole", 3.5, **WHOLE, factor=f)
        add(f"factor {f}, whole, shortest first", 3.5, **WHOLE, shortest=True, factor=f)
        add(f"factor {f}, pieces of 512", 3.5, **cut(512), factor=f)
    for rate in (3.5, 4.5):
        add("128 seats, whole", rate, **WHOLE, seats=128)
        add("128 seats, whole, shortest first", rate, **WHOLE, shortest=True, seats=128)
        add("128 seats, pieces of 512", rate, **cut(512), seats=128)
    return out


def arguments(c, wi):
    w = scale(WINDOWS["conv"][wi], c["rate"])
    keys = predictions(w, c["sigma"], 1000 + wi) if "sigma" in c else [r[2] for r in w]
    arr, p, o = (np.array(x) for x in zip(*w))
    budget = c.get("chunk", sim.MAX_BATCH_TOKENS)
    return (arr, p, np.maximum(o, 1), np.array(keys, float), KINDS[c["policy"]], budget, c.get("seats", 64),
            c.get("factor", 1.1), c.get("shortest", False), float(c.get("limit", -1)), *TABLES)


def run(c, wi):
    args = arguments(c, wi)
    arr, p, o = args[:3]
    first, last, gaps = replay(*args)
    wait = first - arr
    long = np.argsort(-o, kind="stable")[: len(o) // 100]
    span = last.max() - arr[0]
    return dict(
        median=np.quantile(wait, 0.5), worst=np.quantile(wait, 0.99), max=wait.max(),
        wait_of_longest_1pct=np.median(wait[long]),
        gap_p99=np.quantile(gaps, 0.99), gap_max=gaps.max(), gap_mean=gaps.mean(),
        writing=(last - first).sum() / span, prompt_tokens_s=p.sum() / span,
    )


def check():
    for name, c in configs().items():
        if c["rate"] not in (2.5, 3.5):
            continue
        sim.MIXED_FACTOR, sim.MAX_SEQS = c.get("factor", 1.1), c.get("seats", 64)
        w = scale(WINDOWS["conv"][0], c["rate"])[:600]
        args = arguments(c, 0)
        first, last, gaps = replay(*(a[:600] for a in args[:4]), *args[4:])
        recs, theirs, _ = sim.simulate(w, c["policy"], COST, chunk=c.get("chunk", 512), keys=list(args[3][:600]),
                                       shortest=c.get("shortest", False), limit=c.get("limit"))
        assert np.allclose(first, [r[1] for r in recs], rtol=0, atol=1e-9), name
        assert np.allclose(last, [r[2] for r in recs], rtol=0, atol=1e-9), name
        assert np.allclose(np.sort(gaps), np.sort(theirs), rtol=0, atol=1e-9), name
        print("same as sim.py:", name)


def main():
    out = {}
    for name, c in configs().items():
        ms = [run(c, wi) for wi in range(len(WINDOWS["conv"]))]
        out[name] = {k: round(float(st.median(m[k] for m in ms)), 4) for k in ms[0]}
    rows = [r for w in WINDOWS["conv"] for r in w]
    price = [p + 2 * o for _, p, o in rows]
    out["trace"] = dict(requests=len(rows), mean_prompt=round(st.mean(r[1] for r in rows), 1),
                        mean_answer=round(st.mean(r[2] for r in rows), 1),
                        price_p1=float(np.quantile(price, 0.01)), price_mean=round(st.mean(price), 1),
                        price_p99=float(np.quantile(price, 0.99)))
    lines = ",\n".join(f" {json.dumps(k)}: {json.dumps(v)}" for k, v in out.items())
    (HERE / "waits.json").write_text(f"{{\n{lines}\n}}\n")
    print("wrote waits.json")


if __name__ == "__main__":
    check() if sys.argv[1:] == ["check"] else main()
