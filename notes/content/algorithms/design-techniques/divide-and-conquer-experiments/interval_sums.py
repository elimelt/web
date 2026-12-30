from heapq import merge
from itertools import accumulate

def count(A, low, high):
    """Runs with low <= sum <= high."""
    found = 0

    def solve(p):  # returns p sorted
        nonlocal found
        if len(p) < 2:
            return p
        mid = len(p) // 2
        left = solve(p[:mid])
        right = solve(p[mid:])
        n = len(right)
        i = j = 0
        for s in left:
            a, b = s + low, s + high
            while i < n and right[i] < a:
                i += 1
            while j < n and right[j] <= b:
                j += 1
            found += j - i
        return list(merge(left, right))

    solve(list(accumulate(A, initial=0)))
    return found
