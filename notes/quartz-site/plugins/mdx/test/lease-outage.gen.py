"""Independent reference for the lease-outage figure.

Writes lease-outage.fixture.json: random two-server outage schedules and the
RFC 2131 client's run on each (every Request with its answer, every lease,
every loss), computed here without the TypeScript model. Run from this
directory: python3 lease-outage.gen.py
"""
import json
import random

LEASE = 86400.0
HORIZON = 48 * 3600.0
BACKOFF = [4, 8, 16, 32, 64]


def up(outages, server, t):
    for a, b in outages[server]:
        if a <= t < b:
            return False
    return True


def answer(outages, prefer, t):
    for s in ([prefer, "B" if prefer == "A" else "A"]):
        if up(outages, s, t):
            return s
    return None


def run(outages):
    leases = [(0.0, "A")]
    requests = []  # (t, kind, target, by)
    losses = []
    t = 0.0
    start, server = 0.0, "A"
    while True:
        t1, t2, exp = start + LEASE / 2, start + LEASE * 7 / 8, start + LEASE
        t = t1
        got = None
        # renewing: unicast until T2
        while t < t2 and t < HORIZON:
            ok = up(outages, server, t)
            requests.append((t, "renew", server, server if ok else None))
            if ok:
                got = server
                break
            wait = max(60.0, (t2 - t) / 2)
            t = min(t + wait, t2)
        if t >= HORIZON:
            break
        if got is None:
            # rebinding: broadcast until expiry
            t = t2
            while t < exp and t < HORIZON:
                by = answer(outages, server, t)
                requests.append((t, "rebind", None, by))
                if by:
                    got = by
                    break
                t = min(t + max(60.0, (exp - t) / 2), exp)
            if t >= HORIZON:
                break
        if got is None:
            t = exp
            losses.append(t)
            k = 0
            while t < HORIZON:
                by = answer(outages, server, t)
                if by:
                    got = by
                    break
                t += BACKOFF[min(k, 4)]
                k += 1
            if got is None:
                break
        start, server = t, got
        leases.append((start, server))
    return {"requests": [[r[0], r[1], r[2], r[3]] for r in requests], "leases": [list(l) for l in leases], "losses": losses}


def main():
    rng = random.Random(461)
    cases = []
    for _ in range(300):
        outages = {}
        for s in "AB":
            spans = []
            for _ in range(rng.randint(0, 4)):
                a = rng.randint(0, 191) * 900
                spans.append([a, min(HORIZON, a + rng.randint(1, rng.choice([12, 60, 120])) * 900)])
            outages[s] = spans
        cases.append({"outages": outages, "run": run(outages)})
    # Joint outages, so that some clients lose the address.
    for _ in range(150):
        c = rng.randint(40, 56) * 1800
        back = {"A": 60, "B": 16}
        outages = {s: [[c - rng.randint(back[s] // 2, back[s]) * 900, min(HORIZON, c + rng.randint(1, 20) * 900)]] for s in "AB"}
        cases.append({"outages": outages, "run": run(outages)})
    with open("lease-outage.fixture.json", "w") as f:
        json.dump(cases, f)


if __name__ == "__main__":
    main()
