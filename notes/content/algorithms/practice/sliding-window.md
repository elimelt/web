---
title: Sliding Window Pattern
aliases:
  - algorithms/patterns/sliding-window
category: Algorithms
tags:
  - sliding-window
  - two-pointers
  - arrays
  - streaming-algorithms
date: 2024-03-31
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: draft
description: The recognition of sliding window problems and the design of fixed and variable size window algorithms over linear data structures.
---

A **sliding window** algorithm maintains a contiguous subarray of a linear data structure, the window, together with a summary of its contents, and advances the window's endpoints through the input.

Each step changes the window only at its ends, so the summary is updated from the elements entering and leaving the window instead of being recomputed from all of its elements.

## Core idea

Sliding window problems fall into two categories.

1. **Fixed size window**: the window size is constant throughout the iteration. These problems are simpler, since every step performs the same update.
2. **Variable size window**: the window grows and shrinks during the iteration, depending on the algorithm's state. These are harder, since each step must decide whether to expand or contract the window.

> [!tip] Recognition cues
> The input is a linear structure, the answer concerns a contiguous run of elements, and the brute force re-scans overlapping subarrays. When all three hold, a window with incremental state reduces the running time from $O(nk)$ for windows of size $k$, or $O(n^2)$ for windows of any size, to $O(n)$ state updates.

## Fixed size window

A fixed size window applies when the input is a linear data structure and the task concerns contiguous subarrays of a known size $k$, such as the one with the largest sum.

The algorithm has the following form.

- Initialize the window state with the first $k$ elements.
- Iterate through the array from index $k$ to $n - 1$.
  - At each step, update the window state by removing the element leaving the window and adding the next element.
  - Update the result based on the window state, sometimes conditionally.
- Return the result.

For the largest sum of $k = 3$ consecutive elements of $[2, 1, 5, 1, 3, 2]$, the window sums are $8, 7, 9, 6$. Each is the previous sum plus the entering element minus the leaving one: $8 + 1 - 2 = 7$, then $7 + 3 - 1 = 9$.

```python
def max_window_sum(A, k):
    s = sum(A[:k])
    best = s
    for i in range(k, len(A)):
        s += A[i] - A[i - k]  # one element enters, one leaves
        best = max(best, s)
    return best
```

The design of such an algorithm answers three questions.

- What state describes a window of elements? A sum fits in an integer, element frequencies fit in a `dict`, a running maximum needs a monotonic deque.
- How does the state change when an element enters or leaves the window? This can be as simple as adding and subtracting, or as involved as solving an entire subproblem on the window state.
- How and when does the window state update the result? For minimum and maximum problems the state is often directly comparable against the result.

A maximum cannot be updated by subtraction, since the leaving element may be the maximum. The monotonic deque holds indices of the window whose values decrease from front to back. An element followed in the window by a larger or equal one is discarded, because the later element stays in the window at least as long, so the earlier one can never again be the maximum. The front of the deque is then the window maximum, and every index is pushed and popped at most once, so the pass takes $O(n)$ time.

```python
from collections import deque

def window_max(A, k):
    dq, out = deque(), []  # indices; values decrease front to back
    for i, x in enumerate(A):
        while dq and A[dq[-1]] <= x:
            dq.pop()  # never the maximum again
        dq.append(i)
        if dq[0] == i - k:
            dq.popleft()  # front index has left the window
        if i >= k - 1:
            out.append(A[dq[0]])
    return out
```

Some problems output the result of every window, as `window_max` does, by appending to a list each iteration. When the answer is a single aggregate over windows, as in `max_window_sum`, one running result suffices.

## Variable size window

Variable size windows involve more logic per iteration, since each step decides whether to expand or contract the window, in addition to updating the window state in each case.

The algorithm has the following form.

- Start with two pointers $l = r = 0$ and an empty window state.
- Advance $r$ one element at a time, adding $A[r]$ to the window state.
- After each expansion, shrink from the left while the window violates the problem's constraint, removing $A[l]$ from the state and incrementing $l$.
- Update the result whenever the window is valid. For longest-window problems that is after the shrink loop restores validity. For shortest-window problems, shrink while the window stays valid and record the size before it breaks.

The nested loop appears quadratic, but both pointers move only forward, so each element enters and leaves the window at most once, and the whole pass performs $O(n)$ state updates.

Moving $l$ only forward is correct when validity is monotone under inclusion. In longest-window problems, every subarray of a valid window must be valid (no repeated characters, at most $m$ distinct values). Then if $[l', r+1]$ is valid so is $[l', r]$, so the smallest valid left endpoint for $r + 1$ is at least the one for $r$. In shortest-window problems, every window containing a valid window must be valid (a sum of nonnegative numbers reaching a target, a substring containing every required character), and the same argument shows that the largest valid left endpoint never decreases as $r$ grows. In both cases no left endpoint behind $l$ needs to be revisited.

> [!example] Minimum size subarray with sum at least 7
>
> ```text
> A = [2, 3, 1, 2, 4, 3]
>
> [2  3  1] 2  4  3     sum 6,  invalid -> expand
> [2  3  1  2] 4  3     sum 8,  valid   -> best = 4, shrink
>  2 [3  1  2] 4  3     sum 6,  invalid -> expand
>  2 [3  1  2  4] 3     sum 10, valid   -> best = 4, shrink
>  2  3 [1  2  4] 3     sum 7,  valid   -> best = 3, shrink
>  2  3  1 [2  4] 3     sum 6,  invalid -> expand
>  2  3  1 [2  4  3]    sum 9,  valid   -> best = 3, shrink
>  2  3  1  2 [4  3]    sum 7,  valid   -> best = 2, shrink
>  2  3  1  2  4 [3]    sum 3,  invalid, array exhausted -> answer 2
> ```

```python
def min_subarray_len(target, A):
    l, s, best = 0, 0, float("inf")
    for r, x in enumerate(A):
        s += x
        while s >= target:  # valid: record, then shrink
            best = min(best, r - l + 1)
            s -= A[l]
            l += 1
    return 0 if best == float("inf") else best
```

> [!warning] Negative numbers break the shrink step
> With negative elements, a window containing a valid window can be invalid, so the monotonicity argument fails. On $A = [-4, 1]$ with target $1$, the window $[-4, 1]$ has sum $-3$, the shrink loop never runs, and `min_subarray_len` returns $0$, although $[1]$ alone qualifies. Shortest subarray with sum at least $k$ on signed input needs prefix sums with a monotonic deque instead ([shortest-subarray-with-sum-at-least-k](https://leetcode.com/problems/shortest-subarray-with-sum-at-least-k/)).

## Practice problems

- [sliding-window-maximum](https://leetcode.com/problems/sliding-window-maximum/) (fixed size, monotonic deque)
- [minimum-size-subarray-sum](https://leetcode.com/problems/minimum-size-subarray-sum/) (variable size, shortest)
- [longest-substring-without-repeating-characters](https://leetcode.com/problems/longest-substring-without-repeating-characters/) (variable size, longest)
- [substring-with-concatenation-of-all-words](https://leetcode.com/problems/substring-with-concatenation-of-all-words/) (fixed size, advancing one word at a time)
- [minimum-window-substring](https://leetcode.com/problems/minimum-window-substring/) (variable size, shortest)

## Related notes

- [[algorithms/practice/bfs-pattern|Breadth First Search Pattern]]
- [[systems/networks/4-transport/flow-control|Flow Control]]
- [[systems/networks/4-transport/ACK-clocking|Sliding Window ACK Clock]]
