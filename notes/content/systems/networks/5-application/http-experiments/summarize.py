"""Summarize raw page loads into summary.json and the figure's waterfalls.json.

    python3 summarize.py raw/rtt100.jsonl.gz raw/rtt50.jsonl.gz raw/rtt10.jsonl.gz

summary.json: per path and mode, the page load times of every run, their
median, minimum and maximum, and the curl cross-check. waterfalls.json: for
the figure, per path and mode, the median, minimum and maximum page load time
and the full timeline of the run whose load time is the median.
"""

import collections
import gzip
import json
import os
import statistics
import sys

HERE = os.path.dirname(os.path.abspath(__file__))


def main(paths):
    runs = collections.defaultdict(list)
    curl = collections.defaultdict(list)
    env, links = None, []
    for p in paths:
        for line in (gzip.open(p, "rt") if p.endswith(".gz") else open(p)):
            d = json.loads(line)
            if "environment" in d:
                env = d["environment"]
            elif d.get("curl"):
                curl[(d["rtt_ms"], d["rate_mbit"], d["mode"], d["k"])].append(d)
            elif d.get("path"):
                links.append(d)
            else:
                runs[(d["rtt_ms"], d["rate_mbit"], d["mode"], d["k"])].append(d)
    summary, figure = [], {}
    for key in sorted(runs):
        rtt, rate, mode, k = key
        rs = sorted(runs[key], key=lambda r: r["plt_ms"])
        plts = [r["plt_ms"] for r in rs]
        med = rs[(len(rs) - 1) // 2]  # the median run (odd count) or the lower middle one
        row = {"rtt_ms": rtt, "rate_mbit": rate, "mode": mode, "k": k, "runs": len(rs),
               "plt_ms": [round(x, 1) for x in plts], "median_ms": round(statistics.median(plts), 1),
               "min_ms": round(min(plts), 1), "max_ms": round(max(plts), 1), "conns": med["conns"]}
        cs = curl.get(key, [])
        if cs:
            row["curl_objects_only"] = {
                "curl_wall_ms": [c["curl_wall_ms"] for c in cs],
                "curl_startup_ms": [c["curl_startup_ms"] for c in cs],
                "client_ms": [c["client_ms"] for c in cs],
                "median_curl_minus_startup_ms": round(statistics.median(c["curl_wall_ms"] - c["curl_startup_ms"] for c in cs), 1),
                "median_client_ms": round(statistics.median(c["client_ms"] for c in cs), 1),
            }
        summary.append(row)
        recs = []
        for r in sorted(med["records"], key=lambda r: -1 if r["obj"] == "html" else r["obj"]):
            v = lambda x: -1 if x is None else round(x, 1)
            recs.append([-1 if r["obj"] == "html" else r["obj"], r["conn"], v(r["queued"]), v(r["open"]),
                         v(r["connected"]), v(r["req"]), v(r["first"]), v(r["end"])])
        figure.setdefault(f"{rtt:g}-{rate:g}", {})[f"{mode}-{k}"] = {
            "plt": [row["median_ms"], row["min_ms"], row["max_ms"]], "runs": len(rs), "conns": med["conns"], "recs": recs}
    out = {"environment": env, "links": links, "results": summary}
    json.dump(out, open(os.path.join(HERE, "summary.json"), "w"), indent=1)
    json.dump({"objects": env["objects"], "size": env["size"], "fields": ["obj", "conn", "queued", "open", "connected", "req", "first", "end"],
               "paths": figure}, open(os.path.join(HERE, "waterfalls.json"), "w"), separators=(",", ":"))
    for row in summary:
        c = row.get("curl_objects_only", {})
        print(f"{row['rtt_ms']:>5g} ms {row['rate_mbit']:>4g} Mbit/s {row['mode']} k={row['k']}: "
              f"median {row['median_ms']:>8.1f}  [{row['min_ms']:.1f}, {row['max_ms']:.1f}]  conns {row['conns']}"
              + (f"  | objects only: curl {c['median_curl_minus_startup_ms']:.1f}  client {c['median_client_ms']:.1f}" if c else ""))


if __name__ == "__main__":
    main(sys.argv[1:])
