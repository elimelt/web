"""Tests windows.py, and every repair the note names, against trying all windows.

  python3 check_windows.py        # about 5 s
"""
import random
from collections import Counter, deque
from functools import reduce
from math import inf
from operator import or_

from windows import longest_without_repeat, shortest_at_least, window_max

rng = random.Random(5)


def windows(A):
    return [A[i:j] for i in range(len(A)) for j in range(i + 1, len(A) + 1)]


def longest(A, ok):
    return max((len(w) for w in windows(A) if ok(w)), default=0)


def shortest(A, ok):
    return min((len(w) for w in windows(A) if ok(w)), default=None)


def plain_loop_at_least(A, K):
    """The two-pointer loop for the shortest window with sum >= K: right only without negatives."""
    l = s = 0
    best = None
    for r, x in enumerate(A):
        s += x
        while l <= r and s >= K:
            best = r - l + 1 if best is None else min(best, r - l + 1)
            s -= A[l]
            l += 1
    return best


def without_beaten(A, K):
    """shortest_at_least without its second inner loop."""
    P = [0]
    for x in A:
        P.append(P[-1] + x)
    starts, best = deque(), None
    for r, p in enumerate(P):
        while starts and p - P[starts[0]] >= K:
            n = r - starts.popleft()
            best = n if best is None else min(best, n)
        starts.append(r)
    return best


def longest_sum_exactly(A, S):
    """First position of every prefix sum, in a hash table."""
    first, p, best = {0: 0}, 0, 0
    for r, x in enumerate(A, 1):
        p += x
        if p - S in first:
            best = max(best, r - first[p - S])
        first.setdefault(p, r)
    return best


def shortest_sum_exactly(A, S):
    """The same table with the latest position of every prefix sum."""
    last, p, best = {0: 0}, 0, None
    for r, x in enumerate(A, 1):
        p += x
        if p - S in last:
            n = r - last[p - S]
            best = n if best is None else min(best, n)
        last[p] = r
    return best


def longest_at_least(A, S):
    """Longest window with sum >= S, in O(n), negative numbers allowed.

    A start is beaten by an earlier one whose prefix sum is no higher, so the
    candidates are the strict new minima. Starts and ends are matched from the
    right: a start that fits the current end can only do worse with an earlier one."""
    P = [0]
    for x in A:
        P.append(P[-1] + x)
    starts = []
    for i, p in enumerate(P):
        if not starts or p < P[starts[-1]]:
            starts.append(i)
    best = 0
    for r in range(len(P) - 1, -1, -1):
        while starts and P[r] - P[starts[-1]] >= S:
            best = max(best, r - starts.pop())
    return best


def at_most(A, m):
    """(windows with at most m distinct values, length of the longest one)"""
    c, l, n, best = Counter(), 0, 0, 0
    for r, x in enumerate(A):
        c[x] += 1
        while len(c) > m:
            c[A[l]] -= 1
            if not c[A[l]]:
                del c[A[l]]
            l += 1
        n += r - l + 1
        best = max(best, r - l + 1)
    return n, best


def longest_within(A, d):
    """max - min <= d with two deques, one for the largest and one for the smallest."""
    hi, lo, l, best = deque(), deque(), 0, 0
    for r, x in enumerate(A):
        while hi and A[hi[-1]] <= x:
            hi.pop()
        while lo and A[lo[-1]] >= x:
            lo.pop()
        hi.append(r)
        lo.append(r)
        while A[hi[0]] - A[lo[0]] > d:
            l += 1
            if hi[0] < l:
                hi.popleft()
            if lo[0] < l:
                lo.popleft()
        best = max(best, r - l + 1)
    return best


def longest_with_changes(s, k):
    """Longest window that is all one letter once k are changed. `most` is the highest
    count seen so far in any window, and is never lowered when a letter leaves."""
    c, most, l, best = Counter(), 0, 0, 0
    for r, x in enumerate(s):
        c[x] += 1
        most = max(most, c[x])
        while r - l + 1 - most > k:
            c[s[l]] -= 1
            l += 1
        best = max(best, r - l + 1)
    return best


def min_cover(s, t):
    """Shortest window that contains t with its repeats; `missing` makes the test O(1)."""
    need, missing, l, best = Counter(t), len(t), 0, None
    for r, c in enumerate(s):
        need[c] -= 1
        missing -= need[c] >= 0
        while missing == 0:
            best = r - l + 1 if best is None else min(best, r - l + 1)
            need[s[l]] += 1
            missing += need[s[l]] > 0
            l += 1
    return best


def window_or(A, k):
    """OR of every window of k: a queue made of two stacks of (value, OR of it and all below)."""
    front, back, out = [], [], []
    for r, x in enumerate(A):
        back.append((x, x | (back[-1][1] if back else 0)))
        if r >= k:
            if not front:
                while back:
                    y = back.pop()[0]
                    front.append((y, y | (front[-1][1] if front else 0)))
            front.pop()
        if r >= k - 1:
            out.append((front[-1][1] if front else 0) | (back[-1][1] if back else 0))
    return out


def random_condition(n, grows_left):
    """Random good windows of n positions, where bad stays bad as the window grows on the
    right (or, for grows_left, good stays good as it grows on the left) and nothing else holds."""
    good = {}
    if grows_left:
        for r in range(n):
            for l in range(r, -1, -1):
                good[l, r] = (l < r and good[l + 1, r]) or rng.random() < 0.3
    else:
        for l in range(n):
            for r in range(l, n):
                good[l, r] = (l == r or good[l, r - 1]) and rng.random() < 0.8
    return good


def loop(n, good, want_longest):
    l, best = 0, None
    for r in range(n):
        while l <= r and good[l, r] != want_longest:
            if not want_longest:
                best = r - l + 1 if best is None else min(best, r - l + 1)
            l += 1
        if want_longest and l <= r:
            best = r - l + 1 if best is None else max(best, r - l + 1)
    return best


wrong = 0
for _ in range(20000):
    n = rng.randint(1, 9)
    A = [rng.randint(-6, 6) for _ in range(n)]
    K = rng.randint(1, 12)
    want = shortest(A, lambda w: sum(w) >= K)
    assert shortest_at_least(A, K) == (inf if want is None else want)
    wrong += without_beaten(A, K) != want
    S, t, d = rng.randint(-3, 4), rng.randint(-2, 3), rng.randint(0, 5)
    assert longest_sum_exactly(A, S) == longest(A, lambda w: sum(w) == S)
    assert shortest_sum_exactly(A, S) == shortest(A, lambda w: sum(w) == S)
    assert longest_at_least(A, S) == longest(A, lambda w: sum(w) >= S)
    assert longest_at_least([x - t for x in A], 0) == longest(A, lambda w: sum(w) >= t * len(w))
    assert longest_at_least([-x for x in A], -S) == longest(A, lambda w: sum(w) <= S)
    assert longest_within(A, d) == longest(A, lambda w: max(w) - min(w) <= d)
    k = rng.randint(1, n)
    assert window_max(A, k) == [max(A[i:i + k]) for i in range(n - k + 1)]
    bits = [x + 6 for x in A]
    assert window_or(bits, k) == [reduce(or_, bits[i:i + k]) for i in range(n - k + 1)]
    s = "".join(rng.choice("abcd") for _ in range(n))
    assert longest_without_repeat(s) == longest(s, lambda w: len(set(w)) == len(w))
    ab = [1 if c in "ab" else -1 for c in s]
    assert longest_sum_exactly(ab, 0) == longest(ab, lambda w: w.count(1) * 2 == len(w))
    m = rng.randint(1, 3)
    changes = lambda w: len(w) - max(Counter(w).values())
    assert longest_with_changes(s, m - 1) == longest(s, lambda w: changes(w) < m)
    exactly = [len(w) for w in windows(s) if len(set(w)) == m]
    assert at_most(s, m)[0] - at_most(s, m - 1)[0] == len(exactly)
    if exactly:
        assert at_most(s, m)[1] == max(exactly)
    need = Counter("".join(rng.choice("abc") for _ in range(rng.randint(1, 3))))
    assert min_cover(s, "".join(need.elements())) == shortest(s, lambda w: not need - Counter(w))
    # The rule in the note, on conditions that have nothing else going for them.
    for want_longest in (True, False):
        good = random_condition(n, not want_longest)
        lengths = [r - l + 1 for (l, r), g in good.items() if g]
        best = (max if want_longest else min)(lengths) if lengths else None
        assert loop(n, good, want_longest) == best
    # And its converse: if the whole input passes after a shorter window from the
    # same start failed, the loop misses the whole input.
    good = {(l, r): rng.random() < 0.7 for l in range(n) for r in range(l, n)}
    good[0, n - 1] = True
    if not all(good[0, r] for r in range(n)):
        assert (loop(n, good, True) or 0) < n

A = [5, -4, 3, 4]
print("all agree on 20,000 random inputs; without the second rule, wrong on", wrong)
print(A, "K = 7: plain loop", plain_loop_at_least(A, 7), "| without the second rule",
      without_beaten(A, 7), "| both rules", shortest_at_least(A, 7))
print("maxima of 3:", window_max([4, 2, 12, 3, 8, 5, 1, 9, 7, 6], 3))
