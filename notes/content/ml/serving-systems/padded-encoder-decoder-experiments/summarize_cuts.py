"""Pool the lines of cuts.py into one table without transcripts.

  python summarize_cuts.py OUT.json LINES.jsonl...

A transcript ran on if it has more than twice as many words as were said. Intervals are 95% bootstrap over clips;
`worse95` is the one of the difference to the whole window, clip by clip.
"""
import json, sys
import numpy as np


def pool(paths):
    rows = [json.loads(l) for p in paths for l in open(p)]
    assert len({r["clip"] for r in rows}) == len(rows)
    n, rng = np.array([r["words"] for r in rows]), np.random.default_rng(0)
    pick = rng.integers(0, len(rows), (4000, len(rows)))
    out = {"clips": len(rows), "words": int(n.sum()), "seconds": [min(r["seconds"] for r in rows), float(np.mean([r["seconds"] for r in rows])), max(r["seconds"] for r in rows)], "cuts": {}}
    from whisper_torch import words
    for k in rows[0]["cuts"]:
        c = [r["cuts"][k] for r in rows]
        e = np.array([x["errors"] for x in c])
        said = np.array([len(words(x["text"])) for x in c])
        ran = said > 2 * n
        d = e - np.array([x["cuts"]["full"]["errors"] for x in rows])
        worse = np.quantile(d[pick].sum(1) / n[pick].sum(1), [0.025, 0.975]) * 100
        q = np.quantile(e[pick].sum(1) / n[pick].sum(1), [0.025, 0.975]) * 100
        out["cuts"][k] = {"kept": round(float(np.mean([x["kept"] for x in c])), 1), "wer": round(100 * e.sum() / n.sum(), 1),
                          "wer95": [round(float(v), 1) for v in q], "worse95": [round(float(v), 1) for v in worse], "ran_on": int(ran.sum()), "no_end": sum(not x["ended"] for x in c),
                          "wer_others": round(100 * e[~ran].sum() / max(1, n[~ran].sum()), 1),
                          "end_median": round(float(np.median([x["end"] for x in c])), 3), "same_as_full": sum(x["text"] == r["cuts"]["full"]["text"] for x, r in zip(c, rows))}
    return out


if __name__ == "__main__":
    res = pool(sys.argv[2:])
    json.dump(res, open(sys.argv[1], "w"), indent=1)
    print(res["clips"], res["words"], res["seconds"])
    for k, v in res["cuts"].items():
        print(f"{k:22s}", *v.values())
