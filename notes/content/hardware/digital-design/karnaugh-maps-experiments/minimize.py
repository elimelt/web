"""Shortest sums of products of four variables, by brute force.

Independent of the page's code: products are tested against all 16
inputs, and covers are found by trying every set of prime implicants.
  python3 minimize.py             the facts the note states
  python3 minimize.py --reference random functions for the figure's test
"""
import itertools
import json
import random
import sys

NAMES = "ABCD"
CUBES = [(mask, value) for mask in range(16) for value in range(16)
         if value & ~mask == 0]


def covers(cube, m):
    return m & cube[0] == cube[1]


def literals(cube):
    return bin(cube[0]).count("1")


def term(cube):
    return "".join(NAMES[i] + ("" if cube[1] >> (3 - i) & 1 else "'")
                   for i in range(4) if cube[0] >> (3 - i) & 1) or "1"


def primes(on, dc=()):
    """Products with no 0 in them that no other such product contains."""
    ok = set(on) | set(dc)
    inside = [c for c in CUBES
              if all(m in ok for m in range(16) if covers(c, m))]
    maximal = [c for c in inside
               if not any(d != c and d[0] & c[0] == d[0]
                          and c[1] & d[0] == d[1] for d in inside)]
    return [c for c in maximal if any(covers(c, m) for m in on)]


def essential(on, dc=()):
    p = primes(on, dc)
    return [c for c in p
            if any([d for d in p if covers(d, m)] == [c] for m in on)]


def shortest(on, dc=()):
    """All covers with the fewest literals, that number, and the fewest products."""
    best, found, fewest_products = 99, [], 99
    p = primes(on, dc)
    for k in range(1, len(p) + 1):
        for s in itertools.combinations(p, k):
            if not all(any(covers(c, m) for c in s) for m in on):
                continue
            fewest_products = min(fewest_products, k)
            n = sum(map(literals, s))
            if n < best:
                best, found = n, []
            if n == best:
                found.append(s)
    return found, best, fewest_products


SEGMENTS = {
    "a": [0, 2, 3, 5, 6, 7, 8, 9], "b": [0, 1, 2, 3, 4, 7, 8, 9],
    "c": [0, 1, 3, 4, 5, 6, 7, 8, 9], "d": [0, 2, 3, 5, 6, 8, 9],
    "e": [0, 2, 6, 8], "f": [0, 4, 5, 6, 8, 9], "g": [2, 3, 4, 5, 6, 8, 9],
}


def show(name, on, dc=()):
    found, best, _ = shortest(on, dc)
    print(f"{name}: primes {' '.join(map(term, primes(on, dc)))}"
          f" | essential {' '.join(map(term, essential(on, dc))) or 'none'}"
          f" | {best} literals:",
          " or ".join(" + ".join(map(term, s)) for s in found))


if __name__ == "__main__":
    if "--reference" in sys.argv:
        rng, rows = random.Random(1953), []
        while len(rows) < 400:
            kind = [rng.choice("001X" if len(rows) % 2 else "01") for _ in range(16)]
            on = [m for m in range(16) if kind[m] == "1"]
            dc = [m for m in range(16) if kind[m] == "X"]
            if on:
                found, best, k = shortest(on, dc)
                rows.append({"on": on, "dc": dc, "literals": best,
                             "primes": sorted(map(term, primes(on, dc)))})
        print(json.dumps(rows, separators=(",", ":")))
        sys.exit()
    F = [0, 1, 2, 5, 8, 9, 10]
    show("map 1", F)
    show("map 1, its zeros", [m for m in range(16) if m not in F])
    show("map 2", [1, 5, 6, 7, 11, 12, 13, 15])
    show("no essentials", [1, 2, 3, 4, 5, 6])
    show("segment a, 10-15 as 0", SEGMENTS["a"])
    for s, on in SEGMENTS.items():
        show("segment " + s, on, range(10, 16))
    print("seven segments:", *(sum(shortest(on, dc)[1] for on in SEGMENTS.values())
          for dc in (range(10, 16), ())), "literals with 10-15 as X, as 0")
    for code in range(10, 16):
        lit = {s: {any(covers(c, code) for c in cover)
                   for cover in shortest(on, range(10, 16))[0]}
               for s, on in SEGMENTS.items()}
        assert all(len(v) == 1 for v in lit.values())  # ties agree on 10-15
        print(code, "lights", "".join(s for s in lit if True in lit[s]))
