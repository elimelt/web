"""Extracts the figure's input from raw/: run 1 of the lifecycle trace and
run 1 of each overflow backlog, cut to the window the figure draws.

    python3 figure_data.py      # writes figure.json and samples.json

figure.json holds what the figure replays: the syscalls each process made
(who, call, entered, returned, return value or peer port) and the TCP
segments on lo (time, ports, flags, seq, ack, payload length), in
microseconds after the run's start. samples.json holds the /proc/net/tcp
changes of the same runs, used only by the tests to check the figure's
derived socket states.
"""

import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
RAW = os.path.join(HERE, "raw")
OVERFLOW_END = 3_500_000
BACKLOGS = (1, 2, 4, 8)


def packets(d, end):
    return [[p["t"], p["sport"], p["dport"], p["flags"], p["seq"], p["ack"], p["len"]]
            for p in d["packets"] if p["t"] <= end]


def lifecycle():
    d = json.load(open(os.path.join(RAW, "lifecycle-r1.json")))
    con = next(e for e in d["client"] if e["call"] == "connect")
    port = str(con["lport"])
    calls = []
    for e in d["server"] + d["client"]:
        who = "server" if e["who"] == "server" else port
        if e["call"] == "socket":
            continue  # socket() is local; the figure starts at listen/connect
        calls.append([who, e["call"], e["t_enter"], e["t_return"], e.get("ret")])
    calls.sort(key=lambda c: c[2])
    listen = next(c for c in calls if c[1] == "listen")
    scen = {"port": d["port"], "limit": 4, "end": 110_000, "calls": calls,
            "packets": packets(d, 110_000)}
    return scen, d["samples"]["changes"], listen


def overflow(b):
    d = json.load(open(os.path.join(RAW, f"overflow-b{b}-r1.json")))
    calls = [["server", "listen", d["server"]["listen"]["t"], d["server"]["listen"]["t"], None]]
    for c in d["clients"]:
        calls.append([str(c["port"]), "connect", c["t_enter"], c["t_return"], None])
    for a in d["server"]["accepts"]:
        calls.append(["server", "accept", a["t_enter"], a["t_return"], a["peer"]])
    calls = [c for c in calls if c[2] <= OVERFLOW_END]
    for c in calls:  # a call still blocked at the cut has not returned
        if c[3] > OVERFLOW_END:
            c[3] = None
    calls.sort(key=lambda c: c[2])
    scen = {"port": d["port"], "limit": d["server"]["listen"]["limit"], "end": OVERFLOW_END,
            "calls": calls, "packets": packets(d, OVERFLOW_END),
            "counters": d["counters"]}
    samples = [s for s in d["samples"]["changes"] if s["t1"] <= OVERFLOW_END]
    return scen, samples


def main():
    fig, smp = {}, {}
    fig["lifecycle"], smp["lifecycle"], _ = lifecycle()
    for b in BACKLOGS:
        fig[f"overflow-b{b}"], smp[f"overflow-b{b}"] = overflow(b)
    with open(os.path.join(HERE, "figure.json"), "w") as f:
        json.dump(fig, f, separators=(",", ":"))
    with open(os.path.join(HERE, "samples.json"), "w") as f:
        json.dump(smp, f, separators=(",", ":"))
    print({k: (len(v["calls"]), len(v["packets"])) for k, v in fig.items()},
          os.path.getsize(os.path.join(HERE, "figure.json")),
          os.path.getsize(os.path.join(HERE, "samples.json")))


if __name__ == "__main__":
    main()
