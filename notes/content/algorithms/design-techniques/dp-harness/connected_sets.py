def count_connected(tree, k):
    """Connected sets of k vertices in
    a tree {vertex: neighbours}."""
    root = next(iter(tree))
    parent, order = {root: None}, [root]
    for v in order:
        for u in tree[v]:
            if u != parent[v]:
                parent[u] = v
                order.append(u)

    # f[v][j]: sets of size j whose top is v
    f = {}
    for v in reversed(order):
        f[v] = [0, 1]
        for u in tree[v]:
            if u != parent[v]:
                below = [1] + f[u][1:]
                f[v] = join(f[v], below, k)
    return sum(t[k] for t in f.values()
               if k < len(t))

def join(a, b, k):
    top = min(len(a) + len(b) - 2, k)
    out = [0] * (top + 1)
    for i, x in enumerate(a):
        fits = b[:k + 1 - i]
        for j, y in enumerate(fits):
            out[i + j] += x * y
    return out
