---
title: "Bipartite Graphs: Properties, Proofs, and Detection Algorithm"
aliases:
  - algorithms/bipartite-graphs
category: Algorithms
tags:
  - bipartite graphs
  - bfs
  - graph coloring
  - odd cycles
  - breadth-first search
date: 2024-04-14
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Definition of bipartite graphs, the equivalence between bipartiteness and having no odd cycle, and the BFS layer algorithm that tests bipartiteness in O(|V| + |E|) and returns either the two sides or an odd cycle.
sources:
  - https://www.cs.princeton.edu/~wayne/kleinberg-tardos/
---

An undirected graph is **bipartite** if its vertices can be partitioned into two sets such that every edge has one endpoint in each set.

A graph is bipartite if and only if it contains no cycle of odd length. The proof of this characterization yields a linear-time test that computes [[algorithms/graphs/BFS|BFS]] layers and checks whether any edge joins two vertices of the same layer.

## Definition

An undirected graph $G = (V, E)$ is bipartite if there exists a partition of $V$ into two sets $V_1$ and $V_2$ such that every edge in $E$ has one endpoint in $V_1$ and the other in $V_2$.

Equivalently, $G$ is bipartite when it has a proper 2-coloring: an assignment of one of two colors to each vertex such that no edge joins two vertices of the same color. The two color classes are exactly $V_1$ and $V_2$.

```mermaid
flowchart LR
    subgraph V1["V1"]
        a((a))
        b((b))
    end
    subgraph V2["V2"]
        x((x))
        y((y))
        z((z))
    end
    a --- x
    a --- y
    b --- y
    b --- z

    style a fill:#e3f2fd,stroke:#1565c0
    style b fill:#e3f2fd,stroke:#1565c0
    style x fill:#fde8c8,stroke:#c80
    style y fill:#fde8c8,stroke:#c80
    style z fill:#fde8c8,stroke:#c80
```

Bipartite graphs arise when the vertices are of two kinds and edges join only vertices of different kinds, for example machines and jobs in scheduling, or companies and applicants in [[algorithms/foundations/stable-matching|stable matching]]. Some problems admit simpler algorithms on bipartite graphs than on general graphs. Maximum matching in a bipartite graph, for example, [[algorithms/graphs/network-flows#Bipartite maximum matching|reduces to maximum flow]]. The same gap separates 2-coloring from 3-coloring. Deciding whether a graph has a proper 2-coloring takes linear time (see [[#Algorithm]]), while deciding whether it has a proper 3-coloring is NP-complete (Kleinberg and Tardos, §8.7).

## Odd-Length Cycles

**Lemma**: If $G$ is bipartite, then it does not contain an odd-length cycle.

**Proof**: Fix a proper 2-coloring of $G$. Walking around any cycle, the colors must alternate, so returning to the start vertex after $k$ steps requires $k$ to be even. An odd cycle therefore admits no proper 2-coloring, and a bipartite $G$ cannot contain one. $\blacksquare$

**Lemma**: Let $G$ be a connected graph, and let $L_0, \ldots, L_k$ be the layers produced by $BFS(s)$. Then exactly one of the following holds:

1. No edge of $G$ joins two nodes of the same layer, and $G$ is bipartite.
2. An edge of $G$ joins two nodes of the same layer, and $G$ contains an odd cycle (and is thus not bipartite).

**Proof**: The endpoints of any edge lie in the same or [[algorithms/graphs/BFS#Difference in levels|adjacent BFS layers]]. In case 1 no edge lies within a layer, so every edge joins adjacent layers, and coloring even layers one color and odd layers the other gives a proper 2-coloring.

In case 2, let $(x, y)$ be an edge with $L(x) = L(y)$, and let $z$ be the lowest common ancestor of $x$ and $y$ in the BFS tree. The tree paths from $z$ to $x$ and from $z$ to $y$ have the same length, say $k$, because $x$ and $y$ lie in the same layer, and they share no vertex other than $z$, because $z$ is the lowest common ancestor. Those two paths plus the edge $(x, y)$ therefore form a cycle of length $2k + 1$, which is odd. $\blacksquare$

In the following instance of case 2 with $k = 2$, the tree paths $z, p, x$ and $z, q, y$ and the same-layer edge $(x, y)$ form a cycle of length 5.

```mermaid
flowchart TD
    z((z)) --- p((p))
    z --- q((q))
    p --- x((x))
    q --- y((y))
    x -.- y

    style x fill:#f9d0d0,stroke:#c00
    style y fill:#f9d0d0,stroke:#c00
```

> [!abstract] Characterization
> A graph is bipartite if and only if it contains no odd-length cycle. The first lemma gives the forward direction. The second gives the converse for connected graphs, and applying it per [[algorithms/graphs/connected-components|component]] covers the general case, since a graph is bipartite exactly when every component is.

## Algorithm

**Problem**: Given a graph $G$, output `true` if it is bipartite, `false` otherwise.

Run BFS from any vertex (repeating per connected component) and record each vertex's layer. Then scan every edge. If some edge joins two vertices in the same layer, output `false`. Otherwise output `true`, and the even/odd layers give the two sides of the partition. Correctness follows from the second lemma of [[#Odd-Length Cycles]], and the runtime is the BFS runtime plus an edge scan, $O(|V| + |E|)$.

The proof of that lemma is constructive, so a `false` answer can carry a certificate as cheaply as a `true` one. Keep each vertex's BFS parent. For a same-layer edge $(x, y)$, climb from $x$ and $y$ one parent at a time in lockstep; both walks are at the same depth, so they first meet at the lowest common ancestor $z$, and the two walks joined at $z$ and closed by $(x, y)$ are the odd cycle. The climb visits at most $|V|$ vertices, so the bound stays $O(|V| + |E|)$. A self-loop $(x, x)$ is reported as the cycle $[x]$ of length 1.

The function below takes `G` as a dict mapping each vertex to a list of its neighbors, with every edge listed in both directions. It returns the side (0 or 1) of each vertex, or the vertices of an odd cycle in order.

```python
from collections import deque

def two_color(G):
    layer, parent = {}, {}
    for s in G:
        if s in layer:
            continue
        layer[s], parent[s] = 0, None
        q = deque([s])
        while q:
            u = q.popleft()
            for v in G[u]:
                if v not in layer:
                    layer[v], parent[v] = layer[u] + 1, u
                    q.append(v)
    for x in G:
        for y in G[x]:
            if layer[x] == layer[y]:
                return False, odd_cycle(parent, x, y)
    return True, {v: layer[v] % 2 for v in G}

def odd_cycle(parent, x, y):
    left, right = [x], [y]
    while left[-1] != right[-1]:  # meet at the LCA z
        left.append(parent[left[-1]])
        right.append(parent[right[-1]])
    return left + right[-2::-1]   # x .. z .. y
```

On the 5-cycle example in [[#Odd-Length Cycles]], BFS from `z` puts `x` and `y` in layer 2, and the certificate is the cycle $x, p, z, q, y$:

```python
>>> G = {"z": ["p", "q"], "p": ["z", "x"], "q": ["z", "y"],
...      "x": ["p", "y"], "y": ["q", "x"]}
>>> two_color(G)
(False, ['x', 'p', 'z', 'q', 'y'])
```

## Related notes

- [[algorithms/graphs/BFS|breadth-first search]]
- [[algorithms/graphs/connected-components|connected components]]
- [[algorithms/graphs/network-flows|network flows]]
- [[algorithms/graphs/graphs-intro|graph fundamentals]]
