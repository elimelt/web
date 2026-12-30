"""python summarize_stops.py OUT.json LINES.jsonl...: sentences that ran on and word error rate, by cut and stopping rule."""
import json, sys

rows = [json.loads(l) for p in sys.argv[2:] for l in open(p)]
assert len({r["clip"] for r in rows}) == len(rows)
out = {"clips": len(rows), "cuts": {}}
for cut in rows[0]["cuts"]:
    for way in ("greedy", "stamps", "clip end", "retry"):
        c = [(r["words"], r["cuts"][cut][way]) for r in rows if way in r["cuts"][cut]]
        n = sum(w for w, _ in c)
        out["cuts"].setdefault(cut, {})[way] = {"clips": len(c), "ran_on": sum(x["hyp"] > 2 * w for w, x in c), "wer": round(100 * sum(x["errors"] for _, x in c) / n, 1),
                                                "tokens": round(sum(x["wrote"] for _, x in c) / len(c), 1)}
    kept = [(r["words"], r["cuts"][cut]["greedy"]) for r in rows if "retry" in r["cuts"][cut]]
    out["cuts"][cut]["retry"]["ran_on_without"] = sum(x["hyp"] > 2 * w for w, x in kept)
json.dump(out, open(sys.argv[1], "w"), indent=1)
for k, v in out["cuts"].items():
    print(k, v)
