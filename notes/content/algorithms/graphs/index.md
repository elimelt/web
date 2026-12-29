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
   *First, because it defines the words, and its counts give most of the running times.*
2. **[[algorithms/graphs/BFS|Breadth-first search]]**. What is the shortest way from here to everywhere, and how can one misplaced line make the search visit a single cell 48,620 times?\
   *Second, because most of the notes below use this search or compare theirs with it.*

## Then any of these

- **[[algorithms/graphs/tree-intro|Trees]]**. Why can five lines connect six dots, or make a loop, but never do both?\
  *Needs only the first note.*
- **[[algorithms/graphs/connected-components|Connected components]]**. Which things hang together, and how do you keep up while new links are still arriving?\
  *After the first two, because it runs one search for every piece.*
- **[[algorithms/graphs/DFS|Depth-first search]]**. Is there a cycle, and if not, in what order can things be built?\
  *After breadth-first search, because the note compares the two.*
  - Then **[[algorithms/graphs/DAGs|DAGs]]**. What can start next, and how can a fourth worker make the whole job take longer?\
    *Next, because depth-first search is one of its two ways to put tasks in order.*
- **[[algorithms/graphs/bipartite-graphs|Bipartite graphs]]**. Are two colors enough, so that no two neighbors share one? If not, a cycle of odd length proves it.\
  *After the first two, because a search hands out the colors.*
  - Then **[[algorithms/graphs/network-flows|Network flow]]**. How much can get through, and what proves that no more can? The same method cuts a person out of a photo.\
    *Next, because its chessboard puzzle uses the two colors.*

For half-remembered lemmas and minimum spanning trees there is the **[[reference/cheatsheets/algorithms/graphs|Graphs cheatsheet]]**. Puzzles that turn out to be graphs are in the **[[algorithms/practice/bfs-pattern|Breadth-first search pattern]]**.
