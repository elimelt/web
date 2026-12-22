"""Independent reference for the stride-join figure: dynamic stride scheduling
written from Waldspurger (1995), section 3.2, with exact fractions, plus the
naive join rule and seeded lottery. Writes stride-join.fixture.json, which
test/stride-join.test.mjs compares with model.ts quantum by quantum.

    python3 stride-join.gen.py
"""

import json
from fractions import Fraction
from pathlib import Path

TICKETS = [3, 2, 1, 4]
L = 27720


def mulberry32(seed):
    a = seed & 0xFFFFFFFF

    def imul(x, y):
        return (x * y) & 0xFFFFFFFF

    def nxt():
        nonlocal a
        a = (a + 0x6D2B79F5) & 0xFFFFFFFF
        t = imul(a ^ (a >> 15), 1 | a)
        t = ((t + imul(t ^ (t >> 7), 61 | t)) & 0xFFFFFFFF) ^ t
        return ((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296

    return nxt


def state_at(toggles, q):
    return [sum(1 for t in ts if t <= q) % 2 == 1 for ts in toggles]


def run(toggles, rule, k, seed=1):
    n = len(TICKETS)
    stride = [Fraction(L, t) for t in TICKETS]
    clients = [dict(pass_=Fraction(0), remain=stride[i], seen=False, on=False) for i in range(n)]
    gpass = Fraction(0)
    rand = mulberry32(seed)
    got = [0] * n
    ideal = [Fraction(0)] * n
    ran, err = [], [[0.0] for _ in range(n)]
    for q in range(k):
        now = state_at(toggles, q)
        for i, c in enumerate(clients):  # sleeps and leaves
            if c["on"] and not now[i]:
                c["on"] = False
                c["remain"] = c["pass_"] - gpass
        for i, c in enumerate(clients):  # joins and wakes
            if not c["on"] and now[i]:
                c["on"] = True
                if rule == "naive":
                    if not c["seen"]:
                        c["pass_"] = Fraction(0)
                else:
                    c["pass_"] = gpass + c["remain"]
                c["seen"] = True
        active = [i for i in range(n) if clients[i]["on"]]
        total = sum(TICKETS[i] for i in active)
        pick = -1
        if total:
            if rule == "lottery":
                draw = int(rand() * total)
                for i in active:
                    if draw < TICKETS[i]:
                        pick = i
                        break
                    draw -= TICKETS[i]
            else:
                pick = min(active, key=lambda i: (clients[i]["pass_"], i))
                clients[pick]["pass_"] += stride[pick]
                gpass += Fraction(L, total)
            got[pick] += 1
            for i in active:
                ideal[i] += Fraction(TICKETS[i], total)
        ran.append(pick)
        for i in range(n):
            err[i].append(float(got[i] - ideal[i]))
    return dict(ran="".join("." if x < 0 else str(x) for x in ran), worst=[round(max(abs(x) for x in e), 9) for e in err], final=[round(e[-1], 9) for e in err])


def cases():
    r = mulberry32(20261222)
    out = []
    for c in range(60):
        k = 100 if c % 3 else 300
        toggles = []
        for _ in TICKETS:
            ts = sorted({int(r() * k) for _ in range(int(r() * 6))})
            toggles.append(ts)
        out.append(dict(k=k, toggles=toggles, seed=c + 1, **{rule: run(toggles, rule, k, c + 1) for rule in ("global", "naive", "lottery")}))
    start = [[0], [0], [0, 20, 55], [40]]
    out.append(dict(k=100, toggles=start, seed=1, **{rule: run(start, rule, 100, 1) for rule in ("global", "naive", "lottery")}))
    return out


Path(__file__).with_name("stride-join.fixture.json").write_text(json.dumps(dict(tickets=TICKETS, L=L, cases=cases())) + "\n")
