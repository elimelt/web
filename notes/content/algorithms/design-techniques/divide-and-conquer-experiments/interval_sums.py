from heapq import merge
from itertools import accumulate

def count(A, low, high):
    """Runs of A whose sum is between low and high."""
    found = 0

    def solve(p):  # returns p sorted
        nonlocal found
        if len(p) < 2:
            return p
        mid = len(p) // 2
        left, right = solve(p[:mid]), solve(p[mid:])
        i = j = 0
        for s in left:
            while i < len(right) and right[i] < s + low:
                i += 1
            while j < len(right) and right[j] <= s + high:
                j += 1
            found += j - i
        return list(merge(left, right))

    solve(list(accumulate(A, initial=0)))
    return found
