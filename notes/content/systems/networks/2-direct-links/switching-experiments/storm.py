"""One broadcast frame in a loop of three Linux bridges, spanning tree off.

A sends a single frame. For one second the script samples how many copies each
host has been given and where s1 thinks A is, then pulls the spare cable and
waits to see the copies stop. The tables are left as the storm left them, so B then
sends A a frame, A says something, and B tries again. Five runs. The copies are
forwarded by the CPU that sent the first one, so that CPU (2) does nothing else and
sampling runs on CPU 3.

In five more runs the frame that circles is one to C, whom no switch has heard yet.
After 0.2 s C sends one frame to A, and the script sees whether the circling goes on.
"""

import json
import os
import time

from lan import SYS, HOMES, Lan, host_end, read


def copies(h):
    return int(read(f"{SYS}/{host_end(*HOMES[h])}/statistics/rx_packets"))


def given(lan, src, dst, to):
    """Copies that a host gets of one frame sent now."""
    before = copies(to)
    lan.send(src, dst)
    time.sleep(0.1)
    return copies(to) - before


def broadcast():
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
    left = lan.tables()["s1"].get("A")
    lost = given(lan, "B", "A", "A")
    lan.send("A", "*")
    time.sleep(0.1)
    found = given(lan, "B", "A", "A")
    lan.close()
    os.sched_setaffinity(0, range(os.cpu_count()))
    return {
        "copies_per_second": {h: round(x / seconds) for h, x in n.items()},
        "A_seen_by_s1_on_port": where,
        "stopped_when_pulled": stopped,
        "after_the_pull": {"s1_has_A_on_port": left, "A_gets_from_B": lost, "A_gets_from_B_once_A_spoke": found},
    }


def unknown():
    lan = Lan(stp=False, spare=True)
    time.sleep(1)
    base = copies("B")
    os.sched_setaffinity(0, {2})
    lan.send("A", "C")
    os.sched_setaffinity(0, {3})
    time.sleep(0.2)
    circled = copies("B") - base
    lan.send("C", "A")
    time.sleep(0.05)
    base = copies("B")
    time.sleep(0.2)
    after = copies("B") - base
    lan.close()
    os.sched_setaffinity(0, range(os.cpu_count()))
    return {"copies_at_B_before_C_spoke": circled, "copies_at_B_after": after}


if __name__ == "__main__":
    runs = {"broadcast": [broadcast() for _ in range(5)], "to_unknown_C": [unknown() for _ in range(5)]}
    with open("storm.json", "w") as f:
        json.dump(runs, f, indent=1)
    for r in runs["broadcast"] + runs["to_unknown_C"]:
        print(r)
