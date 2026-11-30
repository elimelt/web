"""Summarizes exp1.json (run_trace.py) and exp2.json (run_backlogged.py) into
summary.json: per scheduler, the median and range over runs.

python3 -I aggregate.py exp1.json exp2.json summary.json
"""
import json, statistics, sys

LMAX = 1514


def stat(v):
    v = sorted(v)
    return {"median": statistics.median(v), "min": v[0], "max": v[-1], "runs": len(v)}


def main(e1, e2, out):
    r1 = json.load(open(e1))
    r2 = json.load(open(e2))
    s = {"trace_replay": {}, "backlogged": {}, "notes": {
        "trace_replay": "4 windows x 60 s of smallFlows.pcap, each alone through a link at mean utilization rho; lag in units of Lmax/C (Lmax = 1514 B); delays in ms; small flows offer <= 10 KB in the window",
        "backlogged": "n flows, 10 seeds each, real per-flow packet sizes, every flow offering 2x-8x its fair share of 100 Mb/s; FM and lag/lead in bytes; runs where some flow drained inside the window are excluded"}}
    for rho in sorted({e["rho"] for e in r1}):
        d = {}
        for name in dict.fromkeys(e["sched"] for e in r1):
            x = [e for e in r1 if e["rho"] == rho and e["sched"] == name]
            d[name] = {k: stat([e[k] for e in x]) for k in x[0]
                       if k not in ("window", "rho", "sched") and isinstance(x[0][k], (int, float))}
        s["trace_replay"][str(rho)] = d
    for n in sorted({e["n"] for e in r2}):
        d = {}
        for name in dict.fromkeys(e["sched"] for e in r2):
            x = [e for e in r2 if e["n"] == n and e["sched"] == name and e["all_backlogged"]]
            excl = sum(1 for e in r2 if e["n"] == n and e["sched"] == name and not e["all_backlogged"])
            if not x:
                d[name] = {"excluded_runs": excl}
                continue
            d[name] = {k: stat([e[k] for e in x]) for k in x[0]
                       if k not in ("n", "seed", "sched", "all_backlogged") and isinstance(x[0][k], (int, float))}
            d[name]["excluded_runs"] = excl
            if name.startswith("drr"):
                Q = int(name[3:])
                d[name]["FM_over_bound_max"] = max(e["FM"] for e in x) / (Q + 2 * LMAX)
            if name in ("sfq", "wfq", "wf2q", "scfq"):
                d[name]["FM_over_2Lmax_max"] = max(e["FM"] for e in x) / (2 * LMAX)
        s["backlogged"][str(n)] = d
    json.dump(s, open(out, "w"), indent=1)


if __name__ == "__main__":
    main(*sys.argv[1:4])
