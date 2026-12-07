---
title: Algorithm Design Techniques
category: Algorithms
tags:
  - algorithms
  - greedy
  - divide and conquer
  - dynamic programming
date: 2026-12-06
updated: 2026-12-07
status: evergreen
description: "Index of the notes on the main algorithm design techniques: greedy algorithms, divide and conquer, and dynamic programming."
---

A greedy algorithm builds a solution by a sequence of irrevocable, locally optimal choices. Divide and conquer reduces a problem to smaller instances of itself and combines their solutions. Dynamic programming expresses a solution through a recurrence over subproblems and solves each distinct subproblem once, which is efficient when there are polynomially many of them. A greedy rule needs a proof specific to the problem, such as the stays-ahead argument for interval scheduling, while divide and conquer and dynamic programming are proved correct by induction over the recurrence.

The notes can be read in any order after [[algorithms/foundations/index|foundations]]. Weighted interval scheduling connects the first and third: [[algorithms/design-techniques/greedy-algorithms|greedy algorithms]] shows why no greedy rule solves it, and [[algorithms/design-techniques/dynamic-programming|dynamic programming]] solves it with a recurrence. The greedy and dynamic programming notes include interactive figures and measurements; the divide and conquer note is derivations and code.

## Notes

- [[algorithms/design-techniques/greedy-algorithms|Greedy Algorithms: Interval Scheduling and Partitioning]]: proofs that earliest finish time is optimal for interval scheduling and earliest start time for interval partitioning, a figure that runs each greedy rule against a brute-force optimum, and the measured shortfall of the other rules on random inputs.
- [[algorithms/design-techniques/divide-and-conquer|Divide and Conquer Algorithm Analysis with Implementation Examples]]: the recurrences for balanced splits and for one-element reductions with a linear merge, and bisection for root finding and the closest pair of points, with correctness arguments and Python implementations.
- [[algorithms/design-techniques/dynamic-programming|Dynamic Programming]]: subproblem, recurrence, evaluation order, base cases and solution recovery, worked through weighted interval scheduling, knapsack, RNA folding, sequence alignment, longest increasing subsequence and Bellman-Ford, with an interactive alignment table and measurements of memoization, table memory and RNA folding.

## Related notes

- [[reference/cheatsheets/algorithms/divide-and-conquer|Divide and conquer cheatsheet]]
- [[algorithms/optimization/index|Optimization and approximation]] for problems these techniques do not solve exactly in polynomial time
