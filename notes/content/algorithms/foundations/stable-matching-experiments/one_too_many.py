"""Mean choice each side gets when the sides are unequal. Uniform random lists.

    python3 one_too_many.py          # 100 companies, 90 to 110 students, 400 runs each: the figure
    python3 one_too_many.py 1000     # 1,000 companies, 1,000 and 1,001 students, 40 runs each

Writes one_too_many_<companies>.json. A first choice counts 1, and the means are over
those who end up with a partner. Nothing is timed.
"""
import json
import sys

import numpy as np


def ask(lists, place):
    """Deferred acceptance: lists[i] is an asker's list, place[j][i] where j puts asker i."""
    nxt, hold, wait, asks = [0] * len(lists), [-1] * len(place), list(range(len(lists))), 0
    while wait:
        i = wait.pop()
        mine = lists[i]
        while nxt[i] < len(mine):
            j = mine[nxt[i]]
            nxt[i] += 1
            asks += 1
            h = hold[j]
            if h < 0:
                hold[j] = i
                break
            if place[j][i] < place[j][h]:
                hold[j] = i
                wait.append(h)
                break
    return hold, asks


def one(companies, students, seed):
    r = np.random.default_rng([5, companies, students, seed])
    C, S = np.argsort(r.random((companies, students)), 1), np.argsort(r.random((students, companies)), 1)
    cp, sp = np.argsort(C, 1).tolist(), np.argsort(S, 1).tolist()
    by_c, asks_c = ask(C.tolist(), sp)
    by_s, asks_s = ask(S.tolist(), cp)
    pairs_c = [(c, s) for s, c in enumerate(by_c) if c >= 0]
    pairs_s = [(c, s) for c, s in enumerate(by_s) if s >= 0]
    out = []
    for pairs in (pairs_c, pairs_s):
        out += [np.mean([cp[c][s] + 1 for c, s in pairs]), np.mean([sp[s][c] + 1 for c, s in pairs])]
    return out + [asks_c, asks_s]


def main():
    big = len(sys.argv) > 1
    n, sizes, runs = (1000, (1000, 1001), 40) if big else (100, range(90, 111), 400)
    rows = []
    for m in sizes:
        x = np.array([one(n, m, k) for k in range(runs)])
        keys = ["company_if_companies_ask", "student_if_companies_ask", "company_if_students_ask",
                "student_if_students_ask", "asks_by_companies", "asks_by_students"]
        rows.append({"students": m, **{k: round(float(v), 2) for k, v in zip(keys, x.mean(0))},
                     "sd_over_runs": [round(float(v), 2) for v in x.std(0, ddof=1)]})
        print(rows[-1], flush=True)
    with open(f"one_too_many_{n}.json", "w") as f:
        json.dump({"companies": n, "runs": runs, "rows": rows}, f, indent=1)


main()
