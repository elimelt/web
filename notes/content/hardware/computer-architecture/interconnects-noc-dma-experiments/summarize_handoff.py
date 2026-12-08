"""Summarize line_handoff output: python3 summarize_handoff.py DIR > handoff-summary.json

For each process (seed): the median of all samples, the distribution of the
per-line medians (each over 9 passes), the Spearman rank correlation of
per-line medians between passes 0-3 and passes 4-8 (how reproducible a line's
latency is within one process), and the median of each pass. Across processes
the buffer is a fresh allocation, so lines with the same index are different
physical lines; the Pearson correlation between processes is reported too.
"""
import collections
import json
import statistics as st
import sys


def ranks(xs):
    order = sorted(range(len(xs)), key=lambda i: xs[i])
    r = [0] * len(xs)
    for k, i in enumerate(order):
        r[i] = k
    return r


def main(d):
    out, meds = {"runs": []}, {}
    for seed in (1, 2, 3):
        per = collections.defaultdict(dict)
        with open(f"{d}/handoff-seed{seed}.txt") as f:
            for line in f:
                p, j, v = line.split()
                per[int(j)][int(p)] = float(v)
        lines = sorted(per)
        npass = len(per[lines[0]])
        med = [st.median(per[j].values()) for j in lines]
        meds[seed] = med
        a = [st.median([per[j][p] for p in range(0, 4)]) for j in lines]
        b = [st.median([per[j][p] for p in range(4, npass)]) for j in lines]
        q = st.quantiles(med, n=20)
        out["runs"].append({
            "seed": seed, "lines": len(lines), "passes": npass,
            "median_ns": round(st.median([v for j in lines for v in per[j].values()]), 1),
            "per_line_p5": round(q[0], 1), "per_line_p50": round(st.median(med), 1),
            "per_line_p95": round(q[-1], 1), "per_line_min": round(min(med), 1),
            "per_line_max": round(max(med), 1),
            "split_half_spearman": round(st.correlation(ranks(a), ranks(b)), 3),
            "pass_medians_ns": [round(st.median([per[j][p] for j in lines]), 1) for p in range(npass)],
        })
    out["cross_process_pearson"] = {f"{x}-{y}": round(st.correlation(meds[x], meds[y]), 3)
                                    for x, y in ((1, 2), (1, 3), (2, 3))}
    print(json.dumps(out, indent=1))
    with open(f"{d}/per-line-medians.csv", "w") as f:
        f.write("line,seed1_ns,seed2_ns,seed3_ns\n")
        for j in range(len(meds[1])):
            f.write(f"{j},{meds[1][j]:.2f},{meds[2][j]:.2f},{meds[3][j]:.2f}\n")


if __name__ == "__main__":
    main(sys.argv[1])
