"""Pruning and rounding together, against rounding alone, at the same bytes.

Every pair stores the same number of bits per weight. A pruned matrix keeps
its surviving values at b bits, a one-bit map of where they are, and a 16-bit
scale and zero point per group of 128 weights:

    bits = (1 - s) b + 1 + 32/128        rounding alone: b + 32/128

  4.25 bits   GPTQ INT4    against  SparseGPT 50% + INT6
  3.25 bits   GPTQ INT3    against  SparseGPT 50% + INT4 (any place, and 2:4)
  2.25 bits   GPTQ INT2    against  SparseGPT 75% + INT4

SparseGPT rounds as it prunes: each column is masked, the kept weights are
rounded, and the error of both is moved onto the columns not yet visited, as in
the reference code (github.com/IST-DASLab/sparsegpt, fasterprune with a
quantizer). Both sides use the same grid (asymmetric, groups of 128), the same
statistics X^T X, the same 1% damping and the same text.

usage: python3 combined.py SEED [FIRST_N_CONFIGS]   -> OUT_DIR/combined-SEED.json
Environment as in run.py. Set MODEL_DIR to a folder with base.npz; it is
unpacked once into base/ so that the weights can be memory-mapped.
"""
import json
import os
import sys
import time

import numpy as np

import prune
import run
from run import data, quant, t5

GROUP = 128


def bits_per_weight(kept, value_bits, pruned):
    return kept * value_bits + (1 if pruned else 0) + 32 / GROUP


def sparse_round(W, H, sparsity, bits, percdamp=0.01):
    """prune.sparsegpt_one with rounding of the kept weights. sparsity None
    masks nothing, which is GPTQ; bits None rounds nothing, which is SparseGPT."""
    s, nm = prune._parse(sparsity or 0)
    W = W.T.astype(np.float64).copy()  # [out, in]
    H = np.array(H, dtype=np.float64)
    n = H.shape[0]
    dead = np.diag(H) == 0
    H[dead, dead] = 1
    W[:, dead] = 0
    H[np.diag_indices(n)] += percdamp * np.mean(np.diag(H))
    Hinv = np.linalg.cholesky(np.linalg.inv(H)).T
    M = np.ones_like(W, dtype=bool)
    qmax = None if bits is None else 2**bits - 1
    for i1 in range(0, n, GROUP):
        i2 = min(i1 + GROUP, n)
        W1 = W[:, i1:i2].copy()
        Err1 = np.zeros_like(W1)
        Hinv1 = Hinv[i1:i2, i1:i2]
        d2 = np.diag(Hinv1)[None, :] ** 2
        gone = np.zeros_like(W1, dtype=bool)
        if nm is None:
            k = int(gone.size * s)
            if k:
                gone.ravel()[np.argsort(W1**2 / d2, axis=None, kind="stable")[:k]] = True
        else:  # chosen on the block's starting weights, so the scale can be set
            keep, m = nm
            order = np.argsort((W1**2 / d2).reshape(len(W1), -1, m), axis=2, kind="stable")
            g = gone.reshape(len(W1), -1, m)
            np.put_along_axis(g, order[:, :, : m - keep], True, axis=2)
        if qmax:
            kept = np.where(gone, 0, W1)
            lo, hi = np.minimum(kept.min(1), 0), np.maximum(kept.max(1), 0)
            scale = np.where(hi > lo, (hi - lo) / qmax, 1.0)
            zero = np.rint(-lo / scale)
        for i in range(i2 - i1):
            w = W1[:, i]
            q = w
            if qmax:
                q = (np.clip(np.rint(w / scale) + zero, 0, qmax) - zero) * scale
            q = np.where(gone[:, i], 0, q)
            err = (w - q) / Hinv1[i, i]
            W1[:, i:] -= np.outer(err, Hinv1[i, i:])
            W1[:, i] = q
            Err1[:, i] = err
        W[:, i1:i2] = W1
        M[:, i1:i2] = ~gone
        W[:, i2:] -= Err1 @ Hinv[i1:i2, i2:]
    return W.T.astype(np.float32), M.T


CONFIGS = [  # name, sparsity, bits
    ("gptq", None, 3),
    ("sparsegpt", "0.5", 4),
    ("gptq", None, 2),
    ("sparsegpt", "0.75", 4),
    ("gptq", None, 4),
    ("sparsegpt", "0.5", 6),
    ("sparsegpt", "2:4", 4),
]


def mapped_model():
    """The base model with its weights memory-mapped instead of loaded."""
    folder = os.path.join(run.MODEL_DIR, "base")
    if not os.path.isdir(folder):
        z = np.load(folder + ".npz")
        os.makedirs(folder + ".part", exist_ok=True)
        for k in z.files:
            np.save(os.path.join(folder + ".part", k.replace("/", "|")), z[k])
        os.rename(folder + ".part", folder)

    class Maps(dict):
        files = property(lambda self: list(self))

    maps = Maps({f[:-4].replace("|", "/"): np.load(os.path.join(folder, f), mmap_mode="r") for f in os.listdir(folder)})
    load, np.load = np.load, lambda _: maps
    try:
        return t5.Model("base")
    finally:
        np.load = load


def prepared(seed):
    """The model, the text, the dense model's loss per window, and X^T X of every
    layer's inputs over the calibration text, kept in MODEL_DIR for the next run."""
    d = data.load(run.TEXT_DIR, run.SPM)
    m = mapped_model()
    folder = os.path.join(run.MODEL_DIR, f"stats-{seed}")
    if not os.path.isdir(folder):
        part = f"{folder}.{os.getpid()}"
        os.makedirs(part)
        np.save(os.path.join(part, "dense.npy"), run.window_nll(m, *d["eval"]))
        for key, H in run.calibrate_lowmem(m, d, seed).Hk.items():
            np.save(os.path.join(part, key + ".gram.npy"), H)
        if not os.path.isdir(folder):
            os.rename(part, folder)
    H = {n: np.load(os.path.join(folder, run.share_key(n)[0] + ".gram.npy"), mmap_mode="r") for n in m.W}
    return d, m, np.load(os.path.join(folder, "dense.npy")), H


def main(seed, configs):
    d, m, base, H = prepared(seed)
    res = {"size": "base", "seed": seed, "n_cal": run.N_CAL, "dense": {"eval": run.summarize(base)}, "runs": []}
    print("dense", res["dense"], flush=True)
    nll = {}
    for label, sparsity, bits in configs:
        t = time.time()
        W, kept, total = {}, 0, 0
        for name in m.W:
            W[name], mask = sparse_round(m.W[name], H[name], sparsity, bits)
            kept += int(mask.sum())
            total += mask.size
        m.quant = run.with_weights(m, W)
        row = {"label": label, "sparsity": sparsity, "bits": bits, "kept": kept / total,
               "bits_per_weight": bits_per_weight(kept / total, bits, sparsity is not None)}
        x = nll[sparsity, bits] = run.window_nll(m, *d["eval"])
        row["eval"] = run.summarize(x, base)
        rival = {("0.5", 4): 3, ("2:4", 4): 3, ("0.75", 4): 2, ("0.5", 6): 4}.get((sparsity, bits))
        if rival and (None, rival) in nll:  # paired: against rounding alone at the same bytes
            row["over_gptq"] = run.summarize(x, nll[None, rival])
        m.quant = None
        row["seconds"] = time.time() - t
        res["runs"].append(row)
        print(json.dumps(row), flush=True)
        run.save(f"combined-{seed}", res)


if __name__ == "__main__":
    main(int(sys.argv[1]), CONFIGS[: int(sys.argv[2])] if len(sys.argv) > 2 else CONFIGS)
