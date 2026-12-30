---
title: Algorithm Design Techniques
category: Algorithms
tags:
  - algorithm-design
date: 2026-12-06
updated: 2026-12-22
status: evergreen
description: "Greedy algorithms, divide and conquer, and dynamic programming: the property that a problem needs for each technique to work, with links to the notes."
authors:
  - elimelt
  - claude-opus-5-5
---

These notes cover greedy algorithms, divide and conquer, and dynamic programming. Each technique needs a particular property of the problem.

<span id="when-the-choice-that-looks-best-is-safe"></span>

<span id="when-two-halves-are-cheap-to-join"></span>

<span id="when-different-choices-leave-the-same-smaller-problem"></span>

## Techniques

- **[[algorithms/design-techniques/greedy-algorithms|Greedy algorithms]]** need a rule whose best-looking choice is always part of an optimal answer. Four rules for scheduling jobs on one machine, counterexamples to three of them, and a proof of the fourth.
- **[[algorithms/design-techniques/divide-and-conquer|Divide and conquer]]** needs parts whose results can be combined at low cost. Closest pair of points, Karatsuba multiplication and the master theorem.
- **[[algorithms/design-techniques/dynamic-programming|Dynamic programming]]** needs different choices to leave the same smaller problems, so that each can be solved once and reused. Eleven worked problems, from knapsack to RNA folding.

Read greedy algorithms before dynamic programming, which starts from the weighted version of the same scheduling problem. Divide and conquer can be read at any time.

<span id="if-you-only-want-the-recipe"></span>

## Cheatsheets

- [[reference/cheatsheets/algorithms/intervals|Intervals]]: the sort order for each interval problem, and what to keep track of.
- [[reference/cheatsheets/algorithms/divide-and-conquer|Divide and conquer]]: recurrences, binary search and selection.
- [[reference/cheatsheets/algorithms/graphs|Graphs]]: spanning trees, which are also found by greedy algorithms.
