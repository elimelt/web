"""Brute force behind the note on part II's preface, and the reference for its figure's test.

1. The figure: places 504 pieces one by one on 9 machines under four rules and, for each of
   the 512 sets of machines that can be off, counts pieces by copies left. Written without
   the figure's model.
2. loss.py: compares it with full enumeration on small clusters where every piece draws its own three machines,
   and with the exact chance for fixed groups, which can't all be lost independently.
3. Machines that fail one at a time and are repaired: the mean time to the first loss under
   each rule, from the chain of all sets of up to three machines that can be off.
4. The large cluster: average loss per power cut, and a simulated 74% for groups in which every two machines meet.
5. place.py: no group has two machines in one rack, and how many helpers a machine gets.

Run: python3 check.py          (prints one JSON object, fails if a check fails)
"""
import io
import json
import random
from contextlib import redirect_stdout
from fractions import Fraction
from itertools import combinations, product
from math import comb, isclose

with redirect_stdout(io.StringIO()) as printed:
    import loss
with redirect_stdout(io.StringIO()):
    import place

NAMES = "ABCDEFGHI"
# Written out by hand from the picture, on purpose.
ROWS = ["ABC", "DEF", "GHI"]
COLS = ["ADG", "BEH", "CFI"]
DIAG = ["AEI", "BFG", "CDH", "AFH", "BDI", "CEG"]
RULES = {
    "row": ROWS,
    "line": ROWS + COLS + DIAG,
    "rack": COLS + DIAG,
    "any": ["".join(t) for t in combinations(NAMES, 3)],
}


def figure():
    out = {}
    for rule, triples in RULES.items():
        pieces = [triples[i % len(triples)] for i in range(504)]
        assert all(sum(m in p for p in pieces) == 168 for m in NAMES)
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


def fixed_groups(machines, off):
    """Exact chance that some group is wholly off, all machines cut into threes. Of the ways to pick those that are off
    so that each group keeps a machine, t groups lose two of three and off - 2t lose one; either has 3 choices."""
    g = machines // 3
    safe = sum(comb(g, t) * comb(g - t, off - 2 * t) * 3 ** (off - t) for t in range(min(g, off // 2) + 1))
    return 1 - safe / comb(machines, off)


def small_clusters():
    n = 0
    for machines in (6, 9, 12):
        groups = [set(range(i, i + 3)) for i in range(0, machines, 3)]
        for off in range(3, machines + 1):
            sets = [set(s) for s in combinations(range(machines), off)]
            bad = sum(any(g <= s for g in groups) for s in sets)
            assert isclose(fixed_groups(machines, off), bad / len(sets), abs_tol=1e-12)
            n += 1
    for machines, pieces in ((5, 3), (6, 3), (7, 2), (9, 2)):
        triples = [set(t) for t in combinations(range(machines), 3)]
        for off in range(3, machines + 1):
            dead = set(range(off))  # by symmetry, any set of this size
            fatal = [t <= dead for t in triples]
            bad = sum(any(c) for c in product(fatal, repeat=pieces))
            assert isclose(loss.any_lost(machines, off, pieces), bad / len(triples) ** pieces, abs_tol=1e-12)
            n += 1
    return n


def every_pair(n=3003, off=30, cuts=4000):
    """Bose's construction, for n = 6t + 3, puts every two machines in exactly one group of three. 3,000 has no such
    plan, so this takes 3,003. How often does a random set of machines that are off hold a whole group?"""
    q = n // 3  # odd; machine (x, level) with x mod q
    half = (q + 1) // 2

    def third(a, b):
        (x, i), (y, j) = a, b
        if x == y:
            return x, 3 - i - j
        if i == j:
            return (x + y) * half % q, (i + 1) % 3
        if (j - i) % 3 == 1:  # b is the one level up: x + other = 2y
            z = (2 * y - x) % q
        else:
            (x, i), (y, j) = b, a
            z = (2 * y - x) % q
        return z, i

    rng = random.Random(1)
    for _ in range(2000):  # it is a plan: the third of any two machines leads back to either
        a, b = ((m % q, m // q) for m in rng.sample(range(n), 2))
        c = third(a, b)
        assert c not in (a, b) and third(a, c) == b and third(b, c) == a
    bad = 0
    for _ in range(cuts):
        dead = {(m % q, m // q) for m in rng.sample(range(n), off)}
        bad += any(third(a, b) in dead for a, b in combinations(sorted(dead), 2))
    return bad / cuts


def placement():
    """What place.py gives, for the 75 racks of 40 that it is run with."""
    rack = {m: i for i, r in enumerate(place.racks) for m in r}
    assert len(rack) == 3000 and len(place.groups) == 5000
    assert all(len({rack[m] for m in g}) == 3 for g in place.groups)
    others = {m: set() for m in rack}
    for g in place.groups:
        for m in g:
            others[m] |= set(g) - {m}
    assert place.place() in place.groups
    return {
        "helpers": sum(map(len, others.values())) / 3000,
        "any_three_in_one_rack": 10_000_000 * 75 * comb(40, 3) / comb(3000, 3),
    }


def large_cluster(machines=3000, off=30, pieces=10_000_000):
    p = Fraction(comb(off, 3), comb(machines, 3))
    exact = fixed_groups(machines, off)
    assert isclose(exact, loss.any_lost(machines, off, machines // 3), rel_tol=1e-3)
    return {
        "machines": machines,
        "off": off,
        "pieces": pieces,
        "copies_per_machine": pieces * 3 // machines,
        "spread": loss.any_lost(machines, off, pieces),
        "grouped": exact,
        "one_in": 1 / exact,
        "groups": machines // 3,
        "pieces_per_group": pieces // (machines // 3),
        "five_shuffles_at_most": 5 * float(machines // 3 * p),  # union bound over 5,000 groups
        "groups_for_every_pair": comb(machines, 2) / 3,  # at least
        "mean_groups_lost_with_every_pair": float(p * comb(machines, 2) / 3),
        "mean_lost": float(p * pieces),  # the same however the pieces are placed
        "every_pair_simulated": every_pair(),
    }


if __name__ == "__main__":
    fewest_for_all_helpers()
    print(json.dumps({"figure": figure(), "checked": small_clusters(), "one_at_a_time": losses_against_lines(), "large": large_cluster(), "place": placement(), "printed": printed.getvalue().split()}))
