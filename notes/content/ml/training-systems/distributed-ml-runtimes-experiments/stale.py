"""What a late gradient costs: a small network trained on gradients that were
computed from old weights.

A 784-64-64-10 ReLU network on Fashion-MNIST, minibatches of 32, plain NumPy.
One process; no server and no real waiting, so the results are accuracies and
not times.

  python3 stale.py delay > stale-delay.json   every gradient is d updates late
  python3 stale.py limit > stale-limit.json   the largest rate, to a quarter of a
      doubling, at which SGD still learns with every seed
  python3 stale.py limit-adam > stale-limit-adam.json   the same for Adam, to a
      factor of two
  python3 stale.py race  > stale-race.json    the order and the delays of a
      parameter server with one worker twice as slow, from sim_ref.py's
      model of ps_bench.py; accuracy after equal simulated time
  python3 stale.py reach > stale-reach.json   the same race looked at often, for
      the time that each rule needs to reach a given accuracy
  python3 stale.py alone > stale-alone.json   one worker whose gradients are all
      on time and applied one by one, for comparison with the above

The four Fashion-MNIST files are downloaded to $FMNIST (/tmp/fmnist).
Set OMP_NUM_THREADS=1 and OPENBLAS_NUM_THREADS=1.
"""
import gzip
import json
import math
import os
import sys
import urllib.request

import numpy as np

from sim_ref import bench_durations, simulate

URL = ("https://raw.githubusercontent.com/zalandoresearch/"
       "fashion-mnist/master/data/fashion/")
DIR = os.environ.get("FMNIST", "/tmp/fmnist")
SIZES = [784, 64, 64, 10]
BATCH = 32
SEEDS = range(5)
RATES = {
    "sgd": [0.0025 * 2 ** k for k in range(10)],
    "momentum": [0.0005 * 2 ** k for k in range(9)],
    "adam": [0.000015625 * 2 ** k for k in range(11)],
}
# The race needs lower rates: 16 workers without a bound run 15 updates late.
RACE_RATES = {
    "sgd": [0.0025 * 2 ** k for k in range(9)],
    "adam": [0.000015625 * 2 ** k for k in range(11)],
}


def load(name, offset):
    path = os.path.join(DIR, name)
    if not os.path.exists(path):
        os.makedirs(DIR, exist_ok=True)
        urllib.request.urlretrieve(URL + name, path)
    return np.frombuffer(gzip.open(path).read(), np.uint8, offset=offset)


def images(name):
    return load(name, 16).reshape(-1, 784).astype(np.float32) / 255


X, Y = images("train-images-idx3-ubyte.gz"), load("train-labels-idx1-ubyte.gz", 8)
XT, YT = images("t10k-images-idx3-ubyte.gz"), load("t10k-labels-idx1-ubyte.gz", 8)
SIZE = sum(a * b + b for a, b in zip(SIZES, SIZES[1:]))


def views(flat):
    """Weights and biases of each layer, as views into one flat vector."""
    out, i = [], 0
    for a, b in zip(SIZES, SIZES[1:]):
        out.append((flat[i:i + a * b].reshape(a, b), flat[i + a * b:i + a * b + b]))
        i += a * b + b
    return out


def init(rng):
    flat = np.zeros(SIZE, np.float32)
    for w, _ in views(flat):
        w[:] = rng.normal(0, math.sqrt(2 / w.shape[0]), w.shape)
    return flat


def gradient(flat, x, y):
    layers, h = views(flat), [x]
    for i, (w, b) in enumerate(layers):
        x = x @ w + b
        if i < len(layers) - 1:
            x = np.maximum(x, 0)
        h.append(x)
    q = np.exp(x - x.max(1, keepdims=True))
    q /= q.sum(1, keepdims=True)
    q[np.arange(len(y)), y] -= 1
    g = q / len(y)
    out = np.empty(SIZE, np.float32)
    for i, (gw, gb) in reversed(list(enumerate(views(out)))):
        gw[:], gb[:] = h[i].T @ g, g.sum(0)
        if i:
            g = (g @ layers[i][0].T) * (h[i] > 0)
    return out


def accuracy(flat):
    if not np.isfinite(flat).all():
        return 0.1
    x = XT
    layers = views(flat)
    for w, b in layers[:-1]:
        x = np.maximum(x @ w + b, 0)
    w, b = layers[-1]
    return float(((x @ w + b).argmax(1) == YT).mean())


class Optimizer:
    def __init__(self, name, rate):
        self.name, self.rate, self.t = name, rate, 0
        self.m = np.zeros(SIZE, np.float32)
        self.v = np.zeros(SIZE, np.float32)

    def step(self, g):
        """The change to add to the weights."""
        self.t += 1
        if self.name == "sgd":
            return -self.rate * g
        if self.name == "momentum":
            self.m = 0.9 * self.m + g
            return -self.rate * self.m
        self.m = 0.9 * self.m + 0.1 * g
        self.v = 0.999 * self.v + 0.001 * g * g
        m, v = self.m / (1 - 0.9 ** self.t), self.v / (1 - 0.999 ** self.t)
        return -self.rate * m / (np.sqrt(v) + 1e-8)


def late(name, rate, delay, seed, updates=1000):
    """Accuracy after `updates` updates, each `delay` updates late."""
    rng = np.random.default_rng(seed)
    theta, opt = init(rng), Optimizer(name, rate)
    old = [theta]
    for _ in range(updates):
        i = rng.integers(0, len(Y), BATCH)
        g = gradient(old[0], X[i], Y[i])
        theta = theta + opt.step(g)
        old.append(theta)
        if len(old) > delay + 1:
            old.pop(0)
    return accuracy(theta)


def race(name, rate, n, bound, seed, horizon_ms, marks):
    """Accuracy at each simulated time in marks. bound 0 averages each round."""
    table = bench_durations(seed, "persistent", n, 4 * int(horizon_ms / 20) + 50)
    total = int(horizon_ms / 20 * n * 1.3)
    run = simulate(n, bound, bound == 0, total, lambda w, c: table[w][c])
    rng = np.random.default_rng(seed)
    theta, opt = init(rng), Optimizer(name, rate)
    shards = [np.arange(w, len(Y), n) for w in range(n)]
    history, round_, out, k = {0: theta}, [], [], 0
    pushes = list(zip(run["spans"], run["delays"]))
    left = list(marks)
    version = used = 0
    for (w, _, end), delay in pushes:
        while left and end > left[0]:
            out.append(accuracy(theta))
            left.pop(0)
        if not left:
            break
        i = rng.choice(shards[w], BATCH)
        used += 1
        g = gradient(history[version - delay], X[i], Y[i])
        if bound == 0:
            round_.append(g)
            if len(round_) < n:
                continue
            g, round_ = sum(round_) / n, []
        theta = theta + opt.step(g)
        version += 1
        history[version] = theta
        history.pop(version - 400, None)
    assert not left, "simulated run too short"
    return out, used, version, float(np.mean(run["delays"][:used]))


def main_delay():
    rows = []
    for name, rates in RATES.items():
        for delay in (0, 1, 3, 7, 15):
            for rate in rates:
                acc = [late(name, rate, delay, s) for s in SEEDS]
                rows.append({"optimizer": name, "delay": delay, "rate": rate,
                             "acc": [round(a, 4) for a in acc]})
                print(name, delay, rate, round(np.mean(acc), 3), file=sys.stderr, flush=True)
    return rows


def main_limit():
    """Steps down from three times the quadratic's limit until all seeds learn."""
    rows = []
    for delay in (0, 1, 2, 3, 5, 7, 11, 15):
        k = round(4 * math.log2(3 * math.sin(math.pi / (2 * (2 * delay + 1)))))
        while True:
            rate, acc = 2 ** (k / 4), []
            for s in SEEDS:
                acc.append(round(late("sgd", rate, delay, s), 4))
                if acc[-1] < 0.5:
                    break
            rows.append({"delay": delay, "rate": round(rate, 5), "acc": acc,
                         "learns": min(acc) >= 0.5})
            print(rows[-1], file=sys.stderr, flush=True)
            if min(acc) >= 0.5:
                break
            k -= 1
    return rows


def main_limit_adam():
    """Steps down from 0.128 by halves until all seeds learn."""
    rows = []
    for delay in (0, 1, 3, 7, 15):
        rate = 0.128
        while True:
            acc = []
            for s in SEEDS:
                acc.append(round(late("adam", rate, delay, s), 4))
                if acc[-1] < 0.5:
                    break
            rows.append({"delay": delay, "rate": rate, "acc": acc, "learns": min(acc) >= 0.5})
            print(rows[-1], file=sys.stderr, flush=True)
            if min(acc) >= 0.5:
                break
            rate /= 2
    return rows


# For `reach`: rates around the best of `race`, by (optimizer, bound, n).
REACH_RATES = {
    ("sgd", 0, 4): [0.04, 0.08, 0.16, 0.32],
    ("sgd", math.inf, 4): [0.02, 0.04, 0.08],
    ("sgd", 0, 16): [0.08, 0.16, 0.32],
    ("sgd", math.inf, 16): [0.005, 0.01, 0.02, 0.04],
    ("adam", 0, 4): [0.001, 0.002, 0.004, 0.008, 0.016],
    ("adam", math.inf, 4): [0.00025, 0.0005, 0.001],
    ("adam", 0, 16): [0.002, 0.004, 0.008],
    ("adam", math.inf, 16): [0.00003125, 0.0000625, 0.000125, 0.00025],
}


def main_reach():
    rows, marks = [], [250 * k for k in range(1, 33)]
    for (name, bound, n), rates in REACH_RATES.items():
        for rate in rates:
            got = [race(name, rate, n, bound, s, marks[-1], marks) for s in range(1, 6)]
            rows.append({"optimizer": name, "n": n, "rate": rate,
                         "bound": None if bound == math.inf else bound,
                         "marks_ms": marks, "acc": [[round(a, 4) for a in g[0]] for g in got],
                         "gradients": [g[1] for g in got]})
            print(name, n, bound, rate, rows[-1]["gradients"], file=sys.stderr, flush=True)
    return rows


def main_alone():
    rows, marks = [], list(range(50, 3001, 50))
    for name, rates in (("sgd", [0.04, 0.08, 0.16]), ("adam", [0.00025, 0.0005, 0.001, 0.002, 0.004, 0.008])):
        for rate in rates:
            runs = []
            for seed in range(1, 6):
                rng = np.random.default_rng(seed)
                theta, opt = init(rng), Optimizer(name, rate)
                out = []
                for k in range(1, marks[-1] + 1):
                    i = rng.integers(0, len(Y), BATCH)
                    theta = theta + opt.step(gradient(theta, X[i], Y[i]))
                    if k % 50 == 0:
                        out.append(round(accuracy(theta), 4))
                runs.append(out)
            rows.append({"optimizer": name, "rate": rate, "marks_gradients": marks, "acc": runs})
            print(name, rate, runs[0][-1], file=sys.stderr, flush=True)
    return rows


def race_row(n, name, bound, rate):
    marks = [1000, 2000, 4000, 8000]
    got = [race(name, rate, n, bound, s, marks[-1], marks) for s in (1, 2, 3)]
    return {"optimizer": name, "n": n, "rate": rate,
            "bound": None if bound == math.inf else bound,
            "marks_ms": marks, "acc": [[round(a, 4) for a in g[0]] for g in got],
            "gradients": [g[1] for g in got], "updates": [g[2] for g in got],
            "mean_delay": [round(g[3], 2) for g in got]}


def main_race():
    rows = []
    for n in (4, 16):
        for name in ("sgd", "adam"):
            for bound in (0, 3, math.inf):
                for rate in RACE_RATES[name]:
                    rows.append(race_row(n, name, bound, rate))
                    print(rows[-1], file=sys.stderr, flush=True)
    return rows


if __name__ == "__main__":
    np.seterr(all="ignore")
    rows = {"delay": main_delay, "limit": main_limit, "limit-adam": main_limit_adam,
            "race": main_race, "reach": main_reach, "alone": main_alone}[sys.argv[1]]()
    print("[" + ",\n ".join(json.dumps(r) for r in rows) + "]")
