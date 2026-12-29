def from_left(stored, names):
    for i, name in enumerate(names):
        if name not in stored:
            return i
    return len(names)


def from_right(stored, names, need):
    row = 0
    for i in reversed(range(len(names))):
        row = row + 1 if names[i] in stored else 0
        if row == need:
            return i + row
    return row  # nothing missing back to the first block


def resume(cache, names, window):
    n = from_left(cache.kv, names)
    while True:
        m = from_right(cache.tails, names[:n], window)
        m = from_right(cache.states, names[:m], 1)
        if m == n:
            return n
        n = m
