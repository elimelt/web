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
2. **[[algorithms/graphs/BFS|Breadth-first search]]**. A search marks each cell one line too late. Repair it, and prove that it now finds the shortest way.
3. **[[algorithms/design-techniques/greedy-algorithms|Greedy algorithms]]**. Four sensible rules for picking jobs, and three are wrong. One of those passes 230,230 small tests, so the fourth needs a proof.

## Sections

- **[[algorithms/foundations/index|Foundations]]**. What a proof has to start from and what O promises, then two first subjects to use them on. The other sections use both without explaining them.
- **[[algorithms/graphs/index|Graphs]]**. Things and the links between them: who can reach whom, what has to come first, how much can get through.
- **[[algorithms/design-techniques/index|Design techniques]]**. For building an algorithm of your own. Commit to one choice at a time, cut the input in two, or solve every smaller problem once.
- **[[algorithms/optimization/index|Optimization and approximation]]**. How to show that an answer is the best one, or how far off it can be when nobody can compute the best. It draws on the two sections above.
- **[[algorithms/probabilistic/index|Probabilistic data structures]]**. Questions about data too big to keep, answered from a small summary that is sometimes a little wrong. You can come straight here if you know **[[algorithms/foundations/hash-tables|Hash tables]]**.
- **[[algorithms/practice/index|Practice]]**. For interviews and puzzles: how the wording of a problem tells you which algorithm it wants.
