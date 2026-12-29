"""Two colors, or the odd cycle that rules them out.

two_sides(G): G maps each vertex to a list of its neighbors, with every
edge listed at both ends. Returns (side, None) or (None, odd_cycle).
"""


def two_sides(G):
    side, came = {}, {}
    for s in G:              # one start per component
        if s in side:
            continue
        side[s], came[s] = 0, None
        todo = [s]
        while todo:
            u = todo.pop()   # any order will do
            for v in G[u]:
                if v not in side:
                    side[v], came[v] = 1 - side[u], u
                    todo.append(v)
                elif side[v] == side[u]:
                    return None, odd_cycle(came, u, v)
    return side, None


def odd_cycle(came, u, v):
    back = [u]               # from u to the start
    while came[back[-1]] is not None:
        back.append(came[back[-1]])
    seen = set(back)
    path = [v]               # from v until the routes meet
    while path[-1] not in seen:
        path.append(came[path[-1]])
    return back[:back.index(path[-1])] + path[::-1]
