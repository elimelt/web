"""Records one attention head of a small real model, for the figure, and checks the note's arithmetic.

The model is the character-level Shakespeare decoder of the decoder-only transformers note
(4 heads, 2 layers, int8 weights). Writes head.json: for 24 characters, the queries and keys of
layer 2, head 4, the head's attention, and the two per-token values that the rules need:
SCFA's hash bucket and SparseK's score.

Run: python3 record.py   (NumPy)
"""

import gzip
import json
import struct
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
LAB = HERE.parents[1] / "deep-learning" / "decoder-only-transformers-experiments"
sys.path.insert(0, str(LAB))
from decoder_lab import BLOCK, ln_fwd, forward, softmax  # noqa: E402

TEXT, LAYER, HEAD, BUCKETS = "Good morrow, my lord. We", 1, 3, 8


def load():
    raw = gzip.decompress((LAB / "figure" / "model.bin.gz").read_bytes())
    V, d, L, H, T, nv = struct.unpack_from("<6I", raw, 4)
    at = 28
    chars = raw[at : at + nv].decode()
    at += nv
    p = {}
    initial = {"wte": (V, d), "wpe": (T, d), "qkv.w": (d, 3 * d), "proj.w": (d, d), "fc.w": (d, 4 * d), "out.w": (4 * d, d)}
    size = {"qkv.b": 3 * d, "fc.b": 4 * d}
    for key in ["wte", "wpe"] + [f"{l}.{n}" for l in range(L) for n in BLOCK] + ["lnf.g", "lnf.b"]:
        name = key.split(".", 1)[1] if key[0].isdigit() else key
        if name in initial:
            r, c = initial[name]
            q = np.frombuffer(raw, np.int8, r * c, at).reshape(r, c)
            s = np.frombuffer(raw, "<f4", c, at + r * c)
            p[key], at = q.astype(np.float64) * s, at + r * c + 4 * c
        else:
            n = size.get(name, d)
            p[key], at = np.frombuffer(raw, "<f4", n, at).astype(np.float64), at + 4 * n
    assert at == len(raw)
    return p, chars, H


def head_input(p, ids, H):
    """What goes into the attention of LAYER: found by running the layers below it."""
    d = p["wte"].shape[1]
    dh = d // H
    x = (p["wte"][ids] + p["wpe"][: len(ids)])[None]
    mask = np.triu(np.ones((len(ids), len(ids)), bool), 1)
    for l in range(LAYER + 1):
        a, _ = ln_fwd(x, p[f"{l}.ln1.g"], p[f"{l}.ln1.b"])
        if l == LAYER:
            return a[0]
        q, k, v = np.split((a @ p[f"{l}.qkv.w"] + p[f"{l}.qkv.b"]).reshape(1, len(ids), 3, H, dh).transpose(2, 0, 3, 1, 4), 3)
        A = softmax(np.where(mask, -np.inf, q[0] @ k[0].transpose(0, 1, 3, 2) / np.sqrt(dh)))
        x = x + (A @ v[0]).transpose(0, 2, 1, 3).reshape(1, len(ids), d) @ p[f"{l}.proj.w"] + p[f"{l}.proj.b"]
        m, _ = ln_fwd(x, p[f"{l}.ln2.g"], p[f"{l}.ln2.b"])
        u = m @ p[f"{l}.fc.w"] + p[f"{l}.fc.b"]
        x = x + 0.5 * u * (1 + np.tanh(np.sqrt(2 / np.pi) * (u + 0.044715 * u**3))) @ p[f"{l}.out.w"] + p[f"{l}.out.b"]


# Each rule returns the scores it computes, as a T x T matrix. Every budget is 8 keys.


def scfa(q, k, bucket, score):
    return np.tril(bucket[:, None] == bucket[None])


def sparsek(q, k, bucket, score, top=4, window=4):
    m = np.zeros((len(q),) * 2, bool)
    for t in range(len(q)):
        m[t, max(0, t + 1 - window) : t + 1] = True
        m[t, sorted(range(max(0, t + 1 - window)), key=lambda i: -score[i])[:top]] = True
    return m


def moa(q, k, bucket, score, first=1, span=7):
    m = np.tril(np.triu(np.ones((len(q),) * 2, bool), 1 - span))
    m[:, :first] = True
    return m


def h2o(q, k, bucket, score, budget=8, recent=4):
    m, total, held = np.zeros((len(q),) * 2, bool), np.zeros(len(q)), []
    for t in range(len(q)):
        held.append(t)
        if len(held) > budget:
            held.remove(min((i for i in held if i <= t - recent), key=lambda i: total[i]))
        total[held] += softmax(q[t] @ k[held].T / np.sqrt(k.shape[1]))
        m[t, held] = True
    return m


def quest(q, k, bucket, score, page=4, pages=2):
    m = np.zeros((len(q),) * 2, bool)
    for t in range(len(q)):
        starts = range(0, t + 1, page)
        bound = {s: np.maximum(q[t] * k[s : min(s + page, t + 1)].min(0), q[t] * k[s : min(s + page, t + 1)].max(0)).sum() for s in starts}
        for s in sorted(starts, key=lambda s: -bound[s])[:pages]:
            m[t, s : min(s + page, t + 1)] = True
    return m


RULES = {"scfa": scfa, "sparsek": sparsek, "moa": moa, "h2o": h2o, "quest": quest}


def main():
    p, chars, H = load()
    ids = np.array([chars.index(c) for c in TEXT])
    T, d = len(ids), p["wte"].shape[1]
    dh = d // H
    a = head_input(p, ids, H)
    w = p[f"{LAYER}.qkv.w"].reshape(d, 3, H, dh)
    b = p[f"{LAYER}.qkv.b"].reshape(3, H, dh)
    q, k = a @ w[:, 0, HEAD] + b[0, HEAD], a @ w[:, 1, HEAD] + b[1, HEAD]
    att = softmax(np.where(np.triu(np.ones((T, T), bool), 1), -np.inf, q @ k.T / np.sqrt(dh)))
    # The same head's map from the model's own forward pass.
    _, maps = forward(p, ids[None], H)
    assert np.abs(att - maps[LAYER][0, HEAD]).max() < 1e-12

    # SCFA: a random rotation, then the nearest of 2n axis directions (Andoni et al., 2015).
    # The bias, the same for every token, is left out: with it the vectors point nearly the same way.
    turn = np.linalg.qr(np.random.default_rng(0).standard_normal((dh, dh)))[0][:, : BUCKETS // 2]
    side = (k - b[1, HEAD]) @ turn
    bucket = np.concatenate([side, -side], -1).argmax(-1)

    # SparseK: the value its scorer has before training, x W_Q W_K^T 1 (normalized), section 3.3 of the paper.
    ws = w[:, 0, HEAD] @ w[:, 1, HEAD].sum(0)
    score = a @ ws / np.linalg.norm(ws)

    # The five rules, replayed here in NumPy as a reference for the figure's own code.
    r = lambda x: np.round(x, 4).tolist()
    q, k, score = np.round(q, 4), np.round(k, 4), np.round(score, 4)
    masks = {name: ["".join(map(str, row)) for row in rule(q, k, bucket, score).astype(int)] for name, rule in RULES.items()}
    (HERE / "masks.json").write_text(json.dumps(masks, indent=1) + "\n")
    (HERE / "head.json").write_text(json.dumps({"text": TEXT, "q": r(q), "k": r(k), "attention": r(att), "bucket": bucket.tolist(), "score": r(score)}, separators=(",", ":")))
    print("buckets", np.bincount(bucket).tolist(), "top scores", [TEXT[i] for i in np.argsort(-score)[:4]])

    # The note's arithmetic: scores for one head over 8,192 tokens.
    n, kept = 8192, 1024
    full, sparse = n * (n + 1) // 2, sum(min(t, kept) for t in range(1, n + 1))
    print(f"{full:,} scores against {sparse:,}, {full / sparse:.1f} times fewer; MoA's four factors multiply to {3.0 * 1.5 * 1.4 * 1.2:.1f}")


main()
