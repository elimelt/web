---
title: Optimization and Approximation
category: Algorithms
tags:
  - optimization
date: 2026-12-06
updated: 2026-12-22
status: evergreen
description: "Approximation algorithms for NP-hard problems, linear programming with duality and the simplex method, online algorithms and their competitive ratio, and SAT and SMT solvers."
authors:
  - elimelt
  - claude-opus-5-5
---

The first three notes cover optimization problems in which a bound on the optimum proves that an answer is optimal, or how far from optimal it can be. The fourth covers solvers that search for a solution or prove that there is none.

1. **[[algorithms/optimization/approximation-algorithms|Approximation algorithms]]**: a factor-2 guarantee for minimum vertex cover, lower bounds from matchings and cliques, greedy set cover and its logarithmic factor, and hardness of approximation.
2. **[[algorithms/optimization/linear-programming|Linear programming]]**: duality, shadow prices, the simplex method, minimum cuts as dual solutions, and rounding of fractional solutions.
3. **[[algorithms/optimization/ski-rental|The ski rental problem and online algorithms]]**: when to stop paying by the day and buy if the end isn't known, with the ratios 2 and $e/(e-1)$, and the competitive ratio of LRU.
4. **[[algorithms/optimization/sat-and-smt|SAT and SMT solvers]]**: finding values that satisfy a formula or proving that none exist, with clause learning, random 3-SAT, 32-bit arithmetic as gates, and what a timeout means.

[[algorithms/graphs/network-flows|Network flow]] is a special case of linear programming, where a flow and a cut of the same size prove each other optimal. The math notes cover [[math/optimization/index|optimization]] with objectives that aren't linear.
