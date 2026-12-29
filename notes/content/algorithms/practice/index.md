---
title: Algorithms Practice
aliases:
  - algorithms/patterns/index
  - algorithms/problems/index
category: Algorithms
tags:
  - interview-prep
date: 2026-12-06
updated: 2026-12-22
status: evergreen
description: "How the wording of a problem points to an algorithm. Two patterns with tested code and the cases where they fail, and a table of where to look for the others."
authors:
  - elimelt
  - claude-opus-5-5
---

In an interview or a contest the hard part is often to see which algorithm the problem is asking for. The wording usually gives it away.

| If the problem asks for | Look at |
| --- | --- |
| the fewest moves, steps or turns to get from one state to another | **[[algorithms/practice/bfs-pattern\|Breadth-first search pattern]]** |
| the longest or shortest stretch of an array or a string | **[[algorithms/practice/sliding-window\|Sliding window pattern]]** |
| the best total under a limit, or the number of ways | [[algorithms/design-techniques/dynamic-programming\|Dynamic programming]] |
| meetings, bookings or ranges that overlap | [[reference/cheatsheets/algorithms/intervals\|Intervals cheatsheet]] |
| the kth smallest, or the first value that passes a test | [[reference/cheatsheets/algorithms/divide-and-conquer\|Divide and conquer cheatsheet]] |
| an order that respects what depends on what | [[algorithms/graphs/DAGs\|DAGs]] |
| which things are connected, while links keep coming in | [[algorithms/graphs/connected-components\|Union-find]] |

The two in bold are the notes of this section. Both spend their time on what goes wrong, since the code itself is short.

The search pattern is about what to call a vertex. A maze with a locked door defeats a correct search, because *where you are* leaves out *whether you have the key*. Once that is put right, one function solves the maze, water jugs and the 8-puzzle. The proof that it finds the shortest way is in [[algorithms/graphs/BFS|the note on the search itself]].

The window pattern is about when a start may be forgotten. You rule on nine problems, some of which the usual loop gets wrong, and repair those. It asks for no other note first, so begin there if you have time for only one.
