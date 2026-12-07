"""Breadth-first search variants with edge-check counters.

`adj` is a list of sorted neighbour lists of an undirected graph (vertices 0..n-1).
An *edge check* is one examination of an adjacency-list entry: in a top-down
step, an edge (u, v) from a frontier vertex u; in a bottom-up step, an edge
(v, w) from an unvisited vertex v, which stops at the first w in the frontier.
"""
from collections import deque


def bfs(adj, s):
    """Queue-based BFS (the note's procedure). Returns dist and parent (-1 = none)."""
    n = len(adj)
    dist = [-1] * n
    parent = [-1] * n
    dist[s] = 0
    q = deque([s])
    while q:
        u = q.popleft()
        du = dist[u] + 1
        for v in adj[u]:
            if dist[v] < 0:
                dist[v] = du
                parent[v] = u
                q.append(v)
    return dist, parent


def level_costs(adj, dist):
    """Per BFS level i (frontier = layer i): n_f, m_f, m_u, top-down checks,
    bottom-up checks, and the size of the next layer. The visited set before
    each step is {v : dist[v] <= i} in either direction, so both costs are
    defined for every level whatever direction earlier levels used. m_f and m_u
    are the degree sums of the frontier and of the unvisited vertices (Beamer
    et al. 2012). A bottom-up step scans each vertex of layer i + 1 up to its
    first neighbour in layer i and every vertex beyond layer i + 1 in full."""
    ecc = max(dist)
    size = [0] * (ecc + 1)
    degsum = [0] * (ecc + 1)
    first = [0] * (ecc + 1)  # checks spent by layer i+1 vertices finding a parent in layer i
    for v, d in enumerate(dist):
        if d < 0:
            continue
        size[d] += 1
        degsum[d] += len(adj[v])
        if d > 0:
            for k, w in enumerate(adj[v]):
                if dist[w] == d - 1:
                    first[d - 1] += k + 1
                    break
    beyond = [0] * (ecc + 2)  # degree sum of layers > i
    for i in range(ecc, -1, -1):
        beyond[i] = beyond[i + 1] + degsum[i]
    out = []
    for i in range(ecc + 1):
        nxt = size[i + 1] if i < ecc else 0
        bu = first[i] + (beyond[i + 2] if i + 2 <= ecc + 1 else 0) if i < ecc else 0
        out.append({"n_f": size[i], "m_f": degsum[i], "m_u": beyond[i + 1], "td": degsum[i], "bu": bu, "next": nxt})
    return out


def direction_choices(levels, n, alpha=14, beta=24):
    """The direction of each level under the heuristic of Beamer, Asanovic and
    Patterson (SC 2012, Fig. 7): switch top-down -> bottom-up when
    m_f > m_u / alpha and the frontier is growing; switch back when
    n_f < n / beta and the frontier is shrinking."""
    out = []
    mode = "td"
    prev = 0
    for lv in levels:
        growing = lv["n_f"] > prev
        if mode == "td" and lv["m_f"] > lv["m_u"] / alpha and growing:
            mode = "bu"
        elif mode == "bu" and lv["n_f"] < n / beta and not growing:
            mode = "td"
        out.append(mode)
        prev = lv["n_f"]
    return out


def top_down(adj, s):
    """Level-synchronous top-down BFS. Returns dist, parent and the number of edge checks."""
    n = len(adj)
    dist = [-1] * n
    parent = [-1] * n
    dist[s] = 0
    frontier = [s]
    level = 0
    checks = 0
    while frontier:
        level += 1
        nxt = []
        for u in frontier:
            nb = adj[u]
            checks += len(nb)
            for v in nb:
                if dist[v] < 0:
                    dist[v] = level
                    parent[v] = u
                    nxt.append(v)
        frontier = nxt
    return dist, parent, checks


def direction_optimizing(adj, s, alpha=14, beta=24):
    """Direction-optimizing BFS with the heuristic above. Returns dist, parent,
    the number of edge checks and the direction of each level. As in the GAP
    benchmark's bfs.cc, m_f for the next level is accumulated while vertices
    are discovered, and m_u is reduced by it."""
    n = len(adj)
    dist = [-1] * n
    parent = [-1] * n
    dist[s] = 0
    m_u = sum(map(len, adj)) - len(adj[s])
    m_f = len(adj[s])
    frontier = [s]
    unvisited = None  # built on the first bottom-up step
    level = 0
    mode = "td"
    prev = 0
    checks = 0
    dirs = []
    while frontier:
        n_f = len(frontier)
        growing = n_f > prev
        if mode == "td" and m_f > m_u / alpha and growing:
            mode = "bu"
        elif mode == "bu" and n_f < n / beta and not growing:
            mode = "td"
        prev = n_f
        dirs.append(mode)
        nxt = []
        scout = 0
        if mode == "td":
            for u in frontier:
                nb = adj[u]
                checks += len(nb)
                for v in nb:
                    if dist[v] < 0:
                        dist[v] = level + 1
                        parent[v] = u
                        nxt.append(v)
                        scout += len(adj[v])
        else:
            if unvisited is None:
                unvisited = [v for v in range(n) if dist[v] < 0]
            still = []
            for v in unvisited:
                if dist[v] >= 0:
                    continue
                nb = adj[v]
                k = 0
                for w in nb:
                    k += 1
                    if dist[w] == level:
                        dist[v] = level + 1
                        parent[v] = w
                        nxt.append(v)
                        scout += len(nb)
                        break
                else:
                    still.append(v)
                checks += k
            unvisited = still
        m_u -= scout
        m_f = scout
        frontier = nxt
        level += 1
    return dist, parent, checks, dirs
