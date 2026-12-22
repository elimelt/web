---
title: Graph Theory
aliases:
  - cheatsheets/algorithms/graphs
category: Reference
tags:
  - graphs
  - trees
  - bfs
  - dfs
  - bipartite graphs
  - topological sorting
  - minimum-spanning-tree
  - disjoint-sets
  - acyclic graphs
date: 2024-04-27
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Facts and proof sketches about undirected graphs, trees, BFS, DFS, DAGs, cuts, Kruskal's MST algorithm and union-find.
sources:
  - title: Kleinberg and Tardos, Algorithm Design, chapter 3 slides
    url: https://www.cs.princeton.edu/~wayne/kleinberg-tardos/pdf/03Graphs.pdf
    type: slides
  - title: Kleinberg and Tardos, Algorithm Design, chapter 4 slides
    url: https://www.cs.princeton.edu/~wayne/kleinberg-tardos/pdf/04GreedyAlgorithmsII.pdf
    type: slides
  - title: Tarjan (1975), Efficiency of a Good But Not Linear Set Union Algorithm
    url: https://doi.org/10.1145/321879.321884
    type: paper
---

Throughout, $G = (V, E)$ is a finite simple graph with $n = |V|$ vertices and $m = |E|$ edges. It is undirected except in [[#Directed Acyclic Graphs]]. [[algorithms/practice/bfs-pattern|Breadth First Search Pattern]] treats BFS at more length.

## Undirected Graphs

- $\sum_{v \in V} \deg(v) = 2|E|$
- The number of odd degree vertices is even
- If a nonempty graph is acyclic, there is a vertex of degree $\le 1$ (the end of a longest path)

## Trees

For any graph $G$ with $n \ge 1$, if two of the following are true, then all three are and $G$ is a tree.

- $|E| = |V| - 1$
- $G$ is connected
- $G$ is acyclic

## Breadth-First Search

- $BFS(s)$ visits $v$ iff there is a path from $s$ to $v$, in $O(n + m)$ time
- Edges into then-undiscovered vertices define the BFS tree
- Layer $L_i$ of the BFS tree is exactly the set of vertices at distance $i$ from $s$
- **Every edge** joins vertices on the same or adjacent layers
- If an edge $(x, y)$ joins two vertices in layer $L_j$, and their lowest common ancestor is in $L_i$, the tree paths plus $(x, y)$ form a cycle of length $2(j - i) + 1$, so $G$ is neither bipartite nor a tree
- With no such edge, even and odd layers form a bipartition, which gives an $O(n + m)$ bipartiteness test

## Bipartite Graphs

- $G$ is bipartite iff $V$ can be partitioned into $V_1$ and $V_2$ such that every edge has one endpoint in each
- $G$ is bipartite iff $G$ has no odd cycles (a cycle alternates sides; the converse is the BFS test above)

## Depth First Search

- $DFS(s)$ visits $x$ iff there is a path from $s$ to $x$, in $O(n + m)$ time. Restarting from each unvisited vertex finds the connected components.
- The DFS tree is formed by edges into then-undiscovered vertices. It is not minimum depth, and its levels do not give distances.
- All vertices visited during $DFS(s)$ are descendants of $s$ in the DFS tree
- For every non-tree edge $(u, v)$, one of $u, v$ is an ancestor of the other, so it never joins vertices on the same or adjacent levels. (If $u$ is discovered first, $v$ is discovered before $DFS(u)$ returns.) In a directed graph, DFS also produces cross edges.

## Directed Acyclic Graphs

- **Source**: vertex with no incoming edges
- **Sink**: vertex with no outgoing edges
- Every nonempty DAG has a source and a sink: walking backward along incoming edges cannot repeat a vertex, so it stops at a source within $n$ steps
- Every DAG has a topological order, and every graph with a topological order is a DAG ([[algorithms/graphs/DAGs|proofs]])

### Topological Order

A topological order lists the vertices as $v_1, v_2, \ldots, v_n$ so that $i < j$ for every edge $(v_i, v_j)$. Kahn's algorithm finds one in $O(n + m)$:

- Compute in-degrees and queue every vertex of in-degree 0.
- While the queue isn't empty, remove a vertex $u$, append it to the ordering, and decrement the in-degree of each out-neighbor of $u$, queueing any that reach 0.
- If the ordering ends with fewer than $n$ vertices, $G$ has a cycle.

## Cuts

- A cut of $G = (V, E)$ is a bipartition of $V$ into $S, V - S$ with $\emptyset \ne S \ne V$
- $e = (u, v)$ crosses $(S, V - S)$ if exactly one of $u, v \in S$
- If $G$ is connected, then at least one edge crosses every cut
- Every cycle crosses a cut an even number of times
- *Cut property*: With distinct costs, let $(S, V - S)$ be any cut, and let $e$ be the **min** cost edge crossing it. Then **every** MST contains $e$: for an MST $T$ without $e$, the cycle in $T + e$ crosses the cut at another edge $e'$, and $T + e - e'$ is cheaper.
- *Cycle property*: With distinct costs, let $C$ be any cycle, and $f$ be the **max** cost edge belonging to $C$. Then **no** MST contains $f$.
- With ties, **some** MST contains $e$ and **some** MST omits $f$.

## Minimum Spanning Tree

- **Kruskal's algorithm** (connected $G$): $O(m\log n)$
  - Sort edges by increasing cost, initialize an empty tree $T$, and add each vertex to its own set.
  - For each edge $e = (u, v)$ in order, if $u$ and $v$ are in different sets, add $e$ to $T$ and merge their sets.
  - Sorting is $O(m \log m) = O(m \log n)$ since $m \le n^2$; each of the $2m$ finds is $O(\log n)$.
- **Proof**:
  - Acyclic: edges are only added between different components of $T$.
  - Spanning: an edge of $G$ joining two final components of $T$ had endpoints in different sets when considered, so it would have been added.
  - Minimum (distinct costs): when $e = (u, v)$ is added, let $S$ be the set of $u$. A cheaper edge crossing $(S, V - S)$ would already have been added, merging its endpoints. So $e$ is the min cost edge crossing that cut, and the cut property puts it in every MST. With ties, break them by sorted position.

### Disjoint Sets

- **Implementation**:
  - Maintain a tree of parent pointers per set, with each root labeled by its rank, the height of its tree. For membership, traverse to the roots and check if $root(u) = root(v)$. This is $O(\log(n))$
  - To merge two sets, point the root with smaller rank to the root with larger rank; on a tie, increment the new root's rank. This is $O(1)$ given the roots.
- **Properties**:
  - If the rank of a root is $k$, there are at least $2^k$ elements in the set, since rank $k + 1$ only arises from linking two rank-$k$ roots. So heights are at most $\log_2 n$.
  - Path compression (pointing every vertex on a find path at the root) lowers the amortized cost to $O(\alpha(n))$, where $\alpha$ is the inverse Ackermann function ([Tarjan 1975](https://doi.org/10.1145/321879.321884)).

## Related

- [[algorithms/graphs/BFS|Breadth First Search Algorithm]]
- [[algorithms/graphs/graphs-intro|Introduction to Undirected Graphs]]
- [[algorithms/graphs/bipartite-graphs|Bipartite Graphs]]
- [[algorithms/graphs/tree-intro|Tree Properties and Edge Count]]
- [[algorithms/graphs/DFS|Depth First Search Algorithm]]
- [[algorithms/graphs/DAGs|Directed Acyclic Graphs]]
- [[reference/cheatsheets/algorithms/divide-and-conquer|Divide and Conquer Algorithms]]
- [[reference/cheatsheets/algorithms/intervals|Interval Scheduling/Partitioning]]
