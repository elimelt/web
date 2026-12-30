---
title: Optimization
category: Mathematics
tags:
  - optimization
date: 2026-12-06
updated: 2026-12-22
status: evergreen
description: "Notes on continuous optimization: gradient-based methods for minimizing a loss, and convexity, duality and the KKT conditions for proving that an answer is optimal."
authors:
  - elimelt
  - claude-opus-5-5
---

These notes cover the optimization of continuous functions: iterative methods that follow the gradient, and conditions that prove an answer optimal. The first two can be read in either order.

<span id="is-this-answer-the-best-one"></span>

<span id="which-way-now-and-how-far"></span>

<span id="if-everything-is-a-straight-line"></span>

- **[[math/optimization/numerical-optimization|Numerical optimization for machine learning]]**: how curvature limits the step size of gradient descent, and what momentum, Newton's method and Adam change. It uses [[math/linear-algebra/eigenvalues-eigenvectors-diagonalization|eigenvalues]] and takes the gradient as given; [[math/matrix-calculus|matrix calculus]] shows how to derive one.
- **[[math/optimization/convexity-lagrangians-kkt|Convexity, Lagrangians and KKT conditions]]**: for problems with constraints, such as a budget. Multipliers give a bound on every feasible answer, and the KKT conditions hold where an answer reaches it.
- **[[algorithms/optimization/linear-programming|Linear programming]]**, in the algorithms notes: for a linear objective with linear constraints, where the simplex method finds the best answer and its proof together.
