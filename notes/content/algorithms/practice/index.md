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
description: "How the wording of a problem points to an algorithm. Two patterns with tested code and the cases where they fail, and a table of where to look for the others."
authors:
  - elimelt
  - claude-opus-5-5
---

In an interview or a contest the hard part is often to see which algorithm a problem is asking for. Its wording usually tells you.

| If the problem asks for | Look at |
| --- | --- |
| the fewest moves, steps or turns to get from one state to another | **[[algorithms/practice/bfs-pattern\|Breadth-first search pattern]]** |
| the longest or shortest stretch of an array or a string | **[[algorithms/practice/sliding-window\|Sliding window pattern]]** |
| the best total under a limit, or the number of ways | **[[algorithms/design-techniques/dynamic-programming\|Dynamic programming]]** |
| meetings, bookings or ranges that overlap | **[[reference/cheatsheets/algorithms/intervals\|Intervals cheatsheet]]** |
| the kth smallest, or the first value that passes a test | **[[reference/cheatsheets/algorithms/divide-and-conquer\|Divide and conquer cheatsheet]]** |
| an order that respects what depends on what | **[[algorithms/graphs/DAGs\|DAGs]]** |
| which things are connected, while links keep coming in | **[[algorithms/graphs/connected-components\|Connected components]]**, for union-find |

The first two rows are the notes of this section. Both spend their time on what goes wrong, since the code itself is short.

- **[[algorithms/practice/sliding-window|Sliding window pattern]]**. Two pointers that only move forward. You judge nine problems, five of which the usual loop gets wrong, and see what to do about those. It needs no other note first, so take this one if you only have time for one.
- **[[algorithms/practice/bfs-pattern|Breadth-first search pattern]]**. How to turn a puzzle into a graph. In a maze with a locked door, marking *where you are* isn't enough: *whether you have the key* matters too. After that, one function solves the maze, the 8-puzzle and a maze with walls you can break. Read **[[algorithms/graphs/BFS|Breadth-first search]]** first.
