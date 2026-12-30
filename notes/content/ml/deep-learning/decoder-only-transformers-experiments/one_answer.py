"""Two questions about the model trained without a mask, answered by training again.

Did the positions before the last ever learn to guess? `forget` repeats that
training and records, on the way, the loss of the last guess in texts of 40, 63
and 64 letters. Is 2.34 at the last letter the price of having one real guess in
a window? `last` trains with the mask but grades only the last letter.

Same model, text, batches and schedule as decoder_lab.py. Every run writes its
own file in one-answer/.

  python one_answer.py forget --seed 0 --data input.txt
  python one_answer.py last --seed 0 --data input.txt
  python one_answer.py slide --weights DIR --data input.txt
"""

import argparse
import json
from pathlib import Path

import numpy as np

import decoder_lab as D
from lookahead import H, T, losses, weights

OUT = Path(__file__).parent / "one-answer"
LOOK = [100, 200, 300, 400, 500, 600, 700, 800, 1000, 2000, 3000]


def last_only(pr, Y):
    """Probabilities that make backward() grade the last letter alone, at the weight of a whole window."""
    q = np.zeros_like(pr)
    np.put_along_axis(q, Y[..., None], 1.0, -1)
    q[:, -1] = Y.shape[1] * pr[:, -1]
    q[np.arange(len(Y)), -1, Y[:, -1]] -= Y.shape[1] - 1
    return q


def train(kind, seed, data, stop):
    rng = np.random.default_rng(seed)
    tr, val, chars = D.load(data)
    p = D.init_params(len(chars), 64, 2, T, rng)
    m = {k: np.zeros_like(v) for k, v in p.items()}
    v2 = {k: np.zeros_like(v) for k, v in p.items()}
    causal = kind == "last"
    rec = []
    for step in range(1, stop + 1):
        st = rng.integers(0, len(tr) - T - 1, 32)
        X = np.stack([tr[s:s + T] for s in st])
        Y = np.stack([tr[s + 1:s + T + 1] for s in st])
        logits, fc = D.forward(p, X, H, cache=True, causal=causal)
        _, pr = D.xent(logits, Y)
        g = D.backward(p, fc, last_only(pr, Y) if causal else pr, Y)
        gn = float(np.sqrt(sum((x.astype(np.float64) ** 2).sum() for x in g.values())))
        scale = min(1.0, 5.0 / gn)
        lr = 2e-3 * min(1.0, step / 100) * 0.5 * (1 + np.cos(np.pi * step / 3000))
        for k in p:
            gk = g[k] * scale
            m[k] = 0.9 * m[k] + (1 - 0.9) * gk
            v2[k] = 0.999 * v2[k] + (1 - 0.999) * gk * gk
            p[k] -= (lr * (m[k] / (1 - 0.9 ** step)) / (np.sqrt(v2[k] / (1 - 0.999 ** step)) + 1e-8)).astype(p[k].dtype)
        if step in LOOK:
            rec.append({"step": step, **{f"last_of_{n}": round(float(losses(p, val, n, causal)[:, -1].mean()), 3) for n in (40, 63, 64)}})
            print(kind, seed, rec[-1], flush=True)
    return rec


def slide(folder, data):
    """How many of the 63 letters that stay keep their keys when a full window moves on by one letter."""
    p = weights(Path(folder) / "causal-s0.npz")
    _, val, _ = D.load(data)
    a, b = (D.forward(p, val[None, i:i + T], H, cache=True)[1][1] for i in (0, 1))
    return {"kept_of_63": [int((u[3][0][:, 1:] == v[3][0][:, :-1]).all((0, 2)).sum()) for u, v in zip(a, b)]}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("what", choices=["forget", "last", "slide"])
    ap.add_argument("--seed", type=int, default=0)
    ap.add_argument("--stop", type=int, default=3000)
    ap.add_argument("--data", default="input.txt")
    ap.add_argument("--weights")
    a = ap.parse_args()
    OUT.mkdir(exist_ok=True)
    if a.what == "slide":
        name, got = "slide", slide(a.weights, a.data)
        print(got)
    else:
        name, got = f"{a.what}-s{a.seed}", train(a.what, a.seed, a.data, a.stop)
    (OUT / f"{name}.json").write_text(json.dumps(got, indent=1) + "\n")


if __name__ == "__main__":
    main()
