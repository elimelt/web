#!/usr/bin/env python3
"""The gather loop of prefetch_bench.c on a toy out-of-order core, stepped cycle
by cycle, to ask what limits the misses under way. A MODEL, not a measurement:
every miss takes the same time, there is no TLB, and branches are guessed right.

Limits: 512 entries in the reorder buffer and 16 fill buffers (Intel), 98 places
in the scheduler and 248 spare registers (the last counts that still fitted in
the filler measurements of the out-of-order execution note, on a related core).
The figure runs a second version, written differently (model.ts); its test
compares the two through window_sim.json, which this script writes.

    python3 window_sim.py
"""
import heapq
import json
from pathlib import Path

GHZ = 2.96  # the clock measured on the VM by the TLB note
MISS_NS = 151.6  # one pointer chain, 2 MB pages (memory-level parallelism note)
ANY = 10**9
COMES_IN, LEAVES, ALU_PORTS, LOAD_PORTS = 6, 8, 5, 3
LATENCY = {"alu": 1, "mul": 3}


def unroll(work, ahead, counter, n):
    """(kind, inputs, line) for each instruction, as GCC 13.3 -O2 compiles the loop."""
    ops = []

    def add(kind, inputs=(), line=None):
        ops.append((kind, [i for i in inputs if i is not None], line))
        return len(ops) - 1

    index = total = None
    for e in range(n):
        if ahead:
            add("prefetch", [add("hit", [index])], e + ahead)
        loaded = add("miss", [add("hit", [index])], e)
        add("alu"), add("free")  # test and jump
        x = add("alu") if counter and work else loaded
        turn = None
        for _ in range(work):
            add("free")  # a copy, done by the renamer
            turn = add("alu", [turn])
            x = add("mul", [add("alu", [x, add("alu", [x])])])  # shift, xor, multiply
            add("alu", [turn]), add("free")  # compare and jump
        if counter and work:
            x = add("alu", [x, loaded])
        index = add("alu", [index])
        total = add("alu", [x, total])
        add("alu", [index]), add("free")
    return ops


def simulate(work, ahead=0, counter=False, reorder=512, scheduler=98, registers=248, misses=16, n=400):
    """ns per element in the second half of n elements."""
    ops = unroll(work, ahead, counter, n)
    miss = round(MISS_NS * GHZ)
    users = [[] for _ in ops]
    missing = [len(set(inputs)) for _, inputs, _ in ops]
    for i, (_, inputs, _) in enumerate(ops):
        for j in set(inputs):
            users[j].append(i)
    writes = [kind not in ("free", "prefetch") for kind, _, _ in ops]
    inside = [False] * len(ops)
    done = [None] * len(ops)
    events, alu, loads = [], [], []  # heaps
    here, waiting = set(), {}  # lines
    entered = left = in_scheduler = in_registers = now = 0

    def ready(i):
        kind = ops[i][0]
        if kind == "free":
            finish(i, now + 1)
        else:
            heapq.heappush(alu if kind in LATENCY else loads, i)

    def finish(i, when):
        heapq.heappush(events, (when, 0, i))

    while left < len(ops):
        while events and events[0][0] <= now:
            when, is_line, i = heapq.heappop(events)
            if is_line:
                here.add(i)
                for load in waiting.pop(i):
                    finish(load, now + 5)
                continue
            done[i] = when
            for j in users[i]:
                missing[j] -= 1
                if not missing[j] and inside[j]:
                    ready(j)

        gone = 0
        while left < entered and gone < LEAVES and done[left] is not None:
            in_registers -= writes[left]
            left += 1
            gone += 1

        busy = multiplied = 0
        later = []
        while alu and busy < ALU_PORTS:
            i = heapq.heappop(alu)
            kind = ops[i][0]
            if kind == "mul" and multiplied:
                later.append(i)
                continue
            multiplied |= kind == "mul"
            finish(i, now + LATENCY[kind])
            in_scheduler -= 1
            busy += 1
        for i in later:
            heapq.heappush(alu, i)

        busy = 0
        while loads and busy < LOAD_PORTS:
            i = heapq.heappop(loads)
            kind, _, line = ops[i]
            if kind != "hit" and line not in here and line not in waiting:
                if len(waiting) == misses:
                    heapq.heappush(loads, i)
                    break
                waiting[line] = []
                heapq.heappush(events, (now + miss, 1, line))
            if kind == "prefetch":
                finish(i, now + 1)
            elif line in waiting:
                waiting[line].append(i)
            else:
                finish(i, now + 5)
            busy += 1

        came = 0
        while entered < len(ops) and came < COMES_IN and entered - left < reorder:
            kind = ops[entered][0]
            if kind in LATENCY and in_scheduler >= scheduler or writes[entered] and in_registers >= registers:
                break
            in_scheduler += kind in LATENCY
            in_registers += writes[entered]
            inside[entered] = True
            if not missing[entered]:
                ready(entered)
            entered += 1
            came += 1

        idle = not (gone or came or alu or loads) and (left == entered or done[left] is None)
        now = max(now + 1, events[0][0]) if idle and events else now + 1

    arrivals = [done[i] for i, op in enumerate(ops) if op[0] == "miss"]
    return (arrivals[-1] - arrivals[n // 2 - 1]) / (n - n // 2) / GHZ


if __name__ == "__main__":
    out = {"ahead": {}, "limits": {}}
    print("ns per element by prefetch distance")
    for work in (0, 4, 16, 64):
        row = {d: round(simulate(work, d), 1) for d in (0, 1, 2, 4, 8, 16, 32)}
        out["ahead"][work] = row
        print(f"{work:3d} rounds", row)
    print("no prefetch: rounds fed by the load, by the counter")
    limits = {
        "reorder buffer": dict(scheduler=ANY, registers=ANY),
        "and scheduler": dict(registers=ANY),
        "and registers": {},
        "reorder buffer and registers": dict(scheduler=ANY),
    }
    for name, kw in limits.items():
        out["limits"][name] = {w: [round(simulate(w, counter=c, **kw), 1) for c in (False, True)] for w in (2, 4, 8, 16, 32, 64)}
        print(f"{name:30s}", out["limits"][name])
    print("16 rounds by scheduler size", {s: round(simulate(16, scheduler=s), 1) for s in (96, 97, 98, 99, 100, 104)})
    (Path(__file__).parent / "window_sim.json").write_text(json.dumps(out, indent=1) + "\n")
