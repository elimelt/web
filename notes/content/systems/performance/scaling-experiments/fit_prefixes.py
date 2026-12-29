#!/usr/bin/env python3
"""Fits the Universal Scalability Law to the first 3, 4, 5, 6 and 7 points of the
SPEC SDM91 series and writes spec_fits.json. For given sigma and kappa the best
gamma has a closed form, so this searches a grid over the other two and refines
it. analyze_scaling.py fits the same points with scipy instead."""
import json
from pathlib import Path
import numpy as np

USERS = [1, 18, 36, 72, 108, 144, 216]
RATE = [64.9, 995.9, 1652.4, 1853.2, 1828.9, 1775.0, 1702.2]  # scripts per hour


def fit(users, rate):
    n, x = np.array(users, float), np.array(rate, float)

    def error(s, k):
        d = 1 + s * (n - 1) + k * n * (n - 1)
        if (d <= 0).any():
            return np.inf, 0.0
        f = n / d
        g = (f @ x) / (f @ f)
        return float(((g * f - x) ** 2).sum()), float(g)

    s, k = min(((s, k) for s in np.linspace(-0.1, 0.3, 201) for k in np.linspace(0, 1e-3, 201)), key=lambda q: error(*q)[0])
    ds, dk = 2e-3, 5e-6
    while ds > 1e-13:
        near = [(s + i * ds, max(0, k + j * dk)) for i in (0, -1, 1) for j in (0, -1, 1)]
        best = min(near, key=lambda q: error(*q)[0])
        if best == (s, k):
            ds, dk = ds / 2, dk / 2
        s, k = best
    return dict(points=len(users), sigma=float(s), kappa=float(k), gamma=error(s, k)[1], peak=float(((1 - s) / k) ** 0.5))


if __name__ == "__main__":
    fits = [fit(USERS[:m], RATE[:m]) for m in range(3, 8)]
    for f in fits:
        print({k: float(f"{v:.4g}") for k, v in f.items()})
    out = Path(__file__).with_name("spec_fits.json")
    out.write_text(json.dumps(dict(users=USERS, rate=RATE, fits=fits), indent=1) + "\n")
