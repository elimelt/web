"""What each pattern of zeros costs the model, on the same layers: half the
weights of every feed-forward layer of T5 v1.1 base are removed, and the
attention layers stay as released.

  any      SparseGPT, 50%, zeros in any place
  2:4      SparseGPT, two zeros in every four inputs
  units    half of the 2,048 hidden units: whole columns of wi_0 and wi_1 and
           whole rows of wo, so the layer is a dense one of half the width.
           A unit's score is its energy at the output, ||x_j||^2 ||wo_j||^2,
           what Wanda's score is for one weight.
  refit    the same units, with wo refitted by least squares on the calibration
           inputs so that the units that stay make up for the others

usage: python3 patterns.py SEED   -> OUT_DIR/patterns-SEED.json
Environment as in combined.py.
"""
import json
import sys
import time

import numpy as np

import run
from combined import prepared, sparse_round


def drop_units(Wo, H, share, refit, percdamp=0.01):
    """Rows of wo [hidden, out] to keep, and the new wo (zero rows where dropped)."""
    H = np.asarray(H, dtype=np.float64)
    Wo = np.asarray(Wo, dtype=np.float64)
    n = len(Wo)
    energy = np.diag(H) * (Wo**2).sum(1)
    keep = np.ones(n, dtype=bool)
    keep[np.argsort(energy, kind="stable")[: int(n * share)]] = False
    out = np.where(keep[:, None], Wo, 0)
    if refit:  # min over V of ||X_keep V - X Wo||^2, with 1% damping towards Wo
        A = H[np.ix_(keep, keep)].copy()
        A[np.diag_indices(len(A))] += percdamp * np.mean(np.diag(H))
        out[keep] = Wo[keep] + np.linalg.solve(A, H[np.ix_(keep, ~keep)] @ Wo[~keep])
    return keep, out.astype(np.float32)


def main(seed):
    d, m, base, H = prepared(seed)
    res = {"size": "base", "seed": seed, "dense": {"eval": run.summarize(base)}, "runs": []}
    ffn = [n for n in m.W if ".ffn." in n]
    res["share_of_prunable"] = sum(m.W[n].size for n in ffn) / sum(w.size for w in m.W.values())
    for label, share in (("any", 0.5), ("2:4", 0.5), ("units", 0.5), ("refit", 0.5)):
        t = time.time()
        W = {}
        for name in ffn:
            if label in ("any", "2:4"):
                W[name], _ = sparse_round(m.W[name], H[name], "0.5" if label == "any" else "2:4", None)
            elif name.endswith(".wo"):
                keep, W[name] = drop_units(m.W[name], H[name], share, label == "refit")
                for wi in ("wi_0", "wi_1"):
                    W[name[:-2] + wi] = np.where(keep, m.W[name[:-2] + wi], 0).astype(np.float32)
        kept = sum(int(np.count_nonzero(w)) for w in W.values()) / sum(w.size for w in W.values())
        m.quant = run.with_weights(m, W)
        r = run.summarize(run.window_nll(m, *d["eval"]), base)
        m.quant = None
        res["runs"].append({"label": label, "share": share, "kept": kept, "eval": r, "seconds": time.time() - t})
        print(json.dumps(res["runs"][-1]), flush=True)
        run.save(f"patterns-{seed}", res)


if __name__ == "__main__":
    main(int(sys.argv[1]))
