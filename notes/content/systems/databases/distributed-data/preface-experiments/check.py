"""Brute force behind the note on part II's preface, and the reference for its figure's test.

1. The figure: places 252 pieces one by one on 9 machines under four rules and, for each of
   the 512 sets of machines that can be off, counts pieces by copies left. Written without
   the figure's model.
2. loss.py: compares both functions with full enumeration on small clusters.
3. The large cluster's average loss per power cut, which has to agree for both placements.

Run: python3 check.py          (prints one JSON object, fails if a check fails)
"""
import io
import json
from contextlib import redirect_stdout
from fractions import Fraction
from itertools import combinations, product
from math import comb, isclose

with redirect_stdout(io.StringIO()) as printed:
    import loss

NAMES = "ABCDEFGHI"
# Written out by hand from the picture, on purpose.
ROWS = ["ABC", "DEF", "GHI"]
COLS = ["ADG", "BEH", "CFI"]
DIAG = ["AEI", "BFG", "CDH", "AFH", "BDI", "CEG"]
RULES = {
    "row": ROWS,
    "rowcol": ROWS + COLS,
    "line": ROWS + COLS + DIAG,
    "any": ["".join(t) for t in combinations(NAMES, 3)],
}


def figure():
    out = {}
    for rule, triples in RULES.items():
        pieces = [triples[i % len(triples)] for i in range(252)]
        assert all(sum(m in p for p in pieces) == 84 for m in NAMES)
        sets = {}
        for mask in range(512):
            off = {NAMES[i] for i in range(9) if mask >> i & 1}
            left = [0, 0, 0, 0]
            for p in pieces:
                left[sum(m not in off for m in p)] += 1
            sets["".join(sorted(off))] = left
        threes = [v[0] for k, v in sets.items() if len(k) == 3]
        out[rule] = {
            "left": sets,
            "fatal": sum(n > 0 for n in threes),
            "mean": str(Fraction(sum(threes), len(threes))),
            "helpers": {m: sorted({x for p in pieces if m in p for x in p} - {m}) for m in NAMES},
        }
    return out


def fewest_for_all_helpers():
    """No 11 triples can hold all 36 pairs of machines, since each holds 3; the 12 lines do."""
    pairs = lambda ts: {q for t in ts for q in combinations(sorted(t), 2)}
    assert len(pairs(RULES["line"])) == 36 == comb(9, 2) and 11 * 3 < 36


def small_clusters():
    n = 0
    for machines in (6, 9, 12):
        groups = [set(range(i, i + 3)) for i in range(0, machines, 3)]
        for off in range(3, machines + 1):
            sets = [set(s) for s in combinations(range(machines), off)]
            bad = sum(any(g <= s for g in groups) for s in sets)
            assert isclose(loss.grouped(machines, off), bad / len(sets), abs_tol=1e-12)
            n += 1
    for machines, pieces in ((5, 3), (6, 3), (7, 2), (9, 2)):
        triples = [set(t) for t in combinations(range(machines), 3)]
        for off in range(3, machines + 1):
            dead = set(range(off))  # by symmetry, any set of this size
            fatal = [t <= dead for t in triples]
            bad = sum(any(c) for c in product(fatal, repeat=pieces))
            assert isclose(loss.spread(machines, off, pieces), bad / len(triples) ** pieces, abs_tol=1e-12)
            n += 1
    return n


def large_cluster(machines=3000, off=30, pieces=10_000_000):
    p = Fraction(comb(off, 3), comb(machines, 3))
    return {
        "machines": machines,
        "off": off,
        "pieces": pieces,
        "copies_per_machine": pieces * 3 // machines,
        "spread": loss.spread(machines, off, pieces),
        "grouped": loss.grouped(machines, off),
        "one_in": 1 / loss.grouped(machines, off),
        "groups": machines // 3,
        "pieces_per_group": pieces // (machines // 3),
        "five_shuffles_at_most": 5 * float(machines // 3 * p),  # union bound over 5,000 groups
        "mean_lost": float(p * pieces),  # the same for both, by linearity
    }


if __name__ == "__main__":
    fewest_for_all_helpers()
    print(json.dumps({"figure": figure(), "checked": small_clusters(), "large": large_cluster(), "printed": printed.getvalue().split()}))
