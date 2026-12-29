"""Brute force behind the note on part II's preface, and the reference for its figure's test.

1. The figure: places 168 pieces one by one on 9 machines under four rules and, for each of
   the 512 sets of machines that can be off, counts pieces by copies left. Written without
   the figure's model.
2. loss.py: compares both functions with full enumeration on small clusters.
3. Machines that fail one at a time and are repaired: the mean time to the first loss under
   each rule, from the chain of all sets of up to three machines that can be off.
4. The large cluster's average loss per power cut, which has to agree for both placements, and
   how many groups it takes for every two machines to share one.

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
        pieces = [triples[i % len(triples)] for i in range(168)]
        assert all(sum(m in p for p in pieces) == 56 for m in NAMES)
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


def one_at_a_time(rule, dead_helpers_count, fail=1e-4):
    """Mean time to the first loss. Each machine fails at rate `fail`; one that is off is replaced at a rate
    equal to its number of helpers, or of helpers still running. With failures this rare, a fourth machine off at
    the same time doesn't matter and is left out."""
    groups = [sum(1 << NAMES.index(c) for c in g) for g in RULES[rule]]
    helpers = [0] * 9
    for m in range(9):
        for g in groups:
            if g >> m & 1:
                helpers[m] |= g & ~(1 << m)
    states = [s for s in range(512) if s.bit_count() < 4 and all(s & g != g for g in groups)]
    states.sort(key=int.bit_count, reverse=True)  # nothing off comes last
    at = {s: i for i, s in enumerate(states)}
    rows = []
    for s, i in at.items():
        row = {i: 0.0}
        for m in range(9):
            if s >> m & 1:
                rate = (helpers[m] if dead_helpers_count else helpers[m] & ~s).bit_count()
            elif s.bit_count() < 3:
                rate = fail
            else:
                continue
            row[i] += rate
            if s ^ 1 << m in at:
                row[at[s ^ 1 << m]] = -rate
        rows.append((row, 1.0))
    # Mean time t: rate out * t - sum(rate to next * t of next) = 1. Take the states out one by one.
    for i in range(len(rows) - 1):
        top, one = rows[i]
        for j in range(i + 1, len(rows)):
            row, right = rows[j]
            if i in row:
                k = row.pop(i) / top[i]
                for c, v in top.items():
                    if c > i:
                        row[c] = row.get(c, 0.0) - k * v
                rows[j] = (row, right - k * one)
    row, right = rows[-1]
    return right / row[len(rows) - 1]


def losses_against_lines():
    """How often each rule loses something, as a multiple of the 12 lines, under both readings of the repair rate."""
    out = {}
    for rule in RULES:
        out[rule] = [one_at_a_time("line", d) / one_at_a_time(rule, d) for d in (True, False)]
        if rule in ("any", "line", "row"):  # groups times the square of the repair time
            h = 2 if rule == "row" else 8
            assert isclose(out[rule][0], len(RULES[rule]) / h**2 / (12 / 64), rel_tol=1e-2)
    return out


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
        "groups_for_every_pair": comb(machines, 2) / 3,  # at least
        "mean_groups_lost_with_every_pair": float(p * comb(machines, 2) / 3),
        "mean_lost": float(p * pieces),  # the same for both, by linearity
    }


if __name__ == "__main__":
    fewest_for_all_helpers()
    print(json.dumps({"figure": figure(), "checked": small_clusters(), "one_at_a_time": losses_against_lines(), "large": large_cluster(), "printed": printed.getvalue().split()}))
