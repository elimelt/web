"""Tests of intervals.py against brute force, for half-open intervals, for
closed ones with the changes marked in the snippets, and for whole numbers
with 1 added to each end. Also writes the examples that the page draws.

    python3 test_intervals.py          # a few seconds
"""
import bisect
import json
import random
import types
from itertools import combinations
from pathlib import Path

import intervals as half

HERE = Path(__file__).parent
SOURCE = (HERE / "intervals.py").read_text()

# The marked changes, made in the printed source itself.
CHANGES = [
    ("""        # closed: s > last
        if s >= last:""",
     "        if s > last:"),
    ("""        # closed: ends[0][0] < s
        if ends and ends[0][0] <= s:""",
     "        if ends and ends[0][0] < s:"),
    ("""    # closed: add key=lambda p: (p[0], -p[1])
    for _, step in sorted(steps):""",
     "    for _, step in sorted(steps, key=lambda p: (p[0], -p[1])):"),
    ("""        # closed: bisect_left
        before = bisect.bisect_right(""",
     "        before = bisect.bisect_left("),
]


def closed_version():
    text = SOURCE
    for old, new in CHANGES:
        assert text.count(old) == 1, old
        text = text.replace(old, new)
    assert "closed:" not in text
    module = types.ModuleType("closed")
    exec(text, module.__dict__)
    return module


def subsets(xs):
    return [c for r in range(len(xs) + 1) for c in combinations(xs, r)]


def check(f, xs, holds, touching, points, lo, hi, step, values):
    """holds(x, p): is p in x?  touching(a, b): do a and b overlap?
    points: enough of them to tell any two different answers apart;
    step: the length that one point stands for, None if they only sample."""
    def apart(c):
        return not any(touching(a, b) for a, b in combinations(c, 2))
    subs = subsets(xs)

    # overlap, by the test in the text, is "share a point"
    for a, b in combinations(xs, 2):
        assert touching(a, b) == any(holds(a, p) and holds(b, p) for p in points)

    kept = f.most_disjoint(xs)
    assert apart(kept) and set(kept) <= set(xs)
    assert len(kept) == max(len(c) for c in subs if apart(c))
    # one point at (or just before) each kept end touches every interval,
    # and no smaller set of points does
    pins = [max(p for p in points if holds(x, p)) for x in kept]
    assert all(any(holds(x, p) for p in pins) for x in xs)
    if len(kept) > 1:
        sets = {frozenset(i for i, x in enumerate(xs) if holds(x, p)) for p in points}
        for few in combinations(sets, len(kept) - 1):
            assert len(frozenset().union(*few)) < len(xs)

    depth = max(sum(holds(x, p) for x in xs) for p in points)
    plan = f.rooms(xs)
    assert sorted(x for r in plan for x in r) == sorted(xs)
    assert all(apart(r) for r in plan)
    assert len(plan) == f.most_at_once(xs) == depth

    merged = f.merge(xs)
    for p in points:
        assert any(holds(x, p) for x in xs) == any(holds(m, p) for m in merged)
    assert all(a[1] < b[0] for a, b in zip(merged, merged[1:]))
    if step:
        covered = sum(any(holds(x, p) for x in xs) for p in points)
        assert sum(e - s for s, e in merged) == covered * step

    need = [p for p in points if holds((lo, hi), p)]
    good = [len(c) for c in subs if all(any(holds(x, p) for x in c) for p in need)]
    used = f.cover(xs, lo, hi)
    if used is None:
        assert not good
    else:
        assert all(any(holds(x, p) for x in used) for p in need)
        assert len(used) == min(good)

    jobs = [(s, e, v) for (s, e), v in zip(xs, values)]
    top = max(sum(j[2] for j in c) for c in subsets(jobs) if apart([j[:2] for j in c]))
    assert f.most_value(jobs) == top


def walk_back(jobs):
    """The jobs behind most_value, found as the page says."""
    jobs = sorted(jobs, key=lambda j: j[1])
    ends, best, before = [j[1] for j in jobs], [0], []
    for i, (s, e, v) in enumerate(jobs):
        before.append(bisect.bisect_right(ends, s, 0, i))
        best.append(max(best[i], best[before[i]] + v))
    i, taken = len(jobs), []
    while i:
        if best[i] == best[i - 1]:
            i -= 1
        else:
            taken.append(jobs[i - 1])
            i = before[i - 1]
    return taken[::-1]


def random_tests(rounds=3000):
    rng = random.Random(0)
    shut = closed_version()
    halves = [p / 2 for p in range(0, 40)]
    for _ in range(rounds):
        n = rng.randint(0, 6)
        xs = [(s, s + rng.randint(1, 5)) for s in (rng.randint(0, 9) for _ in range(n))]
        vs = [rng.randint(1, 9) for _ in xs]
        lo, hi = sorted(rng.sample(range(13), 2))

        def over(a, b): return a[0] < b[1] and b[0] < a[1]
        check(half, xs, lambda x, p: x[0] <= p < x[1], over, halves, lo, hi, .5, vs)
        for a, b in combinations(xs, 2):
            shared = sum(a[0] <= p < a[1] and b[0] <= p < b[1] for p in halves) / 2
            assert shared == max(0, min(a[1], b[1]) - max(a[0], b[0]))

        jobs = [(s, e, v) for (s, e), v in zip(xs, vs)]
        taken = walk_back(jobs)
        assert sum(j[2] for j in taken) == half.most_value(jobs)
        assert not any(over(a, b) for a, b in combinations(taken, 2))

        # closed, on a continuous scale; a single point is allowed
        cs = [(s, s + rng.randint(0, 4)) for s, _ in xs]
        check(shut, cs, lambda x, p: x[0] <= p <= x[1],
              lambda a, b: a[0] <= b[1] and b[0] <= a[1], halves, lo, hi, None, vs)

        # closed whole numbers, by adding 1 to each end
        up = [(s, e + 1) for s, e in cs]
        check(half, up, lambda x, p: x[0] <= p <= x[1] - 1,
              lambda a, b: a[0] <= b[1] - 1 and b[0] <= a[1] - 1,
              range(20), lo, hi + 1, 1, vs)


def examples():
    """Every example and every wrong answer that the page names."""
    five = [(1, 2), (0, 3), (2, 5), (4, 6), (5, 7)]
    kept = half.most_disjoint(five)
    assert kept == [(1, 2), (2, 5), (5, 7)]

    def scan(xs):
        out = []
        for x in xs:
            if all(x[1] <= y[0] or y[1] <= x[0] for y in out):
                out.append(x)
        return out
    assert scan(sorted(five)) == [(0, 3), (4, 6)]
    three = [(0, 3), (2, 4), (3, 6)]
    assert scan(sorted(three, key=lambda x: x[1] - x[0])) == [(2, 4)]
    assert half.most_disjoint(three) == [(0, 3), (3, 6)]

    four = [(0, 3), (1, 4), (2, 5), (3, 6)]
    plan = half.rooms(four)
    assert plan == [[(0, 3), (3, 6)], [(1, 4)], [(2, 5)]]
    assert half.most_at_once(four) == 3
    # the same scan in order of end opens a room too many
    late = [(0, 1), (0, 2), (2, 3), (1, 4)]
    text = SOURCE.replace("in sorted(xs):\n        # closed: ends", "in xs:\n        # closed: ends")
    assert text != SOURCE
    unsorted = types.ModuleType("unsorted")
    exec(text, unsorted.__dict__)
    assert late == sorted(late, key=lambda x: x[1])
    assert len(unsorted.rooms(late)) == 3 and len(half.rooms(late)) == 2

    assert half.most_at_once([(0, 1), (1, 2)]) == 1
    assert closed_version().most_at_once([(0, 1), (1, 2)]) == 2

    nested = [(0, 5), (1, 2), (4, 6), (7, 8)]
    assert half.merge(nested) == [[0, 6], [7, 8]]
    text = SOURCE.replace("max(out[-1][1], e)", "e")
    forgot = types.ModuleType("forgot")
    exec(text, forgot.__dict__)
    assert forgot.merge(nested) == [[0, 2], [4, 6], [7, 8]]

    # joins that only touch; with < they stay apart
    assert half.merge([(0, 1), (1, 2)]) == [[0, 2]]

    used = half.cover(five, 0, 7)
    assert used == [(0, 3), (2, 5), (5, 7)]
    longer, reach = [], 0
    for s, e in sorted(five):
        if s <= reach < e:
            longer.append((s, e))
            reach = e
    assert longer == [(0, 3), (2, 5), (4, 6), (5, 7)]

    jobs = [(0, 3, 4), (2, 5, 5), (5, 6, 1), (4, 7, 4)]
    taken = walk_back(jobs)
    assert half.most_value(jobs) == 8 and taken == [(0, 3, 4), (4, 7, 4)]
    worth = {j[:2]: j[2] for j in jobs}
    assert sum(worth[x] for x in half.most_disjoint(worth)) == 5
    assert sum(worth[x] for x in scan(sorted(worth, key=lambda x: -worth[x]))) == 6

    return {
        "fit": {"xs": five, "kept": kept},
        "rooms": {"xs": four, "plan": plan},
        "merge": {"xs": nested, "merged": half.merge(nested)},
        "cover": {"xs": five, "used": used},
        "value": {"xs": jobs, "taken": taken},
    }


if __name__ == "__main__":
    drawn = examples()
    random_tests()
    (HERE / "examples.json").write_text(json.dumps(drawn) + "\n")
    print("all ok")
