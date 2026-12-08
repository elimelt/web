"""Summarizes the prefix tables and the benchmark runs into summary.json.

    python3 summarize.py      (after get_tables.sh, run_bench.sh for seeds 1-3, kernel_fib.py)
Table statistics: prefix count, share of each length, the fraction of the IPv4
space the prefixes cover, and how many prefixes lie inside another prefix of
the same table. Benchmarks: for each table size, workload and structure, the
median and the min-max range of the per-seed medians, in million lookups/s.
"""
import collections, glob, json, re, statistics


def table_stats(path):
    P = []
    for line in open(path):
        a, l = line.split()[0].split("/")
        o = [int(x) for x in a.split(".")]
        P.append(((o[0] << 24) | (o[1] << 16) | (o[2] << 8) | o[3], int(l)))
    lens = collections.Counter(l for _, l in P)
    # union of the address ranges, and nesting via a sweep over sorted ranges
    rng = sorted((n, n + (1 << (32 - l)) - 1) for n, l in P)
    covered, cur_s, cur_e = 0, None, None
    for s, e in rng:
        if cur_e is None or s > cur_e + 1:
            if cur_e is not None:
                covered += cur_e - cur_s + 1
            cur_s, cur_e = s, e
        else:
            cur_e = max(cur_e, e)
    covered += cur_e - cur_s + 1
    pset = set(P)
    nested = sum(1 for n, l in P if any((n & ((0xFFFFFFFF << (32 - k)) & 0xFFFFFFFF if k else 0), k) in pset for k in range(l)))
    return {"prefixes": len(P), "share_by_len": {str(k): round(lens[k] / len(P), 5) for k in sorted(lens)},
            "share_24": round(lens[24] / len(P), 4), "share_le_24": round(sum(v for k, v in lens.items() if k <= 24) / len(P), 5),
            "covered_fraction": round(covered / 2 ** 32, 4), "nested": nested, "nested_fraction": round(nested / len(P), 4)}


def bench():
    runs = collections.defaultdict(list)
    for f in sorted(glob.glob("raw/bench-*.jsonl")):
        table = re.search(r"bench-(\d+)-", f).group(1)
        for line in open(f):
            d = json.loads(line)
            runs[(table, d["n"], d["workload"], d["struct"])].append(d)
    out = []
    for (table, n, wl, st), ds in sorted(runs.items()):
        meds = [d["mlps_med"] for d in ds]
        row = {"table": table, "n": n, "workload": wl, "struct": st, "seeds": len(ds),
               "mlps_median": round(statistics.median(meds), 4), "mlps_min": round(min(d["mlps_min"] for d in ds), 4),
               "mlps_max": round(max(d["mlps_max"] for d in ds), 4), "seed_medians": meds,
               "ns_per_lookup": round(1e3 / statistics.median(meds), 2), "bytes": ds[0]["bytes"]}
        for k in ("visits_mean", "visits_max", "nodes", "nomatch", "tbl8_groups"):
            if k in ds[0]:
                row[k] = [d[k] for d in ds] if k in ("visits_mean", "nomatch") else ds[0][k]
        out.append(row)
    return out


def triestat(path):
    t = open(path).read()
    g = lambda k: re.search(k + r":\s+([\d.]+)", t).group(1)
    return {"aver_depth": float(g("Aver depth")), "max_depth": int(g("Max depth")), "leaves": int(g("Leaves")),
            "prefixes": int(g("Prefixes")), "internal_nodes": int(g("Internal nodes")),
            "total_kB": int(re.search(r"Total size:\s+(\d+)", t).group(1)), "load_line": t.splitlines()[0]}


summary = {"tables": {"2014": table_stats("table2014.txt"), "2008": table_stats("table2008.txt")},
           "kernel_fib_trie": {y: triestat(f"raw/fib_triestat-{y}.txt") for y in ("2014", "2008")},
           "bench": bench()}
json.dump(summary, open("summary.json", "w"), indent=1)
print(json.dumps(summary["tables"], indent=1))
for r in summary["bench"]:
    print(r["table"], r["n"], r["workload"], r["struct"], r["mlps_median"], r["mlps_min"], r["mlps_max"], r["ns_per_lookup"], r.get("visits_mean"))
