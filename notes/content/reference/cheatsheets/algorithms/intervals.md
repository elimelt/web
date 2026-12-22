---
title: Interval Scheduling/Partitioning
aliases:
  - cheatsheets/algorithms/intervals
category: Reference
tags:
  - greedy-algorithms
  - interval-scheduling
  - interval-partitioning
date: 2024-04-28
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Greedy algorithms, running times and proof sketches for interval scheduling and interval partitioning.
sources:
  - https://www.cs.princeton.edu/~wayne/kleinberg-tardos/pdf/04GreedyAlgorithmsI.pdf
---

Interval scheduling picks as many pairwise compatible intervals as possible from a set, and interval partitioning splits the whole set into as few groups of compatible intervals as possible. Each has a greedy algorithm with a short optimality proof. Interval $j$ is the half-open range $[s(j), f(j))$, and two intervals are **compatible** if they do not overlap, so an interval may start exactly when another finishes. [[algorithms/design-techniques/greedy-algorithms|Greedy Algorithms]] has full proofs and an interactive figure.

## Scheduling the max number of intervals

- **Algorithm:** sort by finish time, then scan, keeping each interval that is compatible with the last one kept. For $N$ intervals the sort takes $O(N \log N)$ and the scan $O(N)$.
- **Example:** in finish order, $[1, 2), [0, 3), [2, 5), [4, 6), [5, 7)$. Greedy keeps $[1, 2), [2, 5), [5, 7)$. Scanning in start order instead keeps $[0, 3)$, which blocks $[1, 2)$ and $[2, 5)$, and ends with two. Scanning by length keeps only $[2, 4)$ from $[0, 3), [2, 4), [3, 6)$.
- **Proof**: greedy stays ahead, by induction
  - *Claim*: the greedy algorithm is optimal
  - **Lemma**: let $g_1, \ldots, g_n$ be the greedy choices and $k_1, \ldots, k_m$ an optimal solution, both in finish order. Then $f(g_r) \le f(k_r)$ for every $r \le \min(n, m)$.
    - $r = 1$: $g_1$ has the minimum finish time of all intervals, so $f(g_1) \le f(k_1)$.
    - Suppose $f(g_r) \le f(k_r)$. Since $f(g_r) \le f(k_r) \le s(k_{r + 1})$, the interval $k_{r + 1}$ is compatible with $g_r$ and is among the candidates for $g_{r + 1}$. Greedy picks the candidate with the minimum finish time, so $f(g_{r + 1}) \le f(k_{r + 1})$.
  - If $m > n$, the lemma gives $f(g_n) \le f(k_n) \le s(k_{n + 1})$, so greedy would not have stopped after $g_n$. Hence $n \ge m$.

## Partitioning intervals into the minimum number of sets

- **Algorithm**: sort intervals by start time, adding each to **any** compatible set. If no set is compatible, create a new one. The proof never uses which compatible set was chosen.
- **Implementation**: keep the sets in a min-heap keyed by the finish time of each set's last interval, which is also its latest finish. Interval $j$ fits in the top set if that key is at most $s(j)$, and otherwise fits in no set. With the sort, this takes $O(N \log N)$.
- **Depth**: the maximum number of intervals that contain a single point. Those intervals are pairwise incompatible, so every partition needs at least depth sets.
- **Example**: $[0, 3), [1, 4), [2, 5), [3, 6)$. Greedy opens a set for each of the first three and puts $[3, 6)$ with $[0, 3)$. The point $2$ lies in three intervals, so the depth is 3 and three sets is optimal.
- **Proof**: greedy uses exactly depth sets
  - Let $d$ be the number of sets the greedy algorithm allocates. The $d$th set, $S_d$, is allocated because some interval $I_i$ was not compatible with any of $S_1, \ldots, S_{d - 1}$, so each of them holds an interval $I_j$ overlapping $I_i$.
  - Since we sorted by start time, $s(I_j) \le s(I_i)$, and since $I_j$ overlaps $I_i$, $f(I_j) > s(I_i)$. So these $d - 1$ intervals and $I_i$ all contain the point $s(I_i)$. The depth is at least $d$, and every partition has at least $d$ sets.
  - The start-time order is what makes the blocking intervals share a point. First fit in finish order can use more sets than the depth ([[algorithms/design-techniques/greedy-algorithms#Why the order matters|example]]).

## Related

- [[algorithms/design-techniques/greedy-algorithms|Greedy Algorithms]]
- [[algorithms/design-techniques/dynamic-programming#Weighted Interval Scheduling|Weighted Interval Scheduling]], which needs dynamic programming
- [[algorithms/practice/problem-set-4|Problem Set 4 Notes]]
- [[algorithms/optimization/approximation-algorithms|Approximation Algorithms]]
- [[algorithms/graphs/network-flows|Network Flow Algorithms]]
- [[reference/cheatsheets/algorithms/divide-and-conquer|Divide and Conquer Algorithms]]
- [[reference/cheatsheets/algorithms/graphs|Graph Theory]]
