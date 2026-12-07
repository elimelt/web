---
title: Optimization
category: Mathematics
tags:
  - optimization
  - convexity
  - gradient descent
date: 2026-12-06
updated: 2026-12-07
status: evergreen
description: "Index of the continuous optimization notes: convexity, Lagrangian duality and KKT conditions, and numerical methods for machine learning."
---

Continuous optimization minimizes a function of a real vector, possibly subject to equality and inequality constraints. The theory characterizes optimal points. For a convex problem every local minimum is global, and if the problem also satisfies Slater's condition the KKT conditions are necessary and sufficient for optimality. The numerical methods find a minimizer by iteration when no closed form exists, as in training a model, where the objective is a loss over the model's weights.

[[math/optimization/convexity-lagrangians-kkt|Convexity, Lagrangians, and KKT conditions]] comes first, since the convergence results in [[math/optimization/numerical-optimization|numerical optimization]] are stated for convex and smooth function classes. The numerical note separates those theorems from the heuristics, such as Adam, used on nonconvex losses.

## Theory

- [[math/optimization/convexity-lagrangians-kkt|Convexity, Lagrangians, and KKT Conditions]]: convex sets and functions, the Lagrangian and the dual problem, weak and strong duality, and the KKT conditions, with a complete solution of the water-filling problem.

## Numerical methods

- [[math/optimization/numerical-optimization|Numerical Optimization for Machine Learning]]: gradient descent and the effect of conditioning, line search, momentum, Newton and quasi-Newton methods, and stochastic gradient descent and Adam.

## Related notes

- [[math/matrix-calculus|Matrix calculus]] for the gradients and Hessians of matrix expressions
- [[algorithms/optimization/linear-programming|Linear programming]] for the linear special case treated as an algorithmic problem
