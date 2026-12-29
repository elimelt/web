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

1. **[[math/linear-algebra/elementry-linear-algebra|Elementary linear algebra]]**. Rebuild a lost matrix from its row-reduced form, and learn to read rank, span and kernel off it.
2. **[[math/linear-algebra/orthogonality-projections-least-squares|Least squares]]**. Why fitting a line one coefficient at a time never quite finishes, and how perpendicular columns end that.
3. **[[math/linear-algebra/eigenvalues-eigenvectors-diagonalization|Eigenvalues]]**. What multiplying by the same matrix a hundred times does, worked out without doing it.
4. **[[math/linear-algebra/svd-and-pseudoinverse|SVD]]**. Which parts of a matrix you can drop, and why those same parts matter most when you undo a blur. It draws on the two notes above it.

## Gradients, best answers, bad luck

- **[[math/matrix-calculus|Matrix calculus]]**. The gradients in a neural network, all derived with one move. It needs matrix products and little more, and **[[ml/deep-learning/neural-networks-from-scratch|Neural networks from scratch]]** puts it to use.
- **[[math/optimization/index|Optimization]]**. Two notes: **[[math/optimization/convexity-lagrangians-kkt|Convexity and KKT]]** proves that an answer is the best, and **[[math/optimization/numerical-optimization|Numerical optimization]]** walks downhill to one.
- **[[math/probability/probability-expectation-concentration|Concentration bounds]]**. How likely a value far from the average is, given only a little about it. This is what sizes samples and alerts, and most proofs in **[[algorithms/probabilistic/index|Probabilistic data structures]]** rest on it.
