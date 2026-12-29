def count_connected(tree, k):
    """Connected sets of k vertices in a tree,
    given as {vertex: neighbours}."""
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
                f[v] = join(f[v], [1] + f[u][1:], k)
    return sum(t[k] for t in f.values() if k < len(t))

def join(a, b, k):
    out = [0] * min(len(a) + len(b) - 1, k + 1)
    for i, x in enumerate(a):
        for j, y in enumerate(b[:k + 1 - i]):
            out[i + j] += x * y
    return out
