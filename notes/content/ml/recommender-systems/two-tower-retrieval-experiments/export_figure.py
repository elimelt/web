"""Pack the grid's per-user results for the browser figure and write the reference
numbers its tests compare against.

  python export_figure.py res/ twotower-figure.json figure-check.json summary.json

For every evaluation user (the same 5,997 users in every run), the figure file holds,
per run, a 2-bit code: 0 if the held-out book ranked in the top 10, 1 if in the top 50,
2 if in the top 200, 3 otherwise; four users per byte, base64. It also holds each
user's held-out bucket (0 head, 1 torso, 2 tail; four per byte), the number of books in
each bucket, and per run and K the number of top-K slots that went to head, torso and
tail books, summed over all evaluation users. The check file holds recall@K by bucket
and top-K shares for every run, computed here directly from the uncapped ranks. The
summary file holds mean, min and max over seeds for the prose (all configs, including
the streaming-estimate runs).
"""
import base64, json, sys
from pathlib import Path
import numpy as np

KS = [10, 50, 200]
ALL_KS = [1, 2, 5, 10, 20, 50, 100, 200]  # order of topk_buckets in the npz
CONFIGS = ["full"] + [f"inb{b}{s}" for b in (64, 256, 1024) for s in ("", "-logq")]
EXTRA = ["inb256-stream"]
SEEDS = [0, 1, 2]


def pack2(codes):
    codes = np.asarray(codes, np.uint8)
    pad = (-len(codes)) % 4
    c = np.concatenate([codes, np.zeros(pad, np.uint8)]).reshape(-1, 4)
    b = c[:, 0] | (c[:, 1] << 2) | (c[:, 2] << 4) | (c[:, 3] << 6)
    return base64.b64encode(b.astype(np.uint8).tobytes()).decode()


def main(res, out_fig, out_check, out_summary):
    res = Path(res)
    first = np.load(res / "full-s0.npz")
    users = first["users"]
    hb = first["held_bucket"].astype(np.uint8)
    bucket = first["bucket"]
    n = len(users)
    fig = dict(users=n, ks=KS, configs=CONFIGS, seeds=SEEDS, heldBucket=pack2(hb),
               bucketBooks=np.bincount(bucket, minlength=3).tolist(), runs={})
    check = dict(ks=KS, users=n, recall={}, share={}, heldShare=(np.bincount(hb, minlength=3) / n).tolist())
    summary = {}
    for c in CONFIGS + EXTRA:
        per = []
        for s in SEEDS:
            z = np.load(res / f"{c}-s{s}.npz")
            assert np.array_equal(z["users"], users)
            assert np.array_equal(z["held_bucket"], first["held_bucket"])
            assert np.array_equal(z["bucket"], bucket)
            r = z["ranks"]
            key = f"{c}-s{s}"
            idx = [ALL_KS.index(K) for K in KS]
            tot = z["topk_buckets"][:, idx, :].sum(0).astype(np.int64)  # (len(KS), 3)
            rec = {str(K): [float((r[hb == j] <= K).mean()) for j in range(3)] + [float((r <= K).mean())] for K in KS}
            shr = {str(K): (tot[a] / tot[a].sum()).tolist() for a, K in enumerate(KS)}
            per.append((rec, shr))
            if c in CONFIGS:
                code = np.where(r <= 10, 0, np.where(r <= 50, 1, np.where(r <= 200, 2, 3)))
                fig["runs"][key] = dict(code=pack2(code), slots=tot.tolist())
                check["recall"][key] = rec
                check["share"][key] = shr
        agg = {}
        for K in map(str, KS):
            R = np.array([p[0][K] for p in per])
            S = np.array([p[1][K] for p in per])
            agg[K] = dict(recall_mean=R.mean(0).round(4).tolist(), recall_min=R.min(0).round(4).tolist(),
                          recall_max=R.max(0).round(4).tolist(), share_mean=S.mean(0).round(4).tolist(),
                          share_min=S.min(0).round(4).tolist(), share_max=S.max(0).round(4).tolist())
        summary[c] = agg
    summary["_meta"] = dict(users=n, bucketBooks=fig["bucketBooks"], heldShare=check["heldShare"],
                            heldCount=np.bincount(hb, minlength=3).tolist(),
                            order="recall lists are [head, torso, tail, all]; share lists are [head, torso, tail]")
    Path(out_fig).write_text(json.dumps(fig, separators=(",", ":")))
    Path(out_check).write_text(json.dumps(check, separators=(",", ":")))
    Path(out_summary).write_text(json.dumps(summary, indent=1))


if __name__ == "__main__":
    main(*sys.argv[1:5])
