"""Build the four undirected graphs used in the BFS note and write the largest
connected component of each as sorted adjacency lists (JSON).

    python3 -I graphs.py flights ROUTES_DAT OUT.json
    python3 -I graphs.py edges   EDGES_CSV  OUT.json   # MUSAE git/facebook edge lists
    python3 -I graphs.py commits GIT_DIR    OUT.json   # commit-parent graph of `main`

Self loops and parallel edges are dropped; edge direction is ignored.
"""
import csv
import json
import subprocess
import sys
from collections import deque


def flights(path):
    # routes.dat: airline, airline id, source airport, source id, dest airport, dest id, ...
    edges = []
    with open(path, newline="", encoding="utf-8") as fh:
        for row in csv.reader(fh):
            a, b = row[2].strip(), row[4].strip()
            if a and b and a != "\\N" and b != "\\N":
                edges.append((a, b))
    return edges


def edge_csv(path):
    with open(path, newline="") as fh:
        rows = csv.reader(fh)
        next(rows)  # header id_1,id_2
        return [(int(a), int(b)) for a, b in rows]


def commits(git_dir):
    out = subprocess.run(["git", "--git-dir", git_dir, "rev-list", "--parents", "main"],
                         check=True, capture_output=True, text=True).stdout
    edges, keys = [], []
    for line in out.splitlines():
        c, *parents = line.split()
        keys.append(c)
        edges.extend((c, p) for p in parents)
    return edges, keys


def build(edges, keys=None):
    index, names = {}, []
    for k in keys or []:  # fix the vertex order (rev-list order: the tip is vertex 0)
        if k not in index:
            index[k] = len(names)
            names.append(k)
    adj = {}
    for a, b in edges:
        for k in (a, b):
            if k not in index:
                index[k] = len(names)
                names.append(k)
        if a == b:
            continue
        u, v = index[a], index[b]
        adj.setdefault(u, set()).add(v)
        adj.setdefault(v, set()).add(u)
    n = len(names)
    m = sum(len(s) for s in adj.values()) // 2
    # connected components by BFS
    comp = [-1] * n
    sizes = []
    for s in range(n):
        if comp[s] >= 0:
            continue
        c = len(sizes)
        comp[s] = c
        q = deque([s])
        size = 0
        while q:
            u = q.popleft()
            size += 1
            for v in adj.get(u, ()):
                if comp[v] < 0:
                    comp[v] = c
                    q.append(v)
        sizes.append(size)
    big = max(range(len(sizes)), key=sizes.__getitem__)
    keep = [v for v in range(n) if comp[v] == big]  # original order preserved
    new = {v: i for i, v in enumerate(keep)}
    lcc_adj = [sorted(new[w] for w in adj.get(v, ())) for v in keep]
    return {
        "full": {"n": n, "m": m, "components": len(sizes)},
        "n": len(keep),
        "m": sum(map(len, lcc_adj)) // 2,
        "names": [str(names[v]) for v in keep],
        "adj": lcc_adj,
    }


def main():
    kind, src, out = sys.argv[1:4]
    if kind == "flights":
        g = build(flights(src))
    elif kind == "edges":
        g = build(edge_csv(src))
    elif kind == "commits":
        g = build(*commits(src))
    else:
        raise SystemExit(f"unknown graph kind {kind}")
    with open(out, "w") as fh:
        json.dump(g, fh, separators=(",", ":"))
    print(f"{out}: full n={g['full']['n']} m={g['full']['m']} components={g['full']['components']}; "
          f"largest component n={g['n']} m={g['m']}")


if __name__ == "__main__":
    main()
