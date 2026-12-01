"""Independent checks of fq.py.

python3 -I check_fq.py
1. Fluid GPS departure times agree with literal byte-by-byte round robin
   (one byte per backlogged flow per round) to within two rounds (2n bytes).
2. WFQ never finishes a packet more than Lmax/C after GPS (Parekh-Gallager
   Theorem 1), and WF2Q obeys the same bound.
3. The event-driven DRR sends packets in the order of the round-by-round DRR
   when every packet is present at time 0, and its deficit stays in [0, Lmax).
"""
import os, random, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import fq


def byte_rr(pkts):
    """Byte-by-byte round robin over integer arrival times and sizes."""
    queues = {}
    left = {}
    done = {}
    order = sorted(range(len(pkts)), key=lambda i: pkts[i][0])
    t, k, flows = 0, 0, []
    while len(done) < len(pkts):
        while k < len(order) and pkts[order[k]][0] <= t:
            i = order[k]
            f = pkts[i][2]
            if f not in queues:
                queues[f] = []
                flows.append(f)
            queues[f].append(i)
            left[i] = pkts[i][1]
            k += 1
        active = [f for f in flows if queues[f]]
        if not active:
            t = pkts[order[k]][0]
            continue
        for f in active:            # one round: one byte from each backlogged flow
            i = queues[f][0]
            left[i] -= 1
            t += 1
            if left[i] == 0:
                done[i] = t
                queues[f].pop(0)
    return [done[i] for i in range(len(pkts))]


def main():
    rng = random.Random(1)
    worst = 0.0
    for trial in range(300):
        n = rng.randint(1, 5)
        pk = []
        for _ in range(rng.randint(1, 25)):
            pk.append((rng.randint(0, 3000), rng.randint(40, 1500), rng.randrange(n)))
        pk.sort(key=lambda p: p[0])
        C = 1.0
        gdep, _, _ = fq.gps(pk, C)
        bdep = byte_rr(pk)
        for g, b in zip(gdep, bdep):
            assert abs(g - b) <= 2 * n, (trial, g, b)
        Lmax = max(L for _, L, _ in pk)
        for fn in (fq.wfq, fq.wf2q):
            dep, _ = fn(pk, C)
            for d, g in zip(dep, gdep):
                worst = max(worst, (d - g) / Lmax)
                assert d - g <= Lmax + 1e-6, (trial, fn.__name__, d, g)
    print("GPS vs byte-by-byte RR: ok; WFQ/WF2Q worst lag", round(worst, 3), "x Lmax/C")

    for trial in range(200):
        n = rng.randint(1, 6)
        flows = [[rng.randint(40, 1500) for _ in range(rng.randint(1, 12))] for _ in range(n)]
        Q = rng.choice([100, 300, 500, 1514, 3000])
        pk = [(0.0, L, f) for f in range(n) for L in flows[f]]
        dep, _ = fq.drr(pk, 1.0, Q)
        order = [pk[i][1:] for i in sorted(range(len(pk)), key=lambda i: dep[i])]
        ref = [(L, f) for r in fq.drr_rounds(flows, Q) for f, sent, _ in r for L in sent]
        assert [tuple(x) for x in order] == ref, trial
        Lmax = max(max(s) for s in flows)
        for r in fq.drr_rounds(flows, Q):
            for _, _, d in r:
                assert 0 <= d < Lmax, (trial, d)
    print("DRR event-driven vs round-by-round: ok; deficit in [0, Lmax): ok")


if __name__ == "__main__":
    main()
