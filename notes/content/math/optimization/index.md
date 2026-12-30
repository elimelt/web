---
title: Optimization
category: Mathematics
tags:
  - optimization
date: 2026-12-06
updated: 2026-12-22
status: evergreen
description: "Two notes on the best value of a function, one on proving that you have it and one on getting there by following the slope, and how to tell which you need."
authors:
  - elimelt
  - claude-opus-5-5
---

Two notes, in either order. Pick the one that asks your question.

## Is this answer the best one?

**[[math/optimization/convexity-lagrangians-kkt|Convexity and KKT]]**. Put a price on whatever is limited, and you get a ceiling that no answer can pass. The KKT conditions say when an answer has reached that ceiling.

Read this if your problem has limits, such as a budget, or if you have to prove something.

## Which way now, and how far?

**[[math/optimization/numerical-optimization|Numerical optimization]]**. Gradient descent uses one step size for every direction. Where the slope changes slowly it crawls, and where the slope changes fast it can blow up. The note shows why, and what momentum, Newton's method and Adam do about it.

Read this if you train models. It uses **[[math/linear-algebra/eigenvalues-eigenvectors-diagonalization|Eigenvalues]]** in one place, and takes the gradient as given. **[[math/matrix-calculus|Matrix calculus]]** shows how to derive one.

## If everything is a straight line

**[[algorithms/optimization/linear-programming|Linear programming]]** finds the best answer and its proof together, when the objective and all the limits are linear.
