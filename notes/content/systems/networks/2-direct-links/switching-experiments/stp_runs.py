"""Spanning tree convergence on Linux bridges (kernel 802.1D STP).

Builds the four-switch LAN of topology.py, brings it up, and samples every
port's STP state from sysfs every 10 ms while hosts A, B and C exchange probe
frames every 100 ms. Once the tree has formed it fails one link (sets one end
of the veth pair down, so both bridges lose carrier) and keeps sampling.

    unshare -nm --propagation private sh -c 'mount -t sysfs sysfs /sys && \
        python3 stp_runs.py --fail S1-S2 --reps 3 --out raw/stp-S1-S2.json'
"""

import argparse
import json
import random
import time

from lan import STATE_NAMES, Lan
from topology import HOSTS, LINKS, SWITCHES

TICK = 0.010
PROBE = 0.100
CONVERGE = 40.0  # seconds before the failure
AFTER = 65.0  # seconds sampled after it


def one_run(fail, seed, converge=CONVERGE, after=AFTER):
    rng = random.Random(seed)
    lan = Lan(SWITCHES, LINKS, HOSTS, stp=True)
    t0 = lan.up()
    t_fail = converge + rng.uniform(0, 2.0)  # random phase against the 2 s hello timer
    t_end = t_fail + after
    pairs = [(a, b) for a in sorted(HOSTS) for b in sorted(HOSTS) if a != b]
    by_mac = {lan.host_mac[h].hex(":"): h for h in HOSTS}
    last = {}
    transitions = []
    deliveries = {f"{a}>{b}": [] for a, b in pairs}
    tc = {s: [] for s in SWITCHES}
    ageing = {s: [] for s in SWITCHES}
    last_tc = {}
    last_age = {}
    failed = False
    seq = 0
    next_probe = 0.0
    while True:
        now = time.monotonic() - t0
        if now >= t_end:
            break
        if not failed and now >= t_fail:
            a, b = fail
            lan.set_link(a, b, False)
            t_fail = time.monotonic() - t0
            t_end = t_fail + after
            failed = True
        for p, st in lan.port_states().items():
            if last.get(p) != st:
                transitions.append([round(now, 3), p, STATE_NAMES[st]])
                last[p] = st
        for s in SWITCHES:
            v = int(lan.bridge_attr(s, "topology_change"))
            if last_tc.get(s) != v:
                tc[s].append([round(now, 3), v])
                last_tc[s] = v
            g = int(lan.bridge_attr(s, "ageing_time"))
            if last_age.get(s) != g:
                ageing[s].append([round(now, 3), g / 100])
                last_age[s] = g
        for h in HOSTS:
            for src, _seq in lan.recv_all(h):
                if src in by_mac:
                    deliveries[f"{by_mac[src]}>{h}"].append(round(now, 3))
        if now >= next_probe:
            for a, b in pairs:
                lan.send(a, b, seq)
            seq += 1
            next_probe += PROBE
        time.sleep(max(0.0, TICK - (time.monotonic() - t0 - now)))
    final = {
        s: {
            "root_id": lan.bridge_attr(s, "root_id"),
            "bridge_id": lan.bridge_attr(s, "bridge_id"),
            "root_port": int(lan.bridge_attr(s, "root_port")),
            "root_path_cost": int(lan.bridge_attr(s, "root_path_cost")),
        }
        for s in SWITCHES
    }
    port_no = {p: lan.port_no(s, p) for s, ps in lan.ports.items() for p in ps}
    # tear the LAN down so the next run starts from scratch
    for s in SWITCHES:
        lan.ip.link("del", index=lan.idx(s.lower()))
    for ps in lan.link_ports.values():
        lan.ip.link("del", index=lan.idx(ps[0]))
    for h in HOSTS:
        lan.ip.link("del", index=lan.idx(f"h{h}".lower()))
    for sk in lan.socks.values():
        sk.close()
    return {
        "seed": seed,
        "t_fail": round(t_fail, 3),
        "probe_interval": PROBE,
        "transitions": transitions,
        "deliveries": deliveries,
        "topology_change": tc,
        "ageing_time": ageing,
        "final": final,
        "port_no": port_no,
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--fail", required=True, help="link to fail, e.g. S1-S2")
    ap.add_argument("--reps", type=int, default=3)
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--out", required=True)
    ap.add_argument("--converge", type=float, default=CONVERGE)
    ap.add_argument("--after", type=float, default=AFTER)
    args = ap.parse_args()
    fail = tuple(args.fail.split("-"))
    assert any(fail == (a, b) for a, b, _ in LINKS), fail
    runs = [one_run(fail, args.seed * 100 + r, args.converge, args.after) for r in range(args.reps)]
    with open(args.out, "w") as f:
        json.dump({"fail": args.fail, "runs": runs}, f)


if __name__ == "__main__":
    main()
