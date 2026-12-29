"""python3 test_deferred.py: the listing on the page, on its own lists and with unequal sides."""
from itertools import permutations
from random import Random

from deferred import match


def named(rows, me, them):
    return {f"{me}{i + 1}": [f"{them}{d}" for d in row] for i, row in enumerate(rows.split())}


C, S = named("1243 2314 1342 2314", "C", "S"), named("4312 3124 1342 4231", "S", "C")
assert match(C, S) == {"S1": "C3", "S2": "C1", "S3": "C4", "S4": "C2"}

# With one student too many the same code stops, and one student is left out,
# whoever asks. Nobody, matched or not, would rather be with someone who agrees.
rng = Random(1)
for _ in range(2000):
    few, many = ([list(rng.choice(p)) for _ in range(k)] for p, k in
                 [(list(permutations(range(5))), 4), (list(permutations(range(4))), 5)])
    few, many = dict(enumerate(few)), dict(enumerate(many))
    ends = [match(few, many), {s: c for c, s in match(many, few).items()}]
    assert set(ends[0]) == set(ends[1]) and len(ends[0]) == 4
    for held in ends:
        got = {c: s for s, c in held.items()}
        for c in few:
            for s in few[c][: few[c].index(got[c])]:
                assert s in held and many[s].index(held[s]) < many[s].index(c)
print("ok")
