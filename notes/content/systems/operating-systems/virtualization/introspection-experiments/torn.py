#!/usr/bin/env python3
"""torn.py OUT: walks the task list of a guest that keeps running while two shell loops start one short program after another.
After every step the guest is paused for an instant and the whole list is read, which gives the truth to compare the walk with."""
import json, sys, time
from lab import Guest

out = sys.argv[1]
g = Guest(out, "none")
at = g.offset
result = {"walks": []}


def look(task):
    pid = g.read(task + at["pid"]) & 0xFFFFFFFF
    parent = g.read(g.read(task + at["real_parent"]) + at["pid"]) & 0xFFFFFFFF
    name = g.read(task + at["comm"]).to_bytes(8, "little") + g.read(task + at["comm"] + 8).to_bytes(8, "little")
    return [pid, parent, name.split(b"\0")[0].decode(errors="replace")]


def whole():
    """The list at one moment: read twice around, so that it's only called on a paused guest."""
    head, seen = g.init_task + at["tasks"], []
    link = g.read(head)
    while link != head and len(seen) < 300:
        seen.append(look(link - at["tasks"]))
        link = g.read(link)
    return seen


def children(seen):
    return [p for p in seen if p[1] in loops]


def walk(delay, truth):
    """The walk an outside tool makes, one process at a time, with the guest running."""
    head, seen, moments = g.init_task + at["tasks"], [], []
    t0 = time.perf_counter()
    link = g.read(head)
    while link != head and len(seen) < 300:
        try:
            seen.append(look(link - at["tasks"]))
        except LookupError:
            return dict(seen=seen, moments=moments, end="lost")
        if truth:
            g.qmp.cmd("stop")
            moments.append([round(1e3 * (time.perf_counter() - t0), 1), [p[0] for p in children(whole())]])
            g.qmp.cmd("cont")
        time.sleep(delay)
        link = g.read(link)
    return dict(seen=seen, moments=moments, end="ok" if link == head else "endless", ms=round(1e3 * (time.perf_counter() - t0), 1))


def verdict(w):
    """Impossible at any one moment: two children of one loop, or one process twice."""
    kids = children(w["seen"])
    pids = [p[0] for p in w["seen"]]
    return len(kids) > 2 or len({k[1] for k in kids}) < len(kids) or len(set(pids)) < len(pids) or w["end"] != "ok"


try:
    g.qmp.cmd("stop"); result["located"] = g.locate(); g.qmp.cmd("cont")
    g.shell("echo 'while :; do /bin/sleep 0.2; done' > /tmp/loop")
    a = g.shell("sh /tmp/loop & sh /tmp/loop & echo started")
    time.sleep(1)
    g.qmp.cmd("stop"); now = whole(); g.qmp.cmd("cont")
    # The two loops are the children of the shell (process 1) that have a child of their own.
    loops = sorted(p[0] for p in now if p[1] == 1 and p[2] == "sh")
    result["loops"], result["processes"] = loops, len(now)
    for kind, delay, truth, times in (("slowed", 0.05, True, 12), ("slowed, no pauses", 0.05, False, 12), ("full speed", 0, False, 4000), ("paused", 0, False, 1000)):
        bad = 0
        for _ in range(times):
            if kind == "paused":
                g.qmp.cmd("stop")
            w = walk(delay, truth)
            if kind == "paused":
                g.qmp.cmd("cont")
                time.sleep(0.005)
            bad += verdict(w)
            if delay or verdict(w):
                result["walks"].append(dict(kind=kind, impossible=verdict(w), end=w["end"], ms=w.get("ms"), n=len(w["seen"]), children=children(w["seen"]),
                                            order=[p[0] for p in w["seen"]], names=[p[2] for p in w["seen"]], moments=w["moments"]))
        result[kind] = [bad, times, w.get("ms")]
        print(kind, bad, "of", times, "impossible; last took", w.get("ms"), "ms", flush=True)
finally:
    g.close()
    json.dump(result, open(out + "/torn.json", "w"))
    open(out + "/serial.log", "wb").write(g.log)
