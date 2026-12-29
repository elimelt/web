"""The code of the note: four listings, then the repairs. check_windows.py tests it."""
from collections import Counter, deque
from math import inf


def longest_without_repeat(s):
    inside = Counter()
    l = best = 0
    for r, c in enumerate(s):
        inside[c] += 1
        while inside[c] > 1:
            inside[s[l]] -= 1
            l += 1
        best = max(best, r - l + 1)
    return best


def window_max(A, k):
    keep, out = deque(), []
    for r, x in enumerate(A):
        while keep and A[keep[-1]] <= x:
            keep.pop()
        keep.append(r)
        if keep[0] == r - k:
            keep.popleft()
        if r >= k - 1:
            out.append(A[keep[0]])
    return out


def shortest_at_least(A, K):
    P = [0]
    for x in A:
        P.append(P[-1] + x)
    low, best = deque(), inf
    for r, p in enumerate(P):
        # used: later ends are longer
        while low and p - P[low[0]] >= K:
            l = low.popleft()
            best = min(best, r - l)
        # beaten: r is later, P no higher
        while low and P[low[-1]] >= p:
            low.pop()
        low.append(r)
    return best


def shortest_sum(A, K):
    l = total = 0
    best = inf
    for r, x in enumerate(A):
        total += x
        while total >= K:
            best = min(best, r - l + 1)
            total -= A[l]
            l += 1
    return best


def longest_sum_at_least(A, S):
    P = [0]
    for x in A:
        P.append(P[-1] + x)
    low, best = [], 0
    for i, p in enumerate(P):
        if not low or p < P[low[-1]]:
            low.append(i)
    for r in reversed(range(len(P))):
        p = P[r]
        while low and p - P[low[-1]] >= S:
            l = low.pop()
            best = max(best, r - l)
    return best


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


def count_sum_exactly(A, S):
    """Number of windows with sum S: the same table with a count for every prefix sum."""
    seen, p, n = Counter({0: 1}), 0, 0
    for x in A:
        p += x
        n += seen[p - S]
        seen[p] += 1
    return n
