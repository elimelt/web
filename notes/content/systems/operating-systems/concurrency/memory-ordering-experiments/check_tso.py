"""Is "keep every pair but WR" the same as a machine with store buffers?

Compares orders.py with a model of x86-TSO (each thread's stores wait in a
first-in-first-out buffer, loads look there first) on every program of two
threads with 2+2 and 3+2 accesses, no thread touching one place twice. Then
shows the case that condition is there for.
"""
from itertools import permutations, product

from orders import X86, results


def machine(threads):
    first = (tuple(0 for _ in threads), tuple(() for _ in threads), ())
    seen, todo, ends = {first}, [first], set()
    while todo:
        at, buffers, end = todo.pop()
        steps = []
        for t, ops in enumerate(threads):
            if buffers[t]:
                (place, value), *rest = buffers[t]
                steps.append((at, swap(buffers, t, tuple(rest)), put(end, place, value)))
            if at[t] < len(ops):
                kind, place, value = ops[at[t]]
                on = swap(at, t, at[t] + 1)
                if kind == "W":
                    steps.append((on, swap(buffers, t, buffers[t] + ((place, value),)), end))
                else:
                    own = [v for p, v in buffers[t] if p == place]
                    got = own[-1] if own else dict(end).get(place, 0)
                    steps.append((on, buffers, put(end, value, got)))
        if not steps:
            ends.add(end)
        for s in steps:
            if s not in seen:
                seen.add(s)
                todo.append(s)
    return ends


def swap(row, i, new):
    return row[:i] + (new,) + row[i + 1:]


def put(end, name, value):
    return tuple(sorted((dict(end) | {name: value}).items()))


if __name__ == "__main__":
    n = 0
    for sizes in ((2, 2), (3, 2)):
        names = "xyz"[:max(sizes)]
        for places in product(*(permutations(names, k) for k in sizes)):
            for kinds in product("RW", repeat=sum(sizes)):
                k = iter(enumerate(kinds, 1))
                program = [[(kind, p, i if kind == "W" else f"r{i}") for p in ps for i, kind in [next(k)]] for ps in places]
                assert results(program, X86) == machine(program), program
                n += 1
    print(n, "programs, same results")

    own = [[("W", "x", 1), ("R", "x", "a"), ("R", "y", "b")], [("W", "y", 1), ("R", "y", "c"), ("R", "x", "d")]]
    odd = dict(a=1, b=0, c=1, d=0)
    has = lambda ends: any(odd.items() <= dict(e).items() for e in ends)
    print("each thread reads its own store first, a=1 b=0 c=1 d=0:")
    print("  store-buffer machine:", has(machine(own)))
    print("  orders that keep every pair but WR:", has(results(own, X86)))
