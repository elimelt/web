"""Rebuild every clock of a sync_run.py run and measure what the theorem bounds.

For each run it reports
  - the one-way message delays (true time, CLOCK_MONOTONIC_RAW),
  - the largest spread max_i C_i(t) - min_j C_j(t) after the startup period
    t0 + tau * d, computed exactly: each C_i is linear between receipts, so
    the spread (a convex function on each such interval) peaks at an interval
    endpoint, and every endpoint is evaluated from both sides,
  - the paper's bound d (2 kappa tau + xi) with xi the largest unpredictable
    delay seen in the run, and the exact bound from the appendix's relation (11),
  - the smallest external-channel delay mu_ext for which no event at time t+mu_ext
    on any process gets a timestamp at or below an event at time t on another
    (the condition C_i(t + mu_ext) - C_j(t) > 0 of the paper).

Usage: python3 analyze.py raw/*.json > summary.json
"""

import bisect
import json
import statistics
import sys


def pct(xs, p):
    xs = sorted(xs)
    k = min(len(xs) - 1, max(0, int(round(p / 100 * (len(xs) - 1)))))
    return xs[k]


class Clock:
    """C_i(t) rebuilt from the initial offset, the rate and the logged receipts."""

    def __init__(self, t0, off, rho, recvs):
        self.rate = 1 + rho
        self.ts = [t0]
        self.cs = [off]
        self.mismatch = 0.0
        for _src, _s, tr, _tm, before, after in sorted(recvs, key=lambda r: r[2]):
            pred = self.cs[-1] + self.rate * (tr - self.ts[-1])
            self.mismatch = max(self.mismatch, abs(pred - before))
            self.ts.append(tr)
            self.cs.append(after)

    def at(self, t, left=False):
        k = (bisect.bisect_left if left else bisect.bisect_right)(self.ts, t) - 1
        k = max(k, 0)
        return self.cs[k] + self.rate * (t - self.ts[k])


def analyze(run):
    n, d, tau, kappa, mu, t0 = run["n"], run["d"], run["tau"], run["kappa"], run["mu"], run["t0"]
    t_end = t0 + run["duration"]
    clocks = [Clock(t0, run["off"][i], run["rho"][i], run["nodes"][i]["recvs"]) for i in range(n)]

    sent = {}
    for i, nd in enumerate(run["nodes"]):
        for j, s, ts, _tm in nd["sends"]:
            sent[(i, j, s)] = ts
    delays = []
    for j, nd in enumerate(run["nodes"]):
        for src, s, tr, _tm, _b, _a in nd["recvs"]:
            delays.append(tr - sent[(src, j, s)])
    lost = len(sent) - len(delays)
    xi_max = max(delays) - mu
    xi_p99 = pct(delays, 99) - mu

    breaks = sorted({t for c in clocks for t in c.ts if t <= t_end} | {t_end})
    t_start = t0 + tau * d

    def spread_at(t, left):
        vals = [c.at(t, left) for c in clocks]
        return max(vals) - min(vals)

    spread_max = 0.0
    for t in breaks:
        if t < t_start:
            continue
        spread_max = max(spread_max, spread_at(t, True), spread_at(t, False))
    spread_max = max(spread_max, spread_at(t_start, False))

    nu = mu + xi_max
    bound_thm = d * (2 * kappa * tau + xi_max)
    bound_exact = d * (2 * kappa * (tau + nu) + xi_max) + kappa * mu / (1 - kappa)

    # Smallest mu_ext with C_i(t + mu_ext) > C_j(t) for all i != j and t >= t_start.
    # g(t) = min_i C_i(t + m) - max_j C_j(t) is piecewise linear; its minimum lies
    # at a breakpoint of some C_i shifted by -m or of some C_j, approached from either side.
    def worst(m):
        cand = set()
        for t in breaks:
            for u in (t, t - m):
                if t_start <= u <= t_end - m:
                    cand.add(u)
        cand.add(t_start)
        cand.add(t_end - m)
        best = float("inf")
        for u in cand:
            for left in (True, False):
                vals_late = [c.at(u + m, left) for c in clocks]
                vals_early = [c.at(u, left) for c in clocks]
                for i in range(n):
                    for j in range(n):
                        if i != j:
                            best = min(best, vals_late[i] - vals_early[j])
        return best

    lo, hi = 0.0, max(spread_max * 2, 1e-6)
    while worst(hi) <= 0:
        hi *= 2
    for _ in range(30):
        mid = (lo + hi) / 2
        if worst(mid) > 0:
            hi = mid
        else:
            lo = mid
    mu_ext_safe = hi

    us = 1e6
    return {
        "topology": run["topology"],
        "n": n,
        "d": d,
        "tau": tau,
        "kappa": kappa,
        "mu_us": mu * us,
        "seed": run["seed"],
        "messages": len(delays),
        "lost": lost,
        "delay_us": {
            "min": min(delays) * us,
            "p50": statistics.median(delays) * us,
            "p99": pct(delays, 99) * us,
            "max": max(delays) * us,
        },
        "xi_max_us": xi_max * us,
        "xi_p99_us": xi_p99 * us,
        "spread_max_us": spread_max * us,
        "bound_thm_us": bound_thm * us,
        "bound_thm_p99_us": d * (2 * kappa * tau + xi_p99) * us,
        "bound_exact_us": bound_exact * us,
        "mu_ext_safe_us": mu_ext_safe * us,
        "spread_over_1mk_us": spread_max / (1 - kappa) * us,
        "rebuild_mismatch_ns": max(c.mismatch for c in clocks) * 1e9,
        "start_spread_us": spread_at(t0, False) * us,
    }


def main():
    out = []
    for path in sys.argv[1:]:
        with open(path) as f:
            out.append(analyze(json.load(f)))
    json.dump(out, sys.stdout, indent=1)
    print()


if __name__ == "__main__":
    main()
