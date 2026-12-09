"""Brute-force and sliding-window solutions of three window problems.

Each function returns (answer, touches): touches counts element visits,
one per element added to or removed from a window state, so the two
strategies can be compared independently of the machine.  The timed
benchmark uses the *_fast variants, which are the same algorithms without
the counters.
"""
from collections import Counter, deque


# Fixed size: maximum of every window of k elements -------------------------

def window_max_naive(A, k):
    return [max(A[i:i + k]) for i in range(len(A) - k + 1)]


def window_max_deque(A, k):
    dq, out = deque(), []
    for i, x in enumerate(A):
        while dq and A[dq[-1]] <= x:
            dq.pop()
        dq.append(i)
        if dq[0] == i - k:
            dq.popleft()
        if i >= k - 1:
            out.append(A[dq[0]])
    return out


# Variable size, shortest: minimum window of s containing the multiset t ----

def min_cover_brute(s, t):
    """For each start, extend until the window covers t."""
    need = Counter(t)
    best, where, touches = None, None, 0
    for i in range(len(s)):
        have, missing = {}, len(t)
        for j in range(i, len(s)):
            touches += 1
            c = s[j]
            if c in need:
                have[c] = have.get(c, 0) + 1
                if have[c] <= need[c]:
                    missing -= 1
                    if missing == 0:
                        if best is None or j - i + 1 < best:
                            best, where = j - i + 1, i
                        break
        else:
            break  # no window starting at i or later covers t
    return (best, where), touches


def min_cover_sliding(s, t):
    need = Counter(t)
    missing, l, best, where, touches = len(t), 0, None, None, 0
    for r, c in enumerate(s):
        touches += 1
        need[c] -= 1
        if need[c] >= 0:
            missing -= 1
        while missing == 0:
            if best is None or r - l + 1 < best:
                best, where = r - l + 1, l
            touches += 1
            need[s[l]] += 1
            if need[s[l]] > 0:
                missing += 1
            l += 1
    return (best, where), touches


def min_cover_brute_fast(s, t):
    need = Counter(t)
    best = where = None
    n, m = len(s), len(t)
    for i in range(n):
        have, missing = {}, m
        for j in range(i, n):
            c = s[j]
            if c in need:
                h = have.get(c, 0) + 1
                have[c] = h
                if h <= need[c]:
                    missing -= 1
                    if missing == 0:
                        if best is None or j - i + 1 < best:
                            best, where = j - i + 1, i
                        break
        else:
            break
    return best, where


def min_cover_sliding_fast(s, t):
    need = Counter(t)
    missing, l, best, where = len(t), 0, None, None
    for r, c in enumerate(s):
        need[c] -= 1
        if need[c] >= 0:
            missing -= 1
        while missing == 0:
            if best is None or r - l + 1 < best:
                best, where = r - l + 1, l
            d = s[l]
            need[d] += 1
            if need[d] > 0:
                missing += 1
            l += 1
    return best, where


# Variable size, longest: longest substring without a repeated character ---

def longest_unique_brute(s):
    """For each start, scan until the first repeat."""
    best, touches = 0, 0
    for i in range(len(s)):
        seen = set()
        for j in range(i, len(s)):
            touches += 1
            if s[j] in seen:
                break
            seen.add(s[j])
        best = max(best, len(seen))
    return best, touches


def longest_unique_sliding(s):
    count, l, best, touches = {}, 0, 0, 0
    for r, c in enumerate(s):
        touches += 1
        count[c] = count.get(c, 0) + 1
        while count[c] > 1:
            touches += 1
            count[s[l]] -= 1
            l += 1
        best = max(best, r - l + 1)
    return best, touches


def longest_unique_brute_fast(s):
    best, n = 0, len(s)
    for i in range(n):
        seen = set()
        add = seen.add
        for j in range(i, n):
            c = s[j]
            if c in seen:
                break
            add(c)
        if len(seen) > best:
            best = len(seen)
    return best


def longest_unique_sliding_fast(s):
    count, l, best = {}, 0, 0
    for r, c in enumerate(s):
        count[c] = count.get(c, 0) + 1
        while count[c] > 1:
            count[s[l]] -= 1
            l += 1
        if r - l + 1 > best:
            best = r - l + 1
    return best
