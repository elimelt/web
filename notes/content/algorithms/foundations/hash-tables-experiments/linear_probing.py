"""Linear probing with deletion that leaves no marks (Knuth, TAOCP 3,
6.4, Algorithm R). At least one slot has to stay None."""


def home(table, key):
    return hash(key) % len(table)


def walk(table, key):
    i = home(table, key)
    while table[i] is not None and table[i] != key:
        i = (i + 1) % len(table)
    return i


def find(table, key):
    return table[walk(table, key)] == key


def put(table, key):
    table[walk(table, key)] = key


def remove(table, key):
    gap = i = walk(table, key)
    if table[gap] is None:
        return
    while table[i := (i + 1) % len(table)] is not None:
        walked = (i - home(table, table[i])) % len(table)
        if walked >= (i - gap) % len(table):
            table[gap] = table[i]
            gap = i
    table[gap] = None
