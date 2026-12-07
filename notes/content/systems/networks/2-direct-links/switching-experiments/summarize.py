"""Condense raw/*.json into summary.json, the numbers the note and the
figure's test use.

    python3 summarize.py
"""

import glob
import json
import statistics as st


def rng(xs):
    xs = sorted(xs)
    return {"min": round(xs[0], 3), "median": round(st.median(xs), 3), "max": round(xs[-1], 3), "n": len(xs)}


def stp():
    out = {}
    for path in sorted(glob.glob("raw/stp-*.json")):
        d = json.load(open(path))
        runs = []
        for r in d["runs"]:
            tf = r["t_fail"]
            post = [[round(t - tf, 3), p, s] for t, p, s in r["transitions"] if t >= tf - 0.05]
            pre = [[t, p, s] for t, p, s in r["transitions"] if t < tf - 0.05]
            outage = {}
            for pair, ts in r["deliveries"].items():
                gaps = [b - a for a, b in zip(ts, ts[1:]) if b > tf and b - a > 3 * r["probe_interval"]]
                outage[pair] = round(max(gaps), 3) if gaps else 0.0
            first = min(v[0] for v in r["deliveries"].values() if v)
            tc_root = [t for t, v in r["topology_change"]["S1"]]
            runs.append(
                {
                    "t_fail": tf,
                    "first_delivery": first,
                    "initial": pre,
                    "after_failure": post,
                    "outage_s": outage,
                    "final": {s: [v["root_port"], v["root_path_cost"]] for s, v in r["final"].items()},
                    "root_tc_changes": tc_root,
                }
            )
        out[d["fail"]] = runs
    return out


def storm():
    out = {}
    for path in sorted(glob.glob("raw/storm-*.json")):
        d = json.load(open(path))
        per_host = [v for r in d["runs"] for v in r["final"].values()]
        out[d["topo"]] = {
            "duration_s": d["dur"],
            "frames_per_host": rng(per_host),
            "softnet_drops": rng([r["softnet_drops_cpu2"] for r in d["runs"]]),
            "fdb_A_at_S1_ports_seen": sorted({p for r in d["runs"] for p in r["fdb_A_at_S1_ports_seen"]}),
        }
    return out


def learning():
    out = {}
    for path in sorted(glob.glob("raw/learning-*.json")):
        for r in json.load(open(path))["runs"]:
            k = str(r["ageing_time_s"])
            e = out.setdefault(k, {"steps": [], "expired_after_s": [], "flooded_again_after_s": []})
            e["steps"].append([s["received"]["C"] for s in r["steps"]])
            e["expired_after_s"] += list(r["expired_after_s"].values())
            e["flooded_again_after_s"].append(r["flooded_again_after_s"])
    for e in out.values():
        e["expired_after_s"] = rng(e["expired_after_s"])
        e["flooded_again_after_s"] = rng(e["flooded_again_after_s"])
    return out


def main():
    s = {"stp": stp(), "storm": storm(), "learning": learning()}
    with open("summary.json", "w") as f:
        json.dump(s, f, indent=1)
    for link, runs in s["stp"].items():
        worst = [max(r["outage_s"].values()) for r in runs]
        print(link, "longest outage per run", worst, "first delivery", [r["first_delivery"] for r in runs])
    print(json.dumps(s["storm"], indent=1))
    print(json.dumps(s["learning"], indent=1))


if __name__ == "__main__":
    main()
