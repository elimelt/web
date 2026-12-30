"""The listing against brute force, and the reference answers for the figure's own copy of it.

    python test_lookup.py            run the checks
    python test_lookup.py --write    also write lookup_reference.json
"""
import json, os, random, sys
from types import SimpleNamespace

from lookup import from_left, from_right, resume


def valid(cache, names, reach, n):
    """By definition: may a model with all three kinds of layer start after n blocks?"""
    if n == 0:
        return True
    kv = all(x in cache.kv for x in names[:n])
    tail = all(x in cache.tails for x in names[max(0, n - reach):n])
    return kv and tail and names[n - 1] in cache.states


def random_case(rng):
    n, reach = rng.randint(0, 9), rng.randint(1, 5)
    keep = lambda p: [i for i in range(n) if rng.random() < p]
    return dict(n=n, reach=reach, kv=keep(0.9), tails=keep(0.7), states=keep(0.4))


def answer(c):
    cache = SimpleNamespace(kv=set(c["kv"]), tails=set(c["tails"]), states=set(c["states"]))
    names = list(range(c["n"]))
    got = resume(cache, names, c["reach"])
    want = max(n for n in range(c["n"] + 1) if valid(cache, names, c["reach"], n))
    assert got == want, (c, got, want)
    # Each layer's scan alone, against its own definition.
    ok = lambda f: max(n for n in range(c["n"] + 1) if f(n))
    assert from_left(cache.kv, names) == ok(lambda n: all(x in cache.kv for x in names[:n]))
    assert from_right(cache.tails, names, c["reach"]) == ok(lambda n: all(x in cache.tails for x in names[max(0, n - c["reach"]):n]))
    assert from_right(cache.states, names, 1) == ok(lambda n: n == 0 or names[n - 1] in cache.states)
    return got


# The example in the note: 14 blocks shared, states after 10 and 5, the window's K,V before 10 dropped.
example = SimpleNamespace(kv=set(range(14)), tails={1, 2, 3, 4, 10, 11, 12, 13}, states={9, 4})
assert from_right(example.tails, list(range(14)), 4) == 14
assert resume(example, list(range(14)), 4) == 5

rng = random.Random(6)
cases = [random_case(rng) for _ in range(200_000)]
answers = [answer(c) for c in cases]
print(len(cases), "random caches agree with brute force;", sum(a > 0 for a in answers), "of them can resume somewhere")
if "--write" in sys.argv:
    some = [dict(c, resume=a) for c, a in zip(cases[:400], answers)]
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "lookup_reference.json"), "w") as f:
        f.write("[\n" + ",\n".join(json.dumps(c, separators=(",", ":")) for c in some) + "\n]\n")
