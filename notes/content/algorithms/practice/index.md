---
title: Algorithms Practice
aliases:
  - algorithms/patterns/index
  - algorithms/problems/index
category: Algorithms
tags:
  - algorithms
  - problem solving
  - patterns
date: 2026-12-06
updated: 2026-12-07
status: evergreen
description: "Index of the problem-solving notes: reusable patterns such as BFS and sliding windows."
---

A problem-solving pattern is an algorithm template together with the features of a problem statement that indicate it applies. Each pattern note gives the invariant behind the template, the template as code, and the shapes of problem that reduce to it. The patterns reuse algorithms whose correctness is proved elsewhere: the BFS pattern rests on the level structure proved in [[algorithms/graphs/BFS|breadth-first search]], and the sliding window maintains a summary of a contiguous range under two moving endpoints.

Two worked problem sets in the same folder are archived and not published.

## Graph search

- [[algorithms/practice/bfs-pattern|Breadth First Search Pattern]]: why a FIFO queue visits vertices in order of distance, a queue template with parent pointers and multiple sources, and problems on implicit graphs, such as grid mazes and puzzle states, that reduce to BFS.

## Arrays and strings

- [[algorithms/practice/sliding-window|Sliding Window Pattern]]: fixed-size and variable-size windows over a linear data structure, the summary each updates as elements enter and leave, and practice problems.

## Related sections

- [[algorithms/graphs/index|Graph algorithms]] for the proofs behind BFS and DFS
- [[algorithms/design-techniques/index|Algorithm design techniques]] for greedy algorithms, divide and conquer and dynamic programming
