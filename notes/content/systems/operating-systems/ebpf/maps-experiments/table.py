"""Prints the medians that the page gives, from the recorded runs beside this file."""
import collections, json, pathlib, statistics
here = pathlib.Path(__file__).parent
def rows(name): return [json.loads(l) for l in open(here / name)]
def by(name, keys, value):
    d = collections.defaultdict(list)
    for r in rows(name): d[tuple(r[k] for k in keys)].append(r[value])
    return {k: (statistics.median(v), min(v), max(v)) for k, v in d.items()}
print("calls: counted, least and most; ns over an empty program")
count, ns = by("calls.jsonl", ["program"], "counted"), by("calls.jsonl", ["program"], "ns_per_call")
for p in ns: print(f"  {p[0]:14}{count[p][1]:>10}{count[p][2]:>10}{ns[p][0] - ns[('count_nothing',)][0]:8.0f}")
print("send: ns over an empty program, wakes per 1,000, mean wait in us; a call every 10 us, then back to back")
ns, w = by("send.jsonl", ["gap_ns", "program"], "ns_per_call"), by("send.jsonl", ["gap_ns", "program"], "mean_wait_us")
wakes = collections.defaultdict(list)
for r in rows("send.jsonl"): wakes[r["gap_ns"], r["program"]].append(1000 * r["wakes"] / r["calls"])
for k in sorted(ns, reverse=True): print(f"  {k[0]:6} {k[1]:14}{ns[k][0] - ns[k[0], 'send_nothing'][0]:8.0f}{statistics.median(wakes[k]):8.0f}{w[k][0]:8.0f}")
print("race: share of lookups that read another key's value, at once and later; lookups that found nothing")
for h in (1, 10, 100):
    r = [x for x in rows("race.jsonl") if x["hold"] == h]
    print(f"  {h:4}", *(f"{min(x[f] for x in r)} to {max(x[f] for x in r)}" for f in ("wrong_now", "wrong_later", "missed")), sep="   ")
print("mapbench: ns per operation at 1,024, 65,536 and 1,048,576 keys, median (least to most)")
d = by("results.jsonl", ["prog", "nkeys"], "ns_per_iter")
for p in dict.fromkeys(k[0] for k in d):
    if p != "baseline": print(f"  {p:16}", *("%.1f (%.1f to %.1f)" % tuple(x - d["baseline", n][0] for x in d[p, n]) for n in (1024, 65536, 1048576)), sep="   ")
