---
title: Algorithms
category: Algorithms
date: 2026-07-31
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: "Where to start in the algorithms notes, what each of the six sections is for, and which of them need the others."
---

Many of these notes begin with something that fails: a search with one line in the wrong place, a proof of a false claim, a scheduling rule that passes 230,230 small tests and is wrong all the same. You find the fault, and the idea comes out of that.

If the subject is new to you, read [[algorithms/foundations/runtime|running time]], [[algorithms/graphs/BFS|breadth-first search]] and [[algorithms/design-techniques/greedy-algorithms|greedy algorithms]], in that order. They show how to count a cost, how a search is proved right, and why the most tempting choice needs a proof too.

## Sections

- **[[algorithms/foundations/index|Foundations]].** What a proof by induction has to do and what a running time promises, then two first subjects to use them on. Every other section takes this for granted.
- **[[algorithms/graphs/index|Graphs]].** Things and the links between them: who can reach whom, what has to come first, how much can get through.
- **[[algorithms/design-techniques/index|Design techniques]].** For building an algorithm of your own. Commit to one choice at a time, cut the input in two, or solve every smaller problem once.
- **[[algorithms/optimization/index|Optimization and approximation]].** How to show that an answer is the best one, or how far off it can be when nobody can compute the best. It borrows from the two sections above.
- **[[algorithms/probabilistic/index|Probabilistic data structures]].** Questions about data too big to keep, answered from a few kilobytes and slightly wrong. You can come straight here if you know [[algorithms/foundations/hash-tables|hash tables]].
- **[[algorithms/practice/index|Practice]].** For interviews and puzzles: how the wording of a problem tells you which algorithm it wants.
