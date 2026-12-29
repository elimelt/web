"""Both jobs in co_occurrence.py against counting by hand: for every two books,
how many sessions hold both. Runs on the 400 sampled sessions and on random sessions.

  python3 test_co_occurrence.py
"""
import json
import random
from pathlib import Path

from co_occurrence import map_pairs, map_rows, reduce_pair, reduce_row, run


def check(sessions):
    held = {}
    for i, books in enumerate(sessions):
        for book in books:
            held.setdefault(book, set()).add(i)
    truth = {(a, b): len(held[a] & held[b]) for a in held for b in held if a < b and held[a] & held[b]}
    assert dict(run(map_pairs, reduce_pair, sessions)) == truth
    rows = dict(run(map_rows, reduce_row, sessions))
    assert set(rows) == {book for pair in truth for book in pair}
    for book, top in rows.items():
        counts = [truth.get((min(book, o), max(book, o)), 0) for o in held if o != book]
        assert [n for _, n in top] == [n for n in sorted(counts, reverse=True)[:10] if n]
        assert all(truth[min(book, o), max(book, o)] == n for o, n in top)


sample = [list(map(int, s.split())) for s in json.loads((Path(__file__).parent / "sessions_400.json").read_text())["sessions"]]
check(sample)
records = [sum(1 for _ in map_pairs(s)) for s in sample]
print("sample: records", sum(records), "largest session", max(map(len, sample)), "books,", max(records), "records")
assert sum(1 for s in sample for _ in map_rows(s)) == sum(map(len, sample))
assert (sum(records), max(records)) == (187878, 14196)
rng = random.Random(1)
for _ in range(300):
    check([[rng.randrange(12) for _ in range(rng.randrange(7))] for _ in range(rng.randrange(9))])
check([list("ABC"), list("AB"), list("BC")])
print("both jobs match on the sample, 300 random inputs and ABC, AB, BC")
