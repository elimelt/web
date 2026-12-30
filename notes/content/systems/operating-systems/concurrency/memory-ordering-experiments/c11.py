"""Which strange results C's release and acquire rule out, from the standard's rules.

Each store is a release and each load an acquire. An execution is a choice of
the store each load reads and of a modification order for each place. It is
allowed if happens-before (program order plus "acquire reads release") has no
cycle and never contradicts what is read or overwritten: the coherence rules
of [intro.races]. No single order of memory is assumed.
"""
from itertools import permutations, product

from orders import EVERY, TESTS, X86, possible


def allowed(threads, strange):
    ops = [(t, i, *op) for t, th in enumerate(threads) for i, op in enumerate(th)]
    init = [("init", 0, "W", place, 0) for place in "xy"]
    po = {(p, q) for p in ops for q in ops if p[0] == q[0] and p[1] < q[1]}
    po |= {(p, q) for p in init for q in ops}
    loads = [p for p in ops if p[2] == "R"]
    stores = {s: [p for p in ops if p[2] == "W" and p[3] == s] for s in "xy"}
    orders = [[[i, *o] for o in permutations(stores[i[3]])] for i in init]
    for mos in product(*orders):
        place = {w: n for mo in mos for n, w in enumerate(mo)}
        last = {mo[0][3]: mo[-1][4] for mo in mos}
        for froms in product(*[[w for w in place if w[3] == r[3]] for r in loads]):
            end = last | {r[4]: w[4] for r, w in zip(loads, froms)}
            if not strange.items() <= end.items():
                continue
            rf = set(zip(froms, loads))
            mo = {(p, q) for p in place for q in place if p[3] == q[3] and place[p] < place[q]}
            fr = {(r, q) for w, r in rf for p, q in mo if p == w}
            before, seen = closure(po | rf), closure(rf | mo | fr)
            if not any((p, p) in before or (q, p) in seen for p, q in before):
                return True
    return False


def closure(pairs):
    pairs = set(pairs)
    while more := {(p, s) for p, q in pairs for r, s in pairs if q == r} - pairs:
        pairs |= more
    return pairs


if __name__ == "__main__":
    print("test   x86 order   C release/acquire")
    for name, (threads, strange) in TESTS.items():
        say = lambda yes: "possible" if yes else "ruled out"
        print(f"{name:6} {say(possible(name, X86)):11} {say(allowed(threads, strange))}")
