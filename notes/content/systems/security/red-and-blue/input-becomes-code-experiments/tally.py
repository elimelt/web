"""Somebody who knows the words of the language, but not the query, types
every row of up to six of them into the title search. What does the joined
query become? Writes tally.json."""
import itertools
import json

from recipes import QueryError, parse

WORDS = ["soup", "tove", "owner", "title", "is", "has", "or", "and", "[", "]"]

rows = []
for n in range(1, 7):
    count = {"typed": 0, "value": 0, "error": 0, "changed": 0}
    first = None
    for pick in itertools.product(WORDS, repeat=n):
        word = " ".join(pick)
        count["typed"] += 1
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

total = {k: sum(r[k] for r in rows) for k in ("typed", "value", "error", "changed")}
print(total, "errors for each change:", round(total["error"] / max(1, total["changed"])))
json.dump({"by_length": rows, "total": total}, open("tally.json", "w"), indent=1)
