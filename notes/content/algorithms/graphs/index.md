---
title: Graph Algorithms
category: Algorithms
tags:
  - graphs
date: 2026-12-06
updated: 2026-12-22
status: evergreen
description: "What to read first among the graph notes, and the question each one answers, from counting the ends of edges to finding the most that can flow through a network."
authors:
  - elimelt
  - claude-opus-5-5
---

Most of these notes search a graph once and read an answer off the marks or the order. Network flow has to search again and again. Below, an arrow means that one note helps with the next.

[[algorithms/graphs/graphs-intro|Undirected graphs]] → [[algorithms/graphs/BFS|Breadth-first search]] → [[algorithms/graphs/DFS|Depth-first search]] → [[algorithms/graphs/DAGs|DAGs]]

[[algorithms/graphs/BFS|Breadth-first search]] → [[algorithms/graphs/connected-components|Connected components]]

[[algorithms/graphs/BFS|Breadth-first search]] → [[algorithms/graphs/bipartite-graphs|Bipartite graphs]] → [[algorithms/graphs/network-flows|Network flow]]

[[algorithms/graphs/tree-intro|Trees]] fit in anywhere after the first.

## The question each one answers

- **Undirected graphs.** Should the program keep lists or a table? Counting the two ends of every edge decides it, and also explains why your friends have more friends than you.
- **Trees.** Why can five lines connect six dots, or make a loop, but never do both? Most facts about trees are the same count.
- **Breadth-first search.** What is the shortest way from here to everywhere, and why can one misplaced line make the search visit a single cell 48,620 times?
- **Depth-first search.** What does a search know at the moment it is done with a vertex? Enough to find a cycle, an order to build things in, and the parts that can't be pulled apart.
- **Connected components.** Which things hang together, and how do you keep up while new links are still arriving? That second half is union-find.
- **Bipartite graphs.** Can two colors do? If not, there is an odd cycle to show for it. Matching is in the folds at the end.
- **DAGs.** What can start next, and how can a fourth worker make the whole job take longer?
- **Network flow.** How much can get through, and what proves that no more can? The same proof cuts a figure out of a photo or fits knights on a chessboard.

Half-remembered lemmas and minimum spanning trees are in the [[reference/cheatsheets/algorithms/graphs|graph cheatsheet]], and puzzles that turn out to be graphs in the [[algorithms/practice/bfs-pattern|BFS pattern]].
