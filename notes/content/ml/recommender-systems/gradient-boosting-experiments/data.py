"""goodbooks-10k as a table: will this reader give this book 4 or 5 stars?

10,000 of the 53,424 readers. Each reader's ratings, in the order given, are cut into 60% history,
20% training and 20% held out. The held-out rows are divided at random into a set that chooses the
number of trees and a set that is reported. All statistics come from the history alone.
"""
import csv
import random
import sys

NAMES = ["reader's mean", "reader's ratings", "book's mean", "book's ratings", "year",
         "reader's mean for the author", "reader's ratings of the author"]


def load(folder, readers=10_000, seed=0):
    author, year = {}, {}
    with open(f"{folder}/books.csv", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            b = int(r["book_id"])
            author[b] = r["authors"].split(",")[0]
            year[b] = float(r["original_publication_year"] or 0)
    rng = random.Random(seed)
    keep = set(rng.sample(range(1, 53425), readers))
    per = {}
    with open(f"{folder}/ratings.csv") as f:
        next(f)
        for line in f:
            u, b, r = line.split(",")
            if int(u) in keep:
                per.setdefault(int(u), []).append((int(b), int(r)))
    hist, train, held = [], [], []
    for u in sorted(per):
        rows = [(u, b, r) for b, r in per[u]]
        n = len(rows)
        hist += rows[:n * 6 // 10]
        train += rows[n * 6 // 10:n * 8 // 10]
        held += rows[n * 8 // 10:]
    rng.shuffle(train)
    rng.shuffle(held)

    def add(d, k, r):
        s = d.setdefault(k, [0, 0])
        s[0] += r
        s[1] += 1

    ru, rb, ra = {}, {}, {}
    for u, b, r in hist:
        add(ru, u, r)
        add(rb, b, r)
        add(ra, (u, author[b]), r)

    def mean(d, k):
        s = d.get(k)
        return (s[0] / s[1], s[1]) if s else (0.0, 0)     # 0 stands for "no history"

    def table(rows):
        X = [[*mean(ru, u), *mean(rb, b), year[b], *mean(ra, (u, author[b]))] for u, b, _ in rows]
        return [list(c) for c in zip(*X)], [int(r >= 4) for _, _, r in rows]

    half = len(held) // 2
    return dict(hist=hist, train=train, pick=held[:half], test=held[half:], table=table)


if __name__ == "__main__":
    d = load(sys.argv[1])
    print({k: len(v) for k, v in d.items() if k != "table"})
