"""Summarize raw/*.json into summary.json: the numbers the note quotes."""

import json
import os
import statistics as st

HERE = os.path.dirname(os.path.abspath(__file__))
R = lambda n: json.load(open(os.path.join(HERE, "raw", f"{n}.json")))  # noqa: E731


def spread(xs):
    return {"min": min(xs), "max": max(xs), "mean": round(st.mean(xs), 4), "values": xs}


out = {"env": R("env")}

tr = R("traceroutes")
out["traceroute"] = {
    mode: {"hops": [[p["addr"] for p in hop] for hop in runs[0]["hops"]],
           "reply_types": [[[p.get("type"), p.get("code")] for p in hop] for hop in runs[0]["hops"]],
           "all_runs_same_hops": all([[p["addr"] for p in h] for h in r["hops"]] == [[p["addr"] for p in h] for h in runs[0]["hops"]] for r in runs),
           "runs": len(runs)}
    for mode, runs in tr.items()
}

pm = R("pmtud")
out["pmtud"] = {
    "runs": len(pm),
    "steps_run1": [[s["size"], s["error"]["type"], s["error"]["code"], s["error"]["info"], s["error"]["offender"], s["mtu_after"]] for s in pm[0]["steps"]],
    "all_runs_same": all([[s["size"], s["error"]["type"], s["error"]["code"], s["error"]["info"]] for s in r["steps"]] ==
                         [[s["size"], s["error"]["type"], s["error"]["code"], s["error"]["info"]] for s in pm[0]["steps"]] for r in pm),
    "resend_1500": sorted({r["resend_1500"] for r in pm}),
    "route_mtu": sorted({r["route_get"]["mtu"] for r in pm}),
    "route_expires_s": spread([r["route_get"]["expires"] for r in pm]),
    "fragneeded_reply_len": [p for p in pm[0]["packets"] if not p[1]][0][2][4:8],
}
out["pmtud"]["fragneeded_reply_len"] = int(out["pmtud"]["fragneeded_reply_len"], 16)

rl = R("ratelimit")
out["ratelimit"] = {
    name: {"ratelimit_ms": c["ratelimit_ms"], "n": c["n"], "rate": c["rate"],
           "replies": spread([r["replies"] for r in c["runs"]]),
           "send_s": spread([round(r["send_s"], 3) for r in c["runs"]]),
           "r1_OutTimeExcds": [r["r1_snmp"]["Icmp.OutTimeExcds"] for r in c["runs"]],
           "r1_OutRateLimitHost": [r["r1_snmp"]["Icmp.OutRateLimitHost"] for r in c["runs"]],
           "r1_OutRateLimitGlobal": [r["r1_snmp"]["Icmp.OutRateLimitGlobal"] for r in c["runs"]]}
    for name, c in rl.items()
}

out["shared"] = R("shared")

pv = R("ping_vs_traceroute")
out["ping_flood_r1"] = pv["ping"]
out["repeated_traceroute"] = [[sum(a is not None for hop in run for a in hop) for run in series] for series in pv["repeat"]]
out["repeated_traceroute_pattern"] = [[" ".join("".join("x" if a else "*" for a in hop) for hop in run) for run in series] for series in pv["repeat"]]

tcp = R("tcp")
summ = {}
for mode, runs in tcp.items():
    d = {"done_s": [None if r["done_s"] is None else round(r["done_s"], 4) for r in runs]}
    d["first_mss"] = sorted({r["samples"][0][2] for r in runs})
    d["last_mss"] = sorted({r["samples"][-1][2] for r in runs})
    d["bytes_acked_at_end"] = [r["samples"][-1][1] for r in runs]
    d["retrans_at_end"] = [r["samples"][-1][4] for r in runs]
    # time of the first sample with data beyond the first byte acknowledged
    d["first_progress_s"] = [next((s[0] for s in r["samples"] if s[1] > 1), None) for r in runs]
    d["mss_change_s"] = [next((s[0] for s in r["samples"] if s[2] != r["samples"][0][2]), None) for r in runs]
    if any(x is not None for x in d["done_s"]):
        d["done"] = spread([x for x in d["done_s"] if x is not None])
    summ[mode] = d
out["tcp"] = summ

with open(os.path.join(HERE, "summary.json"), "w") as f:
    json.dump(out, f, indent=1)
print("wrote summary.json")
