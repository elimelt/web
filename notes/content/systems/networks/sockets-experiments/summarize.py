"""Summarizes raw/ into summary.json and prints it.

    python3 summarize.py
"""

import glob
import json
import os
import statistics as st

HERE = os.path.dirname(os.path.abspath(__file__))
RAW = os.path.join(HERE, "raw")


def pct(xs, q):
    xs = sorted(xs)
    return xs[min(len(xs) - 1, int(q * len(xs)))]


def lat():
    """The per-connection latency logs (about 250 KB each) are not committed;
    without them the committed summary.json keeps its latency section."""
    if not glob.glob(os.path.join(RAW, "latency-r*.tsv")):
        return json.load(open(os.path.join(HERE, "summary.json")))["latency"]
    runs = []
    for f in sorted(glob.glob(os.path.join(RAW, "latency-r*.tsv"))):
        rows = [l.split("\t") for l in open(f).read().split("\n")[1:] if l]
        c = [(int(r[2]) - int(r[1])) / 1000 for r in rows]
        a = [(int(r[3]) - int(r[2])) / 1000 for r in rows]
        ports = [int(r[0]) for r in rows]
        runs.append({"n": len(rows),
                     "connect_us": {"p50": round(st.median(c), 1), "p99": round(pct(c, .99), 1)},
                     "accept_after_connect_us": {"p50": round(st.median(a), 1), "p99": round(pct(a, .99), 1)},
                     "even_port_fraction": sum(p % 2 == 0 for p in ports) / len(ports),
                     "port_min": min(ports), "port_max": max(ports)})
    return runs


def lifecycle():
    out = []
    for f in sorted(glob.glob(os.path.join(RAW, "lifecycle-r*.json"))):
        d = json.load(open(f))
        ev = {(e["who"], e["call"], i): e for i, e in enumerate(d["server"] + d["client"])}
        get = lambda who, call, k=0: [e for (w, c, _), e in ev.items() if w == who and c == call][k]
        con, acc = get("client", "connect"), get("server", "accept")
        syn = [p for p in d["packets"] if p["flags"] == "S"][0]
        synack = [p for p in d["packets"] if p["flags"] == "S."][0]
        fin_c = [p for p in d["packets"] if "F" in p["flags"] and p["dport"] == d["port"]][0]
        ack_of_fin = [p for p in d["packets"] if p["sport"] == d["port"] and p["ack"] == fin_c["seq"] + 1][0]
        out.append({
            "connect_us": round(con["t_return"] - con["t_enter"], 1),
            "syn_to_synack_us": round(synack["t"] - syn["t"], 1),
            "connect_return_before_accept_ms": round((acc["t_return"] - con["t_return"]) / 1000, 2),
            "recv_bytes": get("server", "recv", 0)["ret"],
            "recv_eof": get("server", "recv", 1)["ret"],
            "fin_ack_delay_ms": round((ack_of_fin["t"] - fin_c["t"]) / 1000, 2),
            "fin_acked_with_fin": "F" in ack_of_fin["flags"],
            "client_states_seen": [s["state"] for s in d["samples"]["changes"]
                                   if s["sock"].startswith(str(con["lport"]) + "-")],
            "server_states_seen": [s["state"] for s in d["samples"]["changes"]
                                   if s["sock"].endswith("-" + str(con["lport"]))],
            "max_queue_seen": max(s["queue"] for s in d["samples"]["changes"]),
            "segments": len(d["packets"])})
    return out


def overflow():
    out = {}
    for f in sorted(glob.glob(os.path.join(RAW, "overflow-b*-r*.json"))):
        d = json.load(open(f))
        b = d["backlog"]
        acc = {a["peer"]: a["t_return"] for a in d["server"]["accepts"]}
        lat = [round((c["t_return"] - c["t_enter"]) / 1e6, 3) for c in d["clients"]]
        fast = sum(x < 0.5 for x in lat)
        syns = {}
        for p in d["packets"]:
            if p["flags"] == "S":
                syns.setdefault(p["sport"], []).append(p["t"])
        gaps = [round((t[i + 1] - t[i]) / 1e6, 3) for t in syns.values() for i in range(len(t) - 1)]
        out.setdefault(str(b), []).append({
            "run": d["run"], "limit": d["server"]["listen"]["limit"],
            "immediate": fast, "connect_s": lat,
            "syn_retrans": [c["syn_retrans"] for c in d["clients"]],
            "syn_gaps_s": [min(gaps), max(gaps)] if gaps else [],
            "max_queue_seen": max(s["queue"] for s in d["samples"]["changes"] if s["sock"].endswith("-0")),
            # connect() returned after accepting started, yet accept() got the
            # connection only when the client closed (its final ACK was dropped)
            "half_open": sum(1 for c in d["clients"]
                             if c["t_return"] > 2.5e6 and acc[c["port"]] - c["t_return"] > 2e5),
            "counters": d["counters"]})
    return out


def main():
    sem = [json.load(open(f)) for f in sorted(glob.glob(os.path.join(RAW, "semantics-r*.json")))]
    summary = {"latency": lat(), "lifecycle": lifecycle(), "overflow": overflow(),
               "semantics_identical_across_runs": all(
                   {k: v for k, v in s.items() if k != "rst"} == {k: v for k, v in sem[0].items() if k != "rst"}
                   for s in sem),
               "semantics": sem[0]}
    with open(os.path.join(HERE, "summary.json"), "w") as f:
        json.dump(summary, f, indent=1)
    print(json.dumps(summary, indent=1))


if __name__ == "__main__":
    main()
