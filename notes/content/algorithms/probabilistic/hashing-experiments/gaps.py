"""Do the gaps between hash values explain HyperLogLog's error on the keys 0..n-1?

The gaps are those of fam.c's 200 multiply-shift draws at n = 60,974,808,
computed exactly from the three-distance theorem. They predict
  estimate / n = 2 mean(g)^2 / mean(g^2) = 2 / (1 + cv^2),
and fam.txt has what HyperLogLog (2^14 registers) answered.

python3 gaps.py            print the comparison (needs numpy)
python3 gaps.py out.json   also write the two still figures' data
"""
import json, os, sys
import numpy as np

W = 1 << 64
N = 60_974_808
VIEWS = 445_961_446
HERE = os.path.dirname(os.path.abspath(__file__))


def splitmix(s):
    s = (s + 0x9E3779B97F4A7C15) % W
    z = ((s ^ (s >> 30)) * 0xBF58476D1CE4E5B9) % W
    z = ((z ^ (z >> 27)) * 0x94D049BB133111EB) % W
    return z ^ (z >> 31)


def gap_lengths(a, n):
    """[(how many, length)] of the gaps between a*i mod 2^64, i < n, round the circle."""
    p, x, q, y = 1, a, 1, W - a  # x: smallest value so far, at key p; W - y: largest, at q
    while True:
        if x > y:
            k = min(max(1, (x - 1) // y), (n - 1 - p) // q)
            if k <= 0:
                break
            p, x = p + k * q, x - k * y
        else:
            k = min(max(1, (y - 1) // x), (n - 1 - q) // p)
            if k <= 0:
                break
            q, y = q + k * p, y - k * x
    out = [(n - p, x), (n - q, y), (p + q - n, x + y)]
    assert sum(c for c, _ in out) == n and sum(c * g for c, g in out) == W
    return out


def predicted(a, n):
    return 2 * (W / n) ** 2 / (sum(c * float(g) ** 2 for c, g in gap_lengths(a, n)) / n)


def check_against_sorting():
    r = np.random.default_rng(1)
    for _ in range(200):
        a, n = int(r.integers(0, 1 << 63)) * 2 + 1, int(r.integers(5, 3000))
        v = sorted(a * i % W for i in range(n))
        g = np.array([t - s for s, t in zip(v, v[1:] + [v[0] + W])], dtype=float)
        assert abs(predicted(a, n) - 2 * (W / n) ** 2 / np.mean(g**2)) < 1e-9


def recorded():
    """{(keys, family): rows by trial}; columns: estimates at five sizes, Count-Min 2^14, 2^18, chi2, Z"""
    out = {}
    for line in open(os.path.join(HERE, "fam.txt")):
        if line[0] != "#":
            t = line.split()
            out.setdefault((t[0], t[1]), {})[int(t[2])] = [float(v) for v in t[3:]]
    return {k: np.array([v[i] for i in range(200)]) for k, v in out.items()}


if __name__ == "__main__":
    check_against_sorting()
    rec = recorded()
    p = np.array([predicted(splitmix(0x1234567 * (t + 1)) | 1, N) for t in range(200)])
    m = rec["dense", "ms"][:, 4] / N
    print(f"measured  median {np.median(m):.3f}, from {m.min():.4f} to {m.max():.3f}")
    print(f"predicted median {np.median(p):.3f}, from {p.min():.4f} to {p.max():.3f}")
    print(f"correlation {np.corrcoef(p, m)[0, 1]:.4f}; 95% within {np.quantile(abs(m / p - 1), .95):.1%}")
    print(f"golden ratio multiplier: {predicted(0x9E3779B97F4A7C15, N):.3f} (formula only)")
    data = {"predicted": [round(v, 3) for v in p], "families": {}}
    for keys in ("dense", "random"):
        for fam in ("ms", "mas", "cw", "poly4", "tab", "fmix"):
            h, c = rec[keys, fam][:, 4] / N, rec[keys, fam][:, 6] / (VIEWS / 2**18)
            print(f"{keys:6} {fam:5} HyperLogLog median {np.median(h):.3f}, {np.mean(abs(h - 1) > .1):4.0%} off by over 10%"
                  f" | Count-Min mean {c.mean():.4f}, worst {c.max():.3f}, {np.sum(c < 1)} of 200 under the average")
            if keys == "dense" and fam != "cw":
                data["families"][fam] = {"hll": [round(v, 3) for v in h], "cm": [round(v, 3) for v in c]}
    if len(sys.argv) > 1:
        json.dump(data, open(sys.argv[1], "w"), separators=(",", ":"))
