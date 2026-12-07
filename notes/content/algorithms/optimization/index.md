---
title: Optimization and Approximation
category: Algorithms
tags:
  - algorithms
  - linear programming
  - approximation
date: 2026-12-06
updated: 2026-12-07
status: evergreen
description: Index of the notes on linear programming and approximation algorithms.
---

A linear program optimizes a linear objective subject to linear constraints and is solvable in polynomial time. Restricting the variables to integers makes many such problems, vertex cover among them, NP-hard, and an approximation algorithm returns in polynomial time a solution whose cost is provably within a stated factor of the optimum. Approximation ratios are proved against a lower bound on the optimum that can be computed, and the LP relaxation of the integer problem is one source of such a bound.

The two notes meet at vertex cover. [[algorithms/optimization/linear-programming|Linear programming]] rounds the LP relaxation of weighted vertex cover to a 2-approximation, and [[algorithms/optimization/approximation-algorithms|approximation algorithms]] obtains the same factor for the unweighted problem from a maximal matching. Reading the LP note first supplies the relaxation and duality vocabulary.

## Linear programming

- [[algorithms/optimization/linear-programming|Linear Programming Fundamentals and Applications in Optimization]]: the geometry of the feasible region and why an optimum lies at a vertex, the simplex method with degeneracy and the Klee–Minty cube, interior-point methods, duality and complementary slackness, LP formulations of network flows and weighted vertex cover, and simplex against interior point on the netlib test set.

## Approximation

- [[algorithms/optimization/approximation-algorithms|Approximation Algorithms]]: the definition of an α-approximation, the maximal-matching 2-approximation for vertex cover and the instances on which it is tight, greedy set cover with its logarithmic bound and the ln n hardness threshold, and ratios measured against exact optima on random graphs and small real networks.

## Related notes

- [[algorithms/graphs/network-flows|Network flow]] for the combinatorial max-flow algorithms
- [[math/optimization/index|Continuous optimization]] for convex duality and the KKT conditions
