---
title: Algorithm Design Techniques
category: Algorithms
tags:
  - algorithm-design
date: 2026-12-06
updated: 2026-12-22
status: evergreen
description: "What has to be true of a problem before a greedy algorithm, divide and conquer or dynamic programming can solve it, and which of the three notes to read first."
authors:
  - elimelt
  - claude-opus-5-5
---

Each technique needs one thing to be true of the problem. Look for that first, because it also tells you when to give the technique up.

## When the choice that looks best is safe

**[[algorithms/design-techniques/greedy-algorithms|Greedy algorithms]]**. Which jobs should one machine run, to finish as many as it can? You break three sensible rules, then see why the fourth always works. Begin here if you want all three.

## When two halves are cheap to join

**[[algorithms/design-techniques/divide-and-conquer|Divide and conquer]]**. Cut a thousand points into halves, and 250,000 pairs still have one point on each side. The running time depends on how cheaply you deal with those. Covers closest points, Karatsuba's multiplication and the master theorem. Read this one any time.

## When different choices leave the same smaller problem

**[[algorithms/design-techniques/dynamic-programming|Dynamic programming]]**. Solve each smaller problem once and reuse the result. Nine requests for one room can leave 41 different problems or only 10, depending on the order you answer in. Eleven worked problems follow, from knapsack to RNA folding. Read it after **[[algorithms/design-techniques/greedy-algorithms|Greedy algorithms]]**, which has the same kind of jobs without prices.

## If you only want the recipe

- **[[reference/cheatsheets/algorithms/intervals|Intervals cheatsheet]]**. Which way to sort, and what to keep track of.
- **[[reference/cheatsheets/algorithms/divide-and-conquer|Divide and conquer cheatsheet]]**. Recurrences, binary search, selection.
- **[[reference/cheatsheets/algorithms/graphs|Graphs cheatsheet]]**. Spanning trees, the other classic use of greed.
