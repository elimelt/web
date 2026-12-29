"""What a decoder learns when its mask is left out, and what the mask is worth.

Reads the weights that decoder_lab.py saves for the two runs of seed 0 (and, if
present, 1 and 2), and writes lookahead.json with every number the note prints
about them. Losses are nats per letter on the held-out tenth of tinyshakespeare.

  python lookahead.py --weights DIR --data input.txt --out lookahead.json

DIR holds causal-s0.npz, none-s0.npz and so on.
"""

import argparse
import json
from pathlib import Path

import numpy as np

import decoder_lab as D

H = 4
T = 64
PROMPT = "First Citizen:\n"


def weights(path):
    z = np.load(path)
    return {k: z[k] for k in z.files if k not in ("heads", "chars")}


def losses(p, text, n, causal, stride=T, batch=256):
    """Loss at each of the n positions of every window text[a:a+n]."""
    out = []
    starts = range(0, len(text) - T - 1, stride)
    X = np.stack([text[a:a + n] for a in starts])
    Y = np.stack([text[a + 1:a + n + 1] for a in starts])
    for i in range(0, len(X), batch):
        logits, _ = D.forward(p, X[i:i + batch], H, causal=causal)
        pr = D.softmax(logits.astype(np.float64))
        out.append(-np.log(np.take_along_axis(pr, Y[i:i + batch, :, None], -1)[..., 0]))
    return np.concatenate(out)


def repeats(p, text, n, causal):
    """Share of windows of n letters after which the likeliest guess is the last letter read, once more."""
    X = np.stack([text[a:a + n] for a in range(0, len(text) - T - 1, T)])
    logits, _ = D.forward(p, X, H, causal=causal)
    return float((logits[:, -1].argmax(-1) == X[:, -1]).mean())


def counted(train, val, V):
    """Loss of guessing from letter counts, and from counts after the last letter."""
    one = np.bincount(train, minlength=V) + 1.0
    two = np.ones((V, V))
    np.add.at(two, (train[:-1], train[1:]), 1)
    one, two = one / one.sum(), two / two.sum(1, keepdims=True)
    return float(-np.log(one[val]).mean()), float(-np.log(two[val[:-1], val[1:]]).mean())


def write(p, chars, causal, length, seed, temp=0.8):
    """Samples a continuation, reading the last 64 letters again for every one."""
    rng = np.random.default_rng(seed)
    ids = [chars.index(c) for c in PROMPT]
    while len(ids) < length:
        logits, _ = D.forward(p, np.array([ids[-T:]]), H, causal=causal)
        q = D.softmax(logits[0, -1].astype(np.float64) / temp)
        ids.append(int(rng.choice(len(q), p=q)))
    return "".join(chars[i] for i in ids[len(PROMPT):])


def changed_keys(p, text, causal):
    """Per layer, how many of 40 stored keys and values survive a 41st letter bit for bit."""
    def kv(x):
        _, c = D.forward(p, x[None], H, cache=True, causal=causal)
        return [np.concatenate([layer[3], layer[4]], -1)[0] for layer in c[1]]
    a, b = kv(text[:40]), kv(text[:41])
    return [int((u == v[:, :40]).all((0, 2)).sum()) for u, v in zip(a, b)]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--weights", required=True)
    ap.add_argument("--data", default="input.txt")
    ap.add_argument("--out", default="lookahead.json")
    a = ap.parse_args()
    train, val, chars = D.load(a.data)
    out = {"counts": dict(zip(("letter", "pair"), counted(train, val, len(chars))))}
    for name, causal in (("causal", True), ("none", False)):
        for seed in (0, 1, 2):
            f = Path(a.weights) / f"{name}-s{seed}.npz"
            if not f.exists():
                continue
            p = weights(f)
            by_pos = losses(p, val, T, causal)
            r = out[f"{name}-s{seed}"] = {
                "mean": float(by_pos.mean()),
                "first63": float(by_pos[:, :-1].mean()),
                "last": float(by_pos[:, -1].mean()),
                "by_position": np.round(by_pos.mean(0), 4).tolist(),
                "windows": len(by_pos),
            }
            if not causal:
                r["mask_put_back"] = float(losses(p, val, T, True).mean())
            r["last_of_n"] = {n: float(losses(p, val, n, causal)[:, -1].mean()) for n in (8, 15, 16, 24, 32, 48, 56, 60, 62, 63, 64)}
            r["repeats"] = {n: repeats(p, val, n, causal) for n in (16, 32, 48, 63, 64)}
            r["last_of_1_to_63"] = float(np.mean([losses(p, val, n, causal)[:, -1].mean() for n in range(1, 64)]))
            r["others_of_n"] = {n: float(losses(p, val, n, causal)[:, :-1].mean()) for n in (8, 16, 32, 48, 60, 63, 64)}
            r["kept_of_40"] = [min(changed_keys(p, val[i:i + 41], causal)[l] for i in range(0, 4100, 41)) for l in range(2)]
            r["kept_of_40_most"] = [max(changed_keys(p, val[i:i + 41], causal)[l] for i in range(0, 4100, 41)) for l in range(2)]
            r["samples"] = [write(p, chars, causal, T + 100, s) for s in range(3)]
            if not causal:
                r["samples_mask_put_back"] = [write(p, chars, True, T, s) for s in range(3)]
                _, maps = D.forward(p, np.stack([val[i:i + T] for i in range(0, 256 * T, T)]), H, causal=False)
                nxt = maps[:, :, :, np.arange(T - 1), np.arange(1, T)].mean((1, 3))
                r["attention_on_next"] = np.round(nxt, 3).tolist()
            print(name, seed, {k: v for k, v in r.items() if k != "by_position"}, flush=True)
    Path(a.out).write_text(json.dumps(out, indent=1) + "\n")


if __name__ == "__main__":
    main()
