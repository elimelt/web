"""Reference cycle-level model of one SM sub-partition (one warp scheduler).

W warps each run the same loop body (programs.json, parsed from sm_90 SASS)
forever. Every cycle the scheduler issues at most one instruction, from the
first ready warp in loose round-robin order after the warp that issued last.
An instruction is ready when every register it reads or writes has no pending
result (an in-order scoreboard). ALU results are ready ALU_LAT cycles after
issue. Loads and stores share one memory pipe that moves BETA bytes per cycle
in FIFO order; a load's result is ready at max(issue + L, end of its
transfer). This is a model, not a GPU: no caches, no dual issue, no
per-pipe throughput limits beyond the shared issue slot and the byte pipe.

Usage: python3 sim.py sweep > results/sweep.txt
       python3 sim.py fixture > fixture.json   (reference values for the JS test)
       python3 sim.py jitter > results/jitter.txt
       python3 sim.py other > results/other.txt
"""
import json
import math
import os
import random
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
PROGRAMS = json.load(open(os.path.join(HERE, "programs.json")))

ALU_LAT = 4  # dependent-issue latency of FP32/INT32 ops on GH100 (Jarmusch et al. 2025, Table III)
# H100 SXM: 3.35 TB/s over 132 SMs x 4 sub-partitions at 1.98 GHz
BETA = 3.35e12 / (132 * 4 * 1.98e9)


def simulate(prog, W, L, warm=5000, measure=10000, latency=None, policy="lrr"):
    """Returns (issued, pipe_busy, empty_mem, empty_alu) over [warm, warm+measure).

    pipe_busy is the number of cycles of the window during which the memory
    pipe was transferring bytes; empty_mem and empty_alu count cycles in which
    no warp could issue, split by whether some warp was waiting on a load."""
    n = len(prog)
    pc = [0] * W
    ready = [dict() for _ in range(W)]  # reg -> (cycle, producer class)
    pipe = 0.0
    last = W - 1
    issued = busy = empty_mem = empty_alu = 0
    end = warm + measure
    for t in range(warm + measure):
        pick = -1
        # lrr: first ready warp after the last issuer; gto: the last issuer
        # again if ready, otherwise the oldest (lowest-numbered) ready warp;
        # oldest and stay are the two halves of gto, one at a time
        turns = [(last + 1 + k) % W for k in range(W)]
        order = {"lrr": turns, "gto": [last, *range(W)], "oldest": range(W), "stay": [last, *turns]}[policy]
        for w in order:
            ins = prog[pc[w]]
            if all(ready[w].get(r, (0, ""))[0] <= t for r in ins["src"] + ins["dst"]):
                pick = w
                break
        counting = t >= warm
        if pick < 0:
            if counting:
                waits_mem = False
                for w in range(W):
                    ins = prog[pc[w]]
                    block = max((ready[w].get(r, (0, "")) for r in ins["src"] + ins["dst"]), key=lambda x: x[0])
                    if block[1] == "load":
                        waits_mem = True
                if waits_mem:
                    empty_mem += 1
                else:
                    empty_alu += 1
            continue
        ins = prog[pc[pick]]
        if ins["cls"] == "alu":
            for r in ins["dst"]:
                ready[pick][r] = (t + ALU_LAT, "alu")
        elif ins["cls"] in ("load", "store"):
            start = max(float(t), pipe)
            pipe = start + ins["bytes"] / BETA
            busy += max(0.0, min(pipe, end) - max(start, warm))
            if ins["cls"] == "load":
                lat = L if latency is None else latency()
                done = max(t + lat, math.ceil(pipe))
                for r in ins["dst"]:
                    ready[pick][r] = (done, "load")
        if counting:
            issued += 1
        pc[pick] = (pc[pick] + 1) % n
        last = pick
    return issued, busy, empty_mem, empty_alu


def bound(name, W, L):
    """Closed form: U <= min(1, W*n/T1, n*BETA/D), with T1 derived by hand."""
    prog = PROGRAMS[name]
    n = len(prog)
    D = sum(i.get("bytes", 0) for i in prog)
    T1 = {"add": L + 11, "add_v4": L + 19, "poly": L + 518}[name]
    return min(1.0, W * n / T1, n * BETA / D), T1 / n, BETA * T1 / D


def sweep():
    print(f"# BETA = {BETA:.4f} B/cycle per sub-partition, ALU latency {ALU_LAT}, window 5000+10000 cycles")
    print("# closed form: min(1, W n/T1, n BETA/D); W_issue = T1/n; W_bw = BETA T1/D")
    for name in PROGRAMS:
        prog = PROGRAMS[name]
        D = sum(i.get("bytes", 0) for i in prog)
        print(f"# {name}: n={len(prog)} instructions, D={D} bytes per warp-iteration")
    print("kernel policy L W issue_util closed_form mem_util empty_mem empty_alu")
    for name in PROGRAMS:
        for policy in ("gto", "lrr"):
            for L in (328, 656, 984):
                for W in range(1, 17):
                    iss, busy, em, ea = simulate(PROGRAMS[name], W, L, policy=policy)
                    cf = bound(name, W, L)[0]
                    print(f"{name} {policy} {L} {W} {iss/10000:.4f} {cf:.4f} {busy/10000:.4f} {em} {ea}")
    print("# warps at the knee, W* = min(W_issue, W_bw)")
    for name in PROGRAMS:
        for L in (328, 656, 984):
            _, wi, wb = bound(name, 1, L)
            print(f"{name} L={L} W_issue={wi:.2f} W_bw={wb:.2f} W*={min(wi, wb):.2f}")


def fixture():
    out = []
    for name in PROGRAMS:
        for policy in ("gto", "lrr"):
            for L, W in ((656, 1), (656, 4), (656, 9), (656, 16), (100, 3), (984, 12), (0, 2)):
                iss, busy, em, ea = simulate(PROGRAMS[name], W, L, warm=3000, measure=6000, policy=policy)
                out.append({"kernel": name, "policy": policy, "L": L, "W": W, "issued": iss,
                            "busy": round(busy, 6), "emptyMem": em, "emptyAlu": ea})
    json.dump(out, sys.stdout, indent=1)
    print()


def jitter():
    # L2-miss latency on an H800 PCIe: near partition 555.5, far 743.7 cycles
    # (Luo et al. 2025, Table 4); each load drawn from the two with equal odds.
    # Ready times round up, so the mixed draws behave like a mean of 650 cycles.
    print("kernel policy W fixed_L650 seed0 seed1 seed2 seed3 seed4 min max")
    for name in PROGRAMS:
        for policy in ("gto", "lrr"):
            for W in (2, 4, 8, 9, 10, 12, 16):
                fixed = simulate(PROGRAMS[name], W, 650, policy=policy)[0] / 10000
                vals = []
                for seed in range(5):
                    rng = random.Random(seed)
                    draw = lambda: math.ceil(rng.choice((555.5, 743.7)))
                    vals.append(simulate(PROGRAMS[name], W, 0, latency=draw, policy=policy)[0] / 10000)
                print(name, policy, W, f"{fixed:.4f}", " ".join(f"{v:.4f}" for v in vals), f"{min(vals):.4f} {max(vals):.4f}")


def other():
    # Checks on the note's text. (1) L = 699 cycles is 353 ns, the plateau that
    # Manjunath and Ramachandra (2026) measured on an H100 SXM5, at 1.98 GHz.
    # (2) The add loop with its arrays in shared memory: 29 cycles (Luo et al.
    # 2025, Table 3), 128 bytes per cycle per SM, a quarter for each scheduler.
    # (3) The same with the arrays in L2: 258 cycles, 4,472 bytes per cycle for
    # 528 schedulers. (4) Which half of gto keeps nine multiply-add warps busy.
    global BETA
    print("case kernel policy W issue_util mem_util")
    for name, warps in (("add", (1, 5, 6, 7)), ("add_v4", (1, 2, 3)), ("poly", (4, 9, 10, 14))):
        for policy in ("gto", "lrr"):
            for W in warps:
                iss, busy, _, _ = simulate(PROGRAMS[name], W, 699, policy=policy)
                print(f"L699 {name} {policy} {W} {iss/10000:.4f} {busy/10000:.4f}")
    for policy in ("gto", "oldest", "stay", "lrr"):
        iss, busy, _, _ = simulate(PROGRAMS["poly"], 9, 656, policy=policy)
        print(f"rules poly {policy} 9 {iss/10000:.4f} {busy/10000:.4f}")
    BETA = 4472 / 528
    for W in (1, 6, 7):
        iss, busy, _, _ = simulate(PROGRAMS["add"], W, 258, policy="gto")
        print(f"L2 add gto {W} {iss/10000:.4f} {busy/10000:.4f}")
    BETA = 32
    for W in range(1, 9):
        iss, busy, _, _ = simulate(PROGRAMS["add"], W, 29, policy="gto")
        print(f"shared add gto {W} {iss/10000:.4f} {busy/10000:.4f}")


if __name__ == "__main__":
    {"sweep": sweep, "fixture": fixture, "jitter": jitter, "other": other}[sys.argv[1]]()
