"""Experiment 2: n continuously backlogged flows with real packet-size sequences.

python3 -I run_backlogged.py trace.json out.json
Each run draws n flows (seeded) from the capture's flows with >= 20 packets and
replays each flow's own packet sizes, cycled, until the flow has offered
4 MB / n bytes. Flow i sends at a constant rate r_i drawn log-uniformly from 2x
to 8x its fair share C/n (C = 100 Mb/s), so the max-min fair allocation is
C/n each. Equal weights. Metrics over [0.05 H, 0.5 H], H = 4 MB / C, with a
check that every flow stays backlogged there:
  FM      max over flow pairs and sub-intervals of |dS_i - dS_j| (bytes)
  lag     max over flows and departure instants of S_gps - S (bytes);
          lead = S - S_gps (S_gps from the exact fluid GPS on the same arrivals)
  jain    Jain's index of bytes served per window of tau = k * n * Lmax / C
"""
import json, sys, os, bisect, random
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import fq

LMAX = 1514
TOTAL_BYTES = 4e6


def make(rows, n, seed):
    """n flows, each with B bytes of its own real packet sizes (cycled),
    arriving at a constant rate r_i = 2 * 4**u * C / n, u ~ U(0, 1)."""
    seqs = {}
    for _, L, f in rows:
        seqs.setdefault(f, []).append(L)
    cand = sorted(f for f, s in seqs.items() if len(s) >= 20)
    rng = random.Random(seed)
    pick = rng.sample(cand, n)
    C = 1.25e7  # 100 Mb/s in bytes/s
    B = TOTAL_BYTES / n
    pk = []
    for j, f in enumerate(pick):
        r = (C / n) * 2 * 4 ** rng.random()
        t, b, k, s = 0.0, 0, 0, seqs[f]
        while b < B:
            L = s[k % len(s)]
            pk.append((t, L, j))
            b += L
            t += L / r
            k += 1
    pk.sort(key=lambda p: (p[0], p[2]))
    horizon = n * B / C
    return pk, C, horizon


def service_at_departures(pk, dep, n, t0, t1):
    """Cumulative bytes per flow at every departure in [t0, t1].
    Service is linear between consecutive departures (one packet in flight),
    so pairwise differences reach their extremes at these instants."""
    order = sorted(range(len(pk)), key=lambda i: dep[i])
    cum = np.zeros(n)
    times, cols = [], []
    for i in order:
        cum[pk[i][2]] += pk[i][1]
        if t0 <= dep[i] <= t1:
            times.append(dep[i])
            cols.append(cum.copy())
    return np.array(times), np.array(cols).T


def gps_service(pk, tags, n, Vs):
    per = [[] for _ in range(n)]
    for i, (S, F) in enumerate(tags):
        per[pk[i][2]].append((S, F, pk[i][1]))
    out = np.zeros((n, len(Vs)))
    for f in range(n):
        p = sorted(per[f])
        Fs = [x[1] for x in p]
        pre = [0.0]
        for x in p:
            pre.append(pre[-1] + x[2])
        for j, V in enumerate(Vs):
            k = bisect.bisect_right(Fs, V)
            s = pre[k]
            if k < len(p) and p[k][0] < V:
                s += V - p[k][0]
            out[f, j] = s
    return out


def main(trace, out):
    rows = json.load(open(trace))
    res = []
    for n in (4, 16, 64):
        for seed in range(10):
            pk, C, horizon = make(rows, n, seed)
            t0, t1 = 0.05 * horizon, 0.5 * horizon
            tags = None
            scheds = {
                "fifo": lambda: fq.fifo(pk, C),
                "wfq": lambda: fq.wfq(pk, C),
                "wf2q": lambda: fq.wf2q(pk, C),
                "scfq": lambda: fq.scfq(pk, C),
                "sfq": lambda: fq.sfq(pk, C),
            }
            for Q in (300, 500, 1514, 3028, 6056, 15140):
                scheds[f"drr{Q}"] = (lambda Q=Q: fq.drr(pk, C, Q))
            for name, fn in scheds.items():
                dep, info = fn()
                times, S = service_at_departures(pk, dep, n, t0, t1)
                g = fq.GPS(C)
                tg, Vs, k = [None] * len(pk), [], 0
                for t in times:
                    while k < len(pk) and pk[k][0] <= t:
                        tg[k] = g.arrive(pk[k][0], pk[k][1], pk[k][2], k)
                        k += 1
                    g.advance(t)
                    Vs.append(g.V)
                for kk in range(k, len(pk)):
                    tg[kk] = g.arrive(pk[kk][0], pk[kk][1], pk[kk][2], kk)
                Sg = gps_service(pk, tg, n, Vs)
                dS = S - S[:, :1]
                fm = 0.0
                for i in range(n):
                    D = dS - dS[i]
                    fm = max(fm, float((D.max(axis=1) - D.min(axis=1)).max()))
                diff = Sg - S
                lag = float(diff.max())
                lead = float((-diff).max())
                jain = {}
                grid = np.linspace(times[0], times[-1], 8000)
                Sgrid = np.array([np.interp(grid, times, S[f]) for f in range(n)])
                for kk in (1, 10):
                    tau = kk * n * LMAX / C
                    hi = np.array([np.interp(grid + tau, times, S[f]) for f in range(n)])
                    ok = grid + tau <= times[-1]
                    x = (hi - Sgrid)[:, ok]
                    J = x.sum(0) ** 2 / (n * (x ** 2).sum(0))
                    jain[f"jain_min_{kk}"] = float(J.min())
                    jain[f"jain_mean_{kk}"] = float(J.mean())
                # check that every flow stays backlogged over the window
                arr_t = [np.array([p[0] for p in pk if p[2] == f]) for f in range(n)]
                arr_c = [np.cumsum([p[1] for p in pk if p[2] == f]) for f in range(n)]
                backlogged = all(
                    bool(np.all(arr_c[f][np.searchsorted(arr_t[f], times, side="right") - 1] > S[f] + 1e-6))
                    for f in range(n))
                tot = S[:, -1] - S[:, 0]
                res.append({"n": n, "seed": seed, "sched": name, "FM": fm, "all_backlogged": backlogged,
                            "packets": len(pk),
                            "lag": lag, "lead": lead,
                            "jain_total": float(tot.sum() ** 2 / (n * (tot ** 2).sum())),
                            **jain, "ops_per_pkt": info["ops"] / len(pk),
                            **{k2: v for k2, v in info.items() if k2 != "ops"}})
            print("n", n, "seed", seed, file=sys.stderr)
    json.dump(res, open(out, "w"), indent=0)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
