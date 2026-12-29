"""Packs the two seed-0 models for the figure and records what NumPy gets from them.

  python figure_data.py --weights DIR --data input.txt

Writes letter-loss/causal.bin and none.bin (matrices rounded to int8 with one
scale a column, about 119 KB each), reference.json (losses in float64 from the
same rounded weights, which the figure's tests compare with) and rounding.json
(what the rounding does to the loss on the held-out text), and the figure's own
passages.json and opening.json.
"""

import argparse
import json
import struct
from pathlib import Path

import numpy as np

import decoder_lab as D
from lookahead import H, T, losses, weights

HERE = Path(__file__).parent / "letter-loss"
FIGURE = Path(__file__).parents[4] / "src/figures/ml/deep-learning/decoder-only-transformers/letter-loss"
STARTS = [11143, 60696, 47873, 23544, 7524, 73148]  # passages of the held-out tenth, 65 letters each


def pack(p, chars):
    vocab = "".join(chars).encode()
    d, L = p["wte"].shape[1], D.n_layers(p)
    out = bytearray(b"DECT" + struct.pack("<6I", len(chars), d, L, H, T, len(vocab)) + vocab)
    rounded = {}
    for k in ["wte", "wpe"] + [f"{l}.{n}" for l in range(L) for n in D.BLOCK] + ["lnf.g", "lnf.b"]:
        w = p[k].astype("<f4")
        if w.ndim == 2:
            q, s = D.quantize(w)
            out += q.tobytes() + s.astype("<f4").tobytes()
            rounded[k] = q.astype(np.float64) * s
        else:
            out += w.tobytes()
            rounded[k] = w.astype(np.float64)
    return bytes(out), rounded


def one(p, ids, causal):
    logits, _ = D.forward(p, ids[None, :-1], H, causal=causal)
    pr = D.softmax(logits[0])
    return -np.log(pr[np.arange(len(ids) - 1), ids[1:]])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--weights", required=True)
    ap.add_argument("--data", default="input.txt")
    a = ap.parse_args()
    _, val, chars = D.load(a.data)
    HERE.mkdir(exist_ok=True)
    reference, rounding = [], {}
    texts = ["".join(chars[i] for i in val[s:s + T + 1]) for s in STARTS]
    opening = {"text": texts[0]}
    for name, causal in (("causal", True), ("none", False)):
        p = weights(Path(a.weights) / f"{name}-s0.npz")
        data, small = pack(p, chars)
        (HERE / f"{name}.bin").write_bytes(data)
        rounding[name] = {
            "before": float(losses(p, val, T, causal).mean()),
            "after": float(losses(small, val, T, causal).mean()),
        }
        opening["masked" if causal else "open"] = one(small, np.array([chars.index(c) for c in texts[0]]), causal).round(4).tolist()
        for text in texts[:3]:
            for n in (65, 64, 40, 2):
                ids = np.array([chars.index(c) for c in text[:n]])
                for mask in (True, False):
                    reference.append({"model": name, "causal": mask, "text": text[:n], "loss": one(small, ids, mask).round(9).tolist()})
    (HERE / "reference.json").write_text(json.dumps(reference) + "\n")
    (HERE / "rounding.json").write_text(json.dumps(rounding, indent=1) + "\n")
    (FIGURE / "opening.json").write_text(json.dumps(opening) + "\n")
    (FIGURE / "passages.json").write_text(json.dumps(texts, indent=1) + "\n")
    print(rounding)


if __name__ == "__main__":
    main()
