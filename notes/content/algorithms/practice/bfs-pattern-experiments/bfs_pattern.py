"""One search, several puzzles. Printed in part on the BFS pattern page
and tested by test_bfs_pattern.py."""
from collections import deque

ROWS = """
#############
#...........#
#####.#.###.#
#.#...#.....#
#.#.#####.#.#
#...#..S#.#.#
#.###.#D###.#
#K....#E....#
#############
""".split()


def grid(rows):
    return {(r, c): x for r, row in enumerate(rows)
            for c, x in enumerate(row)}


def find(maze, mark):
    return next(cell for cell in maze if maze[cell] == mark)


def around(cell):
    r, c = cell
    return (r - 1, c), (r, c + 1), (r + 1, c), (r, c - 1)


maze = grid(ROWS)


# The first try: the queue knows about the key, `seen` does not.
def steps_out(maze):
    start = find(maze, "S")
    queue = deque([(start, False, 0)])
    seen = {start}
    while queue:
        cell, key, steps = queue.popleft()
        if maze[cell] == "E":
            return steps
        for nxt in around(cell):
            x = maze[nxt]
            locked = x == "D" and not key
            if x == "#" or locked:
                continue
            holds = key or x == "K"
            if nxt not in seen:
                seen.add(nxt)
                queue.append((nxt, holds, steps + 1))


# The pattern: whatever `neighbors` returns is a vertex.
def bfs(sources, neighbors):
    dist = {s: 0 for s in sources}
    parent = {s: None for s in sources}
    queue = deque(sources)
    while queue:
        u = queue.popleft()
        for v in neighbors(u):
            if v not in dist:
                dist[v] = dist[u] + 1
                parent[v] = u
                queue.append(v)
    return dist, parent


def step(vertex):
    cell, key = vertex
    for nxt in around(cell):
        x = maze[nxt]
        if x != "#" and (x != "D" or key):
            yield nxt, key or x == "K"


def path(parent, t):
    """The vertices from a source to t, or None if t was not reached."""
    if t not in parent:
        return None
    out = []
    while t is not None:
        out.append(t)
        t = parent[t]
    return out[::-1]


def step_back(vertex):
    """The moves of step, backwards: from the key's cell with the key,
    the way back leads to the time before it."""
    cell, _ = vertex
    for prev in around(cell):
        for had in (False, True):
            if maze.get(prev, "#") != "#" and vertex in step((prev, had)):
                yield prev, had


# The other puzzles.
def break_walls(maze):
    """Vertex: cell, walls you may still break."""
    def neighbors(v):
        cell, left = v
        for nxt in around(cell):
            if nxt in maze:
                need = maze[nxt] == "#"
                if need <= left:
                    yield nxt, left - need
    return neighbors


def many_keys(maze):
    """Vertex: cell, set of keys. Key a opens lock A."""
    def neighbors(v):
        cell, keys = v
        for nxt in around(cell):
            x = maze.get(nxt, "#")
            if x == "#" or x.isupper() and x.lower() not in keys:
                continue
            yield nxt, keys | {x} if x.islower() else keys
    return neighbors


def drawbridge(maze, every=3):
    """Vertex: cell, minute modulo `every`. A bridge B can be
    entered only in minutes that `every` divides. Waiting is a move."""
    def neighbors(v):
        cell, minute = v
        later = (minute + 1) % every
        for nxt in (cell, *around(cell)):
            x = maze.get(nxt, "#")
            if x != "#" and (x != "B" or later == 0 or nxt == cell):
                yield nxt, later
    return neighbors


def pick_flags(maze):
    """Vertex: cell, set of flags F picked up."""
    def neighbors(v):
        cell, have = v
        for nxt in around(cell):
            if maze.get(nxt, "#") != "#":
                yield nxt, have | {nxt} if maze[nxt] == "F" else have
    return neighbors


def grow(limit):
    """Vertex: the number. Moves only go up, so stop at the limit."""
    return lambda x: [y for y in (x + 1, 2 * x) if y <= limit]


def shrink(x):
    """The moves of grow, backwards."""
    return [y for y in (x - 1, x / 2) if y >= 1 and y == int(y)]


def walk(maze):
    """Vertex: the cell. For plain mazes, with nothing to collect."""
    return lambda cell: [n for n in around(cell) if maze.get(n, "#") != "#"]


def slide(board):
    """Vertex: a 3 by 3 board as nine characters, 0 for the gap."""
    i = board.index("0")
    r, c = divmod(i, 3)
    for a, b in ((r - 1, c), (r + 1, c), (r, c - 1), (r, c + 1)):
        if 0 <= a < 3 and 0 <= b < 3:
            t = list(board)
            t[i], t[3 * a + b] = t[3 * a + b], "0"
            yield "".join(t)
