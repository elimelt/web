import random


def first_true(lo, hi, ok):
    """Smallest i in [lo, hi) with ok(i), or hi if none."""
    while lo < hi:
        mid = (lo + hi) // 2
        if ok(mid):
            hi = mid
        else:
            lo = mid + 1
    return lo


def root(f, a, b, eps):
    """f continuous, f(a) <= 0 <= f(b)."""
    while b - a >= eps:
        m = (a + b) / 2
        if m in (a, b):
            break
        if f(m) <= 0:
            a = m
        else:
            b = m
    return a


def select(S, k, pivot=random.choice):
    """kth smallest of S, with k from 1 to len(S)."""
    while True:
        w = pivot(S)
        less = [x for x in S if x < w]
        more = [x for x in S if x > w]
        if k <= len(less):
            S = less
        elif k <= len(S) - len(more):
            return w
        else:
            k -= len(S) - len(more)
            S = more


def mom(S):
    """Median of the medians of groups of 5."""
    if len(S) <= 5:
        return sorted(S)[len(S) // 2]
    G = [sorted(S[i:i + 5]) for i in range(0, len(S), 5)]
    M = [g[len(g) // 2] for g in G]
    return select(M, (len(M) + 1) // 2, mom)


def sort_count(A):
    """A sorted, and its pairs i < j with A[i] > A[j]."""
    if len(A) < 2:
        return A[:], 0
    h = len(A) // 2
    L, x = sort_count(A[:h])
    R, y = sort_count(A[h:])
    out, i, count = [], 0, x + y
    for r in R:
        while i < len(L) and L[i] <= r:
            out.append(L[i])
            i += 1
        # all of L[i:] is larger than r
        count += len(L) - i
        out.append(r)
    return out + L[i:], count


def power(x, n):
    if n == 0:
        return 1
    h = power(x, n // 2)
    return h * h * x if n % 2 else h * h
