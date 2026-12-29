"""Who computes what when a sequence is dealt to GPUs, by counting pairs.

    python3 cp_deals.py --out raw/deals.json

Counts every allowed (query, key) pair from an explicit mask, so nothing here
shares a formula with the figure it checks. Also prints the arithmetic for
Llama 3 405B, the tokens per GPU a ring needs to hide its traffic, and what
the torchtitan post's speeds at a million tokens imply.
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
        # The same with the masked half counted as work.
        "layer_ms_run_whole_square": ms(2 * attention + rest) / run,
        "attention_share_whole_square": {n: 2 * share(n) / (1 + share(n)) for n in (8192, 131072)},
    }


def thresholds():
    """Tokens per GPU from which a fair causal ring hides its transfers."""
    out = {}
    for name, g in (("no sharing", 1), ("8B", 4), ("70B", 8), ("405B", 16)):
        out[name] = {link: 2 * 989e12 / (g * bw) for link, bw in (("nvlink", 450e9), ("network", 50e9))}
        out[name]["network at 0.55"] = 0.55 * out[name]["network"]
    return out


def ulysses_over_gather(gpus, query_heads, key_heads):
    """Received bytes. Past the key heads, each is sent whole to several GPUs."""
    q = query_heads / gpus
    k = key_heads / gpus if gpus <= key_heads else 1
    return (q + k) / key_heads


def million_tokens():
    """Llama 3 8B on 32 H100s, from the tokens per second per GPU that the
    torchtitan post gives: does the ring's traffic explain its loss?"""
    s, gpus, layers, h, params, kv_heads, dh = 2**20, 32, 32, 4096, 8.03e9, 8, 128
    peak, net = 989e12, 50e9
    tps = {"gather": 150, "ring": 70}
    pairs = 12 * layers * h * s  # per token, forward and backward, whole square
    kv = (gpus - 1) / gpus * s * kv_heads * dh * 2 * 2  # 16-bit K and V
    grads = s * kv_heads * dh * 2 * 4  # FP32, all the way round
    step = {k: s / gpus / v for k, v in tps.items()}
    return {
        "mfu_whole_square": {k: v * (6 * params + pairs) / peak for k, v in tps.items()},
        "mfu_unmasked_half": {k: v * (6 * params + pairs / 2) / peak for k, v in tps.items()},
        "step_s": step,
        "lost_per_layer_s": (step["ring"] - step["gather"]) / layers,
        "ring_traffic_per_layer_s": (2 * kv + grads) / net,
    }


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
    out["ulysses_over_gather"] = {"8B on 4": ulysses_over_gather(4, 32, 8), "8B on 8": ulysses_over_gather(8, 32, 8), "8B on 16": ulysses_over_gather(16, 32, 8), "405B, 8 by 16": ulysses_over_gather(16, 16, 1)}
    out["million_tokens"] = million_tokens()
    print(json.dumps({k: out[k] for k in ("llama3_405b", "ring_thresholds", "ulysses_over_gather", "million_tokens")}, indent=1))
    with open(args.out, "w") as f:
        json.dump(out, f, indent=1)


if __name__ == "__main__":
    main()
