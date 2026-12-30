from collections import Counter, defaultdict
from itertools import combinations

def map_pairs(books):
    books = sorted(set(books))
    for pair in combinations(books, 2):
        yield pair, 1

def add_pair(pair, counts):
    yield pair, sum(counts)

def map_rows(books):
    for book in set(books):
        others = set(books) - {book}
        if others:
            yield book, Counter(others)

def add_rows(book, rows):
    yield book, sum(rows, Counter())

def top_ten(book, rows):
    row = sum(rows, Counter())
    yield book, row.most_common(10)

def group(records):
    groups = defaultdict(list)
    for key, value in records:
        groups[key].append(value)
    return groups.items()

def run(machines, mapper, combiner, reducer):
    sent = []
    for sessions in machines:
        records = []
        for books in sessions:
            records += mapper(books)
        for key, values in group(records):
            sent += combiner(key, values)
    for key, values in group(sent):
        yield from reducer(key, values)
