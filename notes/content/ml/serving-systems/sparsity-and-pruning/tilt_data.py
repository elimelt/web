"""Data and reference values for the figure with the tilting cut: one output
(column 0) of the feed-forward output projection of encoder layer 8, T5 v1.1
base, taken from the recorded layer the older figure used. A weight's score is

    cos(a) log|w| + sin(a) log(rms of its input)

so a = 0 ranks by magnitude, a = 45 degrees by Wanda's |w| ||x||, and a = 90 by
the input alone. The lowest share is removed and the output, over 24 recorded
tokens, is compared with the untouched one.

usage: python3 tilt_data.py  -> tilt.json (for the page), tilt-check.json
"""
import base64
import json
import os

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
Q = json.load(open(os.path.join(HERE, "..", "quantization", "outlier-layer.json")))
P = json.load(open(os.path.join(HERE, "prune-layer.json")))
N, C, COLUMN = Q["n_in"], len(Q["cols"]), 0

w16 = np.frombuffer(base64.b64decode(Q["w_bf16"]), dtype="<u2").reshape(N, C)
rms16 = np.array(P["rms_f16"], dtype="<f2")
X = np.frombuffer(base64.b64decode(Q["x_f16"]), dtype="<f2").reshape(-1, N).astype(np.float64)
W = (w16.astype(np.uint32) << 16).view(np.float32).astype(np.float64)
rms = rms16.astype(np.float64)


def keep_mask(w, degrees, share):
    a = np.deg2rad(degrees)
    S = np.cos(a) * np.log(np.abs(w)) + np.sin(a) * np.log(rms)
    keep = np.ones(N, dtype=bool)
    keep[np.argsort(S, kind="stable")[: int(N * share)]] = False
    return keep


def off_by(w, keep):
    y = X @ w
    return float(np.linalg.norm(X @ np.where(keep, w, 0) - y) / np.linalg.norm(y))


if __name__ == "__main__":
    b64 = lambda a: base64.b64encode(a.tobytes()).decode()
    page = {"tokens": Q["tokens"], "x_f16": Q["x_f16"], "w_bf16": b64(w16[:, COLUMN].copy()), "rms_f16": b64(rms16)}
    json.dump(page, open(os.path.join(HERE, "tilt.json"), "w"), separators=(",", ":"), ensure_ascii=False)
    w = W[:, COLUMN]
    loud = int(np.argmax(rms))
    cases = []
    for share in (0.2, 0.5, 0.8, 0.95):
        for degrees in (0, 7, 20, 23, 45, 60, 90):
            keep = keep_mask(w, degrees, share)
            cases.append({"degrees": degrees, "share": share, "off": off_by(w, keep), "loud_kept": bool(keep[loud])})
    order = np.argsort(np.abs(w), kind="stable")[: N // 2]
    only, rest = np.ones(N, bool), np.ones(N, bool)
    only[loud] = False
    rest[order[order != loud]] = False
    # the same tilts for all 16 recorded outputs, to see whether one output misleads
    every = {str(d): [off_by(W[:, c], keep_mask(W[:, c], d, 0.5)) for c in range(C)] for d in range(0, 91, 5)}
    out = {
        "loud_channel": loud, "loud_weight": float(w[loud]), "loud_smaller_than": float((np.abs(w) > abs(w[loud])).mean()),
        "off_removing_only_it": off_by(w, only), "off_removing_the_others": off_by(w, rest), "others": int((~rest).sum()),
        "cases": cases, "all_outputs_at_half": every,
        "median_output": {d: float(np.median(v)) for d, v in every.items()},
    }
    json.dump(out, open(os.path.join(HERE, "tilt-check.json"), "w"), indent=1)
    print({k: v for k, v in out.items() if k not in ("cases", "all_outputs_at_half")})
    print("weights equal to zero:", int((w == 0).sum()), " inputs with zero rms:", int((rms == 0).sum()))
