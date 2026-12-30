"""Who shares a scale: every number the note quotes about the recorded layer.

Input is outlier-layer.json (24 tokens x 2,048 inputs of encoder layer 8's
feed-forward output projection in T5 v1.1 base, and 16 of its 768 output
columns). Unless a function says otherwise the weights are exact, so the error
comes from rounding the inputs alone.

usage: python3 shared_scales.py          # prints, and writes shared-scales.json
"""
import base64
import json
from pathlib import Path

import numpy as np

from quant import quant_fp8, quant_weight, round_e4m3

HERE = Path(__file__).parent
d = json.loads((HERE / "outlier-layer.json").read_text())
half = lambda s: np.frombuffer(base64.b64decode(s), "<f2").astype(np.float64)
bf16 = lambda s: (np.frombuffer(base64.b64decode(s), "<u2").astype(np.uint32) << 16).view(np.float32).astype(np.float64)
T, N = len(d["tokens"]), d["n_in"]
X = half(d["x_f16"]).reshape(T, N)
W = bf16(d["w_bf16"]).reshape(N, -1)
CAL, WROW = half(d["cal_absmax_f16"]), bf16(d["w_rowmax_bf16"])
Y = X @ W
LOUD = np.abs(X).max(1) > 1000
THE, COMMA = np.flatnonzero(LOUD)
CH = int(np.abs(X[COMMA]).argmax())


def rounded(x, words, channels, fmt="int8"):
    """Round x with one scale per tile of words x channels."""
    t = x.reshape(T // words, words, N // channels, channels)
    top = np.abs(t).max((1, 3), keepdims=True)
    codes = {"int8": 127, "int4": 7, "fp8": 448}[fmt]
    s = np.where(top > 0, top, 1) / codes
    q = round_e4m3(t / s) if fmt == "fp8" else np.rint(t / s)
    return (q * s).reshape(T, N)


def errors(yq):
    """Per token: size of (rounded output - exact output) over size of the exact output."""
    return np.linalg.norm(yq - Y, axis=1) / np.linalg.norm(Y, axis=1)


def report(e):
    return {"quiet": float(e[~LOUD].mean()), "quiet_worst": float(e[~LOUD].max()), "the": float(e[THE]), "comma": float(e[COMMA])}


out = {"loud": [[d["tokens"][t], int(t), CH, float(X[t, CH])] for t in (THE, COMMA)], "median": float(np.median(np.abs(X)))}
one = rounded(X, T, N)
out["one_scale"] = {"step": float(np.abs(X).max() / 127), "left_quiet": int((one[~LOUD] != 0).sum()), "quiet_numbers": int(X[~LOUD].size),
                    "left_all": int((one != 0).sum())}
# Every way the figure can cut, in both formats.
WORDS = [24, 12, 8, 6, 4, 3, 2, 1]
CHANNELS = [2**k for k in range(11, -1, -1)]
out["tiles"] = [{"fmt": f, "words": w, "channels": c, "scales": T // w * N // c, "error": errors(rounded(X, w, c, f) @ W).tolist()}
                for f in ("int8", "fp8") for w in WORDS for c in CHANNELS]
ok = [t for t in out["tiles"] if t["fmt"] == "int8" and max(t["error"]) < 0.1]
out["fewest_under_10"] = {k: v for k, v in min(ok, key=lambda t: t["scales"]).items() if k != "error"}
# The loudest numbers kept exactly, the rest under one scale.
M = X.copy()
out["taken_out"] = []
for k in range(17):
    out["taken_out"].append({"n": k, **report(errors((rounded(M, T, N) + X - M) @ W))})
    M.flat[np.abs(M).argmax()] = 0
# Clip instead: everything beyond c is stored as c.
out["clip"] = [{"at": c, **report(errors(np.clip(np.rint(X / (c / 127)), -127, 127) * c / 127 @ W))} for c in (2164, 500, 100, 30)]
# Zeroed inputs under one scale, by format (FP4 E2M1: 0, .5, 1, 1.5, 2, 3, 4, 6).
top = np.abs(X).max()
first = {"int8": top / 127, "fp8": top / 448 * 2**-9, "int4": top / 7, "fp4": top / 12}
out["zeroed"] = {f: {"first_code": float(s), "share": float(((np.abs(X) <= s / 2) & (X != 0)).mean())} for f, s in first.items()}
# Weights in INT8, one scale per output column, inputs exact. Then channel CH's weights multiplied by k before rounding, divided after.
out["weights"] = []
for bits, gran, sym in ((8, "channel", True), (4, 128, False)):
    for k in (1, 4, 16, 64, 256):
        Z = W.copy()
        Z[CH] *= k
        Q = quant_weight(Z, bits, gran, sym)
        Q[CH] /= k
        out["weights"].append({"bits": bits, "gran": gran, "times": k, **report(errors(X @ Q))})
block = W[CH // 128 * 128:][:128]  # the block of 128 that holds channel CH, in each output column
out["int4_block"] = {"smallest_step": float((block.max(0) - block.min(0)).min() / 15), "not_zero": int(np.count_nonzero(quant_weight(W, 4, 128, False)[CH]))}
out["channel_weight_max"] = float(np.abs(W[CH]).max())
out["column_max"] = [float(np.abs(W).max(0).min()), float(np.abs(W).max(0).max())]
loud_part = np.abs(X[COMMA, CH]) * np.linalg.norm(W[CH])
out["comma"] = {"loud number's part": float(loud_part), "everything else": float(np.linalg.norm(Y[COMMA] - X[COMMA, CH] * W[CH])),
                "result": float(np.linalg.norm(Y[COMMA]))}
out["weights_one_scale"] = {b: float((np.abs(W) < np.abs(W).max() / (2 ** (b - 1) - 1) / 2).mean()) for b in (8, 4)}
# Methods with INT8 weights too (one scale per output column), one input scale per word.
w8 = lambda Wm: quant_weight(Wm, 8, "channel")
out["methods"] = {"per matrix": report(errors(rounded(X, T, N) @ w8(W))), "per word": report(errors(rounded(X, 1, N) @ w8(W))),
                  "FP8 per matrix": report(errors(rounded(X, T, N, "fp8") @ quant_fp8(W, axis=0)))}
keep = ~np.any(np.abs(X) >= 6, axis=0)
Xq, Wq = X.copy(), W.copy()
Xq[:, ~keep] = 0
Xq = rounded(Xq, 1, N)
Xq[:, ~keep] = X[:, ~keep]
Wq[keep] = w8(W[keep])
out["methods"]["LLM.int8(), threshold 6"] = {"float_channels": int((~keep).sum()), **report(errors(Xq @ Wq))}
for a in (0.5, 0.8):
    s = np.maximum(CAL, 1e-5) ** a / np.maximum(WROW, 1e-5) ** (1 - a)
    out["methods"][f"SmoothQuant, alpha {a}"] = report(errors(rounded(X / s, 1, N) @ w8(W * s[:, None])))
H = np.ones((1, 1))
while len(H) < N:
    H = np.block([[H, H], [H, -H]])
R = H * np.random.default_rng(0).choice([-1, 1], N)[:, None] / np.sqrt(N)
out["rotation"] = {"comma_largest": float(np.abs(X[COMMA] @ R).max()), "exact_weights": report(errors(rounded(X @ R, 1, N) @ (R.T @ W))),
                   "int8_weights": report(errors(rounded(X @ R, 1, N) @ w8(R.T @ W)))}
# Rounding by hand: two weights of 1.4 on whole numbers.
pair, near, mixed = np.array([1.4, 1.4]), np.array([1.0, 1.0]), np.array([1.0, 2.0])
out["two_weights"] = {f"x = {x}": {"exact": float(pair @ x), "nearest": float(near @ x), "one up": float(mixed @ x)} for x in ([1, 1], [1, -1])}

plain = lambda v: round(v, 6) if isinstance(v, float) else [plain(x) for x in v] if isinstance(v, list) else {k: plain(x) for k, x in v.items()} if isinstance(v, dict) else v
(HERE / "shared-scales.json").write_text(json.dumps(plain(out)) + "\n")
for k, v in out.items():
    if k == "tiles":
        for t in v:
            if (t["words"], t["channels"]) in ((24, 2048), (1, 2048), (1, 128), (1, 32), (1, 16), (24, 4), (24, 1)):
                print(t["fmt"], t["words"], "x", t["channels"], "scales", t["scales"], report(np.array(t["error"])))
    elif isinstance(v, list) and isinstance(v[0], dict):
        print(k, *v, sep="\n  ")
    else:
        print(k, v)
