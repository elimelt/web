def build(cells_of, bit_of, keys):
    """Return cell -> value, or the stuck keys. No key twice."""
    users = {}
    for k in keys:
        for c in cells_of(k):
            users.setdefault(c, set()).add(k)

    order = []
    free = [c for c in users if len(users[c]) == 1]
    while free:
        c = free.pop()
        if len(users[c]) != 1:
            continue
        (k,) = users[c]
        order.append((k, c))
        for d in cells_of(k):
            users[d].remove(k)
            if len(users[d]) == 1:
                free.append(d)
    if len(order) < len(keys):
        return None, set(keys) - {k for k, _ in order}

    value = dict.fromkeys(users, 0)
    for k, own in reversed(order):
        for c in cells_of(k):
            if c != own:
                value[own] ^= value[c]
        value[own] ^= bit_of(k)
    return value, set()
