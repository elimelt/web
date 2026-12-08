"""Latency (cycles from start to ready) of the two GCD ASMDs for uniformly
random W-bit operand pairs, using the cycle-level models in ref.py.

For the subtractive design the latency equals the sum of the partial quotients
of Euclid's remainder algorithm plus one; verify.py checks the cycle-level
model against the netlist, and this script checks the closed form against the
model on every pair whose latency is at most 5000 cycles.

Usage: python cycles.py OUTDIR
Writes OUTDIR/cycles.json.
"""
import json, os, random, sys
import ref


def quotient_latency(x, y):
    s = 0
    while y:
        q, r = divmod(x, y)
        s += q
        x, y = y, r
    return s + 1


def stats(v):
    v = sorted(v)
    n = len(v)
    return {"mean": sum(v) / n, "median": v[n // 2], "p99": v[int(0.99 * n)], "max": v[-1]}


def main():
    out = sys.argv[1]
    res = []
    for W in (8, 16, 32):
        for seed in (1, 2, 3):
            rng = random.Random(seed * 1000 + W)
            pairs = [(rng.randrange(1, 1 << W), rng.randrange(1, 1 << W)) for _ in range(20000)]
            sub, binl = [], []
            for x, y in pairs:
                q = quotient_latency(x, y)
                if q <= 5000:
                    assert ref.latency(ref.subtractive(x, y, W)) == q
                sub.append(q)
                binl.append(ref.latency(ref.binary(x, y, W)))
            row = {"W": W, "seed": seed, "pairs": len(pairs),
                   "subtractive": stats(sub), "binary": stats(binl)}
            res.append(row)
            print(json.dumps(row), flush=True)
    json.dump(res, open(os.path.join(out, "cycles.json"), "w"), indent=1)


if __name__ == "__main__":
    main()
