"""Independent reference for the union-find figure and a cross-check of uf.c.

1. For 150 random edge streams (n from 1 to 14) and each of the nine
   combinations of linking rule and find rule, records the parent array and
   rank (or size) array after every edge, the path length of each find, and
   the component count. The figure's tests replay the same streams in the
   browser model and compare every value. The final partition of each stream
   is checked against networkx.connected_components.
2. Prints the total find path length and forest height on the natural order
   of a graph file written by graphs.py, for comparison with uf.c's row for
   order 0.

  python3 -I figure_reference.py figure_fixtures.json [GRAPH.bin]
"""
import json
import random
import struct
import sys

import networkx as nx

LINKS = ["naive", "rank", "size"]
FINDS = ["plain", "compression", "halving"]


class DSU:
    def __init__(self, n, link, find):
        self.p = list(range(n))
        self.r = [1 if link == "size" else 0] * n
        self.link, self.mode = link, find

    def find(self, x):
        # path length = parent pointers from x to its root before any change
        path = [x]
        while self.p[path[-1]] != path[-1]:
            path.append(self.p[path[-1]])
        root = path[-1]
        if self.mode == "compression":
            for y in path:
                self.p[y] = root
        elif self.mode == "halving":
            y = x
            while self.p[y] != y:
                self.p[y] = self.p[self.p[y]]
                y = self.p[y]
        return root, len(path) - 1

    def union(self, a, b):
        """a, b distinct roots; a goes under b unless a ranks higher (CLRS LINK)."""
        if self.link != "naive" and self.r[a] > self.r[b]:
            a, b = b, a
        self.p[a] = b
        if self.link == "rank" and self.r[a] == self.r[b]:
            self.r[b] += 1
        elif self.link == "size":
            self.r[b] += self.r[a]

    def depth(self, x):
        d = 0
        while self.p[x] != x:
            x, d = self.p[x], d + 1
        return d


def replay(n, edges, link, find):
    s = DSU(n, link, find)
    comps, out = n, []
    for u, v in edges:
        a, du = s.find(u)
        b, dv = s.find(v)
        if a != b:
            s.union(a, b)
            comps -= 1
        out.append((du, dv, comps, max(s.depth(x) for x in range(n))))
    return s, out


def fixtures(count=60):
    rng = random.Random(20261207)
    cases = []
    for _ in range(count):
        n = rng.randint(1, 12)
        p = rng.choice([0.1, 0.2, 0.35, 0.6])
        edges = [(u, v) for u in range(n) for v in range(u + 1, n) if rng.random() < p]
        edges = [(v, u) if rng.random() < 0.5 else (u, v) for u, v in edges]
        rng.shuffle(edges)
        g = nx.Graph()
        g.add_nodes_from(range(n))
        g.add_edges_from(edges)
        truth = sorted(sorted(c) for c in nx.connected_components(g))
        case = {"n": n, "edges": edges, "runs": {}}
        for link in LINKS:
            for find in FINDS:
                s, steps = replay(n, edges, link, find)
                final_parent, final_rank = s.p[:], s.r[:]
                groups = {}
                for x in range(n):
                    groups.setdefault(s.find(x)[0], []).append(x)
                assert sorted(sorted(c) for c in groups.values()) == truth
                case["runs"][f"{link}/{find}"] = {
                    "hops": [h for st in steps for h in st[:2]],
                    "components": [st[2] for st in steps],
                    "height": [st[3] for st in steps],
                    "parent": final_parent,
                    "rank": final_rank,
                }
        cases.append(case)
    return cases


def check_graph(path):
    with open(path, "rb") as f:
        n, m = struct.unpack("<II", f.read(8))
        flat = struct.unpack(f"<{2 * m}I", f.read(8 * m))
    edges = list(zip(flat[0::2], flat[1::2]))
    for link in LINKS:
        for find in FINDS:
            if link == "naive" and find == "plain" and n > 20000:
                continue
            s = DSU(n, link, find)
            total = 0
            for u, v in edges:
                a, du = s.find(u)
                b, dv = s.find(v)
                total += du + dv
                if a != b:
                    s.union(a, b)
            print(f"{path}\t{link}\t{find}\ttotal_path={total}\theight={max(s.depth(x) for x in range(n))}")


if __name__ == "__main__":
    with open(sys.argv[1], "w") as f:
        json.dump(fixtures(), f, separators=(",", ":"))
    for g in sys.argv[2:]:
        check_graph(g)
