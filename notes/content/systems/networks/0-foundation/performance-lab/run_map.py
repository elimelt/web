"""The measurements behind the map of transfers: one path at a time, on a grid
in which every tenfold upgrade of the rate or of the round trip is itself a
measured path.

    cc -O2 -Wall -o linkem linkem.c
    sudo python3 run_map.py 100 10     # 100 Mbit/s, 10 ms, 5 times -> added to map-runs.json

Uses the emulated link and the endpoints of run_experiments.py. The sender runs
CUBIC. "fresh" is timed from connect() on a new connection, "warm" from the
request on one that has just carried four bandwidth-delay products.
"""

import json
import os
import platform
import subprocess
import sys

import run_experiments as lab

lab.CLI, lab.SRV = "perf3_cli", "perf3_srv"
OUT = os.path.join(lab.HERE, "map-runs.json")
SIZES = [k * 10**e for e in range(3, 8) for k in (1, 3)] + [10**8]  # 1 KB .. 100 MB


def main():
    rate, rtt = int(sys.argv[1]), int(sys.argv[2])
    reps = int(sys.argv[3]) if len(sys.argv) > 3 else 5
    lab.setup()
    try:
        for ns in (lab.CLI, lab.SRV):  # no connection may inherit anything from the last one
            lab.sh(f"ip netns exec {ns} sysctl -q -w net.ipv4.tcp_no_metrics_save=1")
        wmem = subprocess.run(["ip", "netns", "exec", lab.SRV, "cat", "/proc/sys/net/ipv4/tcp_wmem"],
                              capture_output=True, text=True).stdout.split()
        c = lab.run_config(rate, rtt, "cubic", SIZES, ["fresh", "warm"], reps, max_s=4.0)
    finally:
        for ns in (lab.CLI, lab.SRV):
            subprocess.run(["ip", "netns", "del", ns])
    c["kernel"], c["server_tcp_wmem"] = platform.release(), wmem
    c["trials"] = [{"mode": t["mode"], "n": t["n"], "ms": round(t["t_s"] * 1e3, 3)} for t in c["trials"]]
    c["server_log"] = [{k: e[k] for k in ("n", "cwnd", "rto_us")} for e in c["server_log"]]
    runs = json.load(open(OUT)) if os.path.exists(OUT) else {}
    name = f"{rate} Mbit/s, {rtt} ms"
    c["linkem"] = [c["linkem"]]
    if name in runs:  # more repetitions of a path already measured
        for k in ("trials", "server_log", "linkem"):
            c[k] = runs[name][k] + c[k]
    runs[name] = c
    runs = dict(sorted(runs.items(), key=lambda kv: (kv[1]["rtt_ms"], kv[1]["rate_mbit"])))
    json.dump(runs, open(OUT, "w"), separators=(",", ":"))
    print(f"{rate} Mbit/s, {rtt} ms: {len(c['trials'])} transfers; {c['linkem'][-1]}")


if __name__ == "__main__":
    main()
