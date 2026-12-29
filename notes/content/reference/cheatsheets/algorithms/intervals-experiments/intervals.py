"""The snippets of the intervals cheatsheet. Tests: test_intervals.py.
Intervals are pairs (start, end), half-open, with start < end."""

def most_disjoint(xs):
    kept = []
    for s, e in sorted(xs, key=lambda x: x[1]):
        # closed: s > kept[-1][1]
        if not kept or s >= kept[-1][1]:
            kept.append((s, e))
    return kept

import heapq

def rooms(xs):
    plan, ends = [], []
    for s, e in sorted(xs):
        # closed: ends[0][0] < s
        if ends and ends[0][0] <= s:
            r = heapq.heappop(ends)[1]
        else:
            r = len(plan)
            plan.append([])
        plan[r].append((s, e))
        heapq.heappush(ends, (e, r))
    return plan

def most_at_once(xs):
    steps = [(s, 1) for s, e in xs]
    steps += [(e, -1) for s, e in xs]
    now = most = 0
    # closed: add key=lambda p: (p[0], -p[1])
    for _, step in sorted(steps):
        now += step
        most = max(most, now)
    return most

def merge(xs):
    out = []
    for s, e in sorted(xs):
        if out and s <= out[-1][1]:
            out[-1][1] = max(out[-1][1], e)
        else:
            out.append([s, e])
    return out

def cover(xs, lo, hi):
    xs, i, used = sorted(xs), 0, []
    far = (lo, lo)
    while lo < hi:
        while i < len(xs) and xs[i][0] <= lo:
            far = max(far, xs[i], key=lambda x: x[1])
            i += 1
        if far[1] <= lo:
            return None
        used.append(far)
        lo = far[1]
    return used

import bisect

def most_value(jobs):
    jobs = sorted(jobs, key=lambda j: j[1])
    ends = [e for _, e, _ in jobs]
    # best[i]: the most from the first i jobs
    best, before = [0], []
    for i, (s, e, v) in enumerate(jobs):
        # closed: bisect_left
        b = bisect.bisect_right(ends, s, 0, i)
        before.append(b)
        best.append(max(best[i], best[b] + v))
    # go back: jobs were taken where best grew
    taken, i = [], len(jobs)
    while i:
        i -= 1
        if best[i + 1] > best[i]:
            taken.append(jobs[i])
            i = before[i]
    return best[-1], taken[::-1]
