"""When does an adder's answer arrive? Every gate takes one unit of time and
starts out unknown; an AND knows its output as soon as one input is a known 0,
an OR as soon as one is a known 1. Simulated tick by tick, gate by gate.

Usage: python settle.py > settle-python.json   (standard library, a few minutes)

The page's figure computes the same times by a different method, in one pass
over the gates; its test compares the two on the operands recorded here.
"""
import json, random
from collections import Counter

W = 64
ONES = (1 << W) - 1

def adder(network):
    """Gates as (op, x, y), signals 0..W-1 = a, W..2W-1 = b, and the outputs."""
    gates = []
    def add(op, x, y):
        gates.append((op, x, y))
        return 2 * W + len(gates) - 1
    p = [add("^", i, W + i) for i in range(W)]
    g = [add("&", i, W + i) for i in range(W)]
    half = list(p)
    if network == "ripple":
        for i in range(1, W):
            g[i] = add("|", g[i], add("&", p[i], g[i - 1]))
    else:  # Kogge-Stone: every bit joins with the one 1, 2, 4, ... below it
        d = 1
        while d < W:
            for i in range(W - 1, d - 1, -1):
                g[i] = add("|", g[i], add("&", p[i], g[i - d]))
                p[i] = add("&", p[i], p[i - d])
            d *= 2
    outs = [half[0]] + [add("^", half[i], g[i - 1]) for i in range(1, W)] + [g[W - 1]]
    return gates, outs

def output(op, x, y):
    if op == "^":
        return None if x is None or y is None else x ^ y
    decides = 0 if op == "&" else 1
    if x == decides or y == decides:
        return decides
    return None if x is None or y is None else 1 - decides

def simulate(circuit, a, b, before=None):
    """Time at which each output takes its final value, and the final wires."""
    gates, outs = circuit
    inputs = [a >> i & 1 for i in range(W)] + [b >> i & 1 for i in range(W)]
    wires = inputs + ([None] * len(gates) if before is None else before[2 * W:])
    at, t = [0] * len(outs), 0
    while True:
        t += 1
        after = inputs + [output(op, wires[x], wires[y]) for op, x, y in gates]
        if after == wires:
            break
        for k, o in enumerate(outs):
            if after[o] != wires[o]:
                at[k] = t
        wires = after
    assert sum(wires[o] << k for k, o in enumerate(outs)) == a + b
    return at, wires

def main():
    ripple, ks = adder("ripple"), adder("kogge-stone")
    r = random.Random(369)
    pair = lambda: (r.getrandbits(W), r.getrandbits(W))
    named = [(ONES, 0), (ONES, 1), (0, 0), (ONES, ONES), (ONES ^ 1 << 32, 0), (0x5555555555555555, 0xAAAAAAAAAAAAAAAA)]
    cases = [{"a": hex(a), "b": hex(b), "ripple": simulate(ripple, a, b)[0], "kogge-stone": simulate(ks, a, b)[0]}
             for a, b in named + [pair() for _ in range(20)]]
    n = 10000
    times = Counter(max(simulate(ripple, *pair())[0]) for _ in range(n))
    # The other way to start: from the wires as the previous addition left them.
    wires, changed = simulate(ripple, 0, 0)[1], []
    for _ in range(2000):
        at, wires = simulate(ripple, *pair(), wires)
        changed.append(max(at))
    total = lambda upto: sum(c for t, c in times.items() if t <= upto) / n
    print(json.dumps({"cases": cases, "random": {
        "pairs": n, "times": sorted(times.items()), "mean": sum(t * c for t, c in times.items()) / n,
        "within 13": total(13), "max": max(times), "mean from the previous sum": sum(changed) / len(changed)}}))

main()
