"""One broadcast frame in a loop of three Linux bridges, spanning tree off.

A sends a single frame. For one second the script samples how many copies each
host has been given and where s1 thinks A is, then pulls the spare cable and
waits to see the copies stop. Five runs. The copies are forwarded by the CPU that
sent the first one, so that CPU (2) does nothing else and sampling runs on CPU 3.
"""

import json
import os
import time

from lan import SYS, HOMES, Lan, host_end, read


def copies(h):
    return int(read(f"{SYS}/{host_end(*HOMES[h])}/statistics/rx_packets"))


def one_run():
    lan = Lan(stp=False, spare=True)
    time.sleep(1)
    base = {h: copies(h) for h in "ABC"}
    os.sched_setaffinity(0, {2})
    lan.send("A", "*")
    t0 = time.monotonic()
    os.sched_setaffinity(0, {3})
    where = {}
    while time.monotonic() - t0 < 1:
        p = lan.tables()["s1"].get("A")
        where[p] = where.get(p, 0) + 1
        time.sleep(0.01)
    n = {h: copies(h) - base[h] for h in "ABC"}
    seconds = time.monotonic() - t0
    lan.cable("s1-s3", False)
    time.sleep(0.3)
    after = {h: copies(h) for h in "ABC"}
    time.sleep(0.5)
    stopped = after == {h: copies(h) for h in "ABC"}
    lan.close()
    os.sched_setaffinity(0, range(os.cpu_count()))
    return {"copies_per_second": {h: round(x / seconds) for h, x in n.items()}, "A_seen_by_s1_on_port": where, "stopped_when_pulled": stopped}


if __name__ == "__main__":
    runs = [one_run() for _ in range(5)]
    with open("storm.json", "w") as f:
        json.dump(runs, f, indent=1)
    for r in runs:
        print(r)
