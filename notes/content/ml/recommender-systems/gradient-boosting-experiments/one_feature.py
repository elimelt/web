"""The worked example and the figure: trees of two leaves on one feature, the reader's mean past rating.
python3 one_feature.py <goodbooks folder>"""
import json
import sys
from math import log

import boost
import data

LOW, WIDTH, N = 2.6, 0.1, 24     # 24 bins: below 2.7, then steps of 0.1 up to 5.0


def bin_of(m):
    return max(0, min(N - 1, int((m - LOW) / WIDTH + 1e-9)))


def fit(n, k, trees, rate, lam=0.0):
    """Boosting on bins: rows in one bin have the same score, so n and k (the 4s and 5s) are enough."""
    start = log(sum(k) / (sum(n) - sum(k)))
    F = [start] * len(n)
    out = []
    for _ in range(trees):
        p = [boost.sigmoid(s) for s in F]
        g = [c * q - y for c, q, y in zip(n, p, k)]
        h = [c * q * (1 - q) for c, q in zip(n, p)]
        G, H = sum(g), sum(h)
        gain, cut = boost.best_split(list(zip(g, h)), G, H, lam, 5.0)
        GL, HL = sum(g[:cut + 1]), sum(h[:cut + 1])
        left, right = -GL / (HL + lam), -(G - GL) / (H - HL + lam)
        F = [s + rate * (left if b <= cut else right) for b, s in enumerate(F)]
        out.append(dict(cut=cut, gain=gain, G=[GL, G - GL], H=[HL, H - HL], left=left, right=right))
    return start, F, out


def loss(F, n, k):
    return sum(-y * log(boost.sigmoid(s)) - (c - y) * log(1 - boost.sigmoid(s)) for s, c, y in zip(F, n, k)) / sum(n)


if __name__ == "__main__":
    d = data.load(sys.argv[1])
    X, y = d["table"](d["train"])
    n, k = [0] * N, [0] * N
    for m, t in zip(X[0], y):
        b = bin_of(m)
        n[b] += 1
        k[b] += t
    ref = {}
    for rate in (1, .3, .1):
        for trees in (1, 10, 100):
            start, F, out = fit(n, k, trees, rate)
            ref[f"{rate} {trees}"] = dict(last_cut=out[-1]["cut"], loss=round(loss(F, n, k), 6),
                                          p=[round(boost.sigmoid(s), 5) for s in F])
    with open("one-feature.json", "w") as f:
        json.dump(dict(low=LOW, width=WIDTH, n=n, liked=k, reference=ref), f, separators=(",", ":"))
        f.write("\n")
    start, F, out = fit(n, k, 1, 1)
    t, c = out[0], out[0]["cut"] + 1
    say = [f"{sum(n):,} ratings, {sum(k):,} of them 4 or 5 stars; first score {start:.3f}",
           f"first split: reader's mean below {LOW + WIDTH * c:.1f}, gain {t['gain']:.0f}"]
    for side, a, b in (("left", 0, c), ("right", c, N)):
        s = side == "right"
        nn, kk = sum(n[a:b]), sum(k[a:b])
        say.append(f"{side}: n {nn:,}, liked {kk:,} ({kk / nn:.3f}), G {t['G'][s]:.0f}, H {t['H'][s]:.0f}, "
                   f"value {t[side]:.3f}, new p {boost.sigmoid(start + t[side]):.3f}, exact value {log(kk / (nn - kk)) - start:.3f}")
    say.append(f"loss before {loss([start] * N, n, k):.4f}, after {loss(F, n, k):.4f}")
    for rate in (1, .3, .1):
        for trees in (1, 3, 10, 30, 100):
            F, o = fit(n, k, trees, rate)[1:]
            say.append(f"rate {rate}, {trees} trees: loss {loss(F, n, k):.5f}, distinct cuts {len({x['cut'] for x in o})}")
    best = loss([log(b / (a - b)) for a, b in zip(n, k)], n, k)
    say.append(f"one free value per bin: loss {best:.5f}")
    with open("one-feature.txt", "w") as f:
        f.write("\n".join(say) + "\n")
    print("\n".join(say))
    print(list(zip(n, k)))
