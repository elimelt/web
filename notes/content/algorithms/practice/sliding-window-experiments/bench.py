"""Times brute force against sliding window on real text (CPython 3.13).

  python3 bench.py check            # cross-check answers, count touches
  python3 bench.py winmax           # fixed size: window maximum, k sweep
  python3 bench.py cover            # variable size: minimum covering window
  python3 bench.py unique           # variable size: longest unique substring

Each timed experiment appends one JSON object per configuration to
results-<name>.jsonl: the configuration, the answer, and the wall time of
every run in seconds.  Runs are repeated RUNS times after one untimed warmup.
"""
import gc
import json
import sys
import time

import algos
import corpus

RUNS = 5
BUDGET = 4.0  # stop growing n for a brute force once one run takes this long


def timed(fn, *args):
    gc.collect()
    fn(*args)  # warmup, also the answer
    times = []
    for _ in range(RUNS):
        gc.collect()
        t0 = time.perf_counter()
        out = fn(*args)
        times.append(time.perf_counter() - t0)
    return out, times


def emit(name, rec):
    with open(f"results-{name}.jsonl", "a") as f:
        f.write(json.dumps(rec) + "\n")
    t = sorted(rec["times"])
    print(rec["config"], "median %.4f s  min %.4f  max %.4f" % (t[len(t) // 2], t[0], t[-1]), flush=True)


def winmax():
    text = corpus.load("code")
    n = 1 << 18
    A = [ord(c) for c in text[:n]]
    for k in [1, 2, 4, 8, 16, 32, 64, 128, 256, 512, 1024]:
        ref = None
        for impl in ("naive", "deque"):
            fn = algos.window_max_naive if impl == "naive" else algos.window_max_deque
            out, times = timed(fn, A, k)
            if ref is None:
                ref = out
            assert out == ref
            emit("winmax", {"config": {"n": n, "k": k, "impl": impl}, "times": times})


def cover():
    text = corpus.load("code")
    for t in ["self", "Exception", "zq"]:
        brute_on = True
        for e in range(12, 21):
            n = 1 << e
            s = text[:n]
            ans, times = timed(algos.min_cover_sliding_fast, s, t)
            emit("cover", {"config": {"n": n, "t": t, "impl": "sliding"}, "answer": ans, "times": times})
            if brute_on:
                ans2, times = timed(algos.min_cover_brute_fast, s, t)
                assert ans2 == ans, (ans, ans2)
                emit("cover", {"config": {"n": n, "t": t, "impl": "brute"}, "answer": ans2, "times": times})
                brute_on = min(times) < BUDGET / 2


def unique():
    for name in ("code", "prose"):
        text = corpus.load(name)
        for e in range(12, 18):
            n = 1 << e
            s = text[:n]
            ans, t1 = timed(algos.longest_unique_sliding_fast, s)
            emit("unique", {"config": {"corpus": name, "n": n, "impl": "sliding"}, "answer": ans, "times": t1})
            ans2, t2 = timed(algos.longest_unique_brute_fast, s)
            assert ans == ans2
            emit("unique", {"config": {"corpus": name, "n": n, "impl": "brute"}, "answer": ans2, "times": t2})


def check():
    """Answers agree; element touches of each strategy (machine independent)."""
    code, prose = corpus.load("code"), corpus.load("prose")
    rows = []
    n = 1 << 16
    for name, text in (("code", code), ("prose", prose)):
        s = text[:n]
        (a, tb), (b, ts) = algos.longest_unique_brute(s), algos.longest_unique_sliding(s)
        assert a == b
        rows.append({"problem": "longest-unique", "corpus": name, "n": n, "answer": a,
                     "brute_touches": tb, "sliding_touches": ts})
    for t in ["self", "Exception", "zq"]:
        s = code[:n]
        (a, tb), (b, ts) = algos.min_cover_brute(s, t), algos.min_cover_sliding(s, t)
        assert a == b
        rows.append({"problem": "min-cover", "corpus": "code", "t": t, "n": n, "answer": a,
                     "brute_touches": tb, "sliding_touches": ts})
    A = [ord(c) for c in code[:1 << 14]]
    for k in (1, 7, 64, 500):
        assert algos.window_max_naive(A, k) == algos.window_max_deque(A, k)
    with open("results-check.json", "w") as f:
        json.dump({"corpora": [corpus.describe("code"), corpus.describe("prose")], "touches": rows}, f, indent=1)
    for r in rows:
        print(r)


if __name__ == "__main__":
    {"check": check, "winmax": winmax, "cover": cover, "unique": unique}[sys.argv[1]]()
