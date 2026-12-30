"""Runs choose_rvv.s and a five-instruction GPU kernel, and counts instructions.

    python3 lanes.py > results/lanes.json

No RISC-V vector machine and no GPU was used. The first half is an interpreter
for the dozen instructions in choose_rvv.s; the second lets every thread keep
its own program counter and issues one instruction at a time to all threads of
a warp that stand there. Both check every answer.
"""
import json, math, pathlib, random, sys

here = pathlib.Path(__file__).parent
ONES = -1  # "all 1s", what a mask-agnostic machine may write


def rvv(a, b, t, vlen, split=False, policy=None, junk=False):
    """Returns c, the list of vl, and counts of vadd and vsub."""
    n = len(a)
    mem = {("a", i): v for i, v in enumerate(a)} | {("b", i): v for i, v in enumerate(b)}
    at = {"a0": ("c", 0), "a1": ("a", 0), "a2": ("b", 0)}
    x, v, vls, ops = {"a3": t, "a4": n}, {}, [], {"+": 0, "-": 0}
    code = [l.split("#")[0].strip() for l in (here / "choose_rvv.s").read_text().splitlines()]
    code = [l for l in code if l and not l.endswith(":")]
    pc = 0
    while code[pc] != "ret":
        op, args = code[pc].split(None, 1)
        r = [s.strip(" ()") for s in args.split(",")]
        pc += 1
        if op == "vsetvli":
            assert r[2:4] == ["e32", "m1"]
            vmax, avl = vlen // 32, x[r[1]]
            if avl <= vmax: vl = avl
            elif avl < 2 * vmax and split: vl = math.ceil(avl / 2)
            else: vl = vmax
            x[r[0]], masked = vl, policy or r[5]
            vls.append(vl)
        elif op == "vle32.v":
            name, i = at[r[1]]
            v[r[0]] = [mem[name, i + k] for k in range(vl)]
        elif op == "vse32.v":
            name, i = at[r[1]]
            for k in range(vl): mem[name, i + k] = v[r[0]][k]
        elif op == "vmslt.vx":
            v[r[0]] = [e < x[r[2]] for e in v[r[1]]]
        elif op in ("vadd.vv", "vsub.vv"):
            sign = 1 if op == "vadd.vv" else -1
            ops["+" if sign > 0 else "-"] += 1
            on = v["v0"] if len(r) == 4 else [True] * vl
            old = v.get(r[0], [0] * vl)
            v[r[0]] = [p + sign * q if m else (ONES if masked == "ma" and junk else o)
                       for p, q, m, o in zip(v[r[1]], v[r[2]], on, old)]
        elif op == "sub": x[r[0]] = x[r[1]] - x[r[2]]
        elif op == "slli": x[r[0]] = x[r[1]] << int(r[2])
        elif op == "add":
            name, i = at[r[1]]
            at[r[0]] = (name, i + x[r[2]] // 4)
        elif op == "bnez": pc = 0 if x[r[0]] else pc
        else: sys.exit("unknown instruction " + op)
    return [mem["c", i] for i in range(n)], vls, ops


# if (a < t) c = a + b; else c = a - b;
KERNEL = ["branch to 3 unless a < t", "c = a + b", "jump to 4", "c = a - b", "exit"]


def gpu(a, b, t, width=32, pick=min):
    """One warp after the other; pick chooses among the counters threads stand at."""
    c, ops, lanes = [None] * len(a), {"+": 0, "-": 0}, 0
    for first in range(0, len(a), width):
        pcs = {i: 0 for i in range(first, min(first + width, len(a)))}
        while any(pc != 4 for pc in pcs.values()):
            pc = pick({p for p in pcs.values() if p != 4})
            here_now = [i for i, p in pcs.items() if p == pc]
            if pc == 1: ops["+"] += 1
            if pc == 3: ops["-"] += 1
            for i in here_now:
                if pc == 0: pcs[i] = 1 if a[i] < t else 3
                elif pc == 1: c[i] = a[i] + b[i]; pcs[i] = 2
                elif pc == 2: pcs[i] = 4
                elif pc == 3: c[i] = a[i] - b[i]; pcs[i] = 4
    return c, ops


if __name__ == "__main__":
    x86 = json.loads((here / "results/x86.json").read_text())
    cases = [(r["n"], r["minus"]) for r in x86 if r["loop"] == "avx2"]
    rows, wrong_if_ma = [], 0
    for n, minus in cases:
        a = [100 if i in minus else -1 - i for i in range(n)]
        b = [1000 + 7 * i for i in range(n)]
        want = [p + q if p < 0 else p - q for p, q in zip(a, b)]
        for vlen in (128, 512):
            for split in (False, True):
                c, vls, ops = rvv(a, b, 0, vlen, split)
                assert c == want and sum(vls) == n
                rows.append(dict(loop=f"rvv{vlen}{'_split' if split else ''}", n=n, minus=minus,
                                 plus_ops=ops["+"], minus_ops=ops["-"], vl=vls))
            wrong_if_ma += rvv(a, b, 0, vlen, policy="ma", junk=True)[0] != want
        for pick in (min, max, lambda s: random.choice(sorted(s))):
            c, ops = gpu(a, b, 0, pick=pick)
            assert c == want
            if pick is not min: assert ops == first, "order changed the count"
            first = ops
        rows.append(dict(loop="warp32", n=n, minus=minus, plus_ops=ops["+"], minus_ops=ops["-"]))
    print("[\n" + ",\n".join(json.dumps(r) for r in rows) + "\n]")
    print(f"{len(rows)} runs right; with ma on a machine that writes 1s, "
          f"{wrong_if_ma} of {2 * len(cases)} go wrong", file=sys.stderr)
