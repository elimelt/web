#!/usr/bin/env python3
"""Summarizes the sweeps into results.json and writes the figure's data file.

  python3 summarize.py data/closed-m2.jsonl data/open-m2.jsonl data/closed-m4.jsonl data/closed-m2-noyield.jsonl

Each input line is one run (one window). Runs whose server reports no
yield_every (the first sweep, closed-m2-noyield.jsonl) are kept as a separate
configuration and left out of the figure. For every run it checks Little's law
three ways, each with independently measured quantities:
  server: time-average number in the server L  vs  arrival rate x mean time W
  client: time-average outstanding requests     vs  throughput x mean response
  closed: number of clients N                   vs  X (R + Z), the interactive
          response time law, with Z the measured mean think time
and per stage the same check, plus the measured service demand D_k = B_k / C.
"""
import json, os, statistics as st, sys

HERE = os.path.dirname(os.path.abspath(__file__))
TS = os.path.join(HERE, "../../../../../src/figures/systems/scheduling/0-foundations/littles-law-and-bottleneck-analysis/limits/measured.ts")


def rel(a, b):
    return (a - b) / b if b else float("nan")


def load(paths):
    runs = []
    for p in paths:
        for line in open(p):
            r = json.loads(line)
            r["workers"] = int(r["config"]["io_workers"])
            # The first sweep ran a server whose CPU stage never yielded (its
            # /stats has no yield_every); it is summarized separately.
            r["variant"] = f"m{r['workers']}" + ("" if "yield_every" in r["config"] else "-noyield")
            runs.append(r)
    return runs


def check(r):
    c, s = r["client"], r["server"]
    out = {
        "server_L": s["system"]["L"], "server_lambdaW": s["system"]["lambda"] * s["system"]["W_ms"] / 1e3,
        "client_L": c["L"], "client_XR": c["X"] * c["R_ms"] / 1e3,
    }
    out["server_err"] = rel(out["server_L"], out["server_lambdaW"])
    out["client_err"] = rel(out["client_L"], out["client_XR"])
    for k in ("cpu", "io"):
        out[f"{k}_err"] = rel(s[k]["L"], s[k]["lambda"] * s[k]["W_ms"] / 1e3)
    if r["mode"] == "closed":
        out["N_from_XRZ"] = c["X"] * (c["R_ms"] + c["Z_ms"]) / 1e3
        out["closed_err"] = rel(out["N_from_XRZ"], r["n"])
    return out


def agg(vals):
    return dict(median=st.median(vals), min=min(vals), max=max(vals))


def main(paths):
    runs = load(paths)
    summary = {"runs": len(runs), "configs": {}}
    errs, errs_ny = {}, {}
    for r in runs:
        r["check"] = check(r)
        for k, v in r["check"].items():
            if k.endswith("_err"):
                (errs_ny if r["variant"].endswith("noyield") else errs).setdefault(k, []).append(abs(v))
    summary["runs_main"] = sum(1 for r in runs if not r["variant"].endswith("noyield"))
    summary["little_max_abs_rel_err"] = {k: max(v) for k, v in errs.items()}
    summary["little_median_abs_rel_err"] = {k: st.median(v) for k, v in errs.items()}
    if errs_ny:
        summary["noyield_little_max_abs_rel_err"] = {k: max(v) for k, v in errs_ny.items()}
    ts_configs = []
    for var in sorted({r["variant"] for r in runs}):
        w = int(var[1:].split("-")[0])
        cfg = {}
        closed = [r for r in runs if r["variant"] == var and r["mode"] == "closed"]
        opened = [r for r in runs if r["variant"] == var and r["mode"] == "open"]
        for name, rs, key in (("closed", closed, "n"), ("open", opened, "rate")):
            pts = []
            for p in sorted({r[key] for r in rs}):
                g = [r for r in rs if r[key] == p]
                pt = {key: p, "reps": len(g)}
                for f, get in {
                    "X": lambda r: r["client"]["X"], "R_ms": lambda r: r["client"]["R_ms"],
                    "p99_ms": lambda r: r["client"]["p99_ms"], "L_client": lambda r: r["client"]["L"],
                    "Z_ms": lambda r: r["client"]["Z_ms"], "W_server_ms": lambda r: r["server"]["system"]["W_ms"],
                    "L_server": lambda r: r["server"]["system"]["L"], "lambda_server": lambda r: r["server"]["system"]["lambda"],
                    "S_cpu_ms": lambda r: r["server"]["cpu"]["S_ms"], "S_io_ms": lambda r: r["server"]["io"]["S_ms"],
                    "U_cpu": lambda r: r["server"]["cpu"]["busy_s"] / r["server"]["cpu"]["T_s"],
                    "U_io_per_worker": lambda r: r["server"]["io"]["busy_s"] / r["server"]["io"]["T_s"] / w,
                    "server_err": lambda r: r["check"]["server_err"], "client_err": lambda r: r["check"]["client_err"],
                    "n_end_server": lambda r: r["server"]["system"]["n_end"],
                }.items():
                    pt[f] = agg([get(r) for r in g])
                pts.append(pt)
            cfg[name] = pts
        if closed and not var.endswith("noyield"):
            dcpu = st.median(r["server"]["cpu"]["S_ms"] for r in closed)
            dio = st.median(r["server"]["io"]["S_ms"] for r in closed)
            one = [r for r in closed if r["n"] == 1]
            net = st.median(r["client"]["R_ms"] - r["server"]["cpu"]["S_ms"] - r["server"]["io"]["S_ms"] for r in one)
            z = st.median(r["client"]["Z_ms"] for r in closed)
            cfg["demands_ms"] = {"cpu": dcpu, "io": dio, "net_delay": net, "think": z}
            ts_configs.append(dict(key=f"m{w}", label=f"{w} I/O workers", ioWorkers=w, cpu=round(dcpu, 2), io=round(dio, 2),
                                   net=round(net, 2), think=round(z, 1),
                                   points=[dict(n=p["n"], x=round(p["X"]["median"], 1), xlo=round(p["X"]["min"], 1),
                                                xhi=round(p["X"]["max"], 1), r=round(p["R_ms"]["median"], 2),
                                                rlo=round(p["R_ms"]["min"], 2), rhi=round(p["R_ms"]["max"], 2))
                                           for p in cfg["closed"]]))
        summary["configs"][var] = cfg
    json.dump(summary, open(os.path.join(HERE, "results.json"), "w"), separators=(",", ":"))
    with open(TS, "w") as f:
        f.write("// The test server's closed runs: results.json in littles-law-lab, configs m2 and m4.\n"
                "// Per number of clients: throughput in requests/s, then response time in ms, each\n"
                "// as median, least and most of three runs. Written by littles-law-lab/summarize.py.\n\n"
                "export type Row = [n: number, x: number, xLeast: number, xMost: number, r: number, rLeast: number, rMost: number];\n\n"
                "export const SERVER: Record<number, Row[]> = {\n")
        for c in ts_configs:
            f.write(f"  {c['ioWorkers']}: [\n")
            for p in c["points"]:
                f.write("    [" + ", ".join(str(p[k]) for k in ("n", "x", "xlo", "xhi", "r", "rlo", "rhi")) + "],\n")
            f.write("  ],\n")
        f.write("};\n")
    print(json.dumps({k: summary[k] for k in ("runs", "runs_main", "little_max_abs_rel_err", "little_median_abs_rel_err")}, indent=1))
    for k, cfg in summary["configs"].items():
        print(k, cfg.get("demands_ms"))


if __name__ == "__main__":
    main(sys.argv[1:])
