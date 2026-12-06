---
title: Breadth First Search Algorithm Implementation and Analysis
aliases:
  - algorithms/BFS
category: Algorithms
tags:
  - bfs
  - graph traversal
  - shortest paths
  - graph theory
  - complexity analysis
  - bipartite graphs
date: 2024-04-03
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: BFS pseudocode and Python implementations, the O(|V| + |E|) runtime analysis, and proofs that BFS levels differ by at most one across any edge and equal shortest path distances.
sources:
  - title: Kleinberg and Tardos, Algorithm Design, Section 3.2
    url: https://www.cs.princeton.edu/~wayne/kleinberg-tardos/
    type: book
  - title: Cormen et al., Introduction to Algorithms
    url: https://mitpress.mit.edu/9780262046305/introduction-to-algorithms/
    type: book
---

**Breadth-first search** (BFS) from a source vertex $s$ of a graph $G = (V, E)$ visits every vertex reachable from $s$ in nondecreasing order of its distance from $s$, where the distance of $v$ is the number of edges on a shortest path from $s$ to $v$.

The search proceeds in levels. Level 0 contains $s$, level 1 contains the neighbors of $s$, and level $i + 1$ contains the vertices first discovered from vertices of level $i$. Two structural facts follow from this order: in an undirected graph the levels of adjacent vertices differ by at most one, and in any graph the level of a vertex equals its shortest path distance from $s$.

## Core idea

A vertex is in one of three states during BFS:

- **Undiscovered**: the vertex has not been seen yet.
- **Discovered**: the vertex has been seen, but its neighbors have not been explored yet.
- **Explored**: the vertex has been seen and its neighbors have been explored.

BFS holds discovered vertices in a queue, so vertices leave the queue in the order in which they were discovered. The queue never holds more than two consecutive levels ([[#Queue invariant]]).

```text
BFS(G, s):
  mark all vertices as undiscovered

  mark s as discovered
  q = queue({s})
  while q is not empty:
    u = poll(q)
    for each edge (u, v) in G:
      if v is undiscovered:
        mark v as discovered
        add v to q
    mark u as explored
```

## Analysis

Marking every vertex undiscovered takes $O(|V|)$. A vertex is marked discovered when it is enqueued, so it enters the queue at most once and the while loop runs at most $|V|$ times. With the graph stored as adjacency lists, processing $u$ scans its $\deg(u)$ incident edges once. In an undirected graph the degrees sum to $2|E|$ (in a directed graph the out-degrees sum to $|E|$), so the total work is

$$
O(|V|) + O\left(\sum_{v \in V} \deg(v)\right) = O(|V| + |E|).
$$

With an adjacency matrix, each neighbor scan reads a row of length $|V|$, giving $O(|V|^2)$.

## Structure of the BFS tree

1. $BFS(s)$ visits a vertex $v$ if and only if there is a path from $s$ to $v$.
2. Edges into then-undiscovered vertices form a tree rooted at $s$ (the **BFS spanning tree**).
3. Level $i$ of the tree contains exactly the vertices $v$ such that the shortest path from $s$ to $v$ has $i$ edges.
4. If $G$ is undirected, every non-tree edge connects vertices in the same level or adjacent levels.

The following BFS from $s$ on a small graph exhibits all four facts. Solid edges are tree edges and dashed edges are the non-tree edges of $G$; each dashed edge joins two vertices of the same level or of adjacent levels.

```mermaid
flowchart TD
    subgraph L0["Level 0"]
        s((s))
    end
    subgraph L1["Level 1"]
        a((a))
        b((b))
    end
    subgraph L2["Level 2"]
        c((c))
        d((d))
        e((e))
    end
    s --- a
    s --- b
    a --- c
    a --- d
    b --- e
    a -.- b
    c -.- d
    b -.- d

    style s fill:#e3f2fd,stroke:#1565c0
```

> [!tip] Non-tree edges never skip a level
> If an edge joined level $i$ to level $i + 2$ or deeper, the deeper endpoint would have been discovered, at level $i + 1$ at most, while the level-$i$ endpoint was processed. [[#Difference in levels]] makes this precise. The same-level case is exactly what the [[algorithms/graphs/bipartite-graphs|bipartiteness test]] looks for, since a same-level edge closes an odd cycle.

### Queue invariant

Let $L(v)$ be the level of vertex $v$: $L(s) = 0$, and when processing $u$ discovers $v$, $L(v) = L(u) + 1$.

**Claim**: at every point, the levels of the queued vertices, read from front to back, have the form $i, \ldots, i, i + 1, \ldots, i + 1$ for some $i$ (either run may be empty).

**Proof**: by induction on queue operations. Initially the queue is $(s)$. When $u$ with $L(u) = i$ is removed from the front, every vertex left in the queue has level $i$ or $i + 1$, and each vertex that $u$ discovers is appended at the back with level $i + 1$. $\blacksquare$

### Difference in levels

**Claim**: if $G$ is undirected and $x$ is reachable from $s$, then for every edge $(x, y)$,

$$
|L(x) - L(y)| \le 1.
$$

**Proof**: Suppose $L(x) = i$. By symmetry of the edge, assume $x$ is removed from the queue before $y$. Consider the iteration that processes $x$.

Case 1: $y$ is still undiscovered. Processing $x$ discovers $y$ along the edge, so $L(y) = i + 1$.

Case 2: $y$ is already discovered. Then $y$ is still in the queue, and by the [[#Queue invariant]] every queued vertex has level $i$ or $i + 1$.

In both cases $|L(x) - L(y)| \le 1$. $\blacksquare$

In a directed graph an edge $(x, y)$ can lead from a deep level back to a shallow one. Only $L(y) \le L(x) + 1$ holds, and the next proof uses nothing more.

### Levels are shortest path distances

**Claim**: for every vertex $v$ reachable from $s$, $L(v)$ equals the length of the shortest path from $s$ to $v$.

**Proof**: Let $l(v)$ be the length of the shortest path from $s$ to $v$.

$L(v) \ge l(v)$: the tree path from $s$ to $v$ is a real path in $G$ with $L(v)$ edges, and the shortest path is at least as short.

$L(v) \le l(v)$: let $s = v_0, v_1, \ldots, v_k = v$ be a shortest path, so $k = l(v)$. Each consecutive pair $(v_i, v_{i+1})$ is an edge, so $L(v_{i+1}) \le L(v_i) + 1$. Starting from $L(v_0) = 0$ and applying this along the path, $L(v_k) \le k$.

Together, $L(v) = l(v)$. $\blacksquare$

With edge weights, a path with more edges can be shorter, so weighted shortest paths need Dijkstra's algorithm.

## Implementation

```python
from collections import deque

def bfs(graph, start):
    visited = set()
    queue = deque([start])
    visited.add(start)
    while queue:
        vertex = queue.popleft()
        print(vertex)
        for neighbor in graph[vertex]:
            if neighbor not in visited:
                visited.add(neighbor)
                queue.append(neighbor)
```

A generator that also yields the level of each vertex follows. Without the visited set the traversal does not terminate if a cycle is reachable, and in an undirected graph a single edge suffices.

```python
from collections import deque

def level_order_traversal(graph, start):
    visited = {start}
    queue = deque([(start, 0)])
    while queue:
        vertex, level = queue.popleft()
        yield vertex, level
        for neighbor in graph[vertex]:
            if neighbor not in visited:
                visited.add(neighbor)
                queue.append((neighbor, level + 1))
```

To recover a shortest path, record the vertex that discovered each vertex. These parent pointers are the tree edges of fact 2, and by [[#Levels are shortest path distances]] the tree path to the target is a shortest path.

```python
from collections import deque

def shortest_path(graph, start, target):
    parent = {start: None}
    queue = deque([start])
    while queue:
        u = queue.popleft()
        if u == target:
            path = []
            while u is not None:
                path.append(u)
                u = parent[u]
            return path[::-1]
        for v in graph[u]:
            if v not in parent:
                parent[v] = u
                queue.append(v)
    return None  # target unreachable
```

## Related notes

- [[algorithms/practice/bfs-pattern|BFS pattern]]
- [[algorithms/graphs/graphs-intro|Graph fundamentals]]
- [[algorithms/graphs/DFS|depth-first search]]
- [[algorithms/graphs/connected-components|connected components]]
- [[algorithms/graphs/bipartite-graphs|bipartite graphs]]
