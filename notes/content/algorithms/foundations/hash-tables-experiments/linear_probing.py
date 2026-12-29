"""Linear probing with deletion that leaves no marks (Knuth, TAOCP 3,
6.4, Algorithm R). At least one slot has to stay None."""


def home(table, key):
    return hash(key) % len(table)


def walk(table, key):
    i = home(table, key)
    while table[i] not in (None, key):
        i = (i + 1) % len(table)
    return i


def find(table, key):
    return table[walk(table, key)] == key


def put(table, key):
    table[walk(table, key)] = key


def remove(table, key):
    n = len(table)
    gap = walk(table, key)
    if table[gap] is None:
        return
    i = (gap + 1) % n
    while table[i] is not None:
        start = home(table, table[i])
        if (i - start) % n >= (i - gap) % n:
            table[gap] = table[i]
            gap = i
        i = (i + 1) % n
    table[gap] = None
