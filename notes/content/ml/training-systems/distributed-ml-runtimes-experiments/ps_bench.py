"""A parameter server with synchronous (BSP), stale synchronous (SSP) and
asynchronous updates, run as real OS processes.

One server process holds the parameters of a small MLP (64-32-10, tanh,
softmax) trained on scikit-learn's copy of the UCI optical digits data. N
worker processes each own a disjoint shard of the training set. Every
iteration a worker pulls the parameters, computes a real minibatch gradient
with NumPy, sleeps for an emulated device time drawn from its own seeded RNG,
and pushes the gradient. Messages travel over multiprocessing Pipes (Unix
socket pairs, pickled arrays).

Consistency rule (Ho et al., NeurIPS 2013). A worker's clock is the number of
iterations it has pushed. A worker about to start iteration c may read only
when every worker's clock is at least c - s. s = 0 with aggregation is BSP:
the server averages the N gradients of a clock and applies them as one
update. For s >= 0 without aggregation (SSP) and for s = inf (asynchronous)
the server applies each gradient as it arrives, scaled by 1/N, so that with
no delay N pushes equal one BSP step.

The delay of a gradient is the number of pushes the server applied between
the read the gradient was computed from and the gradient's own application.

Usage: python3 ps_bench.py --mode ssp --s 2 --scenario transient --seed 1
Writes one JSON record to stdout.
"""

import argparse
import json
import math
import multiprocessing as mp
import os
import sys
import time
from multiprocessing.connection import wait

import numpy as np

HIDDEN = 32
BASE_MS = 20.0  # median emulated device time per iteration
SIGMA = 0.25  # lognormal spread of the device time
P_TRANSIENT = 0.05  # transient straggler: probability per iteration
TRANSIENT_X = 4.0  # ... and its slowdown factor
PERSISTENT_X = 2.0  # persistent straggler: worker N-1 is this much slower


def device_ms(rng, scenario, worker, n):
    """Emulated per-iteration device time in ms (seeded, so reproducible)."""
    t = BASE_MS * math.exp(SIGMA * rng.standard_normal())
    u = rng.random()
    if scenario == "transient" and u < P_TRANSIENT:
        t *= TRANSIENT_X
    if scenario == "persistent" and worker == n - 1:
        t *= PERSISTENT_X
    return t


def load_data():
    from sklearn.datasets import load_digits

    d = load_digits()
    x = d.data.astype(np.float64) / 16.0
    y = d.target.astype(np.int64)
    perm = np.random.default_rng(0).permutation(len(y))
    x, y = x[perm], y[perm]
    return x[:1437], y[:1437], x[1437:], y[1437:]


def init_params(seed):
    rng = np.random.default_rng(1000 + seed)
    w1 = rng.standard_normal((64, HIDDEN)) / math.sqrt(64)
    w2 = rng.standard_normal((HIDDEN, 10)) / math.sqrt(HIDDEN)
    return np.concatenate([w1.ravel(), np.zeros(HIDDEN), w2.ravel(), np.zeros(10)])


def unpack(theta):
    i = 0
    w1 = theta[i:i + 64 * HIDDEN].reshape(64, HIDDEN); i += 64 * HIDDEN
    b1 = theta[i:i + HIDDEN]; i += HIDDEN
    w2 = theta[i:i + HIDDEN * 10].reshape(HIDDEN, 10); i += HIDDEN * 10
    b2 = theta[i:i + 10]
    return w1, b1, w2, b2


def loss_grad(theta, x, y, want_grad=True):
    w1, b1, w2, b2 = unpack(theta)
    h = np.tanh(x @ w1 + b1)
    z = h @ w2 + b2
    z -= z.max(axis=1, keepdims=True)
    p = np.exp(z)
    p /= p.sum(axis=1, keepdims=True)
    m = len(y)
    loss = -np.log(p[np.arange(m), y] + 1e-12).mean()
    acc = float((p.argmax(axis=1) == y).mean())
    if not want_grad:
        return loss, acc
    dz = p
    dz[np.arange(m), y] -= 1.0
    dz /= m
    gw2 = h.T @ dz
    gb2 = dz.sum(axis=0)
    dh = (dz @ w2.T) * (1.0 - h * h)
    gw1 = x.T @ dh
    gb1 = dh.sum(axis=0)
    return np.concatenate([gw1.ravel(), gb1, gw2.ravel(), gb2]), loss


def worker_main(rank, n, conn, scenario, seed, batch):
    os.environ.setdefault("OMP_NUM_THREADS", "1")
    xtr, ytr, _, _ = load_data()
    shard = np.arange(rank, len(ytr), n)
    drng = np.random.default_rng([seed, rank, 7])  # device-time stream
    brng = np.random.default_rng([seed, rank, 11])  # minibatch stream
    clock = 0
    wait_s = 0.0
    compute_s = 0.0
    conn.recv()  # start barrier
    while True:
        t0 = time.perf_counter()
        conn.send(("pull", clock))
        msg = conn.recv()
        wait_s += time.perf_counter() - t0
        if msg[0] == "stop":
            break
        _, theta, version = msg
        t1 = time.perf_counter()
        idx = brng.choice(shard, size=batch, replace=False)
        g, _ = loss_grad(theta, xtr[idx], ytr[idx])
        compute_s += time.perf_counter() - t1
        time.sleep(device_ms(drng, scenario, rank, n) / 1000.0)
        clock += 1
        conn.send(("push", g, version, clock))
    conn.send(("stats", wait_s, compute_s, clock))


def server(args):
    n, s, mode = args.n, args.s, args.mode
    bound = math.inf if mode == "async" else s
    xtr, ytr, xte, yte = load_data()
    theta = init_params(args.seed)
    conns, procs = [], []
    ctx = mp.get_context("fork")
    for r in range(n):
        a, b = ctx.Pipe()
        p = ctx.Process(target=worker_main, args=(r, n, b, args.scenario, args.seed, args.batch))
        p.start()
        conns.append(a)
        procs.append(p)
    clocks = [0] * n
    pending = {}  # rank -> clock of a pull not yet answered
    version = 0  # pushes applied
    applied = 0
    agg = np.zeros_like(theta)
    agg_count = 0
    pushes = []  # (worker, clock, delay, t)
    curve = []
    stopped = False
    total = args.total

    def evaluate(t):
        loss, acc = loss_grad(theta, xte, yte, want_grad=False)
        curve.append([applied, round(t, 4), round(float(loss), 5), round(acc, 4)])

    for c in conns:
        c.send("go")
    t_start = time.perf_counter()
    evaluate(0.0)
    t_end = None
    live = set(range(n))
    stats = {}
    while live:
        for c in wait([conns[r] for r in live]):
            r = conns.index(c)
            msg = c.recv()
            now = time.perf_counter() - t_start
            if msg[0] == "pull":
                pending[r] = msg[1]
            elif msg[0] == "push":
                _, g, read_version, clk = msg
                clocks[r] = clk
                if not stopped:
                    if mode == "bsp":
                        agg += g
                        agg_count += 1
                        pushes.append((r, clk, 0, round(now, 4)))
                        applied += 1
                        if agg_count == n:
                            theta -= args.lr * agg / n
                            agg[:] = 0
                            agg_count = 0
                            version += 1
                    else:
                        theta -= args.lr * g / n
                        pushes.append((r, clk, version - read_version, round(now, 4)))
                        version += 1
                        applied += 1
                    if applied % args.eval_every == 0:
                        evaluate(now)
                    if applied >= total:
                        stopped = True
                        t_end = now
            elif msg[0] == "stats":
                stats[r] = msg[1:]
                live.discard(r)
                continue
            # answer every pull the rule now allows
            lo = min(clocks)
            for w in list(pending):
                if stopped:
                    conns[w].send(("stop",))
                    del pending[w]
                elif pending[w] - lo <= bound:
                    conns[w].send(("pull", theta.copy(), version))
                    del pending[w]
    for p in procs:
        p.join()
    delays = np.array([d for (_, _, d, _) in pushes], dtype=float)
    loss, acc = loss_grad(theta, xte, yte, want_grad=False)
    per_worker = [sum(1 for q in pushes if q[0] == w) for w in range(n)]
    return {
        "mode": mode,
        "s": None if bound == math.inf else s,
        "scenario": args.scenario,
        "seed": args.seed,
        "n": n,
        "lr": args.lr,
        "batch": args.batch,
        "total_pushes": applied,
        "wall_s": round(t_end, 4),
        "pushes_per_s": round(applied / t_end, 2),
        "per_worker_pushes": per_worker,
        "wait_s": [round(stats[w][0], 4) for w in range(n)],
        "compute_s": [round(stats[w][1], 4) for w in range(n)],
        "delay_mean": round(float(delays.mean()), 3),
        "delay_p99": float(np.percentile(delays, 99)),
        "delay_max": int(delays.max()),
        "delay_hist": np.bincount(delays.astype(int)).tolist(),
        "final_test_loss": round(float(loss), 5),
        "final_test_acc": round(acc, 4),
        "curve": curve,
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--mode", choices=["bsp", "ssp", "async"], required=True)
    ap.add_argument("--s", type=int, default=0)
    ap.add_argument("--scenario", choices=["jitter", "transient", "persistent"], default="jitter")
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--n", type=int, default=4)
    ap.add_argument("--total", type=int, default=600)
    ap.add_argument("--lr", type=float, default=0.5)
    ap.add_argument("--batch", type=int, default=32)
    ap.add_argument("--eval-every", type=int, default=40)
    args = ap.parse_args()
    if args.mode == "bsp":
        args.s = 0
    rec = server(args)
    json.dump(rec, sys.stdout)
    sys.stdout.write("\n")


if __name__ == "__main__":
    main()
