---
title: Graph Algorithms
category: Algorithms
tags:
  - algorithms
  - graphs
  - graph traversal
  - network flow
date: 2026-12-06
updated: 2026-12-07
status: evergreen
description: Index of the graph notes, from definitions and trees through BFS, DFS, connectivity, bipartiteness and DAGs to network flow.
---

A graph is a set of vertices together with a set of edges, each joining a pair of vertices. Most of the notes concern undirected graphs and linear-time search. Breadth-first and depth-first search each run in O(|V| + |E|), and connected components, bipartiteness and cycles are read off the layers and trees they produce. Directed graphs enter with DAGs and topological order. Network flow is the one topic beyond linear-time search, with polynomial-time maximum-flow algorithms and the problems that reduce to them.

The order below follows the dependencies between proofs: the definitions and the edge count of a tree come first, BFS and DFS next, and their applications after them. [[algorithms/practice/bfs-pattern|The BFS pattern]] restates BFS as a template for problems on implicit graphs, and the [[reference/cheatsheets/algorithms/graphs|graph theory cheatsheet]] collects the definitions.

## Definitions

- [[algorithms/graphs/graphs-intro|Introduction to Undirected Graphs and Their Properties]]: the degree-sum formula, the parity of odd-degree vertices, edge-count bounds, and adjacency matrix and adjacency list storage.
- [[algorithms/graphs/tree-intro|Tree Properties and Proof of Edge Count]]: an inductive proof that a tree on n vertices has n − 1 edges, a bound on leaves, and why any two of connected, acyclic and n − 1 edges imply the third.

## Search

- [[algorithms/graphs/BFS|Breadth First Search Algorithm Implementation and Analysis]]: pseudocode and Python, the O(|V| + |E|) analysis, and proofs that BFS levels equal shortest-path distances.
- [[algorithms/graphs/DFS|Depth First Search Algorithm and Tree Properties]]: recursive and iterative implementations, the proof that every non-tree edge of an undirected DFS tree joins a vertex to an ancestor, and cycle detection.

## Applications of search

- [[algorithms/graphs/connected-components|Finding Connected Components in Undirected Graphs Using BFS/DFS]]: a component labeling in O(|V| + |E|) that answers path-existence queries in O(1).
- [[algorithms/graphs/bipartite-graphs|Bipartite Graphs: Properties, Proofs, and Detection Algorithm]]: bipartiteness as the absence of odd cycles, and a BFS-layer test that returns the two sides or an odd cycle.
- [[algorithms/graphs/DAGs|Topological Ordering and Properties of Directed Acyclic Graphs]]: acyclicity as the existence of a topological order, and Kahn's algorithm and reverse DFS finishing order.

## Network flow

- [[algorithms/graphs/network-flows|Network Flow Algorithms and Applications in Graph Theory]]: the max-flow min-cut theorem, Ford-Fulkerson, Edmonds-Karp, Dinic and push-relabel, an interactive Edmonds-Karp stepper, measurements on DIMACS generator families and image-segmentation instances, and reductions from matching, vertex cover and disjoint paths.
