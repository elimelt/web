"""Summarize uf.c's TSV output for the note.

  python3 -I summarize.py results/words.tsv results/github.tsv results/commits.tsv > summary.txt

Order 0 is the graph's natural edge order; orders 1-5 are shuffles. For each
variant, prints the natural-order value and the range over the five shuffles
of: mean find path length per edge find, forest height after the last edge,
the labelling pass's total path, and the median time in milliseconds.
"""
import csv
import sys


def rows(path):
    with open(path) as f:
        return list(csv.DictReader(f, delimiter="\t"))


def rng(vals, fmt):
    return f"{fmt(min(vals))}-{fmt(max(vals))}"


for path in sys.argv[1:]:
    data = rows(path)
    name = path.rsplit("/", 1)[-1].removesuffix(".tsv")
    comps = {r["components"] for r in data}
    assert len(comps) == 1, comps
    print(f"== {name}: components {comps.pop()}")
    keys = []
    for r in data:
        k = (r["link"], r["find"])
        if k not in keys:
            keys.append(k)
    print("variant\tmean_path nat\tshuffles\theight nat\tshuffles\tlongest nat\tlabel_path nat\tms nat (min-max)\tms shuffles (medians)")
    for k in keys:
        sel = [r for r in data if (r["link"], r["find"]) == k]
        nat = next(r for r in sel if r["order"] == "0")
        sh = [r for r in sel if r["order"] != "0"]
        ms = lambda r: float(r["med_ms"])
        f3 = lambda x: f"{x:.3f}"
        if k[0] == "BFS":
            print(f"{k[0]} {k[1]}\t-\t-\t-\t-\t-\t-\t{nat['med_ms']} ({nat['min_ms']}-{nat['max_ms']})\t{rng([ms(r) for r in sh], f3)}")
            continue
        mp = lambda r: float(r["mean_path"])
        h = lambda r: int(r["height"])
        print(
            f"{k[0]} {k[1]}\t{nat['mean_path']}\t{rng([mp(r) for r in sh], lambda x: f'{x:.4f}')}\t{nat['height']}\t{rng([h(r) for r in sh], str)}"
            f"\t{nat['longest_path']}\t{nat['label_path']}\t{nat['med_ms']} ({nat['min_ms']}-{nat['max_ms']})\t{rng([ms(r) for r in sh], f3)}"
        )
    print()
