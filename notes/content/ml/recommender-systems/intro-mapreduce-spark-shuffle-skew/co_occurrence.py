from collections import Counter, defaultdict
from itertools import combinations

def map_pairs(books):
    for a, b in combinations(sorted(set(books)), 2):
        yield (a, b), 1

def reduce_pair(pair, ones):
    yield pair, sum(ones)

def map_rows(books):
    for book in set(books):
        others = set(books) - {book}
        if others:
            yield book, others

def reduce_row(book, companions):
    together = Counter()
    for others in companions:
        together.update(others)
    yield book, together.most_common(10)

def run(mapper, reducer, sessions):
    groups = defaultdict(list)
    for books in sessions:
        for key, value in mapper(books):
            groups[key].append(value)
    for key, values in groups.items():
        yield from reducer(key, values)
