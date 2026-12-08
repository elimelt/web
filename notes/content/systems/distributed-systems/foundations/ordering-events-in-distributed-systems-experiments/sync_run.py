"""Lamport's physical clock synchronization (rules IR1' and IR2') as real processes.

Each process is a separate OS process with its own UDP socket on the loopback
interface. True time is CLOCK_MONOTONIC_RAW, which every process on the
machine reads identically. Each process's hardware clock is that true time run
at its own rate 1 + rho_i, with |rho_i| < kappa, plus a random initial offset:

    H_i(t) = off_i + (1 + rho_i) * (t - t0)

so drift is simulated, while message delays and their jitter are whatever the
kernel and the scheduler produce. Every tau seconds each process sends its
clock reading T_m to each neighbour (rule IR2'(a)); on receipt the neighbour
sets C_j = max(C_j, T_m + mu) (rule IR2'(b)), where mu is a lower bound on the
delay. Between receipts a clock runs at its hardware rate (rule IR1').

Every send and receive is logged with its true time, so the analysis can
rebuild every C_i(t) exactly and measure the spread max_i C_i - min_j C_j.

Usage:
  python3 sync_run.py --topology line --n 4 --tau 0.5 --seed 1 --duration 20 --out run.json
"""

import argparse
import json
import multiprocessing as mp
import os
import random
import select
import socket
import struct
import time

TRUE = time.CLOCK_MONOTONIC_RAW
PKT = struct.Struct("!iiqd")  # sender, receiver, sequence number, T_m (s)


def now():
    return time.clock_gettime(TRUE)


def neighbours(topology, n):
    if topology == "complete":
        return [[j for j in range(n) if j != i] for i in range(n)]
    if topology == "ring":
        return [sorted({(i - 1) % n, (i + 1) % n}) for i in range(n)]
    if topology == "line":
        return [[j for j in (i - 1, i + 1) if 0 <= j < n] for i in range(n)]
    raise ValueError(topology)


def diameter(adj):
    n = len(adj)
    best = 0
    for s in range(n):
        dist = {s: 0}
        frontier = [s]
        while frontier:
            nxt = []
            for u in frontier:
                for v in adj[u]:
                    if v not in dist:
                        dist[v] = dist[u] + 1
                        nxt.append(v)
            frontier = nxt
        best = max(best, max(dist.values()))
    return best


def node(i, sock, ports, adj, rho, off, t0, tau, mu, duration, phases, outdir):
    rate = 1.0 + rho
    base_t, base_c = t0, off  # C_i(t) = base_c + rate * (t - base_t)

    def clock(t):
        return base_c + rate * (t - base_t)

    sends, recvs = [], []
    nxt = {j: t0 + phases[j] for j in adj}
    seq = {j: 0 for j in adj}
    end = t0 + duration
    sock.setblocking(False)
    while True:
        t = now()
        if t >= end:
            break
        due = min(nxt.values())
        if due <= t:
            for j in adj:
                if nxt[j] <= t:
                    ts = now()
                    tm = clock(ts)
                    sock.sendto(PKT.pack(i, j, seq[j], tm), ("127.0.0.1", ports[j]))
                    sends.append([j, seq[j], ts, tm])
                    seq[j] += 1
                    nxt[j] += tau
            continue
        r, _, _ = select.select([sock], [], [], min(due, end) - t)
        if not r:
            continue
        while True:
            try:
                data = sock.recv(64)
            except BlockingIOError:
                break
            tr = now()
            src, _, s, tm = PKT.unpack(data)
            before = clock(tr)
            after = max(before, tm + mu)
            base_t, base_c = tr, after
            recvs.append([src, s, tr, tm, before, after])
    with open(os.path.join(outdir, f"node{i}.json"), "w") as f:
        json.dump({"sends": sends, "recvs": recvs}, f)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--topology", default="line", choices=["line", "ring", "complete"])
    ap.add_argument("--n", type=int, default=4)
    ap.add_argument("--tau", type=float, default=0.5, help="seconds between messages on each link")
    ap.add_argument("--kappa", type=float, default=100e-6, help="rate bound; |rho_i| <= 0.9 kappa")
    ap.add_argument("--mu", type=float, default=20e-6, help="known lower bound on delay, seconds")
    ap.add_argument("--offset", type=float, default=5e-3, help="initial offsets drawn from [0, offset)")
    ap.add_argument("--duration", type=float, default=20.0)
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--out", required=True)
    a = ap.parse_args()

    rng = random.Random(a.seed)
    n = a.n
    adj = neighbours(a.topology, n)
    # Rates evenly spread over [-0.9 kappa, 0.9 kappa], assigned to processes at random.
    rhos = [0.9 * a.kappa * (2 * k / (n - 1) - 1) for k in range(n)]
    rng.shuffle(rhos)
    offs = [rng.uniform(0, a.offset) for _ in range(n)]
    phases = [{j: rng.uniform(0, a.tau) for j in adj[i]} for i in range(n)]

    socks = []
    for _ in range(n):
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.bind(("127.0.0.1", 0))
        socks.append(s)
    ports = [s.getsockname()[1] for s in socks]
    outdir = a.out + ".d"
    os.makedirs(outdir, exist_ok=True)

    ctx = mp.get_context("fork")
    t0 = now() + 0.5
    procs = [
        ctx.Process(target=node, args=(i, socks[i], ports, adj[i], rhos[i], offs[i], t0, a.tau, a.mu, a.duration, phases[i], outdir))
        for i in range(n)
    ]
    for p in procs:
        p.start()
    for p in procs:
        p.join()

    nodes = []
    for i in range(n):
        with open(os.path.join(outdir, f"node{i}.json")) as f:
            nodes.append(json.load(f))
        os.remove(os.path.join(outdir, f"node{i}.json"))
    os.rmdir(outdir)
    run = {
        "topology": a.topology,
        "n": n,
        "d": diameter(adj),
        "tau": a.tau,
        "kappa": a.kappa,
        "mu": a.mu,
        "seed": a.seed,
        "duration": a.duration,
        "t0": t0,
        "rho": rhos,
        "off": offs,
        "adj": adj,
        "nodes": nodes,
        "cpus": sorted(os.sched_getaffinity(0)),
    }
    with open(a.out, "w") as f:
        json.dump(run, f)


if __name__ == "__main__":
    main()
