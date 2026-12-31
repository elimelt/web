---
title: Graphs and Trees Problem Notes
aliases:
  - algorithms/problems/graphs-and-trees
category: Algorithms
tags:
  - graphs
  - proofs
date: 2024-04-14
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: needs-review
archive: true
description: An inductive proof that a tree has at least as many leaves as vertices of degree at least 3, with the exact count that the handshake lemma gives, and a proof by contradiction that a graph with n vertices and at least n edges has a cycle.
sources:
  - https://www.cs.princeton.edu/~wayne/kleinberg-tardos/
---

A tree with at least two vertices has at least two more leaves than vertices of degree at least $3$, and the handshake lemma gives the exact count. Problem 1 asks only for the weaker statement that no tree has fewer leaves than vertices of degree at least $3$, proved by [[algorithms/foundations/induction|induction]]. A [[algorithms/graphs/tree-intro|tree]] is a connected graph with no cycles, and a leaf is a vertex of degree $1$.

Problem 2 is a proof by contradiction that a graph with $n \ge 1$ vertices and at least $n$ edges contains a cycle. Both proofs remove leaves from a tree. A tree with at least two vertices has a leaf, because an endpoint of a longest path has no neighbor besides the next vertex on the path. Another neighbor would either extend the path or close a cycle. Removing a leaf from a tree leaves a tree, since no path between two other vertices passes through a vertex of degree $1$, and deleting an edge cannot create a cycle.

<span id="problem-1"></span>

## Problem 1: Leaves and vertices of degree at least 3

Let $G$ be a tree. Use induction to prove that the number of leaves of $G$ is at least the number of vertices of degree at least $3$ in $G$.

#### Solution

Write $L(G)$ for the number of leaves of $G$ and $B(G)$ for the number of vertices of degree at least $3$.

$P(n)$: every tree $G$ with $n$ vertices satisfies $L(G) \ge B(G)$.

**Base case, $P(1)$.** A tree with one vertex has no leaves and no vertices of degree at least $3$, so $0 \ge 0$.

**Inductive step.** Assume $P(k)$ holds for some $k \ge 1$, and let $G = (V, E)$ be a tree with $|V| = k + 1 \ge 2$. Choose a leaf $l$ of $G$ and let $p$ be its only neighbor. Removing $l$ and the edge $(l, p)$ gives a tree $G'$ with $k$ vertices, and by the induction hypothesis, $L(G') \ge B(G')$. Only the degree of $p$ changes, and the cases follow the degree of $p$ in $G'$.

**Case 0**: $p$ has degree $0$ in $G'$. Then $G$ is a single edge, and $L(G) = 2$, $B(G) = 0$. This case occurs only when $k = 1$.

**Case 1**: $p$ has degree $1$ in $G'$. Then $p$ is a leaf of $G'$ and has degree $2$ in $G$, so $G$ has the leaf $l$ in place of the leaf $p$, and $L(G) = L(G')$. The degree of $p$ goes from $1$ to $2$, so $B(G) = B(G')$.

**Case 2**: $p$ has degree $2$ in $G'$. Then $p$ has degree $3$ in $G$. $G$ gains the leaf $l$ and the vertex $p$ of degree $3$, so $L(G) = L(G') + 1$ and $B(G) = B(G') + 1$.

**Case 3**: $p$ has degree at least $3$ in $G'$. Then $p$ is counted in both $B(G')$ and $B(G)$, so $B(G) = B(G')$, while $L(G) = L(G') + 1$.

In every case $L(G) - B(G) \ge L(G') - B(G') \ge 0$, so $P(k + 1)$ holds.

#### An exact count

The bound is not tight. Each edge contributes $1$ to the degree of each of its two endpoints, and the degrees of any graph therefore sum to twice the number of edges (the handshake lemma). A tree with $n \ge 2$ vertices has $n - 1$ edges and no vertex of degree $0$, so

$$
\sum_{v \in V} (\deg v - 2) = 2(n - 1) - 2n = -2.
$$

Each leaf contributes $-1$ to the sum and each vertex of degree $2$ contributes $0$, which gives

$$
L(G) = 2 + \sum_{\deg v \ge 3} (\deg v - 2).
$$

Every term of the sum is at least $1$, so $L(G) \ge B(G) + 2$, with equality exactly when no vertex has degree above $3$. The star $K_{1,3}$ (one center joined to three leaves) has $L = 3$ and $B = 1$; the star $K_{1,5}$ has $L = 5 = 2 + (5 - 2)$ and $B = 1$.

<span id="problem-2"></span>

## Problem 2: A graph with at least as many edges as vertices has a cycle

Let $G$ be a simple [[algorithms/graphs/graphs-intro|graph]] with $n \ge 1$ vertices and at least $n$ edges. Show that $G$ has a cycle. (The condition $n \ge 1$ is needed: the empty graph has $0 \ge 0$ edges and no cycle.)

#### Solution

Suppose for the sake of contradiction that $G$ has no cycles. Then each connected component of $G$ is a tree, so $G$ is a forest.

A tree with $m$ vertices has $m - 1$ edges, since $m - 1$ leaf removals, each deleting one vertex and one edge, reach a single vertex ([[algorithms/graphs/tree-intro|full proof]]). If the components of $G$ have $n_1, \ldots, n_k$ vertices, with $k \ge 1$ because $n \ge 1$, then the total number of edges is

$$
\sum_{i=1}^{k}(n_i - 1) = \left(\sum_{i=1}^{k} n_i\right) - k = n - k \le n - 1.
$$

But $G$ has at least $n$ edges, which contradicts this bound. Therefore $G$ contains a cycle.

[[algorithms/graphs/DFS|Depth-first search]] finds such a cycle. In an undirected graph, an edge from the current vertex to a visited vertex other than its DFS parent leads to an ancestor, and it closes a cycle with the tree path between them.

## Related notes

- [[algorithms/graphs/graphs-intro|Graph Fundamentals]]
- [[algorithms/graphs/tree-intro|Tree Properties and Proof of Edge Count]]
- [[reference/cheatsheets/algorithms/graphs|Graph Theory]]
- [[algorithms/foundations/induction|Mathematical Induction]]
- [[algorithms/graphs/DFS|Depth First Search]]
- [[algorithms/index|Algorithms]]
