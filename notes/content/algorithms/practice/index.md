---
title: Algorithms Practice
aliases:
  - algorithms/patterns/index
  - algorithms/problems/index
category: Algorithms
tags:
  - algorithm-design
date: 2026-12-06
updated: 2026-12-22
status: evergreen
description: "Which algorithm the wording of a problem points to, with links to the notes on each. Two patterns are covered here with tested code: sliding windows, and breadth-first search on a state graph."
authors:
  - elimelt
  - claude-opus-5-5
---

The wording of an interview or contest problem usually indicates which algorithm solves it. The table lists common wordings and the note for each.

| The problem asks for | Note |
| --- | --- |
| the fewest moves, steps or turns to get from one state to another | **[[algorithms/practice/bfs-pattern\|Breadth-first search pattern]]** |
| the longest or shortest run of consecutive elements in an array or a string | **[[algorithms/practice/sliding-window\|Sliding window pattern]]** |
| the best total under a limit, or the number of ways | **[[algorithms/design-techniques/dynamic-programming\|Dynamic programming]]** |
| meetings, bookings or ranges that overlap | **[[reference/cheatsheets/algorithms/intervals\|Intervals cheatsheet]]** |
| the kth smallest, or the first value that passes a test | **[[reference/cheatsheets/algorithms/divide-and-conquer\|Divide and conquer cheatsheet]]** |
| an order that respects dependencies | **[[algorithms/graphs/DAGs\|DAGs]]** |
| which vertices are connected, while edges are being added | **[[algorithms/graphs/connected-components\|Connected components]]**, for union-find |

## Patterns

- **[[algorithms/practice/sliding-window|Sliding window pattern]]**: two pointers that only move forward, the condition under which they give the correct answer, and nine example problems. The plain loop fails on five of them, and the note gives another method for each. It requires no other note.
- **[[algorithms/practice/bfs-pattern|Breadth-first search pattern]]**: modeling a puzzle as a graph. In a maze with a locked door, a vertex has to hold the position and whether the key is held. One function solves the maze, the 8-puzzle and a maze with breakable walls. Read **[[algorithms/graphs/BFS|Breadth-first search]]** first.
