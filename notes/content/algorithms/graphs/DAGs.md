---
title: Topological Ordering and Properties of Directed Acyclic Graphs
aliases:
  - algorithms/DAGs
category: Algorithms
tags:
  - graph theory
  - topological sorting
  - directed acyclic graphs
  - acyclic graphs
  - proofs
date: 2024-04-14
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: The equivalence between DAGs and directed graphs that admit a topological ordering, the existence of a source vertex in every DAG, and Kahn's algorithm and reverse DFS finishing order, two linear-time methods for computing one.
sources:
  - title: Kleinberg and Tardos, Algorithm Design, chapter 3 slides
    url: https://www.cs.princeton.edu/~wayne/kleinberg-tardos/pdf/03Graphs.pdf
    type: slides
  - title: Kahn (1962), Topological sorting of large networks
    url: https://doi.org/10.1145/368996.369025
    type: paper
  - title: Tarjan (1976), Edge-disjoint spanning trees and depth-first search
    url: https://doi.org/10.1007/BF00268499
    type: paper
---

A **directed acyclic graph** (DAG) is a directed graph that contains no directed cycle.

A directed graph is a DAG if and only if its vertices can be listed in an order in which every edge points from an earlier vertex to a later one. DAGs therefore model dependency structures in which tasks must be performed in an order consistent with their dependencies, such as build systems, course prerequisites and the subproblem structure of [[algorithms/design-techniques/dynamic-programming|dynamic programming]].

## Topological Orderings

A **topological ordering** of a directed graph $G = (V, E)$ is a linear ordering $u_1, u_2, \ldots, u_n$ of its vertices such that for every directed edge $(u_i, u_j) \in E$, we have $i < j$. Laid out in topological order, every edge points rightward:

```mermaid
flowchart LR
    v1((v1)) --> v2((v2))
    v1 --> v3((v3))
    v2 --> v4((v4))
    v3 --> v4
    v3 --> v5((v5))
    v4 --> v6((v6))
    v5 --> v6
```

A DAG can have many topological orderings. In the graph above, $v_1, v_3, v_5, v_2, v_4, v_6$ is also valid, since nothing forces $v_2$ before $v_3$ or $v_5$.

**Lemma**: If $G$ has a topological ordering, then $G$ is a DAG.

**Proof**: For contradiction, assume $G$ has a topological ordering and also a cycle $v_0, v_1, \ldots, v_k, v_0$. Let $v_j$ be the vertex of the cycle that appears earliest in the topological ordering. The cycle contains an edge into $v_j$ from its predecessor on the cycle, and that predecessor appears later in the ordering than $v_j$ by choice of $v_j$. That edge points backward, contradicting the definition of a topological ordering. $\blacksquare$

**Lemma**: If $G$ is a DAG, then $G$ has a source vertex, i.e. a vertex $v$ with $\mathrm{indeg}(v) = 0$.

**Proof**: Suppose for contradiction that every vertex has $\mathrm{indeg}(v) \ge 1$. Start at an arbitrary vertex and repeatedly step backward along some incoming edge. Every vertex has an incoming edge, so the walk can always continue. The graph has finitely many vertices, so the walk eventually revisits a vertex. The segment between the two visits, read in the forward direction of its edges, is a directed cycle. This contradicts $G$ being acyclic. $\blacksquare$

> [!tip] The source lemma is the basis of the algorithm
> Removing a source from a DAG leaves a DAG, so a source exists at every step until the graph is empty. [[#Kahn's algorithm]] applies this lemma repeatedly.

**Lemma**: If $G$ is a DAG, then $G$ has a topological ordering.

**Proof**: Induct on the number of vertices. One vertex is trivially ordered. For $n$ vertices, take a source $v$ (one exists by the previous lemma), and place it first. Deleting $v$ and its outgoing edges leaves a DAG on $n - 1$ vertices, which by the inductive hypothesis has a topological ordering. Appending that ordering after $v$ orders all of $G$: edges out of $v$ point forward because $v$ is first, and $v$ has no incoming edges. $\blacksquare$

## Kahn's algorithm

The inductive proof is constructive. The procedure it describes, published by Kahn (1962), repeatedly removes a source and appends it to the order. Instead of deleting vertices, it counts each vertex's incoming edges from vertices not yet ordered; a vertex whose count reaches zero has become a source, so no search for sources is needed. The graph is an adjacency dictionary that maps every vertex, sinks included, to the list of its successors.

```python
from collections import deque

def topological_sort(G):
    indegree = {v: 0 for v in G}
    for v in G:
        for u in G[v]:
            indegree[u] += 1

    S = deque(v for v in G if indegree[v] == 0)
    order = []

    while S:
        v = S.popleft()
        order.append(v)
        for u in G[v]:
            indegree[u] -= 1
            if indegree[u] == 0:
                S.append(u)

    if len(order) < len(G):
        raise ValueError("graph has a cycle")
    return order
```

Each vertex is removed once and each edge is read twice, so the runtime is $O(|V| + |E|)$.

On the graph above, the initial counts are $v_1{:}\,0$, $v_2{:}\,1$, $v_3{:}\,1$, $v_4{:}\,2$, $v_5{:}\,1$, $v_6{:}\,2$, so $S = [v_1]$. The loop then runs as follows.

| Removed | Counts that reach 0 | $S$ afterwards |
| --- | --- | --- |
| $v_1$ | $v_2$, $v_3$ | $[v_2, v_3]$ |
| $v_2$ | none ($v_4$ drops to 1) | $[v_3]$ |
| $v_3$ | $v_4$, $v_5$ | $[v_4, v_5]$ |
| $v_4$ | none ($v_6$ drops to 1) | $[v_5]$ |
| $v_5$ | $v_6$ | $[v_6]$ |
| $v_6$ | none | $[\,]$ |

The result is $v_1, \ldots, v_6$. $S$ may be a queue, a stack or a priority queue, and each choice yields a valid but possibly different ordering. The ordering is unique exactly when $S$ never holds more than one vertex, i.e. when the DAG has a directed Hamiltonian path.

If $S$ empties before every vertex is ordered, the remaining vertices induce a subgraph with no source, which by the source lemma contains a cycle. The final check therefore detects cycles.

## Reverse DFS finishing order

[[algorithms/graphs/DFS|Depth-first search]] gives a second linear-time method, described in print by Tarjan (1976). Run DFS from every unvisited vertex, recording each vertex when it **finishes** (all its outgoing edges explored). Reversing the finishing order gives a topological ordering.

```python
def topological_sort_dfs(G):
    WHITE, GRAY, BLACK = 0, 1, 2  # unvisited, on the stack, finished
    color = {v: WHITE for v in G}
    finished = []

    def visit(v):
        color[v] = GRAY
        for u in G[v]:
            if color[u] == GRAY:
                raise ValueError("graph has a cycle")
            if color[u] == WHITE:
                visit(u)
        color[v] = BLACK
        finished.append(v)

    for v in G:
        if color[v] == WHITE:
            visit(v)
    return finished[::-1]
```

**Claim**: In a DAG, for every edge $(u, v)$, $v$ finishes before $u$.

**Proof**: Consider the moment DFS examines $(u, v)$ while visiting $u$. If $v$ is gray, it is on the recursion stack below $u$, so there is a path from $v$ to $u$, and with $(u, v)$ it forms a cycle, which is impossible in a DAG. If $v$ is white, DFS visits $v$ now, and $v$ finishes before the call on $u$ returns. If $v$ is black, it has already finished. $\blacksquare$

An edge to a gray vertex is found exactly when $G$ has a cycle, which gives the cycle test. On the graph above, with successors explored in listed order, the vertices finish in the order $v_6, v_4, v_2, v_5, v_3, v_1$, which reverses to $v_1, v_3, v_5, v_2, v_4, v_6$.

## Related notes

- [[algorithms/graphs/DFS|depth-first search]]
- [[algorithms/design-techniques/dynamic-programming|dynamic programming]]
- [[algorithms/graphs/graphs-intro|graph fundamentals]]
