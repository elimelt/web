"""Independent reference for the note's clock-sync figure.

Draws random schedules (rates, offsets, send times, delays) with Python's own
generator, runs Lamport's rules IR1' and IR2' over them with the same clock
update that sync_run.py applies on receipt, C = max(C, T_m + mu), and records
every receipt and the largest spread after the startup period. The figure's
test (quartz-site/plugins/mdx/test/clock-sync.test.mjs) replays each schedule
through the TypeScript model and compares.

Usage: python3 reference.py > ../../../../../quartz-site/plugins/mdx/test/clock-sync.fixture.json
"""

import json
import random

KAPPA = 100e-6
MU = 20e-6
N = 4


def neighbours(topology):
    if topology == "complete":
        return [[j for j in range(N) if j != i] for i in range(N)]
    if topology == "ring":
        return [sorted({(i - 1) % N, (i + 1) % N}) for i in range(N)]
    return [[j for j in (i - 1, i + 1) if 0 <= j < N] for i in range(N)]


DIAMETER = {"complete": 1, "ring": 2, "line": 3}


class PhysicalClock:
    """C(t) = c + rate (t - t_c) between receipts (rule IR1')."""

    def __init__(self, off, rho):
        self.rate, self.tc, self.c = 1 + rho, 0.0, off
        self.history = [(0.0, off)]

    def read(self, t):
        return self.c + self.rate * (t - self.tc)

    def receive(self, t, tm, mu):  # rule IR2'(b)
        before = self.read(t)
        self.tc, self.c = t, max(before, tm + mu)
        self.history.append((t, self.c))
        return before, self.c

    def at(self, t, left=False):
        best = self.history[0]
        for h in self.history:
            if h[0] < t or (not left and h[0] == t):
                best = h
        return best[1] + self.rate * (t - best[0])


def make_schedule(rng, topology, tau, xi, periods):
    rho = [0.9 * KAPPA * (2 * k / (N - 1) - 1) for k in range(N)]
    rng.shuffle(rho)
    off = [round(rng.uniform(0, 1e-3), 9) for _ in range(N)]
    horizon = periods * tau
    sends = []
    for i, adj in enumerate(neighbours(topology)):
        for j in adj:
            t = rng.uniform(0, tau)
            while t < horizon:
                # Rounded to the nanosecond so the fixture stays small; both sides read the same floats.
                sends.append({"from": i, "to": j, "t": round(t, 9), "delay": round(MU + rng.uniform(0, xi), 9)})
                t += tau * rng.uniform(0.8, 1.0) if rng.random() < 0.2 else tau
    return {"n": N, "rho": rho, "off": off, "sends": sends, "mu": MU, "horizon": horizon}


def run(sc):
    clocks = [PhysicalClock(sc["off"][i], sc["rho"][i]) for i in range(N)]
    events = []
    for k, s in enumerate(sc["sends"]):
        events.append((s["t"], 0, k))
        if s["t"] + s["delay"] <= sc["horizon"]:
            events.append((s["t"] + s["delay"], 1, k))
    events.sort()
    tm = {}
    receipts = []
    for t, kind, k in events:
        s = sc["sends"][k]
        if kind == 0:
            tm[k] = clocks[s["from"]].read(t)  # rule IR2'(a)
        else:
            before, after = clocks[s["to"]].receive(t, tm[k], sc["mu"])
            receipts.append({"p": s["to"], "from": s["from"], "t": t, "tm": tm[k], "before": before, "after": after})
    return clocks, receipts


def max_spread(clocks, start, horizon):
    times = sorted({h[0] for c in clocks for h in c.history if start <= h[0] <= horizon} | {start, horizon})
    best = 0.0
    for t in times:
        for left in (True, False):
            if left and t == start:
                continue
            vals = [c.at(t, left) for c in clocks]
            best = max(best, max(vals) - min(vals))
    return best


def main():
    rng = random.Random(1978)
    cases = []
    for k in range(24):
        topology = ["complete", "ring", "line"][k % 3]
        tau = rng.choice([0.1, 0.2, 0.5, 1, 2])
        xi = rng.choice([0, 25e-6, 50e-6, 100e-6, 200e-6, 400e-6])
        sc = make_schedule(rng, topology, tau, xi, rng.choice([4, 6, 8]))
        clocks, receipts = run(sc)
        d = DIAMETER[topology]
        cases.append({
            "topology": topology,
            "tau": tau,
            "xi": xi,
            "d": d,
            "schedule": sc,
            "receipts": len(receipts),
            # Every receipt for the first few cases; the clocks at the horizon for all.
            "trace": [[r["p"], r["from"], r["t"], r["tm"], r["before"], r["after"]] for r in receipts] if k < 6 else None,
            "final": [c.read(sc["horizon"]) for c in clocks],
            "spread": max_spread(clocks, tau * d, sc["horizon"]),
        })
    print(json.dumps(cases, separators=(",", ":")))


if __name__ == "__main__":
    main()
