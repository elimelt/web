---
title: Algorithms
category: Algorithms
date: 2026-07-31
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: "Three notes to begin with if algorithms are new to you, then what each of the six sections is for and which of them need the others."
---

If algorithms are new to you, begin with these three, in this order.

1. **[[algorithms/foundations/runtime|Running time]]**. How to say what a program costs without timing it.
2. **[[algorithms/graphs/BFS|Breadth-first search]]**. How to find the shortest way when every step costs the same, and why it works.
3. **[[algorithms/design-techniques/greedy-algorithms|Greedy algorithms]]**. Four sensible rules for picking jobs, and three are wrong. One of the wrong ones passes all 230,230 tests with six jobs, so tests are not enough. The fourth rule gets a proof.

## Sections

- **[[algorithms/foundations/index|Foundations]]**. Proof by induction and O notation, which the other sections use without explaining. Then stable matching and hash tables.
- **[[algorithms/graphs/index|Graphs]]**. Things and the links between them: who can reach whom, what has to come first, how much can get through.
- **[[algorithms/design-techniques/index|Design techniques]]**. For building an algorithm of your own. Commit to one choice at a time, cut the input in two, or solve every smaller problem once.
- **[[algorithms/optimization/index|Optimization and approximation]]**. How to prove that an answer is the best one, or that it is close when the best is too hard to compute. It draws on the two sections above.
- **[[algorithms/probabilistic/index|Probabilistic data structures]]**. Questions about data too big to keep, answered from a small summary that is sometimes a little wrong. You can come straight here if you know **[[algorithms/foundations/hash-tables|Hash tables]]**.
- **[[algorithms/practice/index|Practice]]**. For interviews and puzzles: how the wording of a problem tells you which algorithm it wants.
