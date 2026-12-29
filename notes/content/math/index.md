---
title: Mathematics
category: Mathematics
date: 2026-07-31
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: "Which maths note to read for what: a cheatsheet when a symbol stopped you, four linear algebra notes in order, and then gradients, optimization and rare events."
---

Most people come here from another note, stopped by a symbol or a step. For a rule you once knew, open the [[math/linear-algebra/cheatsheet|linear algebra cheatsheet]], which gives each rule with its conditions and next to the false ones that look like it. The [[math/linear-algebra/python-cheatsheet|Python one]] has the same in NumPy, starting with code that runs and returns the wrong answer.

## Linear algebra, in order

1. [[math/linear-algebra/elementry-linear-algebra|Elementary linear algebra]]. Rebuild a lost matrix from its row-reduced form, and learn to read rank, span and kernel off it.
2. [[math/linear-algebra/orthogonality-projections-least-squares|Least squares]]. Why fitting a line one coefficient at a time never quite finishes, and how perpendicular columns end that.
3. [[math/linear-algebra/eigenvalues-eigenvectors-diagonalization|Eigenvalues]]. What multiplying by the same matrix a hundred times does, worked out without doing it.
4. [[math/linear-algebra/svd-and-pseudoinverse|The SVD]]. Which parts of a matrix you can drop, and why undoing a blur needs the opposite ones. The notes on [[ml/nlp/word-embeddings|word embeddings]] and [[ml/training-systems/peft-and-preference-optimization|LoRA]] use it.

## Gradients, best answers, bad luck

- [[math/matrix-calculus|Matrix calculus]] derives the gradients in a [[ml/deep-learning/neural-networks-from-scratch|neural network]] with one move, repeated. It needs matrix products and little more.
- [[math/optimization/index|Optimization]] has two notes, on [[math/optimization/convexity-lagrangians-kkt|proving that an answer is the best]] and on [[math/optimization/numerical-optimization|walking downhill to one]].
- [[math/probability/probability-expectation-concentration|Concentration bounds]] says how likely a value far from the average is, given only a little about it. It sizes samples and alerts, and the [[algorithms/probabilistic/index|sketches and filters]] get their guarantees from it.
