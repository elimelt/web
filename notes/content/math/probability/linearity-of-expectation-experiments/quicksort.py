"""Quicksort with a random pivot. `less` is the only way it compares items."""
from random import randrange


def quicksort(items, less):
    if len(items) < 2:
        return items
    p = randrange(len(items))
    pivot, low, high = items[p], [], []
    for i, x in enumerate(items):
        if i == p:
            continue
        if less(x, pivot):
            low.append(x)
        else:
            high.append(x)
    return (quicksort(low, less) + [pivot]
            + quicksort(high, less))
