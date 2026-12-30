---
title: Mathematics
category: Mathematics
date: 2026-07-31
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: "Which math note to read for what: a cheatsheet when a symbol stopped you, four linear algebra notes in order, and then gradients, optimization and rare events."
---

If a symbol or a step in another note sent you here, open the **[[math/linear-algebra/cheatsheet|Linear algebra cheatsheet]]**. It gives each rule with the condition it needs, and lists the false ones that look true. The **[[math/linear-algebra/python-cheatsheet|Python cheatsheet]]** has the NumPy for it, and starts with code that runs and returns the wrong answer.

## Linear algebra, in order

1. **[[math/linear-algebra/elementry-linear-algebra|Elementary linear algebra]]**. What row reduction keeps, and how to read rank, span and kernel off the result.
2. **[[math/linear-algebra/orthogonality-projections-least-squares|Least squares]]**. How to fit a line to points, and why perpendicular columns make it easy.
3. **[[math/linear-algebra/eigenvalues-eigenvectors-diagonalization|Eigenvalues]]**. What multiplying by the same matrix a hundred times does, worked out without doing it.
4. **[[math/linear-algebra/svd-and-pseudoinverse|SVD]]**. Which parts of a matrix you can drop, and why those same parts matter most when you undo a blur. It draws on notes 2 and 3.

## Gradients, optimization, probability

- **[[math/matrix-calculus|Matrix calculus]]**. The gradients in a neural network, all derived with one move. It needs matrix products and little more, and **[[ml/deep-learning/neural-networks-from-scratch|Neural networks from scratch]]** puts it to use.
- **[[math/optimization/index|Optimization]]**. Two notes: **[[math/optimization/convexity-lagrangians-kkt|Convexity and KKT]]** proves that an answer is the best, and **[[math/optimization/numerical-optimization|Numerical optimization]]** gets to one by following the slope.
- **[[math/probability/index|Probability]]**. A series from counting to chance in programs, with proofs. It follows a university course and goes on from there.
- **[[math/probability/probability-expectation-concentration|Concentration bounds]]**, one part of that series. How likely a value far from the average is, when you know little more than the average. Use it to choose a sample size or an alert threshold. Most proofs in **[[algorithms/probabilistic/index|Probabilistic data structures]]** rest on it.
