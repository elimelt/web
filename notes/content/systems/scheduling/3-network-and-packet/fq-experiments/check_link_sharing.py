"""Tests the printed schedulers against fq.py, and on the capture if it is there.

python3 -I check_link_sharing.py [trace.json]     (trace.json: see parse_pcap.py)
"""
import json, os, random, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import fq
from link_sharing import FairQueue, RoundRobin


def replay(pkts, C):
    """Departure times of FairQueue on a link of C bytes per second."""
    q, dep, T, k = FairQueue(C), [None] * len(pkts), 0.0, 0
    for _ in pkts:
        if not q.waiting:
            T = max(T, pkts[k][0])
        while k < len(pkts) and pkts[k][0] <= T:
            q.arrive(pkts[k][0], pkts[k][2], pkts[k][1], k)
            k += 1
        i = q.send()
        T += pkts[i][1] / C
        dep[i] = T
    return dep


def worst(dep, ref, unit):
    return max((d - r) / unit for d, r in zip(dep, ref))


def main(trace=None):
    rng = random.Random(3)
    for trial in range(400):
        n = rng.randint(1, 6)
        pk = sorted((rng.randint(0, 6000), rng.randint(40, 1514), rng.randrange(n)) for _ in range(rng.randint(1, 30)))
        gps, _, _ = fq.gps(pk, 1.0)
        dep, ref = replay(pk, 1.0), fq.wfq(pk, 1.0)[0]
        big = max(p[1] for p in pk)
        assert worst(dep, gps, big) <= 1 + 1e-9, trial
        # Equal numbers may be broken either way; otherwise the two agree exactly.
        assert all(abs(a - b) < 1e-6 for a, b in zip(dep, ref)), trial
    q = FairQueue(1.0)
    same = [{"from": f} for f in "ABC"]
    for p in same:
        q.arrive(0, p["from"], 1500, p)
    assert [q.send() for _ in same] == same
    print("FairQueue: as fq.wfq in 400 random cases, never more than one largest packet late")

    for trial in range(400):
        flows = [[rng.randint(40, 1514) for _ in range(rng.randint(1, 12))] for _ in range(rng.randint(1, 6))]
        Q = rng.choice([100, 300, 500, 1514, 3000])
        rr = RoundRobin(Q)
        for f, sizes in enumerate(flows):
            for s in sizes:
                rr.arrive(f, s)
        got, turns = [], 0
        while rr.circle:
            f, sent = rr.turn()
            turns += 1
            got += [(s, f) for s in sent]
            assert sent or Q < 1514, trial
        rounds = fq.drr_rounds(flows, Q)
        assert got == [(s, f) for r in rounds for f, sent, _ in r for s in sent], trial
        assert turns == sum(map(len, rounds)), trial
    print("RoundRobin: as fq.drr_rounds in 400 random cases; a quantum of one largest packet always sends")

    if trace:
        rows = json.load(open(trace))
        for w in range(4):
            pk = [(t - 60 * w, L, f) for t, L, f in rows if 60 * w <= t < 60 * (w + 1)]
            C = sum(p[1] for p in pk) / 30
            gps, _, _ = fq.gps(pk, C)
            print("window", w, "FairQueue's latest packet:", round(worst(replay(pk, C), gps, 1514 / C), 3), "of a 1,514-byte packet")


if __name__ == "__main__":
    main(*sys.argv[1:])
