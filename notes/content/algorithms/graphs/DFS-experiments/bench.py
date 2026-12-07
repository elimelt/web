"""Measurements for the DFS note.

  python3 -I bench.py DATA_DIR OUT.json [RUNS]

DATA_DIR holds stdlib.json, npm.json, heap.json and commits.json written by
graphs.py. For each graph the harness records its size, the DFS edge classes
and the deepest explicit stack (vertex order 0..n-1 and five shuffled orders),
whether the recursive DFS survives the default recursion limit, a cycle found
from the first back edge, and the SCCs; it checks that iterative Tarjan,
recursive Tarjan, Kosaraju-Sharir and NetworkX agree on the partition, then
times each algorithm RUNS times with the garbage collector disabled during the
timed call (as timeit does). NetworkX is optional; without it that row is
skipped.
"""

import gc
import json
import os
import platform
import random
import statistics
import subprocess
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import dfs  # noqa: E402

try:
    import networkx as nx
except ImportError:  # pragma: no cover
    nx = None

KINDS = ["stdlib", "npm", "heap", "commits"]

PATH_PROBE = r"""
import sys
def dfs_recursive(G, u, parent=None, f=lambda u: None):
    if parent is None:
        parent = {u: None}
    f(u)
    for v in G[u]:
        if v not in parent:
            parent[v] = u
            dfs_recursive(G, v, parent, f)
    return parent
def ok(n):
    G = {i: [i + 1] for i in range(n - 1)}
    G[n - 1] = []
    try:
        dfs_recursive(G, 0)
        return True
    except RecursionError:
        return False
lo, hi = 1, 5000
while lo < hi:
    mid = (lo + hi + 1) // 2
    if ok(mid):
        lo = mid
    else:
        hi = mid - 1
print(lo, sys.getrecursionlimit())
"""


def timed(fn, runs):
    out = []
    for _ in range(runs):
        gc.collect()
        gc.disable()
        t0 = time.perf_counter()
        fn()
        out.append(time.perf_counter() - t0)
        gc.enable()
    return {"median_ms": statistics.median(out) * 1e3, "min_ms": min(out) * 1e3, "max_ms": max(out) * 1e3, "runs": runs}


def partition(sccs):
    return sorted(sorted(c) for c in sccs)


def main():
    data_dir, out_path = sys.argv[1], sys.argv[2]
    runs = int(sys.argv[3]) if len(sys.argv) > 3 else 11
    probe = subprocess.run([sys.executable, "-I", "-c", PATH_PROBE], capture_output=True, text=True, check=True).stdout.split()
    results = {
        "python": sys.version.split()[0],
        "networkx": nx.__version__ if nx else None,
        "platform": platform.platform(),
        "path_graph_longest_ok": int(probe[0]),
        "default_recursion_limit": int(probe[1]),
        "graphs": {},
    }
    for kind in KINDS:
        with open(os.path.join(data_dir, f"{kind}.json")) as fh:
            g = json.load(fh)
        adj, names = g["adj"], g["names"]
        n, m = len(adj), sum(map(len, adj))
        d, f, counts, depth = dfs.dfs_iterative(adj)
        depths = []
        for seed in range(5):
            order = list(range(n))
            random.Random(seed).shuffle(order)
            depths.append(dfs.dfs_iterative(adj, order)[3])
        default_rec = dfs.max_recursion_ok(adj)
        need = depth + 100
        limit = max(sys.getrecursionlimit(), need)
        sys.setrecursionlimit(limit)
        d2, f2, counts2 = dfs.dfs_recursive(adj)
        assert (d2, f2, counts2) == (d, f, counts), kind
        assert dfs.dfs_iterators(adj) == (d, f, counts), kind
        cyc = dfs.find_cycle(adj)
        t_it = dfs.tarjan_iterative(adj)
        t_rec = dfs.tarjan_recursive(adj)
        kos = dfs.kosaraju_iterative(adj)
        assert t_it == t_rec, kind
        assert partition(t_it) == partition(kos), kind
        assert dfs.condensation_order(adj, t_it), kind
        if nx is not None:
            G = nx.DiGraph()
            G.add_nodes_from(range(n))
            G.add_edges_from((u, v) for u in range(n) for v in adj[u])
            assert partition(t_it) == partition(nx.strongly_connected_components(G)), kind
            assert (cyc is None) == nx.is_directed_acyclic_graph(G), kind
        sizes = sorted((len(c) for c in t_it), reverse=True)
        row = {
            "python_built_with": g.get("python"),
            "n": n,
            "m": m,
            "edge_classes": dict(zip(["tree", "back", "forward", "cross"], counts)),
            "dfs_trees": n - counts[0],
            "max_stack_depth": depth,
            "max_stack_depth_shuffled": depths,
            "recursive_default_limit": default_rec,
            "recursion_limit_used": limit,
            "cycle": [names[v] for v in cyc] if cyc else None,
            "scc_count": len(t_it),
            "nontrivial_sccs": sum(1 for s in sizes if s > 1),
            "largest_sccs": sizes[:5],
            "times": {
                "dfs_iterative": timed(lambda: dfs.dfs_iterative(adj), runs),
                "dfs_iterators": timed(lambda: dfs.dfs_iterators(adj), runs),
                "dfs_recursive": timed(lambda: dfs.dfs_recursive(adj), runs),
                "tarjan_iterative": timed(lambda: dfs.tarjan_iterative(adj), runs),
                "tarjan_recursive": timed(lambda: dfs.tarjan_recursive(adj), runs),
                "kosaraju_iterative": timed(lambda: dfs.kosaraju_iterative(adj), runs),
            },
        }
        if nx is not None:
            row["times"]["networkx_scc"] = timed(lambda: list(nx.strongly_connected_components(G)), runs)
        results["graphs"][kind] = row
        print(kind, n, m, counts, depth, depths, default_rec, len(t_it), sizes[:3], flush=True)
        for k, v in row["times"].items():
            print(f"  {k:20s} {v['median_ms']:9.2f} ms  [{v['min_ms']:.2f}, {v['max_ms']:.2f}]", flush=True)
    with open(out_path, "w") as fh:
        json.dump(results, fh, indent=1)


if __name__ == "__main__":
    main()
