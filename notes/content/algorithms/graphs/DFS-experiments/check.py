"""Checks what the note says, on small graphs and against NetworkX.

    python3 check.py | tee check.txt
"""

import inspect
import random

import networkx as nx

from search import closing_order, components, components_once, dfs_iterative, search

random.seed(3)


def times(graph):
    """When each vertex opens and closes, by a clock that ticks at both."""
    opened, closed, clock = {}, {}, iter(range(1, 2 * len(graph) + 1))

    def visit(u):
        opened[u] = next(clock)
        for v in graph[u]:
            if v not in opened:
                visit(v)
        closed[u] = next(clock)

    for u in graph:
        if u not in opened:
            visit(u)
    return opened, closed


def random_graph(n):
    return {u: random.sample([v for v in range(n) if v != u], random.randint(0, min(3, n - 1))) for u in range(n)}


def sets(parts):
    return sorted(map(sorted, parts))


still = moved = 0
for _ in range(3000):
    n = random.randint(2, 8)
    g = random_graph(n)
    o, c = times(g)
    edges = [(u, v) for u in g for v in g[u]]
    around = [(u, v) for u, v in edges if o[v] < o[u] and c[u] < c[v]]
    # The rule: every edge leads to an earlier close or to a vertex open around.
    assert all(c[v] < c[u] or (u, v) in around for u, v in edges)
    nxg = nx.DiGraph(edges)
    nxg.add_nodes_from(g)
    order, cycle = search(g)
    assert bool(around) == bool(cycle) == (not nx.is_directed_acyclic_graph(nxg))
    assert all(b in g[a] for a, b in zip(cycle, cycle[1:])) and cycle[:1] == cycle[-1:]
    assert order == sorted(g, key=c.get) == closing_order(g)
    # Strong components, against NetworkX.
    want = sets(nx.strongly_connected_components(nxg))
    assert sets(components(g)) == want and sets(components_once(g)) == want
    # Tarjan's parts come out with every imported part before its importers.
    at = {v: i for i, part in enumerate(components_once(g)) for v in part}
    assert all(at[v] <= at[u] for u, v in edges)
    # Only an import inside a component can meet an open module, whatever the
    # start, and every start that gets into a cycle meets one.
    for start in g:
        o1, c1 = times({start: g[start], **g})
        met = [(a, b) for a, b in edges if o1[b] < o1[a] and c1[a] < c1[b]]
        assert all(at[a] == at[b] for a, b in met)
        assert all(any(at[a] == i for a, _ in met) for i, part in enumerate(components_once(g)) if len(part) > 1)
    # An edge added at the end of u's list moves nothing iff v opened before u closed.
    u, v = random.sample(range(n), 2)
    if v not in g[u]:
        same = times({**g, u: [*g[u], v]}) == (o, c)
        assert same == (o[v] < c[u])
        still, moved = still + same, moved + (not same)
print(f"3,000 random digraphs: rule, cycles, orders and components hold; an added edge moved nothing {still:,} times and something {moved:,} times")


def stack_tree(g, src, mark):
    """Parents given by a stack search that marks on push or on pop."""
    parent, stack, peak = ({src: None} if mark == "push" else {}), [(src, None)], 1
    while stack:
        u, p = stack.pop()
        if mark == "pop":
            if u in parent:
                continue
            parent[u] = p
        for v in g[u]:
            if v not in parent:
                if mark == "push":
                    parent[v] = u
                stack.append((v, u))
        peak = max(peak, len(stack))
    return parent, peak


def lemma_holds(g, parent):
    def above(v):
        while v is not None:
            yield v
            v = parent[v]

    return all(u in above(v) or v in above(u) for u in g for v in g[u])


# search() with the two lines that the note adds for undirected graphs.
LOOP = "        for v in graph[u]:\n"
SKIP = "            if v in path[-2:]:\n                continue\n"
undirected = {}
exec(inspect.getsource(search).replace(LOOP, LOOP + SKIP), undirected)
for seed in range(2000):
    nxg = nx.gnp_random_graph(8, 0.18, seed=seed)
    cycle = undirected["search"]({u: list(nxg[u]) for u in nxg})[1]
    assert (cycle == []) == nx.is_forest(nxg)
    assert not cycle or (len(cycle) > 3 and len(set(cycle)) == len(cycle) - 1 and nx.is_path(nxg, cycle))
line = {0: [1], 1: [0, 2], 2: [1]}
print("path 0-1-2: search as printed finds", search(line)[1], "and with the added lines", undirected["search"](line)[1])
chain = {u: [u + 1] for u in range(3000)} | {3000: []}
print("a chain of 3,001 vertices has", len(components(chain)), "components")

count = {"push": 0, "pop": 0}
total = 0
for seed in range(500):
    nxg = nx.gnp_random_graph(8, 0.4, seed=seed)
    if not nx.is_connected(nxg):
        continue
    g = {u: list(nxg[u]) for u in nxg}
    total += 1
    for mark in count:
        count[mark] += lemma_holds(g, stack_tree(g, 0, mark)[0])
    # The stack visits in the order of the recursion on reversed lists.
    out, seen = [], set()

    def visit(u):
        seen.add(u)
        out.append(u)
        for v in reversed(g[u]):
            if v not in seen:
                visit(v)

    visit(0)
    got = []
    dfs_iterative(g, 0, set(), got.append)
    assert got == out
print(f"{total} connected graphs of 8 vertices: the lemma holds for {count['pop']} trees marked on pop, {count['push']} marked on push")

triangle = {0: [1, 2], 1: [0, 2], 2: [0, 1]}
print("triangle, parents: on push", stack_tree(triangle, 0, "push")[0], "on pop", stack_tree(triangle, 0, "pop")[0])


class Peak(list):
    top = 0

    def append(self, x):
        super().append(x)
        self.top = max(self.top, len(self))


stack, vis = Peak([0]), set()
while stack:  # dfs_iterative on the complete graph, pushing every neighbor
    curr = stack.pop()
    if curr not in vis:
        vis.add(curr)
        for v in range(100):
            if v != curr:
                stack.append(v)
print(f"complete graph, 100 vertices, 4,950 edges: dfs_iterative holds up to {stack.top:,} entries")

wrong = {"a": ["b", "c"], "b": ["a"], "c": []}
order, _ = search(wrong)
print("a>b, b>a, a>c closes as", order, "so the first to close is not in the last component, {c}")

# The six files of the note's figures.
files = {"app": ["db", "web"], "db": ["log"], "log": ["config"], "config": [], "web": ["log", "auth"], "auth": ["db"]}
loops = list(nx.simple_cycles(nx.DiGraph({**files, "config": ["app"]})))
print("config importing app makes", len(loops), "cycles; the search spells out", search({**files, "config": ["app"]})[1])
knot = {**files, "config": ["web"]}
print("config importing web closes as", search(knot)[0], "with components", components(knot))
plain = nx.Graph()
plain.add_nodes_from(files)
plain.add_edges_from((u, v) for u in files for v in files[u])
for name, tree in ("depth", nx.dfs_edges), ("breadth", nx.bfs_edges):
    print(f"directions dropped, {name} first:", " ".join(f"{u}-{v}" for u, v in tree(plain, "app")))
print("bridges:", list(nx.bridges(plain)))
