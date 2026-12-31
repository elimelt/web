"""Make the numbers of the note: python3 measure.py. Writes measure.txt and
random.json. Everything is seeded; only the seconds differ between runs."""

import json
import random
import statistics
import time
from multiprocessing import Pool
from pathlib import Path

from cdcl import Solver
from circuits import Circuit, value

HERE = Path(__file__).parent
lines = []


def say(text=""):
    print(text, flush=True)
    lines.append(text)


# Two circuits for the carry out of an adder column, and the claim that they differ.
NAMES = "a b c g p t u x y v".split()
CARRY = """~g a, ~g b, g ~a ~b, ~p a b, ~p ~a ~b, p ~a b, p a ~b, ~t p, ~t c, t ~p ~c,
u ~g, u ~t, ~u g t, ~x b, ~x c, x ~b ~c, ~y a, ~y c, y ~a ~c, v ~g, v ~x, v ~y, ~v g x y,
u v, ~u ~v"""


def carry():
    index = {name: i + 1 for i, name in enumerate(NAMES)}
    return [[-index[w[1:]] if w[0] == "~" else index[w] for w in c.split()] for c in CARRY.split(",")]


def trace():
    name = lambda l: f"{NAMES[abs(l) - 1]}={int(l > 0)}"
    words = lambda c: " or ".join(("not " if l < 0 else "") + NAMES[abs(l) - 1] for l in sorted(c, key=abs))
    row = []

    def on_event(kind, x, why, level):
        nonlocal row
        if kind == "decide":
            row.append(f"| {level}: decide {name(x)}")
        elif kind == "force":
            row.append(name(x))
        else:
            if kind == "conflict":
                say("  " + " ".join(row) + f" | violated: {words(x)}")
            else:
                say(f"    learned: {words(x)}. Back to level {level}")
            row = []

    order = [-3, 1, 2]  # c = 0, then a = 1, then b = 1
    s = Solver(len(NAMES), carry(), order=order, restarts=False, on_event=on_event)
    assert s.solve() is False


def midpoint(kind, bits=32):
    """low and high are ints with 0 <= low <= high. Can mid leave [low, high]?"""
    c = Circuit()
    low, high = c.number(bits), c.number(bits)
    c.require(-low[-1])
    c.require(-high[-1])
    c.require(-c.below_signed(high, low))
    total = c.add(low, high)[0]
    if kind == "(low + high) / 2":  # Java rounds towards zero: add 1 to a negative sum, then shift
        total = c.add(total, c.constant(0, bits), total[-1])[0]
        mid = total[1:] + [total[-1]]
    elif kind == "(low + high) >>> 1":
        mid = total[1:] + [-c.one]
    else:
        half = c.sub(high, low)
        half = c.add(half, c.constant(0, bits), half[-1])[0]
        mid = c.add(low, half[1:] + [half[-1]])[0]
    c.require(c.either(c.below_signed(mid, low), c.below_signed(high, mid)))
    return c, (low, high, mid)


def commutes(op, bits):
    c = Circuit()
    x, y = c.number(bits), c.number(bits)
    f = c.times if op == "*" else lambda a, b: c.add(a, b)[0]
    c.require(c.unequal(f(x, y), f(y, x)))
    return c


def pigeons(k):
    at = lambda p, h: p * k + h + 1
    each = [[at(p, h) for h in range(k)] for p in range(k + 1)]
    apart = [[-at(p, h), -at(q, h)] for h in range(k) for p in range(k + 1) for q in range(p)]
    return (k + 1) * k, each + apart


def run(name, n, clauses):
    begin = time.time()
    s = Solver(n, clauses)
    found = s.solve()
    answer = "satisfiable" if found else "unsatisfiable"
    say(f"{name:28} {n:5} {len(clauses):6} {answer:13} {s.decisions:7} {s.conflicts:7} {s.propagations:9} {time.time() - begin:7.2f}")
    return s if found else None


def random_3sat(n, ratio, r):
    return [[v * r.choice((1, -1)) for v in r.sample(range(1, n + 1), 3)] for _ in range(round(ratio * n))]


def one(job):
    n, ratio, seed = job
    s = Solver(n, random_3sat(n, ratio, random.Random(seed)))
    return s.solve(), s.conflicts


def main():
    say("The two carry circuits, deciding c = 0, a = 1, b = 1")
    trace()
    say()
    say(f"{'':28} {'vars':>5} {'clauses':>6} {'answer':13} {'decis.':>7} {'confl.':>7} {'propag.':>9} {'seconds':>7}")
    for kind in ("(low + high) / 2", "(low + high) >>> 1", "low + (high - low) / 2"):
        c, (low, high, mid) = midpoint(kind)
        s = run(kind, c.n, c.clauses)
        if s:
            say(f"    low = {value(s, low)}, high = {value(s, high)}, mid = {value(s, mid, signed=True)}")
    for op, sizes in (("+", (4, 8, 16, 32)), ("*", (3, 4, 5, 6, 7, 8))):
        for bits in sizes:
            c = commutes(op, bits)
            run(f"x {op} y = y {op} x, {bits} bits", c.n, c.clauses)
    for k in (4, 5, 6, 7):
        run(f"{k + 1} pigeons, {k} holes", *pigeons(k))

    say()
    say("Random 3-SAT, 100 formulas for each size and ratio: satisfiable, median conflicts")
    ratios = [2, 2.5, 3, 3.5, 3.75, 4, 4.25, 4.5, 4.75, 5, 5.5, 6, 7, 8]
    out = {"ratios": ratios, "sizes": {}}
    with Pool() as pool:
        for n in (50, 100, 150):
            shares, medians = [], []
            for ratio in ratios:
                got = pool.map(one, [(n, ratio, f"{n} {ratio} {i}") for i in range(100)], chunksize=1)
                shares.append(sum(a for a, _ in got))
                medians.append(statistics.median(k for _, k in got))
                say(f"n = {n:3}  ratio {ratio:4}  {shares[-1]:3}%  {medians[-1]:7}")
            out["sizes"][n] = {"satisfiable": shares, "conflicts": medians}
    (HERE / "random.json").write_text(json.dumps(out, indent=1) + "\n")
    (HERE / "measure.txt").write_text("\n".join(lines) + "\n")


if __name__ == "__main__":
    main()
