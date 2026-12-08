"""Prints the tables quoted in the note from pivoting.json and matmul.json.

Usage: python3 summarize.py pivoting.json matmul.json
"""

import json
import math
import statistics as st
import sys


def q(v, p):
    v = sorted(v)
    return v[min(len(v) - 1, int(p * (len(v) - 1) + 0.5))]


def main():
    d = json.load(open(sys.argv[1]))
    t = d["tiny"]
    print("tiny: exact", t["exact_float"], "none x", t["none"]["x"], "partial x", t["partial"]["x"])
    print("\nHilbert: n kappa_inf | forward(none, partial, complete, lapack) | max backward")
    for r in d["hilbert"]:
        fw = [r[k]["forward"] for k in ("none", "partial", "complete", "lapack")]
        bw = max(r[k]["backward"] for k in ("none", "partial", "complete", "lapack"))
        print(f"{r['n']:3d} {r['kappa_inf']:.1e} | " + " ".join(f"{v:.1e}" for v in fw) + f" | {bw:.1e}")
    print("\nWilkinson: n | growth partial, complete | backward partial, lapack, complete | forward partial, complete")
    for r in d["wilkinson"]:
        print(f"{r['n']:3d} | {r['partial']['growth']:.2e} {r['complete']['growth']:.1f} | {r['partial']['backward']:.1e} {r['lapack']['backward']:.1e} {r['complete']['backward']:.1e} | {r['partial']['forward']:.1e} {r['complete']['forward']:.1e}")
    print("\nGaussian: n seeds | growth median[min,max] none ; partial ; complete | backward median[max] none ; partial ; lapack")
    sizes = sorted({r["n"] for r in d["gauss"]})
    med_partial = []
    for n in sizes:
        rows = [r for r in d["gauss"] if r["n"] == n]
        out = [f"{n:4d} {len(rows)}"]
        for k in ("none", "partial", "complete"):
            g = [r[k]["growth"] for r in rows]
            out.append(f"{st.median(g):.2g}[{min(g):.2g},{max(g):.2g}]")
        med_partial.append(st.median([r["partial"]["growth"] for r in rows]))
        for k in ("none", "partial", "lapack"):
            b = [r[k]["backward"] for r in rows]
            out.append(f"{st.median(b):.1e}[{max(b):.1e}]")
        print(" ".join(out))
    xs = [math.log(n) for n in sizes]
    ys = [math.log(g) for g in med_partial]
    mx, my = st.mean(xs), st.mean(ys)
    slope = sum((a - mx) * (b - my) for a, b in zip(xs, ys)) / sum((a - mx) ** 2 for a in xs)
    print(f"log-log slope of median partial-pivoting growth vs n: {slope:.2f}")
    for k in ("partial", "complete"):
        med = [st.median([r[k]["max_entry"] for r in d["gauss"] if r["n"] == n]) for n in sizes]
        ys = [math.log(g) for g in med]
        my = st.mean(ys)
        sl = sum((a - mx) * (b - my) for a, b in zip(xs, ys)) / sum((a - mx) ** 2 for a in xs)
        print(f"{k}: median max|a_ij^(k)| (sigma = 1) by n: " + ", ".join(f"{n}:{g:.1f}" for n, g in zip(sizes, med)) + f"; slope {sl:.2f}; median/n^(2/3): " + ", ".join(f"{g / n ** (2 / 3):.2f}" for n, g in zip(sizes, med)))
    for n in sizes:
        rows = [r for r in d["gauss"] if r["n"] == n]
        ratio = [r["none"]["backward"] / r["partial"]["backward"] for r in rows]
        print(f"n={n}: backward none/partial median {st.median(ratio):.0f} min {min(ratio):.1f} max {max(ratio):.0f}")
    if len(sys.argv) > 2:
        m = json.load(open(sys.argv[2]))
        lo, do = m["loop_s"], m["dot_s"]
        print(f"\nmatmul n={m['n']}: loop median {st.median(lo):.2f} s [{min(lo):.2f}, {max(lo):.2f}], "
              f"np.dot median {st.median(do)*1e3:.3f} ms [{min(do)*1e3:.3f}, {max(do)*1e3:.3f}], ratio {st.median(lo)/st.median(do):.0f}", m["env"])


if __name__ == "__main__":
    main()
