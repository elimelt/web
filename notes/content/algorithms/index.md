---
title: Algorithms
category: Algorithms
date: 2026-07-31
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: "The six sections of the algorithms notes, what each covers, which sections it assumes, and three notes to begin with."
---

If algorithms are new to you, begin with these three notes, in this order:

1. [[algorithms/foundations/runtime|Running time]]: how to state the cost of a program without timing it, with $O$, $\Omega$ and $\Theta$.
2. [[algorithms/graphs/BFS|Breadth-first search]]: shortest paths in a graph whose edges all cost the same, with a proof.
3. [[algorithms/design-techniques/greedy-algorithms|Greedy algorithms]]: four rules for choosing jobs, three of which are wrong. One wrong rule passes a test on all 230,230 lists of six jobs with whole times from 0 to 6, which shows why the fourth needs a proof.

## Sections

- [[algorithms/foundations/index|Foundations]]: proof by induction and asymptotic notation, which the other sections use without explanation, then stable matching, hash tables and the functions that hash integers.
- [[algorithms/graphs/index|Graphs]]: breadth-first and depth-first search, trees, connected components, bipartite graphs, topological sorting and network flow.
- [[algorithms/design-techniques/index|Design techniques]]: greedy algorithms, divide and conquer, and dynamic programming.
- [[algorithms/optimization/index|Optimization and approximation]]: proofs that an answer is optimal, approximations with a guaranteed error where an exact answer takes too long, decisions made before the future is known, and SAT solvers. It uses the two sections above.
- [[algorithms/probabilistic/index|Probabilistic data structures]]: filters, sketches and samples, which answer questions about large data from a small summary, in most cases with a proven bound on the error. Of the other sections it needs only [[algorithms/foundations/hash-tables|hash tables]].
- [[algorithms/practice/index|Practice]]: how to recognise the algorithm that an interview problem or a puzzle asks for.
