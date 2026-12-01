"""Independent reference for the DrfFilling figure: progressive filling in exact
rational arithmetic (fractions.Fraction), written separately from the figure's
TypeScript model. Writes random instances with the grant order each policy
produces, which the figure's test compares against.

    python3 -I fill_ref.py ../../../../../quartz-site/plugins/mdx/test/drf-filling.fixture.json
"""
import json, random, sys
from fractions import Fraction as F


def key(policy, cap, d, t):
    s = [F(t * d[r], cap[r]) for r in range(2)]
    return {'drf': max(s), 'asset': s[0] + s[1], 'cpu': s[0]}[policy]


def fill(policy, cap, demands, limit=300):
    n = len(demands)
    t = [0] * n
    use = [0, 0]
    order = []
    while len(order) < limit:
        cand = [i for i in range(n)
                if any(demands[i]) and all(use[r] + demands[i][r] <= cap[r] for r in range(2))]
        if not cand:
            break
        i = min(cand, key=lambda i: (key(policy, cap, demands[i], t[i]), i))
        order.append(i)
        t[i] += 1
        use = [use[r] + demands[i][r] for r in range(2)]
    return order, t


if __name__ == '__main__':
    rng = random.Random(2011)
    cases = []
    for _ in range(300):
        cap = [rng.randint(4, 40), rng.randint(4, 80)]
        n = rng.randint(2, 4)
        demands = []
        for _ in range(n):
            d = [rng.randint(0, cap[0] // 2), rng.randint(0, cap[1] // 2)]
            if not any(d):
                d[rng.randint(0, 1)] = 1
            demands.append(d)
        row = {'cap': cap, 'demands': demands}
        for p in ('drf', 'asset', 'cpu'):
            order, t = fill(p, cap, demands)
            row[p] = {'order': order, 'tasks': t}
        cases.append(row)
    paper = fill('drf', [9, 18], [[1, 4], [3, 1]])
    json.dump({'paper_drf': {'order': paper[0], 'tasks': paper[1]}, 'cases': cases},
              open(sys.argv[1], 'w'), separators=(',', ':'))
    print('paper', paper)
