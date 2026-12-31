"""How many key-value pairs three fixed-size memories give back. Plain Python, about three minutes.

A memory is a D x D matrix S. Writing the pair (k, v) with a key of length 1 changes it by one of
    sum     S = S + v k'
    decay   S = KEEP S + v k'
    delta   S = S + (v - S k) k'
Reading with a key gives S k, which counts as recalled if the right one of CODES random +-1 vectors
fits it best. In the first setting every pair has its own random key; in the second, each write picks one of
16 random keys, and what counts is the last value written to a key.
"""
import json
import math
import random
from operator import mul
from pathlib import Path

D, CODES, KEEP, SHARPNESS = 32, 64, 0.95, 20
WRITES = (16, 32, 64, 96, 128)
RULES = ("sum", "decay", "delta")
BINS = (0, 4, 8, 12, 16, 24, 32, 48, 64, 96, 128)
TRIALS = 300


def dot(a, b):
    return sum(map(mul, a, b))


def random_key(rng):
    x = [rng.gauss(0, 1) for _ in range(D)]
    return [a / math.sqrt(dot(x, x)) for a in x]


def write(S, k, v, rule, decay=KEEP):
    keep = decay if rule == "decay" else 1.0
    for row, x in zip(S, v):
        change = x - dot(row, k) if rule == "delta" else x
        row[:] = [keep * s + change * a for s, a in zip(row, k)]


def read(S, k):
    return [dot(row, k) for row in S]


def attend(keys, values, q):
    """Attention over the stored pairs: a softmax of SHARPNESS times the dot products."""
    w = [math.exp(SHARPNESS * dot(k, q)) for k in keys]
    return [dot(w, column) / sum(w) for column in zip(*values)]


def recalled(out, codes, right):
    return max(range(CODES), key=lambda c: dot(out, codes[c])) == right


def trial(rng, writes, pool, decay=KEEP):
    codes = [[rng.choice((-1.0, 1.0)) for _ in range(D)] for _ in range(CODES)]
    distinct = [random_key(rng) for _ in range(pool or writes)]
    which = [rng.randrange(pool) for _ in range(writes)] if pool else range(writes)
    keys = [distinct[i] for i in which]
    codes_written = [rng.randrange(CODES) for _ in range(writes)]
    values = [codes[c] for c in codes_written]
    memory = {rule: [[0.0] * D for _ in range(D)] for rule in RULES}
    for k, v in zip(keys, values):
        for rule in RULES:
            write(memory[rule], k, v, rule, decay)
    for t in {i: t for t, i in enumerate(which)}.values():  # the last write to each key
        hits = {rule: recalled(read(memory[rule], keys[t]), codes, codes_written[t]) for rule in RULES}
        if not pool:
            hits["softmax"] = recalled(attend(keys, values, keys[t]), codes, codes_written[t])
        yield writes - 1 - t, hits


def setting(rng, pool):
    table = {}
    for writes in WRITES:
        rows = [row for _ in range(TRIALS) for row in trial(rng, writes, pool)]
        rules = rows[0][1]
        share = lambda some, rule: round(sum(h[rule] for _, h in some) / len(some), 3)
        table[writes] = {"all": {r: share(rows, r) for r in rules}, "by_age": {r: [] for r in RULES}}
        for a, b in zip(BINS, BINS[1:]):
            some = [row for row in rows if a <= row[0] < b]
            for r in RULES:
                table[writes]["by_age"][r] += [share(some, r)] if len(some) >= 50 else []
        print(pool, writes, table[writes]["all"], flush=True)
    return table


def other_decays(rng):
    """Recall of the reused keys after the most writes, by decay."""
    table = {}
    for decay in (0.7, 0.8, 0.9, 0.94, KEEP, 0.96, 0.98):
        hits = [h["decay"] for _ in range(TRIALS // 3) for _, h in trial(rng, WRITES[-1], 16, decay)]
        table[decay] = round(sum(hits) / len(hits), 3)
    print("reused, by decay", table)
    return table


if __name__ == "__main__":
    rng = random.Random(1)
    result = {"d": D, "codes": CODES, "keep": KEEP, "trials": TRIALS, "bins": BINS,
              "own": setting(rng, None), "reused": setting(rng, 16), "reused_by_decay": other_decays(rng)}
    Path(__file__).with_name("recall.json").write_text(json.dumps(result, indent=1) + "\n")
