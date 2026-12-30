#!/usr/bin/env python3
"""summarise.py RUNS FIGURE_JSON RESULTS_JSON: boils the output of scene.sh down. RUNS holds plain-1.far, plain-1.near, limit-1.far and
so on. FIGURE_JSON gets the middle run of each kind, ten points a second, for the figures. RESULTS_JSON gets every run in numbers."""
import json, pathlib, statistics, sys

runs, figure, results = pathlib.Path(sys.argv[1]), sys.argv[2], sys.argv[3]
KINDS = {"plain": "plain", "limit": "limit 256 MB", "steady8": "keep_up, 8 MB", "steady": "keep_up, 1 MB", "dontcache": "RWF_DONTCACHE"}


def load(stem):
    d = {k: [] for k in "wslfr"}
    for part in ("far", "near"):
        for line in (runs / f"{stem}.{part}").read_text().splitlines():
            p = line.split()
            if len(p) < 2: continue
            if p[0] in d: d[p[0]].append([float(x) for x in p[1:]])
            else: d[p[0]] = [float(x) for x in p[1:]]
    return d


def at(v, q): return sorted(v)[min(len(v) - 1, int(q * len(v)))]
def ms(v): return dict(n=len(v), median=round(at(v, .5) / 1e3, 2), p95=round(at(v, .95) / 1e3, 1), worst=round(max(v) / 1e3, 1)) if v else None


def one(stem):
    d = load(stem)
    ends = sorted((s + t) / 1e6 for s, t in d["w"])
    done, safe, off = d["done"][0] / 1e6, d["fsynced"][0] / 1e6, (d["began"][0] - d["t0"][0]) / 1e6
    said, disk, k, n, high = [], [], 0, 0, 0
    samples = d["s"]
    for tenth in range(int(safe * 10) + 2):
        t = tenth / 10
        while n < len(ends) and ends[n] <= t: n += 1
        while k + 1 < len(samples) and samples[k + 1][0] / 1e6 <= t: k += 1
        s = samples[k]
        handed = sum(1 for e in ends[max(0, n - 400):n] if e <= s[0] / 1e6) + max(0, n - 400)
        high = max(high, min(n, handed - s[1] - s[2]))
        said.append(n)
        disk.append(round(high) if t < safe else len(ends))
    during = {k: [x for x in d[k] if off <= x[0] / 1e6 < off + safe] for k in "lfr"}
    before = {k: [x[1] for x in d[k] if x[0] / 1e6 < off] for k in "lfr"}
    gap = [s[1] + s[2] for s in samples]
    return dict(
        numbers=dict(run=stem, limit_mb=d["t"][1], background_mb=d["t"][0], program_done_s=round(done, 1), all_on_disk_s=round(safe, 1),
                     most_unwritten_mb=round(max(gap)), mb_when_1s=said[10], slowest_write_ms=round(max(t for _, t in d["w"]) / 1e3, 1),
                     append=dict(before=ms(before["l"]), during=ms([x[1] for x in during["l"]])),
                     append_fsync=dict(before=ms(before["f"]), during=ms([x[1] for x in during["f"]])),
                     read=dict(before=ms(before["r"]), during=ms([x[1] for x in during["r"]]))),
        figure=dict(done=round(done, 2), safe=round(safe, 2), said=said, disk=disk,
                    fsync=[[round(x[0] / 1e6 - off, 2), round(x[1] / 1e3, 1)] for x in d["f"]]))


out, table = {}, []
for kind, name in KINDS.items():
    stems = sorted(p.stem for p in runs.glob(f"{kind}-*.far"))
    if not stems: continue
    each = [one(s) for s in stems]
    table += [e["numbers"] for e in each]
    each.sort(key=lambda e: e["numbers"]["append_fsync"]["during"]["median"])
    out[kind] = each[len(each) // 2]["figure"]
json.dump(out, open(figure, "w"), separators=(",", ":"))
json.dump(table, open(results, "w"), indent=1)
for t in table:
    f, l, r = t["append_fsync"], t["append"], t["read"]
    print(f'{t["run"]:12} done {t["program_done_s"]:5} on disk {t["all_on_disk_s"]:5} most {t["most_unwritten_mb"]:5} MB  slowest {t["slowest_write_ms"]:6} | fsync {f["before"]["median"]} -> {f["during"]["median"]} / {f["during"]["p95"]} / {f["during"]["worst"]} | append {l["during"]["median"]} / {l["during"]["p95"]} / {l["during"]["worst"]} | read {r["before"]["median"]} -> {r["during"]["median"]} / {r["during"]["p95"]}')
