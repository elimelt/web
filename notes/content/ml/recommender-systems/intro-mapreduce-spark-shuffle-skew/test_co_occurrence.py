"""Both jobs in co_occurrence.py against counting by hand: for every two books,
how many sessions hold both. Runs on the 400 sampled sessions and on random sessions,
split over one machine or several.

  python3 test_co_occurrence.py
"""
import json
import random
from pathlib import Path

from co_occurrence import add_pair, add_rows, map_pairs, map_rows, run, top_ten


def check(sessions, machines):
    split = [sessions[m::machines] for m in range(machines)]
    held = {}
    for i, books in enumerate(sessions):
        for book in books:
            held.setdefault(book, set()).add(i)
    truth = {(a, b): len(held[a] & held[b]) for a in held for b in held if a < b and held[a] & held[b]}
    assert dict(run(split, map_pairs, add_pair, add_pair)) == truth
    rows = dict(run(split, map_rows, add_rows, top_ten))
    assert set(rows) == {book for pair in truth for book in pair}
    for book, top in rows.items():
        counts = [truth.get((min(book, o), max(book, o)), 0) for o in held if o != book]
        assert [n for _, n in top] == [n for n in sorted(counts, reverse=True)[:10] if n]
        assert all(truth[min(book, o), max(book, o)] == n for o, n in top)


sample = [list(map(int, s.split())) for s in json.loads((Path(__file__).parent / "sessions_400.json").read_text())["sessions"]]
for machines in (1, 7):
    check(sample, machines)
records = [sum(1 for _ in map_pairs(s)) for s in sample]
print("sample: records", sum(records), "largest session", max(map(len, sample)), "books,", max(records), "records")
assert sum(1 for s in sample for _ in map_rows(s)) == sum(map(len, sample))
assert (sum(records), max(records)) == (187878, 14196)
rng = random.Random(1)
for _ in range(300):
    check([[rng.randrange(12) for _ in range(rng.randrange(7))] for _ in range(rng.randrange(9))], rng.randrange(1, 5))
check([list("ABC"), list("AB"), list("BC")], 2)

# Why add_rows keeps every count: here X is A's second companion on both machines, and first in all.
split = [[["A", "P"]] * 3 + [["A", "X"]] * 2, [["A", "Q"]] * 3 + [["A", "X"]] * 2]
assert dict(run(split, map_rows, add_rows, top_ten))["A"][0] == ("X", 4)
print("both jobs match on the sample, 300 random inputs and ABC, AB, BC")
