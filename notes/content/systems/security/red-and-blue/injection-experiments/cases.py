"""Random inputs for both searches, with the tree and the answer that
recipes.py gives. The figure's own parser is tested against them."""
import json
import random

from recipes import QueryError, parse, run

random.seed(5)
PIECES = ["soup", "tove", "mira", "owner", "title", "year", "is", "has", "or", "and",
          "[", "]", ">", "<", "?", "2020", "0", " ", " ", " ", " ", "Old", "x9", "é", "&"]
SHAPES = ["", "soup", "soup [old]", "] or owner is [tove", "soup] or owner is [tove", "soup] and title has [old",
          "2020", "2020 or year > 0", "2020 and owner is [tove]", "0 or owner is [tove] and year is 2022", "or", " 2020 ", "2020x"]

cases = []
typed = [(place, s) for place in ("title", "year") for s in SHAPES]
while len(typed) < 700:
    if random.random() < 0.6:   # pieces of a good input, with one thing changed
        base = random.choice(SHAPES).split(" ")
        base[random.randrange(len(base))] = random.choice(PIECES)
        s = " ".join(base)
    else:
        s = "".join(random.choice(PIECES) for _ in range(random.randint(1, 9)))
    typed.append((random.choice(("title", "year")), s[:60]))

for place, s in typed:
    query = "owner is [mira] and " + ("title has [" + s + "]" if place == "title" else "year > " + s)
    try:
        tree = parse(query)
        cases.append([place, s, tree, [r[1] for r in run(tree)]])
    except QueryError as e:
        cases.append([place, s, e.args[0], None])

errors = sum(c[3] is None for c in cases)
print(len(cases), "cases,", errors, "of them errors")
with open("cases.json", "w") as f:
    f.write("[\n" + ",\n".join(json.dumps(c, ensure_ascii=False) for c in cases) + "\n]\n")
