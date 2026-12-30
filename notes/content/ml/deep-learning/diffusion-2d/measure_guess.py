"""The measurements behind the note that aren't in diffusion2d.py.

    python3 measure_guess.py steps      # exact averages against the trained networks, by number of steps
    python3 measure_guess.py placed     # the same walks with the noise levels put elsewhere
    python3 measure_guess.py swap       # three steps: which guess ruins the sample?
    python3 measure_guess.py copies     # how far samples are from the nearest training point
    python3 measure_guess.py error      # the network's error against the exact average, by noise level
    python3 measure_guess.py guidance   # guided walks towards three of the eight clusters

Each writes its part of guess-results.json. Everything uses this note's scale:
noisy = clean + sigma * noise. A DDPM point x_t is noisy / sqrt(1 + sigma^2), and
sigma = sqrt((1 - alpha_bar) / alpha_bar). Seeds 1 and 2 of the networks are
read from runs/ if diffusion2d.py has trained them, seed 0 from weights-*.json.
Needs numpy, scipy and scikit-learn, like diffusion2d.py.
"""

import base64
import itertools
import json
import math
import sys
from pathlib import Path

import numpy as np

import diffusion2d as d
from tiny_diffusion import best_guess, walk

HERE = Path(__file__).resolve().parent
SIGMAS = np.sqrt((1 - d.ALPHA_BARS) / d.ALPHA_BARS)
WIDTH = 0.1 / math.sqrt(2.01)  # of one of the eight clusters, after scaling
CORNERS = 2 / math.sqrt(2.01) * np.array([(math.cos(math.pi * k / 4), math.sin(math.pi * k / 4)) for k in range(8)])
N = 2000


def levels(k):
    """The noise levels of k steps, evenly spaced in DDPM's t."""
    return [float(SIGMAS[t]) for t in d.timesteps(k)]


def chunks(f, x, size=250):
    return np.concatenate([f(x[i : i + size]) for i in range(0, len(x), size)])


def from_points(data):
    """The perfect denoiser of a finite training set."""
    return lambda x, s: chunks(lambda part: best_guess(part, s, data), x)


def endless(centres, width):
    """The perfect denoiser of a mixture of round Gaussians: what endless data would give."""

    def guess(x, s):
        def one(part):
            d2 = ((part[:, None] - centres) ** 2).sum(-1)
            w = np.exp(-(d2 - d2.min(1, keepdims=True)) / (2 * (s**2 + width**2)))
            centre = w @ centres / w.sum(1, keepdims=True)
            return centre + width**2 / (width**2 + s**2) * (part - centre)

        return chunks(one, x)

    return guess


def weights(name, seed=0):
    if seed == 0:
        blob = json.loads((HERE / f"weights-{name}.json").read_text())
        return [np.frombuffer(base64.b64decode(w), "<f2").astype(float).reshape(s) for w, s in zip(blob["weights"], blob["shapes"])]
    return [p.astype(float) for p in d.load(HERE / "runs" / f"{name}-{seed}.npz")]


def network(params):
    def guess(x, s):
        t = int(np.argmin(np.abs(SIGMAS - s)))
        noise = d.forward(params, x / math.sqrt(1 + s * s), np.full(len(x), t))
        return x - s * noise

    return guess


def run(guess, k, seed, fresh=0.0, n=N):
    return walk(guess, levels(k), n, np.random.default_rng(seed), fresh)


radius = lambda x: float(np.sqrt((x**2).sum(1).mean()))
stat = lambda v: {"mean": round(float(np.mean(v)), 4), "sd": round(float(np.std(v)), 4)}
STARTS = [10_000 + 100 * a + b for a in range(3) for b in range(2)]  # the six of diffusion2d.py


def networks(name):
    return [network(weights(name, s)) for s in range(3) if s == 0 or (HERE / "runs" / f"{name}-{s}.npz").exists()]


def steps():
    """DDIM and DDPM with exact averages, and with the networks for the eight clusters.
    results.json has the networks' scores for the other shapes."""
    out = {}
    for name in ("eight", "moons", "spiral"):
        test = d.dataset(name, N, 900)
        exact = endless(CORNERS, WIDTH) if name == "eight" else endless(d.dataset(name, 2000, 7), 0.03)
        runs = {"endless": ([exact] * 3, 0), "endless, fresh": ([exact] * 3, 1), "200 points": ([from_points(d.dataset(name, 200, 8))] * 3, 0)}
        if name == "eight":
            runs |= {"network": (networks(name), 0), "network, fresh": (networks(name), 1)}
        out[name] = {"real": stat([d.w2(test, d.dataset(name, N, 901 + i)) for i in range(3)]), "rows": {}}
        for k in (1, 2, 3, 5, 10, 20) + ((50,) if name == "eight" else ()):
            row = {}
            for label, (guesses, fresh) in runs.items():
                xs = [run(guesses[i // 2], k, s, fresh) for i, s in enumerate(STARTS[: 2 * len(guesses)])]
                row[label] = {"w2": stat([d.w2(test, x) for x in xs]), "radius": stat([radius(x) for x in xs])}
            out[name]["rows"][k] = row
            print(name, k, {a: (b["w2"]["mean"], b["w2"]["sd"], round(b["radius"]["mean"], 2)) for a, b in row.items()}, flush=True)
    return out


def placed():
    """Does the number of steps decide the sample, or the levels they stop at?
    Each level is the nearest of the 1,000 that the networks were trained at."""
    near = lambda s: float(SIGMAS[np.argmin(np.abs(np.log(SIGMAS / s)))])
    plans = {f"{k} even in t": levels(k) for k in (3, 5, 10)}
    chosen = ("157, 1, 0.3", "20, 1, 0.3", "157, 0.5, 0.15", "20, 0.5, 0.15", "157, 2, 0.5", "157, 3, 1.7, 1.1, 0.8, 0.6, 0.45, 0.35, 0.2, 0.1")
    plans |= {name: [near(float(s)) for s in name.split(", ")] for name in chosen}

    def score(x):
        d2 = ((x[:, None] - CORNERS) ** 2).sum(-1)
        crowd = np.bincount(d2.argmin(1), minlength=8) / len(x)
        return {"within 0.3 of a centre": float((d2.min(1) < 0.09).mean()), "fullest": float(crowd.max()), "emptiest": float(crowd.min())}

    def summary(xs):
        rows = [score(x) for x in xs]
        return {key: stat([r[key] for r in rows]) for key in rows[0]}

    nets = networks("eight")
    out = {"networks": len(nets), "real": summary([d.dataset("eight", N, s) for s in (900, 901, 902)])}
    for name, at in plans.items():
        out[name] = {"sigmas": [round(s, 2) for s in at]}
        for label, guesses in {"endless": [endless(CORNERS, WIDTH)] * 3, "network": nets}.items():
            out[name][label] = summary([walk(guesses[i // 2], at, N, np.random.default_rng(s)) for i, s in enumerate(STARTS[: 2 * len(guesses)])])
        print(name, out[name], flush=True)
    return out


def swap():
    """All eight ways to let the network (N) or the exact average (E) make the three guesses."""
    test = d.dataset("eight", N, 900)
    out = {}
    for label in map("".join, itertools.product("EN", repeat=3)):
        w, r = [], []
        for i, seed in enumerate(STARTS):
            nets = networks("eight")
            by = {"E": endless(CORNERS, WIDTH), "N": nets[(i // 2) % len(nets)]}
            order = iter(label)
            x = run(lambda x, s: by[next(order)](x, s), 3, seed)
            w.append(d.w2(test, x))
            r.append(radius(x))
        out[label] = {"w2": stat(w), "radius": stat(r)}
        print(label, out[label], flush=True)
    return out


def copies():
    near = lambda x, y: float(np.median(d.cKDTree(y).query(x)[0]))
    out = {}
    for name in d.DATASETS:
        few, train, fresh = d.dataset(name, 200, 8), d.dataset(name, d.N_TRAIN, 0), d.dataset(name, N, 900)
        x, y = run(from_points(few), 50, 1), run(networks(name)[0], 50, 1)
        out[name] = {
            "200 points, 50 steps: median distance to nearest": near(x, few),
            "fresh data to nearest of the 200": near(fresh, few),
            "network to nearest of its 20,000": near(y, train),
            "fresh data to nearest of the 20,000": near(fresh, train),
        }
        print(name, out[name], flush=True)
    return out


def error():
    """At levels of real noisy points: the size of the exact guess, and how far off the network's is."""
    out = {}
    rng = np.random.default_rng(3)
    clean = d.dataset("eight", 20_000, 5)
    exact = endless(CORNERS, WIDTH)
    for t in (0, 49, 99, 249, 499, 749, 899, 999):
        s = float(SIGMAS[t])
        x = clean + s * rng.standard_normal(clean.shape)
        e = exact(x, s)
        off = [radius(g(x, s) - e) for g in networks("eight")]
        out[t] = {"sigma": round(s, 4), "exact radius": radius(e), "guess off by": stat(off), "noise off by": stat([o / s for o in off]), "loss of exact": radius(e - clean) ** 2 / s**2}
        print(t, out[t], flush=True)
    return out


def towards(classes, weight):
    data = d.dataset("eight", 2000, 7)
    corner = np.round(np.arctan2(data[:, 1], data[:, 0]) / (math.pi / 4)).astype(int) % 8
    everything, wanted = from_points(data), from_points(data[np.isin(corner, classes)])
    return lambda x, s: (1 + weight) * wanted(x, s) - weight * everything(x, s)


def guidance():
    out = {}
    for w in (0, 1, 3, 8):
        x = run(towards([1, 2, 3], w), 50, 1)
        corner = np.round(np.arctan2(x[:, 1], x[:, 0]) / (math.pi / 4)).astype(int) % 8
        out[w] = {"share in each corner": (np.bincount(corner, minlength=8) / N).tolist(), "radius": radius(x)}
        print(w, out[w], flush=True)
    return out


if __name__ == "__main__":
    path = HERE / "guess-results.json"
    for name in sys.argv[1:]:
        result = {"steps": steps, "placed": placed, "swap": swap, "copies": copies, "error": error, "guidance": guidance}[name]()
        saved = json.loads(path.read_text()) if path.exists() else {}
        path.write_text(json.dumps({**saved, name: result}, indent=1))
