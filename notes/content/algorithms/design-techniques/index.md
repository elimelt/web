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

Each of these techniques depends on one thing being true of the problem. Look for that first, because it also tells you when to give the technique up.

**[[algorithms/design-techniques/greedy-algorithms|Greedy algorithms]]** need a reason why the tempting choice never costs you anything. The note has four sensible rules for filling a machine with jobs, and you get to break three of them. The fourth holds, and a few pins stuck through the schedule prove it.

**[[algorithms/design-techniques/divide-and-conquer|Divide and conquer]]** needs a cheap way to settle whatever lies on both sides of the cut. Finding the closest two of a thousand points shows what cheap means, and the master theorem turns it into a running time. Karatsuba's multiplication is there too, with the size at which cutting stops being worth it.

**[[algorithms/design-techniques/dynamic-programming|Dynamic programming]]** needs your choices so far to leave few different problems behind. Nine people who want the same room show that this can depend on whom you ask first. After that come worked problems with code, from knapsack to RNA folding.

Read greedy algorithms before dynamic programming. Once the jobs have prices the four rules no longer work, and the second note opens with that problem. Divide and conquer stands on its own.

If you know the technique and only want the recipe, there are cheatsheets for [[reference/cheatsheets/algorithms/intervals|intervals]] and for [[reference/cheatsheets/algorithms/divide-and-conquer|recurrences, binary search and selection]]. Spanning trees, the other classic use of greed, are in the one for [[reference/cheatsheets/algorithms/graphs|graphs]].
