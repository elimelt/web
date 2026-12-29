---
title: Graph Algorithms
category: Algorithms
tags:
  - graphs
date: 2026-12-06
updated: 2026-12-22
status: evergreen
description: "Which graph note to read first and what each later one takes from it, with the question each one answers, from counting the ends of edges to finding the most that can flow through a network."
authors:
  - elimelt
  - claude-opus-5-5
---

Two notes come first, because the others lean on them. After those, go wherever your question is.

## Start with these

1. **[[algorithms/graphs/graphs-intro|Undirected graphs]]**. Should the program keep lists or a table, and why do your friends have more friends than you?\
   *First, because its counts give most of the running times here.*
2. **[[algorithms/graphs/BFS|Breadth-first search]]**. What is the shortest way from here to everywhere, and how can one misplaced line make the search visit a single cell 48,620 times?\
   *Second, because four of the notes below come back to this search.*

## Then any of these

- **[[algorithms/graphs/tree-intro|Trees]]**. Why can five lines connect six dots, or make a loop, but never do both?\
  *Needs only the first note.*
- **[[algorithms/graphs/connected-components|Connected components]]**. Which things hang together, and how do you keep up while new links are still arriving?\
  *After the two above, because it runs one search for every piece.*
- **[[algorithms/graphs/DFS|Depth-first search]]**. What does a search know at the moment it is done with a vertex? Enough to find a cycle, and an order to build things in.\
  *Where the search above takes the oldest vertex, this one takes the newest.*
  - Then **[[algorithms/graphs/DAGs|DAGs]]**. What can start next, and how can a fourth worker make the whole job take longer?\
    *Next, because that order, read backwards, is one way to line up the tasks.*
- **[[algorithms/graphs/bipartite-graphs|Bipartite graphs]]**. Can two colors do? If not, there is an odd cycle to show for it.\
  *After the two above, because a search hands out the colors.*
  - Then **[[algorithms/graphs/network-flows|Network flow]]**. How much can get through, and what proves that no more can? The same proof cuts a person out of a photo.\
    *Next, because its puzzle about knights needs the two colors.*

For half-remembered lemmas and minimum spanning trees there is the **[[reference/cheatsheets/algorithms/graphs|Graphs cheatsheet]]**. Puzzles that turn out to be graphs are in the **[[algorithms/practice/bfs-pattern|Breadth-first search pattern]]**.
