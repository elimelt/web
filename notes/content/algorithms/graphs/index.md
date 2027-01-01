---
title: Graph Algorithms
category: Algorithms
tags:
  - graphs
date: 2026-12-06
updated: 2026-12-22
status: evergreen
description: "Notes on graph representations, breadth-first and depth-first search, trees, connected components, DAGs, bipartite graphs and network flow, with a reading order."
authors:
  - elimelt
  - claude-opus-5-5
---

These notes cover how graphs are stored and searched, and algorithms for connectivity, ordering, matching and flow. The first two introduce the terms and the search that the others use.

<span id="start-with-these"></span>

## Representation and search

1. [[algorithms/graphs/graphs-intro|Undirected graphs]]: adjacency lists and matrices, the degree sum, and definitions of terms.
2. [[algorithms/graphs/BFS|Breadth-first search]]: shortest distances from one vertex, with the proof that they are correct, and direction-optimizing BFS, which skips many edges by also searching backward from the unreached vertices.
3. [[algorithms/graphs/DFS|Depth-first search]]: cycle detection, build orders and strongly connected components. Read breadth-first search first, because the two are compared.

<span id="then-any-of-these"></span>

## Structure and connectivity

- [[algorithms/graphs/tree-intro|Trees]]: why a tree has $n - 1$ edges, spanning trees and the number of leaves. It needs only the first note.
- [[algorithms/graphs/connected-components|Connected components]]: one breadth-first search per component, and union-find for edges that arrive over time.
- [[algorithms/graphs/bipartite-graphs|Bipartite graphs]]: a search that colors a graph with two colors or finds a cycle of odd length, and matching.

## Ordering and flow

- [[algorithms/graphs/DAGs|DAGs]]: topological sorting, and why a valid order can make four workers slower than three. Read depth-first search first, because one of the two ways to find an order uses it.
- [[algorithms/graphs/network-flows|Network flow]]: the max-flow min-cut theorem, with applications to image segmentation and disjoint paths. One example uses the two colors of a bipartite graph.

## Reference and practice

- [[reference/cheatsheets/algorithms/graphs|Graphs cheatsheet]]: lemmas and minimum spanning trees.
- [[algorithms/practice/bfs-pattern|Breadth-first search pattern]]: puzzles that can be solved as graph searches.
