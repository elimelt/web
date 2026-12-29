"""Sampling a stream by tickets. The page prints the functions below.
Weights are above zero. Tickets from random() practically never tie; two
equal ones, such as hashes of one key, would make the heap compare records."""
from hashlib import sha256
from heapq import heappop, heappush, heappushpop
from math import inf
from random import random, randrange


def sample(stream, k, ticket):
    kept = []
    for record, w in stream:
        item = (-ticket(record, w), w, record)
        if len(kept) <= k:
            heappush(kept, item)
        else:
            # Add this one, drop the highest ticket.
            heappushpop(kept, item)
    if len(kept) <= k:
        return inf, kept
    t = -heappop(kept)[0]
    return t, kept


def plain(record, w):
    return random()


def weighted(record, w):
    return random() / w


def total(t, kept, wanted):
    return sum(max(w, 1 / t)
               for _, w, record in kept if wanted(record))


def reservoir(stream, k):
    kept = []
    for seen, record in enumerate(stream, start=1):
        if seen <= k:
            kept.append(record)
        elif (slot := randrange(seen)) < k:
            kept[slot] = record
    return kept


def unit_hash(key):
    """The key as a number in [0, 1), the same on every machine."""
    return int(sha256(key.encode()).hexdigest()[:13], 16) / 16**13
