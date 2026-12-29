"""Who computes what when a sequence is dealt to GPUs, by counting pairs.

    python3 cp_deals.py --out raw/deals.json

Counts every allowed (query, key) pair from an explicit mask, so nothing here
shares a formula with the figure it checks. Also prints the arithmetic for
Llama 3 405B and the tokens per GPU a ring needs to hide its traffic.
"""

import argparse
import itertools
import json

import numpy as np

S, N = 64, 4


def mask(docs):
    m = np.zeros((S, S), bool)
    start = 0
    for length in docs:
        end = start + length
        m[start:end, start:end] = np.tril(np.ones((length, length), bool))
        start = end
    return m


def head_tail(length):
    j = np.arange(length) // (length // (2 * N))
    return np.where(j < N, j, 2 * N - 1 - j)


def deals(docs):
    p = np.arange(S)
    return {
        "quarters": p // (S // N),
        "ends": head_tail(S),
        "docs": np.concatenate([head_tail(d) for d in docs]),
        "cards": p % N,
    }


def cost(own, m):
    """Pairs per GPU; busiest over mean for a gather, and for a ring that
    waits for the busiest GPU at every step."""
    w = np.array([[m[np.ix_(own == q, own == k)].sum() for k in range(N)] for q in range(N)])
    per = w.sum(1)
    ring = sum(max(w[r, (r - i) % N] for r in range(N)) for i in range(N))
    return per.tolist(), float(per.max() / per.mean()), float(ring / per.mean())


def pairings():
    """The 105 ways to deal eight slices, two to a GPU, GPUs not told apart."""
    out = []
    for own in set(itertools.permutations([0, 0, 1, 1, 2, 2, 3, 3])):
        firsts = [own.index(g) for g in range(N)]
        if firsts == sorted(firsts):
            out.append(own)
    return out


def llama():
    s, h, heads, dh = 131072, 16384, 128, 128
    t, cp, peak, run, net = 8, 16, 989e12, 0.55, 50e9
    ffn = 53248
    attention = 2 * s * s * heads * dh  # two products, half masked
    rest = 2 * s * (h * h * (2 + 2 / 16) + 3 * h * ffn)
    received = (cp - 1) / cp * s * 2 * dh * 2  # one key head on each GPU
    ms = lambda f: f / (t * cp) / peak * 1e3  # noqa: E731
    share = lambda n: 2 * n * n * h / (2 * n * n * h + rest / s * n)  # noqa: E731
    return {
        "received_MiB": received / 2**20,
        "own_KV_MiB": received / 2**20 / 15,
        "own_Q_MiB": s / cp * heads / t * dh * 2 / 2**20,
        "gather_ms": received / net * 1e3,
        "attention_ms_peak": ms(attention),
        "attention_ms_run": ms(attention) / run,
        "layer_ms_peak": ms(attention + rest),
        "layer_ms_run": ms(attention + rest) / run,
        "gather_ms_without_sharing": received / net * 1e3 * 16,
        "attention_share": {n: share(n) for n in (8192, 131072)},
    }


def thresholds():
    """Tokens per GPU from which a fair causal ring hides its transfers."""
    out = {}
    for name, g in (("no sharing", 1), ("8B", 4), ("70B", 8), ("405B", 16)):
        out[name] = {link: 2 * 989e12 / (g * bw) for link, bw in (("nvlink", 450e9), ("network", 50e9))}
        out[name]["network at 0.55"] = 0.55 * out[name]["network"]
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    args = ap.parse_args()

    one = mask([S])
    all_pairings = pairings()
    ratios = [cost(np.repeat(p, S // 8), one)[1] for p in all_pairings]
    fair = [p for p, r in zip(all_pairings, ratios) if r == 1]
    print(len(all_pairings), "pairings, fair:", fair, "worst:", max(ratios))

    table = []
    for first in range(0, S + 1, 8):
        docs = [d for d in (first, S - first) if d]
        m = mask(docs)
        for name, own in deals(docs).items():
            per, gather, ring = cost(own, m)
            table.append({"boundary": first, "deal": name, "pairs": per, "gather": gather, "ring": ring})
        best = min(cost(np.repeat(p, S // 8), m)[1] for p in all_pairings)
        row = {t["deal"]: (round(t["gather"], 3), round(t["ring"], 3)) for t in table[-4:]}
        print(docs, row, "best pairing", round(best, 3))

    out = {"pairings": len(all_pairings), "fair": fair, "deals": table, "llama3_405b": llama(), "ring_thresholds": thresholds()}
    print(json.dumps({k: out[k] for k in ("llama3_405b", "ring_thresholds")}, indent=1))
    with open(args.out, "w") as f:
        json.dump(out, f, indent=1)


if __name__ == "__main__":
    main()
