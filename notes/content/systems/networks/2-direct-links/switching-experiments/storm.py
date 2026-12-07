"""Broadcast storm in a looped LAN of Linux bridges with STP off.

Host A sends one broadcast frame. The bridges flood it around the loops with
no hop limit; the script samples the hosts' receive counters every 10 ms for
--dur seconds, then sets every inter-switch link down to end the storm.

The sending and the softirq forwarding it starts run on CPU 2; sampling runs
on CPU 3. Run it under the shared benchmark lock:

    flock /tmp/locks/bench.lock taskset -c 2,3 unshare -nm --propagation private \
        sh -c 'mount -t sysfs sysfs /sys && python3 storm.py --topo diamond --out raw/storm-diamond.json'
"""

import argparse
import json
import os
import time

from lan import Lan
from topology import HOSTS, LINKS, SWITCHES

TOPOS = {
    "diamond": (SWITCHES, LINKS, HOSTS),
    "triangle": (
        {"S1": 4096, "S2": 8192, "S3": 12288},
        [("S1", "S2", 4), ("S1", "S3", 4), ("S2", "S3", 4)],
        {"A": "S3", "B": "S2", "C": "S1"},
    ),
}


def softnet_drops(cpu):
    with open("/proc/net/softnet_stat") as f:
        rows = f.read().split("\n")
    return int(rows[cpu].split()[1], 16)


def one_run(topo, dur):
    switches, links, hosts = TOPOS[topo]
    lan = Lan(switches, links, hosts, stp=False)
    lan.up()
    time.sleep(1.0)  # carrier up everywhere
    hifs = {h: f"h{h}".lower() for h in hosts}
    base = {h: lan.rx_packets(i) for h, i in hifs.items()}
    s1 = sorted(switches)[0]
    a_mac = lan.host_mac["A"].hex(":")
    drops0 = softnet_drops(2)
    os.sched_setaffinity(0, {2})
    lan.send("A", None, 0, broadcast=True)
    t0 = time.monotonic()
    os.sched_setaffinity(0, {3})
    samples = []
    fdb_ports = []
    while True:
        now = time.monotonic() - t0
        if now >= dur:
            break
        samples.append([round(now, 4)] + [lan.rx_packets(hifs[h]) - base[h] for h in sorted(hosts)])
        e = lan.fdb(s1).get(a_mac)
        fdb_ports.append(e[0] if e else 0)
        time.sleep(0.010)
    for a, b, _ in links:
        lan.set_link(a, b, False)
    t_stop = time.monotonic() - t0
    time.sleep(0.5)
    final = {h: lan.rx_packets(i) - base[h] for h, i in hifs.items()}
    drops = softnet_drops(2) - drops0
    for s in switches:
        lan.ip.link("del", index=lan.idx(s.lower()))
    for ps in lan.link_ports.values():
        lan.ip.link("del", index=lan.idx(ps[0]))
    for h in hosts:
        lan.ip.link("del", index=lan.idx(hifs[h]))
    changes = sum(1 for x, y in zip(fdb_ports, fdb_ports[1:]) if x != y)
    return {
        "hosts": sorted(hosts),
        "samples": samples,
        "t_stop": round(t_stop, 4),
        "final": final,
        "softnet_drops_cpu2": drops,
        "fdb_A_at_S1_port_changes": changes,
        "fdb_A_at_S1_ports_seen": sorted(set(fdb_ports)),
        "fdb_samples": len(fdb_ports),
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--topo", choices=sorted(TOPOS), required=True)
    ap.add_argument("--reps", type=int, default=5)
    ap.add_argument("--dur", type=float, default=1.0)
    ap.add_argument("--out", required=True)
    args = ap.parse_args()
    runs = [one_run(args.topo, args.dur) for _ in range(args.reps)]
    with open(args.out, "w") as f:
        json.dump({"topo": args.topo, "dur": args.dur, "runs": runs}, f)


if __name__ == "__main__":
    main()
