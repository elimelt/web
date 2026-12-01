"""Tables for the note from single.jsonl and stream.jsonl (python3 summarize.py)."""

import json
import os
import statistics as st

D = os.path.dirname(os.path.abspath(__file__))
POL = ("none", "backup", "late", "hedge")


def rows(name):
    with open(os.path.join(D, name)) as f:
        out = [json.loads(line) for line in f]
    return [r for r in out if not r.get("meta")], [r for r in out if r.get("meta")]


def q(xs, p):
    s = sorted(xs)
    pos = p * (len(s) - 1)
    lo = int(pos)
    hi = min(lo + 1, len(s) - 1)
    return s[lo] + (s[hi] - s[lo]) * (pos - lo)


def single():
    rs, meta = rows("single.jsonl")
    print("meta:", meta[0])
    print("\nscenario   policy  n  JCT median [p10, p90]   mean   vs none (median of paired ratios)  extra work mean  backups  won")
    for sc in ("slow-node", "noisy", "skew"):
        base = {r["rep"]: r["jct"][0] for r in rs if r["scenario"] == sc and r["policy"] == "none"}
        for p in POL:
            sel = [r for r in rs if r["scenario"] == sc and r["policy"] == p]
            j = [r["jct"][0] for r in sel]
            ratio = [r["jct"][0] / base[r["rep"]] for r in sel if r["rep"] in base]
            ex = [r["extra_work"] for r in sel]
            print(f"{sc:10s} {p:6s} {len(sel):2d}  {st.median(j):.3f} [{q(j, .1):.3f}, {q(j, .9):.3f}]  {st.mean(j):.3f}  "
                  f"{st.median(ratio):.3f} [{q(ratio, .1):.3f}, {q(ratio, .9):.3f}]  {100 * st.mean(ex):5.1f}%"
                  f" [{100 * min(ex):.1f}, {100 * max(ex):.1f}]  {st.mean(r['backups'] for r in sel):4.1f}"
                  f"  {st.mean(r['backups_won'] for r in sel):4.1f}")


def stream():
    rs, meta = rows("stream.jsonl")
    print("\nmeta:", meta[0])
    print("load  policy  reps  mean JCT per rep            p90 JCT (pooled)  extra work mean")
    for load in sorted({r["load"] for r in rs}):
        for p in POL:
            sel = [r for r in rs if r["load"] == load and r["policy"] == p]
            means = [st.mean(r["jct"]) for r in sel]
            pooled = [x for r in sel for x in r["jct"]]
            ex = [r["extra_work"] for r in sel]
            print(f"{load:4.2f}  {p:6s}  {len(sel)}  mean {st.mean(means):.3f} (runs {', '.join(f'{m:.2f}' for m in means)})"
                  f"  p90 {q(pooled, .9):.3f}  extra {100 * st.mean(ex):5.1f}%")


if __name__ == "__main__":
    if os.path.exists(os.path.join(D, "single.jsonl")):
        single()
    if os.path.exists(os.path.join(D, "stream.jsonl")):
        stream()
