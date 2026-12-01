#!/usr/bin/env python3
"""Independent reference for the OooStepper figure's model.

Written from the rules in the model's header comment, not from its code: a
cycle loop that keeps per-instruction state in dicts, tracks register
readiness by producer instruction rather than by physical register, and
renames by recording which in-flight instruction last wrote each
architectural register. It writes test/ooo-stepper.fixture.json with the
dispatch, issue, ready and commit cycles of the figure's presets and of
random programs, which the Node test compares against model.ts.

Usage: python3 ooo_reference.py ../../../../quartz-site/plugins/mdx/test/ooo-stepper.fixture.json
"""

import json
import random
import sys

LAT = {"ld": 2, "add": 1, "sub": 1, "addi": 1, "mul": 3}
TWO_SRC = {"add", "sub", "mul"}


def srcs(ins):
    return [ins["rs1"], ins.get("rs2", 0)] if ins["op"] in TWO_SRC else [ins["rs1"]]


def run(prog, cfg, max_cycles=400):
    n = len(prog)
    st = [dict(d=-1, i=-1, r=-1, c=-1, x=-1, prod=[]) for _ in prog]
    # Speculative and committed "last writer" per architectural register
    # (None = the initial value, always ready).
    last = [None] * 8
    free_regs = cfg["physRegs"] - 8
    window = []
    nxt = 0
    trap = None
    cycle = 0
    while cycle < max_cycles:
        # commit
        k = 0
        while k < cfg["width"] and window:
            h = window[0]
            if st[h]["i"] < 0 or st[h]["r"] > cycle:
                break
            if prog[h].get("fault"):
                trap = (h, cycle)
                for j in window:
                    st[j]["x"] = cycle
                    if prog[j]["rd"] != 0:
                        free_regs += 1
                window = []
                break
            window.pop(0)
            st[h]["c"] = cycle
            if prog[h]["rd"] != 0:
                free_regs += 1  # the register this one's destination replaced
            k += 1
        if trap:
            cycle += 1
            break

        def ready(j):
            return all(p is None or (st[p]["i"] >= 0 and st[p]["r"] <= cycle) for p in st[j]["prod"])

        # issue
        k = 0
        for j in list(window):
            if k == cfg["width"]:
                break
            if st[j]["i"] >= 0:
                continue
            if st[j]["d"] < cycle and ready(j):
                st[j]["i"] = cycle
                lat = cfg["missLatency"] if prog[j]["op"] == "ld" and prog[j].get("miss") else LAT[prog[j]["op"]]
                st[j]["r"] = cycle + lat
                k += 1
            elif cfg["inOrder"]:
                break

        # dispatch
        k = 0
        while k < cfg["width"] and nxt < n:
            ins = prog[nxt]
            if len(window) >= cfg["robSize"]:
                break
            if ins["rd"] != 0 and free_regs == 0:
                break
            st[nxt]["d"] = cycle
            st[nxt]["prod"] = [None if r == 0 else last[r] for r in srcs(ins)]
            if ins["rd"] != 0:
                free_regs -= 1
                last[ins["rd"]] = nxt
            window.append(nxt)
            nxt += 1
            k += 1

        cycle += 1
        if nxt >= n and not window:
            break
    return {
        "dispatch": [s["d"] for s in st],
        "issue": [s["i"] for s in st],
        "ready": [s["r"] for s in st],
        "commit": [s["c"] for s in st],
        "squashed": [s["x"] for s in st],
        "cycles": cycle,
        "trap": None if trap is None else {"index": trap[0], "cycle": trap[1]},
    }


def random_prog(rng):
    prog = []
    for _ in range(rng.randint(1, 14)):
        op = rng.choice(["ld", "add", "sub", "addi", "mul"])
        ins = {"op": op, "rd": rng.randint(0, 7), "rs1": rng.randint(0, 7)}
        if op in TWO_SRC:
            ins["rs2"] = rng.randint(0, 7)
        if op in ("ld", "addi"):
            ins["imm"] = rng.randint(-4, 16)
        if op == "ld" and rng.random() < 0.4:
            ins["miss"] = True
        if rng.random() < 0.05:
            ins["fault"] = True
        prog.append(ins)
    return prog


def main():
    rng = random.Random(20261130)
    cases = []
    for _ in range(150):
        prog = random_prog(rng)
        cfg = {
            "width": rng.randint(1, 4),
            "robSize": rng.randint(2, 12),
            "physRegs": rng.randint(9, 24),
            "inOrder": rng.random() < 0.3,
            "missLatency": rng.randint(3, 14),
        }
        cases.append({"prog": prog, "config": cfg, "expect": run(prog, cfg)})
    json.dump({"cases": cases}, open(sys.argv[1], "w"), separators=(",", ":"))
    print(f"wrote {len(cases)} cases")


if __name__ == "__main__":
    main()
