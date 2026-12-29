"""The three listings of the note. check_windows.py tests them."""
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
    starts, best = deque(), inf
    for r, p in enumerate(P):
        # used: a later end only makes it longer
        while starts and p - P[starts[0]] >= K:
            best = min(best, r - starts.popleft())
        # beaten: r is later, and its P is no higher
        while starts and P[starts[-1]] >= p:
            starts.pop()
        starts.append(r)
    return best
