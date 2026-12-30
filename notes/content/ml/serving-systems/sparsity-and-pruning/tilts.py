"""Which cut the whole model prefers, and what its sample text does to it.

  angles   half of every output's weights removed by the score of the first
           figure, cos(a) log|w| + sin(a) log(rms of its input), at several
           tilts: 0 is magnitude, 45 is Wanda, 90 removes the same inputs from
           every output of a layer
  loud     where Wanda's gain comes from. "spared" is magnitude, but no weight
           on an input louder than 10 times the layer's median is removed.
           "capped" is Wanda with every input's size capped there
  sample   Wanda and SparseGPT with statistics from Shakespeare instead of Go
           blog posts, both scored on both kinds of text

usage: python3 tilts.py STAGE     -> OUT_DIR/tilts-STAGE.json
       python3 tilts.py collect   -> tilts.json here, all three in one file
Environment as in combined.py. Statistics are from calibration sample 0.
"""
import json
import os
import sys
import time

import numpy as np

import prune
import run
from combined import mapped_model
from run import data, quant

LOUD = 10


def tilt_score(W, rms, degrees):
    a = np.deg2rad(degrees)
    return np.cos(a) * np.log(np.maximum(np.abs(W), 1e-30)) + np.sin(a) * np.log(np.maximum(rms, 1e-30))[:, None]


def cut(W, S):
    return np.where(prune.mask_from_score(S, "0.5"), W, 0).astype(W.dtype)


def sizes(m, d):
    """Root mean square of every linear layer's inputs, kept in MODEL_DIR."""
    path = os.path.join(run.MODEL_DIR, "rms.npz")
    if not os.path.exists(path):
        rec = run.calibrate(m, d, 0)
        np.savez(path, **{n: np.sqrt(rec.sumsq[n] / rec.count[n]) for n in m.W})
    z = np.load(path)
    return {n: z[n] for n in z.files}


def shakespeare_sample(d, n=run.N_CAL, seed=0):
    """Windows of Shakespeare that the test set does not hold."""
    sp = data.spm.SentencePieceProcessor(model_file=run.SPM)
    inputs, targets = data._arrays(data._windows(sp, json.load(open(f"{run.TEXT_DIR}/shakespeare.json"))))
    test = {tuple(r) for r in d["shakespeare"][0]}
    free = [i for i in range(len(inputs)) if tuple(inputs[i]) not in test]
    pick = np.random.default_rng(seed).choice(free, size=n, replace=False)
    return inputs[pick], targets[pick]


def main(stage):
    if stage == "collect":
        out = {}
        for k in ("angles", "loud", "sample"):
            with open(f"{run.OUT}/tilts-{k}.json") as f:
                out[k] = json.load(f)
        with open(os.path.join(run.HERE, "tilts.json"), "w") as f:
            json.dump(out, f, indent=1)
        return
    d, m = data.load(run.TEXT_DIR, run.SPM), mapped_model()
    sets = ("eval", "shakespeare") if stage == "sample" else ("eval",)
    base = {s: run.window_nll(m, *d[s]) for s in sets}
    res = {"size": "base", "dense": {s: run.summarize(base[s]) for s in sets}, "runs": []}
    print(res["dense"], flush=True)

    def score(label, W, **extra):
        t = time.time()
        row = {"label": label, **extra, "density": prune.density(W), **run.evaluate(m, W, d, base, sets)}
        res["runs"].append({**row, "seconds": time.time() - t})
        print(json.dumps(res["runs"][-1]), flush=True)
        run.save(f"tilts-{stage}", res)

    if stage == "angles":
        rms = sizes(m, d)
        for a in (90, 45, 0, 60, 30):
            score("tilt", {n: cut(w, tilt_score(w, rms[n], a)) for n, w in m.W.items()}, degrees=a)
    if stage == "loud":
        rms = sizes(m, d)
        top = {n: LOUD * np.median(r) for n, r in rms.items()}
        count = {"loud_inputs": int(sum((rms[n] > top[n]).sum() for n in m.W)), "inputs": int(sum(len(r) for r in rms.values()))}
        score("spared", {n: cut(w, np.where((rms[n] > top[n])[:, None], 1e30, np.abs(w))) for n, w in m.W.items()}, **count)
        score("capped", {n: cut(w, np.abs(w) * np.minimum(rms[n], top[n])[:, None]) for n, w in m.W.items()}, **count)
    if stage == "sample":
        rec = quant.Recorder(hessian=True)
        q = run.with_weights(m, {})
        q.record = rec
        m.quant = q
        run.window_nll(m, *shakespeare_sample(d))
        m.quant = None
        score("wanda", prune.prune_all(m, "wanda", "0.5", "output", rec), sampled="shakespeare")
        score("sparsegpt", prune.prune_all(m, "sparsegpt", "0.5", rec=rec), sampled="shakespeare")


if __name__ == "__main__":
    main(sys.argv[1])
