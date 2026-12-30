"""Passes every sequence of one to six words of the query language to the
title search and counts how the concatenated query parses: as intended,
as an error, or as a different tree. Writes tally.json."""
import itertools
import json

from recipes import QueryError, parse

WORDS = ["soup", "tove", "owner", "title", "is", "has", "or", "and", "[", "]"]

rows = []
for n in range(1, 7):
    count = {"typed": 0, "value": 0, "closing": 0, "error": 0, "changed": 0}
    first = None
    for pick in itertools.product(WORDS, repeat=n):
        word = " ".join(pick)
        count["typed"] += 1
        count["closing"] += "]" in pick
        try:
            tree = parse("owner is [mira] and title has [" + word + "]")
        except QueryError:
            count["error"] += 1
            continue
        meant = tree == ("and", ("owner", "is", "mira"), ("title", "has", word))
        count["value" if meant else "changed"] += 1
        if not meant:
            first = first or word
    rows.append({"words": n, **count, "first_changed": first})
    print(rows[-1])

total = {k: sum(r[k] for r in rows) for k in ("typed", "value", "closing", "error", "changed")}
# Without a "]" the input stays a value; with one, it never does.
assert total["closing"] == total["error"] + total["changed"]
print(total)
json.dump({"by_length": rows, "total": total}, open("tally.json", "w"), indent=1)
