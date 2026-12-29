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

## When the tempting choice costs nothing

**[[algorithms/design-techniques/greedy-algorithms|Greedy algorithms]]**. Four sensible rules pick jobs for a machine, and you get to break three of them. The fourth holds, and a few pins stuck through the schedule prove it. Begin here if you want all three.

## When what crosses the cut is cheap to settle

**[[algorithms/design-techniques/divide-and-conquer|Divide and conquer]]**. Cut a thousand points into halves, and 250,000 pairs still have one point on each side. How cheaply you settle those decides the running time, for closest points and for Karatsuba's multiplication. The master theorem adds it up. Read this one any time.

## When different choices leave the same problem

**[[algorithms/design-techniques/dynamic-programming|Dynamic programming]]**. Nine people want one room. Answer them in the order they wrote in, and 41 different problems can be left. In a better order there are only 10. Eleven worked problems with code follow, from knapsack to RNA folding. Read it after **[[algorithms/design-techniques/greedy-algorithms|Greedy algorithms]]**, whose jobs return here with prices.

## If you only want the recipe

- **[[reference/cheatsheets/algorithms/intervals|Intervals cheatsheet]]**. Which way to sort, and what to remember.
- **[[reference/cheatsheets/algorithms/divide-and-conquer|Divide and conquer cheatsheet]]**. Recurrences, binary search, selection.
- **[[reference/cheatsheets/algorithms/graphs|Graphs cheatsheet]]**. Spanning trees, the other classic use of greed.
