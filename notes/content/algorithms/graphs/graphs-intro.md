---
title: Introduction to Undirected Graphs and Their Properties
aliases:
  - algorithms/graphs-intro
category: Algorithms
tags:
  - graphs
  - graph fundamentals
  - graph representation
  - graph properties
  - data structures
  - acyclic graphs
date: 2024-04-03
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Definitions and basic facts about undirected graphs, with proofs of the degree sum formula, the parity of odd-degree vertices and the edge count bounds, plus a comparison of adjacency matrix and adjacency list storage.
sources:
  - title: Kleinberg and Tardos, Algorithm Design
    url: https://www.cs.princeton.edu/~wayne/kleinberg-tardos/
    type: book
  - title: Ugander et al., The Anatomy of the Facebook Social Graph
    url: https://arxiv.org/abs/1111.4503
    type: paper
  - title: Thomas, Planar Graphs
    url: https://thomas.math.gatech.edu/TEACH/6014/planar.pdf
    type: notes
---

An **undirected graph** $G = (V, E)$ consists of a set $V$ of vertices and a set $E$ of edges, each of which is an unordered pair of distinct vertices, its endpoints.

Edges model a symmetric relation between pairs of objects, such as friendship. Since an edge joins two distinct vertices and $E$ is a set, the definition excludes self-loops and parallel edges; such graphs are called **simple**.

## Undirected Graphs

### Terminology

- **Degree of a vertex**: $deg(v) =$ the number of edges incident to $v$.
- **Isolated vertex**: a vertex of degree 0.
- **Path**: a sequence of distinct vertices $v_1, \ldots, v_k$ in which each consecutive pair $\{v_i, v_{i+1}\}$ is an edge. Its length is its number of edges, $k - 1$.
- **Cycle**: a path $v_1, \ldots, v_k$ with $k \ge 3$ together with the edge $\{v_k, v_1\}$.
- **Connected graph**: one with a path between every pair of vertices.
- **Connected components**: the maximal sets of vertices that are pairwise joined by paths. They partition $V$.
- **Tree**: a connected graph with no cycles. An acyclic graph is a **forest**, and each of its components is a tree.
- **Planar graph**: a graph that can be drawn in the plane such that no two edges cross.

### Example

The graph below has $V = \{0, 1, 2, 3, 4\}$ and $E = \{\{0,1\}, \{0,2\}, \{1,2\}, \{2,3\}\}$, so $n = 5$ and $m = 4$.

<figure>
<svg viewBox="0 0 340 140" width="340" style="max-width:100%;height:auto" role="img" aria-label="Undirected graph: edges 0-1, 0-2, 1-2, 2-3; vertex 4 isolated"><g stroke="currentColor" stroke-width="2"><line x1="40" y1="30" x2="40" y2="110"/><line x1="40" y1="30" x2="130" y2="70"/><line x1="40" y1="110" x2="130" y2="70"/><line x1="130" y1="70" x2="220" y2="70"/></g><g fill="var(--light)" stroke="currentColor" stroke-width="2" font-size="14" text-anchor="middle" dominant-baseline="central"><circle cx="40" cy="30" r="15"/><text fill="currentColor" stroke="none" x="40" y="30">0</text><circle cx="40" cy="110" r="15"/><text fill="currentColor" stroke="none" x="40" y="110">1</text><circle cx="130" cy="70" r="15"/><text fill="currentColor" stroke="none" x="130" y="70">2</text><circle cx="220" cy="70" r="15"/><text fill="currentColor" stroke="none" x="220" y="70">3</text><circle cx="300" cy="70" r="15"/><text fill="currentColor" stroke="none" x="300" y="70">4</text></g></svg>
</figure>

The degrees are $2, 2, 3, 1, 0$. Vertex 4 is isolated, so the graph is not connected; its components are $\{0, 1, 2, 3\}$ and $\{4\}$. The sequence $0, 2, 3$ is a path of length 2, and $0, 1, 2$ is a cycle.

### Degree Sum

**Claim**: in any undirected graph, the number of edges is half the sum of all vertex degrees.

$$
|E| = \frac{1}{2} \sum_{v \in V} deg(v)
$$

**Proof**: the sum counts each edge exactly twice, once from each endpoint. $\blacksquare$

In the example, $2 + 2 + 3 + 1 + 0 = 8 = 2 \cdot 4$.

### Odd Degree Vertices

**Claim**: in any undirected graph, the number of odd-degree vertices is even.

**Proof**: the sum of all degrees is $2|E|$, which is even. The even-degree vertices contribute an even amount, so the odd-degree vertices must too, and a sum of odd numbers is even only when there is an even number of them. $\blacksquare$

In the example, the odd-degree vertices are 2 and 3.

### Degree 1 Vertices

**Claim**: if $G$ is acyclic and has at least one vertex, then $G$ has a vertex of degree at most 1.

**Proof**: by contradiction. Assume every vertex has degree at least 2. Walk $v_0, v_1, \ldots$ from any vertex, never leaving along the edge just used. $V$ is finite, so a vertex repeats; let $v_j$ be the first vertex equal to an earlier $v_i$. Then $v_i, \ldots, v_{j-1}$ are distinct, and $j - i \ge 3$ since there are no self-loops and the walk never reverses, so they form a cycle, a contradiction. $\blacksquare$

The claim supplies the inductive step of the proof that a [[algorithms/graphs/tree-intro|tree]] on $n$ vertices has $n - 1$ edges.

### Number of Edges

Let $G = (V, E)$ be a graph with $n = |V|$ vertices and $m = |E|$ edges.

**Claim**: $m \le \binom{n}{2} = \frac{n(n - 1)}{2} = O(n^2)$

**Proof**: each edge is a 2-element subset of $V$, and $V$ has $\binom{n}{2}$ such subsets. $\blacksquare$

Equality holds for the complete graph $K_n$.

### Too Many Edges Force a Cycle

**Claim**: if an undirected graph on $n$ vertices has at least $n$ edges, then it contains a cycle.

**Proof**: an acyclic graph is a forest, so each component is a tree, and a tree on $n_i$ vertices has $n_i - 1$ edges. If the components have vertex counts $n_1, \ldots, n_k$, then the total number of edges is

$$
\sum_{i=1}^{k}(n_i - 1) = n - k \le n - 1.
$$

So an acyclic graph has at most $n - 1$ edges, and a graph with at least $n$ edges contains a cycle. $\blacksquare$

The converse does not hold: the example has $4 < 5$ edges and contains the cycle $0, 1, 2$.

### Sparsity

A graph is called sparse if $|E| \ll |V|^2$, often $m = O(n)$, and dense if $m = \Theta(n^2)$. A simple planar graph on $n \ge 3$ vertices has at most $3n - 6$ edges, so planar graphs are sparse. The 2011 Facebook friendship graph had about 721 million vertices and 68.7 billion edges (Ugander et al.), so $m \approx 95n$.

When $m = O(n)$, as in planar graphs, an $O(n + m)$ algorithm runs in $O(n)$ time, although $O(n + m) = O(n^2)$ in the worst case.

## Storing Graphs

### Adjacency Matrix

The adjacency matrix of $G$ is the $n \times n$ matrix $A$ with $A_{ij} = 1$ if there is an edge between $v_i$ and $v_j$, and $0$ otherwise. $A$ is symmetric with a zero diagonal, and row $i$ sums to $deg(v_i)$.

- Checking whether an edge exists between two vertices takes $O(1)$ time.
- The matrix occupies $\Theta(n^2)$ space regardless of the number of edges.
- Enumerating the neighbors of a vertex takes $\Theta(n)$ time.

The adjacency matrix suits dense graphs, in which $m = \Theta(n^2)$ and its space is within a constant factor of that of an adjacency list.

### Adjacency List

The adjacency list of $G$ stores, for each vertex, a list of its neighbors. In the example, vertex 2 has the list $[0, 1, 3]$. Each edge appears in two lists, so the lists have total length $2m$.

- Enumerating the neighbors of $v$ takes $O(deg(v))$ time.
- The lists occupy $O(n + m)$ space.
- Checking whether edge $(u, v)$ exists takes $O(deg(u))$ time, or $O(1)$ expected time if each neighbor list is stored as a hash set.

The adjacency list suits sparse graphs, for which $O(n + m)$ space is much smaller than $O(n^2)$. For the 2011 Facebook graph, a matrix of $n^2$ bits would occupy about 65 PB, and adjacency lists of 4-byte vertex ids about 550 GB.

```python
from typing import List, Tuple

def build_adjacency_list(n: int, edges: List[Tuple[int, int]]) -> List[List[int]]:
    adj = [[] for _ in range(n)]
    for u, v in edges:
        adj[u].append(v)
        adj[v].append(u)
    return adj

def build_adjacency_matrix(n: int, edges: List[Tuple[int, int]]) -> List[List[int]]:
    adj = [[0] * n for _ in range(n)]
    for u, v in edges:
        adj[u][v] = 1
        adj[v][u] = 1
    return adj
```

## Related notes

- [[algorithms/graphs/BFS|breadth-first search]]
- [[algorithms/graphs/DFS|depth-first search]]
- [[algorithms/graphs/tree-intro|trees]]
- [[algorithms/graphs/connected-components|connected components]]
- [[algorithms/graphs/bipartite-graphs|bipartite graphs]]
- [[algorithms/graphs/DAGs|directed acyclic graphs]]
