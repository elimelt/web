"""Independent reference for the pg-virtualizable figure.

A separate interpreter for the toy instruction set, written from the
instruction descriptions rather than from model.ts: it runs random guest
programs natively at ring 0 and deprivileged at ring 3 under a
trap-and-emulate VMM, for random choices of which instructions trap, and
records every step. It also derives which instructions are sensitive by
exhaustive search over a small state domain. Writes
pg-virtualizable.fixture.json beside this script.

    python3 pg-virtualizable.gen.py
"""
import itertools
import json
import os
import random

OPS = ["popf", "pushf", "cli", "sti", "movcr3", "smsw", "sgdt", "lgdt", "hlt", "out", "mov"]
CONFIG = ["IF", "CR3", "GDTR", "MSW", "waits", "dev"]
GUEST = dict(IF=0, CPL=0, CR3=0x1000, GDTR=0x0800, MSW=0x0011, waits=0, dev=0, eax=0, stack=())
HOST = dict(IF=1, CR3=0x9000, GDTR=0xF000, MSW=0x0031, waits=0, dev=0)


def step(s, op, arg):
    s = dict(s)
    if op == "popf":
        v = s["stack"][-1] if s["stack"] else 0
        s["stack"] = s["stack"][:-1]
        if s["CPL"] == 0:  # IOPL is 0: below ring 0 the IF bit is ignored
            s["IF"] = v & 1
    elif op == "pushf":
        s["stack"] = s["stack"] + (s["IF"],)
    elif op == "cli":
        s["IF"] = 0
    elif op == "sti":
        s["IF"] = 1
    elif op == "movcr3":
        s["CR3"] = s["eax"]
    elif op == "smsw":
        s["eax"] = s["MSW"]
    elif op == "sgdt":
        s["eax"] = s["GDTR"]
    elif op == "lgdt":
        s["GDTR"] = s["eax"]
    elif op == "hlt":
        s["waits"] += 1
    elif op == "out":
        s["dev"] = s["eax"] & 0xFF
    elif op == "mov":
        s["eax"] = arg
    return s


def sensitive(op):
    """Exhaustive over a small domain: control-sensitive if some state's config
    changes; behaviour-sensitive if two states that differ only in config or
    mode give different registers, stack, or values for other config fields."""
    dom = dict(IF=[0, 1], CPL=[0, 3], CR3=[0x1000, 0x9000], GDTR=[0x800, 0xF000], MSW=[0x11, 0x31], waits=[0, 2], dev=[0, 0x41])
    control = behavior = False
    keys = list(dom)
    for vals in itertools.product(*dom.values()):
        for eax in (0x41, 0x2000):
            for stack in ((), (0,), (1,)):
                s = dict(zip(keys, vals), eax=eax, stack=stack)
                o = step(s, op, 7)
                if any(o[f] != s[f] for f in CONFIG):
                    control = True
                for k in keys:
                    for alt in dom[k]:
                        if alt == s[k]:
                            continue
                        o2 = step(dict(s, **{k: alt}), op, 7)
                        if o2["eax"] != o["eax"] or o2["stack"] != o["stack"]:
                            behavior = True
                        if any(o2[f] != o[f] for f in CONFIG if f != k):
                            behavior = True
    return dict(control=control, behavior=behavior)


def run(program, traps):
    native = dict(GUEST)
    virt = {f: GUEST[f] for f in CONFIG}
    real = dict(HOST, CPL=3, eax=GUEST["eax"], stack=GUEST["stack"])
    out = []
    for op, arg in program:
        native = step(native, op, arg)
        if traps[op]:
            em = step(dict(virt, CPL=0, eax=real["eax"], stack=real["stack"]), op, arg)
            virt = {f: em[f] for f in CONFIG}
            real = dict(real, eax=em["eax"], stack=em["stack"])
        else:
            real = step(real, op, arg)
        guest = dict(virt, CPL=0, eax=real["eax"], stack=real["stack"])
        # One compact string per state: config fields, eax, then the stack.
        enc = lambda s: ",".join(str(s[k]) for k in CONFIG + ["eax"]) + "|" + ",".join(map(str, s["stack"]))
        out.append([enc(native), enc(guest), enc(real), int(traps[op])])
    return out


def main():
    rng = random.Random(20261222)
    cases = []
    for _ in range(100):
        n = rng.randint(3, 16)
        program = []
        for _ in range(n):
            op = rng.choice(OPS)
            program.append((op, rng.choice([0, 1, 0x41, 0x2000, 0x700]) if op == "mov" else 0))
        traps = {op: rng.random() < 0.5 for op in OPS}
        cases.append(dict(program=[dict(op=o, arg=a) for o, a in program], traps=traps, steps=run(program, traps)))
    fixture = dict(sensitivity={op: sensitive(op) for op in OPS}, cases=cases)
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "pg-virtualizable.fixture.json")
    with open(path, "w") as f:
        json.dump(fixture, f, separators=(",", ":"))
    print("wrote", path, len(cases), "cases")


if __name__ == "__main__":
    main()
