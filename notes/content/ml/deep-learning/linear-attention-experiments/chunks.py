"""The gated delta rule token by token and in chunks gives the same state and outputs. Plain Python.

Same scheme as torch_chunk_gated_delta_rule in transformers' modular_qwen3_next.py, on lists.
"""
import random

from recall import dot


def by_token(S, keys, values, queries, keep, beta):
    out = []
    for k, v, q, a, b in zip(keys, values, queries, keep, beta):
        S = [[a * s for s in row] for row in S]
        error = [x - dot(row, k) for row, x in zip(S, v)]
        S = [[s + b * e * c for s, c in zip(row, k)] for row, e in zip(S, error)]
        out.append([dot(row, q) for row in S])
    return S, out


def one_chunk(S, keys, values, queries, keep, beta):
    n = len(keys)
    # Known before any state: how far each write has decayed at each later token, and the products of keys.
    decay = [[1.0] * n for _ in range(n)]
    from_start = []
    for t in range(n):
        from_start.append((from_start[-1] if t else 1.0) * keep[t])
        for i in range(t):
            decay[t][i] = decay[t - 1][i] * keep[t]
    overlap = [[decay[t][i] * beta[i] * dot(keys[i], keys[t]) for i in range(t)] for t in range(n)]
    # What each token misses in the state at the chunk's start.
    miss = [[x - from_start[t] * dot(row, keys[t]) for row, x in zip(S, values[t])] for t in range(n)]
    # (I + overlap) error = miss, solved from the top.
    error = []
    for t in range(n):
        error.append([m - sum(overlap[t][i] * error[i][r] for i in range(t)) for r, m in enumerate(miss[t])])
    out = [[from_start[t] * dot(row, queries[t])
            + sum(decay[t][i] * beta[i] * dot(keys[i], queries[t]) * error[i][r] for i in range(t + 1))
            for r, row in enumerate(S)] for t in range(n)]
    end = [[from_start[-1] * s + sum(decay[-1][i] * beta[i] * error[i][r] * keys[i][c] for i in range(n))
            for c, s in enumerate(row)] for r, row in enumerate(S)]
    return end, out


if __name__ == "__main__":
    rng = random.Random(3)
    d, tokens, chunk = 16, 256, 64

    def unit():
        x = [rng.gauss(0, 1) for _ in range(d)]
        return [a / dot(x, x) ** 0.5 for a in x]

    keys, queries = ([unit() for _ in range(tokens)] for _ in range(2))
    values = [[rng.gauss(0, 1) for _ in range(d)] for _ in range(tokens)]
    keep = [rng.uniform(0.9, 1) for _ in range(tokens)]
    beta = [rng.random() for _ in range(tokens)]
    zero = [[0.0] * d for _ in range(d)]
    S1, out1 = by_token(zero, keys, values, queries, keep, beta)
    S2, out2 = zero, []
    for a in range(0, tokens, chunk):
        S2, some = one_chunk(S2, *(x[a:a + chunk] for x in (keys, values, queries, keep, beta)))
        out2 += some
    gap = max(abs(x - y) for A, B in ((S1, S2), (out1, out2)) for p, q in zip(A, B) for x, y in zip(p, q))
    assert gap < 1e-12
    print(f"{tokens} tokens in chunks of {chunk}: largest difference {gap:.1e}")
