---
title: Algorithms
category: Algorithms
tags:
  - algorithms
  - graph algorithms
  - dynamic programming
  - problem solving
date: 2026-07-31
updated: 2026-12-06
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Map of the algorithms notes, grouped into foundations, graphs, design techniques, optimization and approximation, probabilistic data structures, and practice problems.
---

The design and analysis of algorithms concerns procedures that solve computational problems, the proofs of their correctness and the bounds on their running time. The notes are grouped by subject. [[algorithms/foundations/index|Foundations]] supplies the proof techniques and asymptotic notation the others use, [[algorithms/graphs/index|graphs]] and [[algorithms/design-techniques/index|design techniques]] form the core of an introductory course, and the remaining sections cover optimization, randomized data structures and practice problems.

The graph traversals assume [[algorithms/graphs/graphs-intro|graph fundamentals]], and [[algorithms/graphs/BFS|breadth-first search]], [[algorithms/graphs/DFS|depth-first search]] and [[algorithms/graphs/connected-components|connected components]] build on one another in that order. [[algorithms/foundations/induction|Induction]] and [[algorithms/graphs/tree-intro|trees]] supply most of the counting arguments and proof techniques used in the other notes.

## Sections

- [[algorithms/foundations/index|Foundations]]: induction, asymptotic notation, stable matching, and hash tables
- [[algorithms/graphs/index|Graphs]]: graph and tree basics, BFS, DFS, connectivity, bipartite graphs, DAGs, and network flow
- [[algorithms/design-techniques/index|Design techniques]]: greedy algorithms, divide and conquer, and dynamic programming
- [[algorithms/optimization/index|Optimization and approximation]]: linear programming and approximation algorithms
- [[algorithms/probabilistic/index|Probabilistic data structures]]: filters, sketches, sampling, and randomized search structures
- [[algorithms/practice/index|Practice]]: the BFS and sliding window patterns
