"""Run rip_async over every single-link failure of the RIP-sized Topology Zoo graphs.

    python3 run_dv.py <zoo-dir> <out.json> [seeds]   (default 3 seeds)

Also computes, for each failure, what link-state flooding would cost:
the two endpoint LSPs flooded over the surviving graph (transmissions =
2E_C - (|C| - 1) per LSP in its component C, the same again in ACKs) and the
flooding depth in hops.
"""
import json, os, random, sys, time
from multiprocessing import Pool
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import zoo, rip_async

TOPOS = ["Abilene", "AttMpls", "Geant2012", "Surfnet", "Uninett2011"]
RULES = ["none", "split", "poison"]
MODES = ["triggered", "periodic"]
MAX_LINKS = 20  # per topology: every bridge, then non-bridges sampled with a fixed seed


def flood(adj, cut, origin):
    a, b = cut
    dist = zoo.bfs(adj, origin, cut)
    comp = [v for v in range(len(adj)) if dist[v] is not None]
    inside = set(comp)
    deg = {v: sum(1 for w in adj[v] if w in inside and {v, w} != {a, b}) for v in comp}
    e2 = sum(deg.values())
    return {"tx": e2 - (len(comp) - 1), "depth": max(dist[v] for v in comp)}


def job(args):
    name, path, cut, rule, mode, seed = args
    adj = zoo.load(path)
    s = rip_async.simulate(adj, cut, rule, seed, horizon=1500.0, triggered=(mode == "triggered"))
    return name, cut, rule, mode, seed, s


def main():
    zdir, out = sys.argv[1], sys.argv[2]
    seeds = int(sys.argv[3]) if len(sys.argv) > 3 else 3
    jobs, meta = [], {}
    for name in TOPOS:
        path = f"{zdir}/{name}.graphml"
        adj = zoo.load(path)
        es = zoo.edges(adj)
        meta[name] = {"n": len(adj), "m": len(es), "failures": {}}
        is_bridge = {e: zoo.bfs(adj, e[0], e)[e[1]] is None for e in es}
        bridges = [e for e in es if is_bridge[e]]
        others = [e for e in es if not is_bridge[e]]
        random.Random(1).shuffle(others)
        chosen = (bridges + others)[:max(MAX_LINKS, len(bridges))]
        for cut in chosen:
            bridge = is_bridge[cut]
            f1, f2 = flood(adj, cut, cut[0]), flood(adj, cut, cut[1])
            meta[name]["failures"][f"{cut[0]}-{cut[1]}"] = {
                "bridge": bridge, "ls_tx": f1["tx"] + f2["tx"], "ls_depth": max(f1["depth"], f2["depth"])}
            for rule in RULES:
                for mode in MODES:
                    for seed in range(seeds):
                        jobs.append((name, path, cut, rule, mode, seed))
    t0 = time.time()
    with Pool(2) as pool:
        for name, cut, rule, mode, seed, s in pool.imap_unordered(job, jobs, chunksize=4):
            f = meta[name]["failures"][f"{cut[0]}-{cut[1]}"]
            f.setdefault("runs", {}).setdefault(f"{mode}/{rule}", []).append(
                {k: (round(v, 4) if isinstance(v, float) else v) for k, v in s.items()})
    meta["_wall_s"] = round(time.time() - t0, 1)
    meta["_seeds"] = seeds
    json.dump(meta, open(out, "w"))


if __name__ == "__main__":
    main()
