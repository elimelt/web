"""Dijkstra vs Bellman-Ford on Topology Zoo graphs, and equal-cost path counts.

    python3 spf.py <zoo-dir> <out.json> [reps] [topo,topo,...]

Unit link costs (hop count, which is also what OSPF's default cost of
10^8 / bandwidth gives every link of 100 Mb/s or faster). For every source:
- Dijkstra with a binary heap (heapq), counting edge relaxations;
- Bellman-Ford in synchronous passes over all directed edges with early exit,
  counting relaxations and passes (the computation distance vector spreads
  across routers);
- the number of shortest paths to each destination (ECMP when > 1).
With reps > 0, also times `reps` repetitions of the all-sources loop for
each algorithm (run that only on otherwise idle cores); reps = 0 records the
operation counts alone.
"""
import heapq, json, os, statistics, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import zoo

TOPOS = ["Abilene", "Sprint", "AttMpls", "Geant2012", "Surfnet", "Garr201201", "Uninett2011",
         "Interoute", "Deltacom", "Ion", "TataNld", "GtsCe", "Colt", "UsCarrier", "Cogentco", "Kdl"]


def dijkstra(adj, s):
    dist = [None] * len(adj)
    best = {s: 0}
    heap = [(0, s)]
    relax = 0
    while heap:
        d, u = heapq.heappop(heap)
        if dist[u] is not None:
            continue
        dist[u] = d
        for w in adj[u]:
            relax += 1
            nd = d + 1
            if dist[w] is None and nd < best.get(w, 1 << 60):
                best[w] = nd
                heapq.heappush(heap, (nd, w))
    return dist, relax


def bellman_ford(adj, s):
    n = len(adj)
    dist = [1 << 60] * n
    dist[s] = 0
    relax = passes = 0
    for _ in range(n - 1):
        passes += 1
        prev = list(dist)
        changed = False
        for u in range(n):
            du = prev[u]
            for w in adj[u]:
                relax += 1
                if du + 1 < dist[w]:
                    dist[w] = du + 1
                    changed = True
        if not changed:
            break
    return dist, relax, passes


def path_counts(adj, s, dist):
    order = sorted(range(len(adj)), key=lambda v: dist[v])
    cnt = [0] * len(adj)
    cnt[s] = 1
    for v in order:
        if v == s:
            continue
        cnt[v] = sum(cnt[w] for w in adj[v] if dist[w] == dist[v] - 1)
    return cnt


def main():
    zdir, out = sys.argv[1], sys.argv[2]
    reps = int(sys.argv[3]) if len(sys.argv) > 3 else 5
    res = {}
    only = sys.argv[4].split(",") if len(sys.argv) > 4 else TOPOS
    for name in only:
        adj = zoo.load(f"{zdir}/{name}.graphml")
        n, m = len(adj), len(zoo.edges(adj))
        dj_relax = bf_relax = 0
        bf_passes = []
        ecmp = pairs = 0
        maxpaths = 0
        diam = 0
        for s in range(n):
            d1, r1 = dijkstra(adj, s)
            d2, r2, p2 = bellman_ford(adj, s)
            assert d1 == d2
            dj_relax += r1
            bf_relax += r2
            bf_passes.append(p2)
            cnt = path_counts(adj, s, d1)
            diam = max(diam, max(d1))
            for v in range(n):
                if v != s:
                    pairs += 1
                    ecmp += cnt[v] > 1
                    maxpaths = max(maxpaths, cnt[v])
        t_dj, t_bf = [], []
        for _ in range(reps):
            t0 = time.perf_counter()
            for s in range(n):
                dijkstra(adj, s)
            t_dj.append(time.perf_counter() - t0)
            t0 = time.perf_counter()
            for s in range(n):
                bellman_ford(adj, s)
            t_bf.append(time.perf_counter() - t0)
        res[name] = {
            "n": n, "m": m, "diameter": diam,
            "dijkstra_relax_per_source": dj_relax / n,
            "bf_relax_per_source": bf_relax / n,
            "bf_passes_median": statistics.median(bf_passes), "bf_passes_max": max(bf_passes),
            "dijkstra_ms_per_source": [round(1000 * t / n, 4) for t in t_dj] or None,
            "bf_ms_per_source": [round(1000 * t / n, 4) for t in t_bf] or None,
            "ecmp_pair_fraction": ecmp / pairs, "max_equal_paths": maxpaths,
        }
        print(name, n, m, res[name]["bf_relax_per_source"] / res[name]["dijkstra_relax_per_source"], flush=True)
    json.dump(res, open(out, "w"), indent=1)


if __name__ == "__main__":
    main()
