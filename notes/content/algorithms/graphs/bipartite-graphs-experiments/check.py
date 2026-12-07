"""Cross-check the harness's matching sizes and bipartiteness with NetworkX.
(The harness itself checks its Konig cover on every run.)

  python3 check.py GRAPH_DIR results.jsonl
"""
import json
import sys
import networkx as nx
from networkx.algorithms import bipartite

expected = {}
for line in open(sys.argv[2]):
    r = json.loads(line)
    expected.setdefault(r["graph"], set()).add(r["matching"])
for name, sizes in expected.items():
    with open(f"{sys.argv[1]}/{name}.txt") as f:
        nL, nR, m = map(int, f.readline().split())
        G = nx.Graph()
        G.add_nodes_from(range(nL))
        G.add_nodes_from(range(nL, nL + nR))
        G.add_edges_from((int(u), nL + int(v)) for u, v in (l.split() for l in f))
    M = bipartite.hopcroft_karp_matching(G, top_nodes=range(nL))
    size = len(M) // 2
    print(json.dumps({"graph": name, "networkx_matching": size, "harness": sorted(sizes), "is_bipartite": nx.is_bipartite(G), "agree": sizes == {size}}))
