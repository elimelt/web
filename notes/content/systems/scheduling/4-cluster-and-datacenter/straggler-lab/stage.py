"""The sixty made-up tasks of the note's stage, and what copying does to them.

    python3 stage.py          prints the tasks and reference results as JSON

A normal machine reads 1 GB a minute. Four tasks have about three times the
usual 10 GB, and six land on slow machines (1.6 to 8 times slower). A copy gets
a machine that is slow with probability 5%. `reference` steps through time a
hundredth of a minute at a time, so it shares no formula with the page's model.
"""

import json
import random


def tasks(seed=33, n=60, big=4, slow=6):
    r = random.Random(seed)
    ids = list(range(n))
    r.shuffle(ids)
    out = []
    for i in range(n):
        gb = r.uniform(0.85, 1.15) * (30 if i in ids[:big] else 10)
        factor = r.uniform(1.6, 8) if i in ids[big:big + slow] else 1
        copy = r.uniform(0.95, 1.05) * (r.uniform(2, 8) if r.random() < 0.05 else 1)
        out.append([round(gb, 1), round(gb * factor, 1), round(gb * copy, 1)])
    return sorted(out, key=lambda t: t[1])


def reference(ts, line, slowdown=1.0, rule=0):
    """rule 0: copy whatever still runs at `line`. Otherwise only if rule * fresh < left."""
    end = used = 0
    copies = won = 0
    for gb, first, second in ts:
        a, b = round(first * slowdown * 100), round(second * slowdown * 100)
        at = round(line * 100)
        t, copied = 0, False
        while t < a and not (copied and t - at >= b):
            if t == at and (rule == 0 or rule * round(gb * slowdown * 100) < a - t):
                copied = True
            used += 2 if copied else 1
            t += 1
        copies += copied
        won += copied and t < a
        end = max(end, t)
    return {"line": line, "slowdown": slowdown, "rule": rule, "end": end / 100, "used": used / 100,
            "copies": copies, "won": won}


if __name__ == "__main__":
    ts = tasks()
    cases = [reference(ts, d, s, r) for d in (0, 2, 5, 9, 10.5, 12, 15, 20, 30, 40, 60, 80)
             for s in (1, 1.5, 2) for r in (0, 1, 2)]
    print(json.dumps({"tasks": ts, "cases": cases}))
