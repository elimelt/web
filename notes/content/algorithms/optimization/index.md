---
title: Optimization and Approximation
category: Algorithms
tags:
  - optimization
date: 2026-12-06
updated: 2026-12-22
status: evergreen
description: "Approximation algorithms for NP-hard problems, and linear programming with duality and the simplex method."
authors:
  - elimelt
  - claude-opus-5-5
---

These notes cover optimization problems in which a bound on the optimum proves that an answer is optimal, or how far from optimal it can be.

1. **[[algorithms/optimization/approximation-algorithms|Approximation algorithms]]**: a factor-2 guarantee for minimum vertex cover, lower bounds from matchings and cliques, greedy set cover and its logarithmic factor, and hardness of approximation.
2. **[[algorithms/optimization/linear-programming|Linear programming]]**: duality, shadow prices, the simplex method, minimum cuts as dual solutions, and rounding of fractional solutions.

[[algorithms/graphs/network-flows|Network flow]] is a special case of linear programming, where a flow and a cut of the same size prove each other optimal. The math notes cover [[math/optimization/index|optimization]] with objectives that aren't linear.
