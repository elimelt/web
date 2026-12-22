---
title: Algorithm Design Techniques
category: Algorithms
tags:
  - algorithms
  - greedy
  - divide and conquer
  - dynamic programming
date: 2026-12-06
updated: 2026-12-22
status: evergreen
description: "Index of the notes on greedy algorithms, divide and conquer, and dynamic programming."
authors:
  - elimelt
  - claude-opus-5-5
---

Greedy algorithms, divide and conquer and dynamic programming differ in how they assemble a solution. A greedy algorithm builds a solution by a sequence of irrevocable, locally optimal choices. Each greedy rule needs a proof specific to the problem, such as the stays-ahead argument for interval scheduling. Divide and conquer reduces a problem to smaller instances of itself and combines their solutions. Dynamic programming expresses a solution through a recurrence over subproblems and solves each distinct subproblem once, which is efficient when there are polynomially many of them. Divide and conquer and dynamic programming are both proved correct by induction over the recurrence.

Interval scheduling appears under two of these techniques. Without weights, keeping the interval that finishes first is optimal ([[algorithms/design-techniques/greedy-algorithms|greedy algorithms]]). With weights no greedy rule works, and a recurrence over prefixes solves the problem ([[algorithms/design-techniques/dynamic-programming|dynamic programming]]).

The three techniques can be studied in any order once the induction proofs and asymptotic notation of [[algorithms/foundations/index|foundations]] are familiar.

## Notes

- [[algorithms/design-techniques/greedy-algorithms|Greedy Algorithms: Interval Scheduling and Partitioning]]: proofs that earliest finish time is optimal for interval scheduling and earliest start time for interval partitioning, a figure that runs each greedy rule against a brute-force optimum, and the measured shortfall of the other rules on random inputs.
- [[algorithms/design-techniques/divide-and-conquer|Divide and Conquer Algorithm Analysis with Implementation Examples]]: the recursion tree and the master theorem, with a figure that counts the work per level in real runs; Karatsuba multiplication with CPython's cutoff and measured exponents; bisection and the closest pair of points, with correctness arguments and Python implementations.
- [[algorithms/design-techniques/dynamic-programming|Dynamic Programming]]: subproblem, recurrence, evaluation order, base cases and solution recovery, worked through weighted interval scheduling, knapsack, RNA folding, sequence alignment, longest increasing subsequence and Bellman-Ford, with an interactive alignment table and measurements of memoization, table memory and RNA folding.

## Related notes

- [[reference/cheatsheets/algorithms/divide-and-conquer|Divide and conquer cheatsheet]]
- [[algorithms/optimization/index|Optimization and approximation]] for problems these techniques do not solve exactly in polynomial time
