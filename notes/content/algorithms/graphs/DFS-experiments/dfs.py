"""Depth-first search and the DFS-based algorithms measured in the DFS note.

Every function takes adj, a list of successor lists over vertices 0..n-1, and
an optional vertex order for the outer loop. The iterative versions keep an
explicit stack of (vertex, position in its adjacency list) frames, so they
produce the same discovery and finishing times as the recursive ones.
"""

import sys

TREE, BACK, FORWARD, CROSS = range(4)


def dfs_iterative(adj, order=None):
    """Discovery and finishing times, edge class counts and the deepest stack."""
    n = len(adj)
    d = [0] * n
    f = [0] * n
    counts = [0, 0, 0, 0]
    t = 0
    depth = 0
    for s in order if order is not None else range(n):
        if d[s]:
            continue
        t += 1
        d[s] = t
        stack = [(s, 0)]
        while stack:
            u, i = stack[-1]
            nbrs = adj[u]
            if i < len(nbrs):
                stack[-1] = (u, i + 1)
                v = nbrs[i]
                if not d[v]:
                    counts[TREE] += 1
                    t += 1
                    d[v] = t
                    stack.append((v, 0))
                    if len(stack) > depth:
                        depth = len(stack)
                elif not f[v]:
                    counts[BACK] += 1
                elif d[u] < d[v]:
                    counts[FORWARD] += 1
                else:
                    counts[CROSS] += 1
            else:
                stack.pop()
                t += 1
                f[u] = t
        depth = max(depth, 1)
    return d, f, counts, depth


def dfs_iterators(adj, order=None):
    """The same search with an adjacency-list iterator in each stack frame."""
    n = len(adj)
    d = [0] * n
    f = [0] * n
    counts = [0, 0, 0, 0]
    t = 0
    for s in order if order is not None else range(n):
        if d[s]:
            continue
        t += 1
        d[s] = t
        stack = [(s, iter(adj[s]))]
        while stack:
            u, it = stack[-1]
            for v in it:
                if not d[v]:
                    counts[TREE] += 1
                    t += 1
                    d[v] = t
                    stack.append((v, iter(adj[v])))
                    break
                if not f[v]:
                    counts[BACK] += 1
                elif d[u] < d[v]:
                    counts[FORWARD] += 1
                else:
                    counts[CROSS] += 1
            else:
                stack.pop()
                t += 1
                f[u] = t
    return d, f, counts


def dfs_recursive(adj, order=None):
    n = len(adj)
    d = [0] * n
    f = [0] * n
    counts = [0, 0, 0, 0]
    clock = [0]

    def visit(u):
        clock[0] += 1
        d[u] = clock[0]
        for v in adj[u]:
            if not d[v]:
                counts[TREE] += 1
                visit(v)
            elif not f[v]:
                counts[BACK] += 1
            elif d[u] < d[v]:
                counts[FORWARD] += 1
            else:
                counts[CROSS] += 1
        clock[0] += 1
        f[u] = clock[0]

    for s in order if order is not None else range(n):
        if not d[s]:
            visit(s)
    return d, f, counts


def tarjan_iterative(adj, order=None):
    """Tarjan (1972): SCCs as lists, emitted in reverse topological order."""
    n = len(adj)
    index = [0] * n  # 0 = unvisited; otherwise discovery index + 1
    low = [0] * n
    on = [False] * n
    comp_stack = []
    sccs = []
    k = 0
    for s in order if order is not None else range(n):
        if index[s]:
            continue
        k += 1
        index[s] = low[s] = k
        comp_stack.append(s)
        on[s] = True
        stack = [(s, 0)]
        while stack:
            u, i = stack[-1]
            nbrs = adj[u]
            if i < len(nbrs):
                stack[-1] = (u, i + 1)
                v = nbrs[i]
                if not index[v]:
                    k += 1
                    index[v] = low[v] = k
                    comp_stack.append(v)
                    on[v] = True
                    stack.append((v, 0))
                elif on[v] and index[v] < low[u]:
                    low[u] = index[v]
            else:
                stack.pop()
                if stack:
                    p = stack[-1][0]
                    if low[u] < low[p]:
                        low[p] = low[u]
                if low[u] == index[u]:
                    comp = []
                    while True:
                        w = comp_stack.pop()
                        on[w] = False
                        comp.append(w)
                        if w == u:
                            break
                    sccs.append(comp)
    return sccs


def tarjan_recursive(adj, order=None):
    n = len(adj)
    index = [0] * n
    low = [0] * n
    on = [False] * n
    comp_stack = []
    sccs = []
    k = [0]

    def visit(u):
        k[0] += 1
        index[u] = low[u] = k[0]
        comp_stack.append(u)
        on[u] = True
        for v in adj[u]:
            if not index[v]:
                visit(v)
                if low[v] < low[u]:
                    low[u] = low[v]
            elif on[v] and index[v] < low[u]:
                low[u] = index[v]
        if low[u] == index[u]:
            comp = []
            while True:
                w = comp_stack.pop()
                on[w] = False
                comp.append(w)
                if w == u:
                    break
            sccs.append(comp)

    for s in order if order is not None else range(n):
        if not index[s]:
            visit(s)
    return sccs


def kosaraju_iterative(adj, order=None):
    """Kosaraju-Sharir: finishing order on G, then DFS on the reverse graph."""
    n = len(adj)
    _, f, _, _ = dfs_iterative(adj, order)
    radj = [[] for _ in range(n)]
    for u in range(n):
        for v in adj[u]:
            radj[v].append(u)
    by_finish = sorted(range(n), key=f.__getitem__, reverse=True)
    seen = [False] * n
    sccs = []
    for s in by_finish:
        if seen[s]:
            continue
        seen[s] = True
        comp = [s]
        stack = [s]
        while stack:
            u = stack.pop()
            for v in radj[u]:
                if not seen[v]:
                    seen[v] = True
                    comp.append(v)
                    stack.append(v)
        sccs.append(comp)
    return sccs


def condensation_order(adj, sccs):
    """Check that Tarjan's output order, reversed, topologically sorts the condensation."""
    comp = [0] * len(adj)
    for c, members in enumerate(sccs):
        for v in members:
            comp[v] = c
    # Tarjan emits sink components first: every edge goes to an equal or earlier component
    return all(comp[v] <= comp[u] for u in range(len(adj)) for v in adj[u])


def find_cycle(adj, order=None):
    """A directed cycle as a vertex list, read off the first back edge, or None."""
    n = len(adj)
    state = [0] * n  # 0 white, 1 grey, 2 black
    parent = [-1] * n
    for s in order if order is not None else range(n):
        if state[s]:
            continue
        state[s] = 1
        stack = [(s, 0)]
        while stack:
            u, i = stack[-1]
            if i < len(adj[u]):
                stack[-1] = (u, i + 1)
                v = adj[u][i]
                if state[v] == 0:
                    state[v] = 1
                    parent[v] = u
                    stack.append((v, 0))
                elif state[v] == 1:
                    cyc = [u]
                    while cyc[-1] != v:
                        cyc.append(parent[cyc[-1]])
                    return cyc[::-1]
            else:
                state[u] = 2
                stack.pop()
    return None


def max_recursion_ok(adj, order=None, limit=None):
    """Run dfs_recursive under a recursion limit; return 'ok' or the error name."""
    old = sys.getrecursionlimit()
    if limit:
        sys.setrecursionlimit(limit)
    try:
        dfs_recursive(adj, order)
        return "ok"
    except RecursionError as e:
        return "RecursionError"
    finally:
        sys.setrecursionlimit(old)
