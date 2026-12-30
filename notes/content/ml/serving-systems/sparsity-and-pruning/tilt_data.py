"""Data and reference values for the figure with the tilting cut: one output of
the first feed-forward matrix of encoder layer 8, T5 v1.1 base (768 inputs,
2,048 outputs). A weight's score is

    cos(a) log|w| + sin(a) log(rms of its input)

so a = 0 ranks by magnitude, a = 45 degrees by Wanda's |w| ||x||, and a = 90 by
the input alone. The lower half is removed and the output, over 64 evaluation
windows of 129 tokens, is compared with the untouched one: the norm of the
difference over the norm of the output. Input sizes come from the calibration
text, so no token is used for both.

The output drawn is the one whose errors at 0, 45 and 90 degrees lie closest to
the medians over all 2,048. The same three cuts are also tried on every encoder
matrix, to see whether the layer drawn is a typical one.

usage: python3 tilt_data.py   -> tilt.json (for the page), tilt-check.json
Environment as in combined.py.
"""
import base64
import json
import os

import numpy as np

import prune
import run
from combined import mapped_model
from run import data, quant
from tilts import sizes, tilt_score

HERE = os.path.dirname(os.path.abspath(__file__))
LAYER = "enc.8.ffn.wi_0"


def errors(W, H, rms, degrees):
    """Relative error of every output, from the inputs' products H = X^T X."""
    gone = np.where(prune.mask_from_score(tilt_score(W, rms, degrees), "0.5"), 0, W)
    return np.sqrt(np.einsum("ij,ij->j", gone, H @ gone) / np.einsum("ij,ij->j", W, H @ W))


class Watch(quant.Quantizer):
    """Runs the released weights and collects X^T X of every encoder input, how
    often the loudest one is quiet, and the inputs of LAYER themselves."""

    def __init__(self, rms):
        super().__init__()
        self.rms, self.H, self.quiet, self.X = rms, {}, {}, []

    def linear(self, model, name, x):
        key, first = run.share_key(name)
        if first:
            f = x.reshape(-1, x.shape[-1]).astype(np.float64)
            top = int(np.argmax(self.rms[name]))
            self.H[key] = self.H.get(key, 0) + f.T @ f
            self.quiet.setdefault(key, []).append(np.abs(f[:, top]) < self.rms[name][top] / 10)
            if key == run.share_key(LAYER)[0]:
                self.X.append(f)
        return x @ model.W[name]


if __name__ == "__main__":
    d, m = data.load(run.TEXT_DIR, run.SPM), mapped_model()
    rms = sizes(m, d)
    m.quant = seen = Watch(rms)
    ids = d["eval"][0][::4]
    for s in range(0, len(ids), 16):
        m.encode(ids[s : s + 16])
    b64 = lambda a: base64.b64encode(a.tobytes()).decode()
    W, r = m.W[LAYER].astype(np.float64), rms[LAYER].astype("<f2").astype(np.float64)
    X = np.concatenate(seen.X)
    H = seen.H[run.share_key(LAYER)[0]]
    table = {a: errors(W, H, r, a) for a in range(0, 91, 5)}
    median = {a: float(np.median(v)) for a, v in table.items()}
    j = int(np.argmin(sum((np.log(table[a]) - np.log(median[a])) ** 2 for a in (0, 45, 90))))
    w = W[:, j]
    off = [float(errors(w[:, None], H, r, a)[0]) for a in range(91)]
    w16 = (w.astype(np.float32).view(np.uint32) >> 16).astype("<u2")
    assert np.array_equal((w16.astype(np.uint32) << 16).view(np.float32), w.astype(np.float32))  # bfloat16 already
    json.dump({"w_bf16": b64(w16), "rms_f16": b64(r.astype("<f2")), "off": [round(v, 4) for v in off]},
              open(os.path.join(HERE, "tilt.json"), "w"), separators=(",", ":"))

    y, cases = X @ w, []
    for a in (0, 20, 45, 70, 90):  # once more without H, on the tokens themselves
        keep = prune.mask_from_score(tilt_score(w[:, None], r, a), "0.5")[:, 0]
        cases.append({"degrees": a, "off": float(np.linalg.norm(X[:, ~keep] @ w[~keep]) / np.linalg.norm(y)),
                      "kept": "".join("01"[int(k)] for k in keep)})
    loudest = np.argsort(-r)[:5]
    matrices = {}
    for name in (n for n in m.W if n.startswith("enc.")):
        key, _ = run.share_key(name)
        G = seen.H[key]
        top = int(np.argmax(rms[name]))
        matrices[name] = {**{str(a): float(np.median(errors(m.W[name].astype(np.float64), G, rms[name], a))) for a in (0, 45, 90)},
                          "loudest_over_median": float(rms[name][top] / np.median(rms[name])),
                          "loudest_seldom": float(np.concatenate(seen.quiet[key]).mean())}
    out = {"layer": LAYER, "output": j, "tokens": len(X), "cases": cases,
           "median_over_outputs": median,
           "outputs_better_at_45_than_0": float((table[45] < table[0]).mean()),
           "outputs_better_at_0_than_90": float((table[0] < table[90]).mean()),
           "loudest_inputs": [{"input": int(i), "rms": float(r[i]), "over_median": float(r[i] / np.median(r)),
                               "tokens_above_a_third": float((np.abs(X[:, i]) > r[i] / 3).mean()), "weight": float(w[i]),
                               "smaller_than": float((np.abs(w) > abs(w[i])).mean())} for i in loudest],
           "matrices": matrices}
    json.dump(out, open(os.path.join(HERE, "tilt-check.json"), "w"), indent=1)
    print(json.dumps({k: v for k, v in out.items() if k not in ("cases", "matrices")}, indent=1))
    for k, v in matrices.items():
        print(k, {a: round(b, 3) for a, b in v.items()})
