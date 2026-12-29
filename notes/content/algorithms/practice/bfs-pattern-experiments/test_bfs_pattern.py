"""python3 test_bfs_pattern.py  (needs networkx). Every number on the page
comes from here, and networkx or brute force confirms each search. Writes
reference.json, which the figures' own test compares with."""
import json
from pathlib import Path
from collections import Counter, deque
from itertools import product

import networkx as nx

import bfs_pattern as p
from bfs_pattern import ROWS, bfs, find, grid, path, steps_out

maze = p.maze
S, E, K = (find(maze, x) for x in "SEK")


def reference(rows, wall=None):
    """Shortest way out on the graph of (cell, key) pairs, by networkx."""
    m = grid(rows)
    if wall:
        m[wall] = "#"
    g = nx.DiGraph()
    for (r, c), k in product(m, (False, True)):
        for a, b in ((-1, 0), (0, 1), (1, 0), (0, -1)):
            x = m.get((r + a, c + b), "#")
            if m[r, c] == "#" or x == "#" or (x == "D" and not k):
                continue
            g.add_edge(((r, c), k), ((r + a, c + b), k or x == "K"))
    d = nx.single_source_shortest_path_length(g, (find(m, "S"), False))
    return min((d[find(m, "E"), k] for k in (False, True)
                if (find(m, "E"), k) in d), default=None)


def plain(m):
    g = nx.Graph()
    g.add_nodes_from(c for c in m if m[c] != "#")
    for r, c in list(g):
        for n in ((r + 1, c), (r, c + 1)):
            if m.get(n, "#") != "#":
                g.add_edge((r, c), n)
    return g


# --- the maze
dist, parent = bfs([(S, False)], p.step)
out = min((v for v in dist if v[0] == E), key=dist.get)
route = path(parent, out)
assert dist[out] == reference(ROWS) == 18 and len(route) == 19
assert dist[K, True] == 8 and (K, False) not in dist
assert steps_out(maze) == 34
print("open cells", sum(x != "#" for x in maze.values()),
      "| vertices reached", len(dist), "| without key",
      sum(not k for _, k in dist))
twice = Counter(c for c, _ in route)
print("cells walked twice", sum(n == 2 for n in twice.values()))
print("dead (path to never reached):", path(parent, (K, False)))

blocked = dict(maze)
blocked[3, 11] = "#"
assert steps_out(blocked) is None
assert reference(ROWS, (3, 11)) == 18
print("corridor blocked: first try", steps_out(blocked), "right answer 18")


# --- for the figures: distances by networkx, not by the code above
def cells(m, start, door):
    g = plain(m)
    if not door:
        g.remove_node(find(m, "D"))
    d = nx.single_source_shortest_path_length(g, start)
    return {f"{r},{c}": n for (r, c), n in sorted(d.items())}


top = dict(maze)  # without the key: the key's cell leads downstairs
top[K] = "#"
ref = {
    # `seen` holds cells: nobody gets back to the door, so it never opens
    "cell": cells(maze, S, False),
    "blocked": cells(blocked, S, False),
    "without": cells(top, S, False),
    "holding": {c: n + 8 for c, n in cells(maze, K, True).items()},
}
with open(Path(__file__).with_name("reference.json"), "w") as f:
    json.dump(ref, f)
assert ref["cell"]["7,7"] == 34 and ref["holding"]["7,7"] == 18
print("corridor blocked: last cell marked at", max(ref["blocked"].values()))


# --- the whole route as part of the vertex: same answer, more vertices
def with_route(limit):
    q, n = deque([((S, False), ((S, False),))]), 0
    while q:
        v, so_far = q.popleft()
        n += 1
        if v[0] == E:
            return len(so_far) - 1, n
        for w in p.step(v):
            q.append((w, so_far + (w,)))
        assert n < limit


def taken():
    """Vertices taken from the queue until the exit is."""
    q, seen, n = deque([(S, False)]), {(S, False)}, 0
    while q:
        v = q.popleft()
        n += 1
        if v[0] == E:
            return n
        for w in p.step(v):
            if w not in seen:
                seen.add(w)
                q.append(w)


print("(cell, key):", taken(), "| (cell, route):", with_route(10**7))

# --- six keys (LeetCode 864, its three examples)
for rows, want in ((["@.a..", "###.#", "b.A.B"], 8),
                   (["@..aA", "..B#.", "....b"], 6), (["@Aa"], -1)):
    m = grid(rows)
    d, _ = bfs([(find(m, "@"), frozenset())], p.many_keys(m))
    every = {x for x in m.values() if x.islower()}
    assert min((n for (_, k), n in d.items() if k == every), default=-1) == want
print("six keys, 30 by 30: at most", 30 * 30 * 2**6)

# --- breakable walls (LeetCode 1293, its two examples), and this maze
for rows, k, want in ((["...", "##.", "...", ".##", "..."], 1, 6),
                      ([".##", "###", "#.."], 1, -1)):
    m = grid(rows)
    d, _ = bfs([((0, 0), k)], p.break_walls(m))
    end = max(m)
    assert min((n for (c, _), n in d.items() if c == end), default=-1) == want

# --- a drawbridge, against a search over real minutes
m = grid(["S.B..B.B.E"])
start, end = find(m, "S"), find(m, "E")
d, _ = bfs([(start, 0)], p.drawbridge(m))
got = min(n for (c, _), n in d.items() if c == end)
here, t = {start}, 0
while end not in here:
    t += 1
    here = {n for c in here for n in (c, *p.around(c))
            if m.get(n, "#") != "#" and (m[n] != "B" or t % 3 == 0 or n == c)}
assert got == t
print("drawbridge", got, "minutes, without bridges", end[1] - start[1])

# --- jugs of 3 and 5, measure 4
d, back = bfs([(0, 0)], p.pour(3, 5))
t = min((v for v in d if 4 in v), key=d.get)
assert d[t] == 6 and len(d) == 16
print("jugs", path(back, t))

# --- 1 to 10, and backwards from 10
d, back = bfs([1], p.grow(10))
assert d[10] == 4 and path(back, 10) == [1, 2, 4, 5, 10]
assert bfs([10], p.shrink)[0][1] == 4
for n in range(1, 200):
    assert bfs([1], p.grow(n))[0][n] == bfs([n], p.shrink)[0][1]

# --- nearest exit: all exits start together; checked one exit at a time
m = {c: "." if x != "#" else "#" for c, x in maze.items()}
exits = [(1, 1), (7, 7), (3, 1)]
d, _ = bfs(exits, p.walk(m))
g = plain(m)
each = [nx.single_source_shortest_path_length(g, e) for e in exits]
assert d == {c: min(e[c] for e in each) for c in g}

# --- every 8-puzzle position, from the solved board
d, _ = bfs(["123456780"], p.slide)
h = Counter(d.values())
assert len(d) == 181440 == 362880 // 2 and max(h) == 31
print("8-puzzle", len(d), "positions, farthest", max(h), "moves:",
      [b for b in d if d[b] == 31])
print("all checks pass")
