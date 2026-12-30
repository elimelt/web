#!/usr/bin/env python3
"""hide.py OUT: one process is taken off a guest's records from outside, and four accounts of the guest are compared before and after.
The edits are made by the host. They stand in for what a kernel under someone else's control could do to itself."""
import collections, json, re, sys, time
from itertools import islice
from lab import Guest
from outside import processes

out = sys.argv[1]
g = Guest(out, "vmi")
result = {"offset": g.offset}


def walk():
    return [(pid, name.split(b"\0")[0].decode(), task) for pid, name, task in islice(processes(g.word, g.at, g.init_task, g.offset), 500)]


def state(name):
    """Every account of the guest as it now is."""
    g.qmp.cmd("stop")
    listed = walk()
    owner = {g.table_of(t): pid for pid, _, t in listed if g.table_of(t)}
    g.qmp.cmd("cont")
    ps = g.shell("ps")
    kill = g.shell(f"kill -0 {target}; echo rc=$?")
    mark = len(g.log)
    raw = [g.cr3() for _ in range(1000)]
    time.sleep(2)
    g.shell("true")
    tables = collections.Counter(c & ~0x1FFF for c in raw)
    result[name] = dict(
        listed=[pid for pid, _, _ in listed], ps=[int(x) for x in re.findall(r"^ *(\d+) 0 ", ps, re.M)], ps_text=ps, kill=kill,
        samples=sum(tables.values()), user_half=sum(c >> 12 & 1 for c in raw),
        tables={hex(t): [n, owner.get(t)] for t, n in tables.most_common()},
        beats=[int(b) for b in re.findall(rb"hidden pid \d+ beat (\d+)", g.log[mark:])])
    print(name, "host", len(listed), "ps", len(result[name]["ps"]), result[name]["tables"], result[name]["beats"], kill.split()[-1], flush=True)


try:
    g.qmp.cmd("stop")
    result["located"] = g.locate()
    tasks = walk()
    result["processes"] = [dict(pid=pid, name=name, task=hex(t), table=g.table_of(t)) for pid, name, t in tasks]
    # The pid table: a radix tree one level deep, slot number to struct pid to the task that leads the process.
    node = g.read(g.symbol["init_pid_ns"] + g.shift + 8) & ~3
    slots = {}
    for i in range(64):
        entry = g.read(node + 40 + 8 * i)
        if entry:
            first = g.read(entry + 48 + 8)
            slots[i] = first - g.offset["pid_links"] - 16 if first else None
    result["slots"] = {i: hex(t) if t else None for i, t in slots.items()}
    json.dump(dict(cr3=hex(g.at), init_task=hex(g.init_task), slots=hex(node + 40), offset=g.offset, words={f"{a:x}": f"{w:x}" for a, w in sorted(g.recorded.items())}),
              open(out + "/words.json", "w"))
    target, hidden = next((pid, t) for pid, name, t in tasks if name == "hidden")
    result["target"] = target
    link = hidden + g.offset["tasks"]
    after, before = g.read(link), g.read(link + 8)
    g.qmp.cmd("cont")

    state("untouched")
    g.qmp.cmd("stop")
    g.write(before, after)
    g.write(after + 8, before)
    g.qmp.cmd("cont")
    state("unlinked")
    g.qmp.cmd("stop")
    g.write(node + 40 + 8 * target, 0)
    g.qmp.cmd("cont")
    state("unnumbered")

    # Whose table is it? Pause, and compare the register with the task the CPU says it is running.
    pairs = collections.Counter()
    for _ in range(600):
        g.qmp.cmd("stop")
        table = g.cr3() & ~0x1FFF
        task = g.current()
        pid = g.read(task + g.offset["pid"]) & 0xFFFFFFFF
        name = g.read(task + g.offset["comm"]).to_bytes(8, "little").split(b"\0")[0].decode()
        g.qmp.cmd("cont")
        time.sleep(0.001)
        pairs[hex(table), pid, name] += 1
    result["paused_pairs"] = [[*k, n] for k, n in pairs.most_common()]
    print(result["paused_pairs"])

    # How long does a consistent list cost? Pause, walk, resume.
    costs = []
    for _ in range(100):
        t0 = time.perf_counter(); g.qmp.cmd("stop")
        t1 = time.perf_counter(); n = len(walk())
        t2 = time.perf_counter(); g.qmp.cmd("cont")
        costs.append((t2 - t1, time.perf_counter() - t0))
        time.sleep(0.01)
    result["walk_ms"] = sorted(round(1e3 * w, 3) for w, _ in costs)
    result["pause_ms"] = sorted(round(1e3 * p, 3) for _, p in costs)
    print("walk", result["walk_ms"][50], "pause", result["pause_ms"][50], result["pause_ms"][-1])
finally:
    g.close()
    json.dump(result, open(out + "/hide.json", "w"), indent=1)
    open(out + "/serial.log", "wb").write(g.log)
