"""Cycle-level reference models of the two GCD ASMD charts.

Written from the charts, independently of the SystemVerilog. Each function
returns one dict per clock cycle, starting with the cycle in which start = 1,
and ending with the first cycle back in S_idle. Register values are those held
during the cycle; the RTL operations of the asserted control signals take
effect at the edge that ends it.
"""

IDLE, CALC, SHIFT = 0, 1, 2


def subtractive(x, y, W=8, max_cycles=1 << 20):
    m = (1 << W) - 1
    st, a, b, out = IDLE, 0, 0, []
    start = 1
    for _ in range(max_cycles):
        c = dict(state=st, a=a, b=b, ready=int(st == IDLE), load=0, sub_a=0, sub_b=0)
        if st == IDLE:
            if start:
                c["load"] = 1
        else:
            if a != b:
                c["sub_a" if a > b else "sub_b"] = 1
        out.append(c)
        if st == IDLE and not start:
            return out
        # edge
        if c["load"]:
            a, b, st = x & m, y & m, CALC
        elif st == CALC:
            if a == b:
                st = IDLE
            elif c["sub_a"]:
                a = (a - b) & m
            else:
                b = (b - a) & m
        start = 0
    raise RuntimeError("no termination")


def binary(x, y, W=8, max_cycles=1 << 20):
    m = (1 << W) - 1
    K = (W - 1).bit_length() + 1
    km = (1 << K) - 1
    st, a, b, k, out = IDLE, 0, 0, 0, []
    start = 1
    names = ("load", "half_ab", "half_a", "half_b", "sub_a", "sub_b", "dbl")
    for _ in range(max_cycles):
        c = dict(state=st, a=a, b=b, k=k, ready=int(st == IDLE), **{n: 0 for n in names})
        if st == IDLE:
            if start:
                c["load"] = 1
        elif st == CALC:
            if a != b:
                ae, be = a % 2 == 0, b % 2 == 0
                if ae and be:
                    c["half_ab"] = 1
                elif ae:
                    c["half_a"] = 1
                elif be:
                    c["half_b"] = 1
                elif a > b:
                    c["sub_a"] = 1
                else:
                    c["sub_b"] = 1
        else:
            if k != 0:
                c["dbl"] = 1
        out.append(c)
        if st == IDLE and not start:
            return out
        if c["load"]:
            a, b, k, st = x & m, y & m, 0, CALC
        elif st == CALC:
            if a == b:
                st = SHIFT
            elif c["half_ab"]:
                a, b, k = a >> 1, b >> 1, (k + 1) & km
            elif c["half_a"]:
                a >>= 1
            elif c["half_b"]:
                b >>= 1
            elif c["sub_a"]:
                a = ((a - b) & m) >> 1
            else:
                b = ((b - a) & m) >> 1
        else:
            if k == 0:
                st = IDLE
            else:
                a, k = (a << 1) & m, k - 1
        start = 0
    raise RuntimeError("no termination")


def latency(trace):
    """Cycles from the start cycle to the first cycle with ready = 1."""
    return len(trace) - 1
