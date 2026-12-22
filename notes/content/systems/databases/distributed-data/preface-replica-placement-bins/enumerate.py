"""Brute-force failure enumeration for the replica-placement-bins figure's test.

Draws random placements of 12 partitions x 3 replicas on 6 nodes (some with
replicas left unplaced or doubled up on a node), and for every set of 1, 2 or
3 failed nodes records which fully placed partitions keep fewer than two live
copies or none. Written separately from the figure's model.ts.
Run: python3 enumerate.py > fixtures.json
"""
import itertools
import json
import random

NODES, PARTS, R = 6, 12, 3


def placement(rng):
    kind = rng.random()
    pl = []
    for _ in range(PARTS):
        if kind < 0.4:
            nodes = rng.sample(range(NODES), R)  # distinct nodes, any racks
        else:
            nodes = [rng.randrange(NODES) for _ in range(R)]  # may repeat a node
        if kind > 0.8:
            nodes = [n if rng.random() > 0.15 else -1 for n in nodes]  # some in the tray
        pl.extend(nodes)
    return pl


def record(pl):
    out = {"pl": pl, "rows": [], "pairs": {}}
    parts = [pl[p * R:(p + 1) * R] for p in range(PARTS)]
    for k in (1, 2, 3):
        maj_sets = all_sets = worst = 0
        for failed in itertools.combinations(range(NODES), k):
            down = set(failed)
            maj = [p for p, cs in enumerate(parts) if -1 not in cs and sum(c not in down for c in cs) < 2]
            gone = [p for p, cs in enumerate(parts) if -1 not in cs and all(c in down for c in cs)]
            maj_sets += bool(maj)
            all_sets += bool(gone)
            worst = max(worst, len(maj))
            if k == 2:
                out["pairs"]["%d,%d" % failed] = maj
        out["rows"].append([k, maj_sets, all_sets, worst])
    return out


def main():
    rng = random.Random(20261222)
    print(json.dumps([record(placement(rng)) for _ in range(150)], separators=(",", ":")))


if __name__ == "__main__":
    main()
