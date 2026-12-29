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

One of these notes is about knowing that you have arrived. The other is about getting there.

[[math/optimization/convexity-lagrangians-kkt|Convexity, Lagrangians, and KKT conditions]] starts when somebody hands you an answer and says that it is the best. Put a price on whatever is limited, and you get a ceiling that no answer can pass. The KKT conditions describe an answer that touches it. Read this one when your problem has limits, such as a budget, or when you have to prove something.

[[math/optimization/numerical-optimization|Numerical optimization for machine learning]] starts on a hillside where you can feel only the slope. Every step multiplies the error in each direction by one minus the step size times the curvature. From that you can work out why gradient descent crawls or blows up, and what momentum, Newton's method and Adam each do about it. Read this one if you train models. It uses [[math/linear-algebra/eigenvalues-eigenvectors-diagonalization|eigenvectors]] in one place and takes the gradient as given. [[math/matrix-calculus|Matrix calculus]] derives it.

They can be read in either order. If the objective and all the limits are straight lines, use [[algorithms/optimization/linear-programming|linear programming]], which finds the best answer and its proof together.
