"""Every result a litmus test can have, by trying every order.

python3 orders.py           a table: which strange results need which pairs
python3 orders.py --json    the same as data, for the figure's tests
"""
from itertools import combinations, permutations


def results(threads, kept):
    """What can come out if only the `kept` pairs stay put."""
    ops = [(t, i, *op) for t, thread in enumerate(threads)
                       for i, op in enumerate(thread)]
    promised = [(p, q) for p in ops for q in ops
                if p[0] == q[0] and p[1] < q[1]
                and p[2] + q[2] in kept]
    found = set()
    for order in permutations(ops):
        if any(order.index(p) > order.index(q)
               for p, q in promised):
            continue
        end = {}
        for _, _, kind, place, value in order:
            if kind == "W":
                end[place] = value
            else:  # value names the register
                end[value] = end.get(place, 0)
        found.add(tuple(sorted(end.items())))
    return found


# W = store, R = load; "WR" is a store and a later load.
SB = [[("W", "x", 1), ("R", "y", "a")],
      [("W", "y", 1), ("R", "x", "b")]]

EVERY = {"WW", "WR", "RR", "RW"}
X86 = EVERY - {"WR"}

# The other tests, each with the result that one order can't give.
TESTS = {
    "SB": (SB, dict(a=0, b=0)),
    "MP": ([[("W", "x", 1), ("W", "y", 1)],
            [("R", "y", "a"), ("R", "x", "b")]], dict(a=1, b=0)),
    "LB": ([[("R", "x", "a"), ("W", "y", 1)],
            [("R", "y", "b"), ("W", "x", 1)]], dict(a=1, b=1)),
    "2+2W": ([[("W", "x", 1), ("W", "y", 2)],
              [("W", "y", 1), ("W", "x", 2)]], dict(x=1, y=1)),
    "R": ([[("W", "x", 1), ("W", "y", 1)],
           [("W", "y", 2), ("R", "x", "a")]], dict(a=0, y=2)),
    "S": ([[("W", "x", 2), ("W", "y", 1)],
           [("R", "y", "a"), ("W", "x", 1)]], dict(a=1, x=2)),
    "WRC": ([[("W", "x", 1)],
             [("R", "x", "a"), ("W", "y", 1)],
             [("R", "y", "b"), ("R", "x", "c")]], dict(a=1, b=1, c=0)),
    "IRIW": ([[("W", "x", 1)], [("W", "y", 1)],
              [("R", "x", "a"), ("R", "y", "b")],
              [("R", "y", "c"), ("R", "x", "d")]],
             dict(a=1, b=0, c=1, d=0)),
}


def possible(name, kept):
    threads, strange = TESTS[name]
    return any(strange.items() <= dict(r).items()
               for r in results(threads, kept))


def subsets():
    for size in range(5):
        yield from combinations(sorted(EVERY), size)


if __name__ == "__main__":
    import json
    import sys
    if "--json" in sys.argv:
        print(json.dumps({n: {"+".join(s): possible(n, set(s)) for s in subsets()} for n in TESTS}, indent=1))
        sys.exit()
    for name, (threads, _) in TESTS.items():
        need = []
        for s in subsets():
            if not possible(name, set(s)) and not any(set(m) <= set(s) for m in need):
                need.append(s)
        print(f"{name:5} results: one order {len(results(threads, EVERY)):2}, x86 {len(results(threads, X86)):2}, no promises {len(results(threads, set())):2}"
              f"   strange one gone with: {' or '.join('+'.join(m) for m in need)}")
