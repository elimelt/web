---
title: Mathematics
category: Mathematics
date: 2026-07-31
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: "The mathematics notes: linear algebra with two cheatsheets, matrix calculus, optimization, a series on probability, floating-point numbers and Reed-Solomon codes, with the order to read them in."
---

To look up a symbol or a rule from another note, use the [[math/linear-algebra/cheatsheet|linear algebra cheatsheet]], which gives each rule with its conditions and lists common false ones. The [[math/linear-algebra/python-cheatsheet|Python cheatsheet]] has the same operations in NumPy, and code that runs but returns a wrong answer.

<span id="linear-algebra-in-order"></span>

## Linear algebra

Read these four notes in order.

1. [[math/linear-algebra/elementry-linear-algebra|Elementary linear algebra]]: row reduction, and how to read rank, span and kernel off the result.
2. [[math/linear-algebra/orthogonality-projections-least-squares|Least squares]]: projections, fitting a line to points, and why orthogonal columns make it easy.
3. [[math/linear-algebra/eigenvalues-eigenvectors-diagonalization|Eigenvalues]]: diagonalization, powers of a matrix, and linear recurrences.
4. [[math/linear-algebra/svd-and-pseudoinverse|SVD]]: low-rank approximation, the pseudoinverse, and why small singular values matter when a blur is undone. It uses notes 2 and 3.

<span id="gradients-optimization-probability"></span>

## Calculus, optimization and probability

- [[math/matrix-calculus|Matrix calculus]]: the gradients in a neural network, all derived with one method. It assumes matrix products. [[ml/deep-learning/neural-networks-from-scratch|Neural networks from scratch]] writes such gradients out in NumPy.
- [[math/optimization/index|Optimization]]: [[math/optimization/convexity-lagrangians-kkt|convexity and the KKT conditions]], which prove that an answer is optimal, and [[math/optimization/numerical-optimization|numerical methods]], which find one by following the gradient. The second uses eigenvalues.
- [[math/probability/index|Probability]]: nineteen parts, from counting to Markov chains and differential privacy, with proofs. It follows the University of Washington's CSE 312 and adds topics that the course leaves out.
- [[math/probability/probability-expectation-concentration|Concentration bounds]], a part of that series: how likely a value far from the mean is when little else is known. They help to choose sample sizes and alert thresholds, and most proofs in [[algorithms/probabilistic/index|Probabilistic data structures]] use them.

## Computer arithmetic and codes

- [[math/floating-point|Floating-point numbers]]: spacing, rounding, cancellation, the order of a sum, and the formats from FP64 to FP8.
- [[math/reed-solomon-codes|Reed-Solomon codes and finite fields]]: how check symbols repair errors and lost blocks, and the arithmetic on bytes behind `0x11d` and `0x11b`.
