"""MAC learning and ageing on one Linux bridge with hosts A, B and C (STP off).

1. A sends to B before the bridge has seen B: the frame is flooded, so C gets
   a copy. 2. B replies: the bridge has learned A, so C gets nothing.
3. A sends to B again: C gets nothing. Then B goes quiet and the script polls
the forwarding database (sysfs brforward) every 100 ms until the entries for A
and B are listed as aged out, then sends A -> B every 0.5 s until the bridge
floods it to C again, which happens only once the entry for B is deleted.

    unshare -nm --propagation private sh -c 'mount -t sysfs sysfs /sys && \
        python3 learning.py --ageing 30000 --reps 1 --out raw/learning-300.json'
"""

import argparse
import json
import time

from lan import Lan

SW = {"S1": 32768}
HOSTS = {"A": "S1", "B": "S1", "C": "S1"}


def exchange(lan, src, dst, seq):
    """Send one frame; return what each host received and the send time."""
    t = time.monotonic()
    lan.send(src, dst, seq)
    time.sleep(0.05)
    got = {h: len(lan.recv_all(h)) for h in sorted(HOSTS)}
    return {"frame": f"{src}>{dst}", "received": got}, t


def one_run(ageing):
    lan = Lan(SW, [], HOSTS, stp=False, ageing=ageing)
    lan.up()
    time.sleep(1.0)
    for h in HOSTS:
        lan.recv_all(h)
    s1, _ = exchange(lan, "A", "B", 1)
    s2, t_b = exchange(lan, "B", "A", 2)
    s3, t_a = exchange(lan, "A", "B", 3)
    steps = [s1, s2, s3]
    fdb_after = lan.fdb("S1")
    macs = {h: lan.host_mac[h].hex(":") for h in HOSTS}
    gone = {}
    while len(gone) < 2:
        table = lan.fdb("S1")
        now = time.monotonic()
        for h, t_last in (("A", t_a), ("B", t_b)):
            if h not in gone and macs[h] not in table:
                gone[h] = round(now - t_last, 2)
        time.sleep(0.1)
    # A brforward listing hides an entry once it has expired, but the bridge
    # may still forward with it until its garbage collector deletes it; probe
    # A -> B every 0.5 s until the frame is flooded to C again.
    flood_again = None
    seq = 4
    while flood_again is None and time.monotonic() - t_b < 2 * ageing / 100 + 60:
        step, t = exchange(lan, "A", "B", seq)
        seq += 1
        if step["received"]["C"]:
            flood_again = round(t - t_b, 2)
            steps.append(step)
        else:
            time.sleep(0.45)
    lan.ip.link("del", index=lan.idx("s1"))
    for h in HOSTS:
        lan.ip.link("del", index=lan.idx(f"h{h}".lower()))
    return {
        "ageing_time_s": ageing / 100,
        "steps": steps,
        "fdb_after_exchange": {k: v[0] for k, v in fdb_after.items()},
        "expired_after_s": gone,
        "flooded_again_after_s": flood_again,
        "probes_before_flood": seq - 5,
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--ageing", type=int, default=30000, help="centiseconds, as in sysfs")
    ap.add_argument("--reps", type=int, default=1)
    ap.add_argument("--out", required=True)
    args = ap.parse_args()
    runs = [one_run(args.ageing) for _ in range(args.reps)]
    with open(args.out, "w") as f:
        json.dump({"runs": runs}, f)


if __name__ == "__main__":
    main()
