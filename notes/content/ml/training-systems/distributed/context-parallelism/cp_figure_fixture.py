"""Reference values for the ring-attention figure, computed independently in
NumPy from the same seeded inputs (the figure's mulberry32 generator and
Box-Muller transform, ported here).

    python3 cp_figure_fixture.py --out figure-fixture.json

For each (N, causal, layout) the fixture holds the score entries each rank
computes at each ring step, the final running max and normalizer of a few
query rows, and the exact softmax attention output.
"""

from __future__ import annotations

import argparse
import json
import math

import numpy as np

S, D = 32, 4
SEED = 7
ROWS = [0, 5, 17, 31]


def mulberry32(seed):
    a = seed & 0xFFFFFFFF

    def imul(x, y):
        return (x * y) & 0xFFFFFFFF

    def nxt():
        nonlocal a
        a = (a + 0x6D2B79F5) & 0xFFFFFFFF
        t = imul(a ^ (a >> 15), 1 | a)
        t = ((t + imul(t ^ (t >> 7), 61 | t)) & 0xFFFFFFFF) ^ t
        return ((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296

    return nxt


def inputs(seed):
    rnd = mulberry32(seed)

    def normal():
        u1, u2 = rnd(), rnd()
        return math.sqrt(-2 * math.log(1 - u1)) * math.cos(2 * math.pi * u2)

    mats = []
    for _ in range(3):
        mats.append(np.array([[normal() for _ in range(D)] for _ in range(S)]))
    return mats


def layout(kind, N):
    if kind == "contiguous":
        c = S // N
        return [list(range(r * c, (r + 1) * c)) for r in range(N)]
    if kind == "zigzag":
        k = S // (2 * N)
        return [list(range(r * k, (r + 1) * k)) + list(range((2 * N - 1 - r) * k, (2 * N - r) * k)) for r in range(N)]
    return [list(range(r, S, N)) for r in range(N)]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    args = ap.parse_args()
    Q, K, V = inputs(SEED)
    scores = Q @ K.T / math.sqrt(D)
    cases = []
    for causal in (True, False):
        allowed = np.tril(np.ones((S, S), dtype=bool)) if causal else np.ones((S, S), dtype=bool)
        sm = np.where(allowed, scores, -np.inf)
        P = np.exp(sm - sm.max(1, keepdims=True))
        direct = (P / P.sum(1, keepdims=True)) @ V
        for N in (2, 4, 8):
            for kind in ("contiguous", "zigzag", "striped"):
                lay = layout(kind, N)
                entries = [[0] * N for _ in range(N)]  # [step][rank]
                m = np.full(S, -np.inf)
                l = np.zeros(S)
                acc = np.zeros((S, D))
                trace = {str(row): [] for row in ROWS}
                for i in range(N):
                    for r in range(N):
                        src = (r - i) % N
                        qs, ks = lay[r], lay[src]
                        blk = allowed[np.ix_(qs, ks)]
                        entries[i][r] = int(blk.sum())
                        for a, q in enumerate(qs):
                            if not blk[a].any():
                                continue
                            s = np.where(blk[a], scores[q, ks], -np.inf)
                            new = max(m[q], s.max())
                            alpha = math.exp(m[q] - new) if m[q] > -np.inf else 0.0
                            p = np.exp(s - new)
                            l[q] = l[q] * alpha + p.sum()
                            acc[q] = acc[q] * alpha + p @ V[ks]
                            m[q] = new
                    for row in ROWS:
                        trace[str(row)].append([float(m[row]) if m[row] > -np.inf else None, float(l[row])])
                out = acc / l[:, None]
                cases.append(
                    {
                        "N": N,
                        "causal": causal,
                        "layout": kind,
                        "entries": entries,
                        "trace": trace,
                        "max_diff_ring_vs_direct": float(np.abs(out - direct).max()),
                    }
                )
        if causal:
            direct_causal = direct
        else:
            direct_full = direct
    fixture = {
        "S": S,
        "D": D,
        "seed": SEED,
        "rows": ROWS,
        "Q": Q.tolist(),
        "K": K.tolist(),
        "V": V.tolist(),
        "direct_causal": direct_causal.tolist(),
        "direct_full": direct_full.tolist(),
        "cases": cases,
    }
    with open(args.out, "w") as f:
        json.dump(fixture, f)
    worst = max(c["max_diff_ring_vs_direct"] for c in cases)
    print(f"{len(cases)} cases; largest |ring - direct| = {worst:.2e}")


if __name__ == "__main__":
    main()
