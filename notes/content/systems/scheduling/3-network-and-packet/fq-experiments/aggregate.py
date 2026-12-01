"""Summarizes exp1.json (run_trace.py) into summary.json: per scheduler and
load, the median and range over windows.

python3 -I aggregate.py exp1.json summary.json
"""
import json, statistics, sys


def stat(v):
    v = sorted(v)
    return {"median": statistics.median(v), "min": v[0], "max": v[-1], "runs": len(v)}


def main(e1, out):
    r1 = json.load(open(e1))
    s = {"trace_replay": {}, "notes": {
        "trace_replay": "4 windows x 60 s of smallFlows.pcap, each alone through a link at mean utilization rho; lag in units of Lmax/C (Lmax = 1514 B); delays in ms; small flows offer <= 10 KB in the window"}}
    for rho in sorted({e["rho"] for e in r1}):
        d = {}
        for name in dict.fromkeys(e["sched"] for e in r1):
            x = [e for e in r1 if e["rho"] == rho and e["sched"] == name]
            d[name] = {k: stat([e[k] for e in x]) for k in x[0]
                       if k not in ("window", "rho", "sched") and isinstance(x[0][k], (int, float))}
        s["trace_replay"][str(rho)] = d
    json.dump(s, open(out, "w"), indent=1)


if __name__ == "__main__":
    main(*sys.argv[1:3])
