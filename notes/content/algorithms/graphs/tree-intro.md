---
title: Tree Properties and Proof of Edge Count
aliases:
  - algorithms/tree-intro
category: Algorithms
tags:
  - trees
  - acyclic graphs
  - connected graphs
  - induction proofs
  - graph properties
date: 2024-04-03
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Trees as connected acyclic graphs. An induction proof that a tree on n vertices has n-1 edges, a bound on the number of leaves, and a proof that any two of connected, acyclic and n-1 edges imply the third.
sources:
  - https://www.cs.princeton.edu/~wayne/kleinberg-tardos/
---

Every tree on $n$ vertices has $n - 1$ edges, where a **tree** is a connected graph with no cycles. The proof is an [[algorithms/foundations/induction|induction]] on $n$ that removes one **leaf**, a vertex of degree 1, at a time.

An acyclic graph that need not be connected is a **forest**, and its components are trees.

## Edge Count

**Claim**: every tree with $n$ vertices has $n - 1$ edges.

The tree below has $6$ vertices and $5$ edges. Removing any leaf leaves a tree on $5$ vertices with $4$ edges, and the inductive proof is built on this deletion.

```mermaid
flowchart TD
    a((a)) --- b((b))
    a --- c((c))
    b --- d((d))
    b --- e((e))
    c --- f((f))
```

**Proof**: by induction on $n$.

**Base case**: $n = 1$. A tree with 1 vertex has 0 edges.

**Inductive hypothesis**: suppose every tree with $n - 1$ vertices has $n - 2$ edges.

**Inductive step**: let $T$ be a tree with $n \ge 2$ vertices. Since $T$ is acyclic, it has a vertex of degree at most 1 (proved in [[algorithms/graphs/graphs-intro#Degree 1 Vertices|graph fundamentals]]). Since $T$ is connected with at least 2 vertices, that vertex has degree exactly 1. Remove it and its edge to get a graph $T'$ with $n - 1$ vertices.

$T'$ is still connected, because a path between two other vertices never passes through a leaf (every interior vertex of a path has degree at least 2). Deleting an edge cannot create a cycle, so $T'$ is a tree. By the inductive hypothesis it has $n - 2$ edges, and adding the vertex and its edge back gives $n - 1$. $\blacksquare$

## Leaf Bound

**Claim**: in a tree $T$, the number of leaves $L(T)$ is at least the number $B(T)$ of vertices of degree at least $3$.

**Proof**: by induction on the number of vertices.

**Base case**: a one-vertex tree has $L = B = 0$.

**Inductive step**: assume the claim for trees on $n$ vertices, and let $T$ be a tree on $n + 1$ vertices. Remove a leaf $\ell$ and its edge. The remaining graph $T'$ is a tree on $n$ vertices, so $L(T') \ge B(T')$. Let $p$ be the neighbor of $\ell$. Putting $\ell$ back raises the degree of $p$ by one and changes no other degree.

- If $\deg_{T'}(p) = 0$, then $T'$ is the single vertex $p$, and $T$ is one edge with $L(T) = 2$ and $B(T) = 0$.
- If $\deg_{T'}(p) = 1$, then $p$ stops being a leaf and $\ell$ becomes one, so $L$ and $B$ are unchanged.
- If $\deg_{T'}(p) = 2$, then $p$ has degree $3$ in $T$, so $L$ and $B$ each increase by $1$.
- If $\deg_{T'}(p) \ge 3$, then $p$ was already counted in $B$, and only $L$ increases.

In every case $L(T) \ge B(T)$. $\blacksquare$

The edge count gives a sharper statement directly. In a tree on $n \ge 2$ vertices every degree is at least 1, and the degrees sum to $2(n - 1)$, so $\sum_v (\deg(v) - 2) = -2$. Each leaf contributes $-1$ and each degree-2 vertex $0$. Hence

$$
L(T) = 2 + \sum_{\deg(v) \ge 3} (\deg(v) - 2),
$$

which is at least $2 + B(T)$. In the example above, $b$ is the only vertex of degree at least 3, and $L = 2 + (3 - 2) = 3$, matching the leaves $d$, $e$ and $f$.

## Two-Out-of-Three Property

Any graph $G$ on $n$ vertices satisfying two of the following properties must satisfy the third, and is therefore a tree:

- $G$ is connected
- $G$ is acyclic
- $G$ has $n - 1$ edges

**Proof**: if $G$ is connected and acyclic, it is a tree, and it has $n - 1$ edges by the [[#Edge Count|edge count]].

If $G$ is acyclic with $k$ components, each component is a tree, so $G$ has $n - k$ edges. With $n - 1$ edges, $k = 1$ and $G$ is connected.

If $G$ is connected with $n - 1$ edges, repeatedly delete an edge that lies on a cycle. Deleting such an edge keeps $G$ connected, since the rest of the cycle still joins its endpoints. The process ends at a tree, which has $n - 1$ edges, so no edge was deleted and $G$ was already acyclic. $\blacksquare$

To test whether a graph is a tree, we can count its edges and check either connectivity or acyclicity with a single [[algorithms/graphs/BFS|BFS]] or [[algorithms/graphs/DFS|DFS]] traversal. If the edge count is checked first, the traversal runs on $n - 1$ edges and takes $O(n)$ time.

> [!warning] One property alone is not enough
> A two-component forest is acyclic without being connected. A triangle plus an isolated vertex has $|V| - 1$ edges and still contains a cycle.

## Related notes

- [[algorithms/graphs/graphs-intro|graph fundamentals]]
- [[algorithms/graphs/BFS|breadth-first search]]
- [[algorithms/graphs/DFS|depth-first search]]
- [[algorithms/graphs/connected-components|connected components]]
- [[algorithms/practice/graphs-and-trees|Graphs and Trees Problems]]
- [[reference/cheatsheets/algorithms/graphs|Graph Theory]]
