"""Experiment 1: replay the real capture through a bottleneck link.

python3 -I run_trace.py trace.json out.json
trace.json comes from parse_pcap.py (list of [t_seconds, wire_bytes, flow_id]).
Each 60 s window of the capture is replayed alone through a link whose rate C
makes the window's mean utilization rho. For every packet, departure time under
each scheduler is compared with its departure under fluid GPS.
"""
import json, sys, os, statistics
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import fq

LMAX = 1514


def pct(xs, p):
    xs = sorted(xs)
    return xs[min(len(xs) - 1, int(p * len(xs)))]


def main(trace, out):
    rows = json.load(open(trace))
    W = 60.0
    nwin = int(rows[-1][0] // W)
    res = []
    for wi in range(nwin):
        pk = [(t - wi * W, L, f) for t, L, f in rows if wi * W <= t < (wi + 1) * W]
        nbytes = sum(L for _, L, _ in pk)
        flows = {}
        for _, L, f in pk:
            flows[f] = flows.get(f, 0) + L
        small = {f for f, b in flows.items() if b <= 10_000}
        for rho in (0.5, 0.8, 0.95):
            C = nbytes / (W * rho)
            gdep, _, g = fq.gps(pk, C)
            scheds = {
                "fifo": lambda: fq.fifo(pk, C),
                "wfq": lambda: fq.wfq(pk, C),
                "wf2q": lambda: fq.wf2q(pk, C),
                "scfq": lambda: fq.scfq(pk, C),
                "sfq": lambda: fq.sfq(pk, C),
                "drr500": lambda: fq.drr(pk, C, 500),
                "drr1514": lambda: fq.drr(pk, C, 1514),
                "drr6056": lambda: fq.drr(pk, C, 6056),
            }
            unit = LMAX / C
            for name, fn in scheds.items():
                dep, info = fn()
                lag = [(d - gd) / unit for d, gd in zip(dep, gdep)]
                dsm = [(d - p[0]) * 1e3 for d, p in zip(dep, pk) if p[2] in small]
                dall = [(d - p[0]) * 1e3 for d, p in zip(dep, pk)]
                res.append({
                    "window": wi, "rho": rho, "sched": name, "packets": len(pk),
                    "flows": len(flows), "small_flows": len(small), "C_Bps": C,
                    "max_lag_units": max(lag), "p99_lag_units": pct(lag, 0.99),
                    "small_p99_delay_ms": pct(dsm, 0.99), "small_mean_delay_ms": statistics.mean(dsm),
                    "all_p99_delay_ms": pct(dall, 0.99),
                    "ops_per_pkt": info["ops"] / len(pk),
                    **{k: v for k, v in info.items() if k != "ops"},
                })
            res.append({"window": wi, "rho": rho, "sched": "gps", "packets": len(pk),
                        "gps_events_per_pkt": g.events / len(pk),
                        "gps_max_events_per_update": g.max_events_per_update,
                        "gps_flow_exits_per_pkt": g.flow_exits / len(pk),
                        "gps_max_exits_per_update": g.max_exits_per_update,
                        "small_p99_delay_ms": pct([(d - p[0]) * 1e3 for d, p in zip(gdep, pk) if p[2] in small], 0.99),
                        "small_mean_delay_ms": statistics.mean((d - p[0]) * 1e3 for d, p in zip(gdep, pk) if p[2] in small)})
        print("window", wi, "done", len(pk), "pkts", len(flows), "flows", file=sys.stderr)
    json.dump(res, open(out, "w"), indent=0)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
