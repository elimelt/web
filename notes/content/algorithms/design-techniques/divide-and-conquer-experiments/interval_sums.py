from bisect import bisect_left, bisect_right
from itertools import accumulate

def count(A, l, u):
    if len(A) < 2:
        return sum(l <= a <= u for a in A)
    m = len(A) // 2
    left = accumulate(reversed(A[:m]))
    right = sorted(accumulate(A[m:]))
    cross = sum(bisect_right(right, u - s)
                - bisect_left(right, l - s) for s in left)
    return count(A[:m], l, u) + cross + count(A[m:], l, u)
