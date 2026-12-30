"""python3 test_place.py: place.py against shard_exp.py's ring and by hand."""

import numpy as np

import shard_exp as s
from place import by_count, by_names, by_table, h, points_of

keys = [f"user:{i}" for i in range(3000)]

four, five = list("ABCD"), list("ABCDE")
stay = sum(by_count(k, four) == by_count(k, five) for k in keys)
assert abs(stay / len(keys) - 1 / 5) < 0.03

table = [four[i % 4] for i in range(40)]
new = list(table)
new[7] = "E"
for k in keys:
    if h(k) % 40 == 7:
        assert by_table(k, new) == "E"
    else:
        assert by_table(k, new) == by_table(k, table)

names = [f"s0-{i}" for i in range(9)]
toks, owner = s.ring(9, 16, 0)
theirs = s.lookup(toks, owner, np.array([h(k) for k in keys], dtype=np.uint64))
nine = points_of(names, 16)
assert [by_names(k, nine) for k in keys] == [names[i] for i in theirs]
eight = points_of(names[:8], 16)
for k in keys:
    assert by_names(k, nine) in (by_names(k, eight), "s0-8")
print("ok")
