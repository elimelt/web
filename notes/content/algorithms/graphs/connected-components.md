---
title: Finding Connected Components in Undirected Graphs Using BFS/DFS
aliases:
  - algorithms/connected-components
category: Algorithms
tags:
  - bfs
  - dfs
  - graph theory
  - connected components
  - breadth-first search
  - depth first search
date: 2024-04-14
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: How to partition an undirected graph into connected components in O(|V| + |E|) with BFS or DFS, producing a labeling that answers path-existence queries in O(1).
sources:
  - https://www.cs.princeton.edu/~wayne/kleinberg-tardos/
  - https://doi.org/10.1145/321879.321884
---

A **connected component** of an undirected graph $G = (V, E)$ is a maximal set $C \subseteq V$ such that every two vertices of $C$ are joined by a path in $G$. The connected components $C_1, C_2, \ldots$ partition $V$.

[[algorithms/graphs/BFS|Breadth-first search (BFS)]] or [[algorithms/graphs/DFS|depth-first search (DFS)]] computes this partition in $O(|V| + |E|)$ time when $G$ is stored as adjacency lists ($O(|V|^2)$ with an adjacency matrix, since each row must be scanned in full). The result is a labeling, built once from $G$, that answers whether a path exists between two vertices $u, v \in V$ in $O(1)$ time and $O(|V|)$ space, since two vertices are connected if and only if they carry the same component label.

## Algorithm

The algorithm scans the vertices in order. Each vertex that has no label when the scan reaches it begins a new component; a BFS (or DFS) from that vertex assigns the current label to every vertex it reaches, and the label is then incremented. Each traversal remains within one component because BFS follows only edges, and it labels the whole component because BFS reaches every vertex connected to its source. The labels are stored in an array (if vertices are numbered) or a hash map.

On the following graph, the scan starts traversals at vertices 0, 3 and 5, and each traversal labels one component.

```mermaid
flowchart LR
    subgraph C0["label 0"]
        n0((0)) --- n1((1))
        n1 --- n2((2))
        n2 --- n0
    end
    subgraph C1["label 1"]
        n3((3)) --- n4((4))
    end
    subgraph C2["label 2"]
        n5((5)) --- n6((6))
    end
```

```python
from collections import deque, defaultdict

def connected_components(graph):
    a = [None] * len(graph)

    def bfs(label, src):
        q = deque([src])
        a[src] = label
        while q:
            curr = q.popleft()
            for v in graph[curr]:
                if a[v] is None:
                    a[v] = label
                    q.append(v)

    curr_label = 0
    for v in range(len(graph)):
        if a[v] is None:
            bfs(curr_label, v)
            curr_label += 1
    return a

def component_sets(G):
    comp = connected_components(G)
    component_dict = defaultdict(set)
    for v, c in enumerate(comp):
        component_dict[c].add(v)
    return list(component_dict.values())
```

On the graph above, given as the adjacency lists `[[1, 2], [0, 2], [1, 0], [4], [3], [6], [5]]`, `connected_components` returns `[0, 0, 0, 1, 1, 2, 2]` and `component_sets` returns `[{0, 1, 2}, {3, 4}, {5, 6}]`.

The label array also serves as the visited set, so every vertex enters the queue at most once over all traversals, and its adjacency list is scanned once, when it is dequeued. The lists have total length $\sum_v \deg(v) = 2|E|$, and the outer scan adds $O(|V|)$, for $O(|V| + |E|)$ in total.

A DFS version replaces the queue with a stack and is otherwise identical. Written recursively in Python it fails on large components: the default recursion limit is 1000 frames, so a path of a few thousand vertices raises `RecursionError`. An explicit stack, or BFS, avoids this.

> [!warning] Undirected graphs only
> The labeling argument relies on connectivity being symmetric. In a directed graph reachability is not symmetric, and a scan that follows only outgoing edges produces labels that depend on the scan order: with the single edge $0 \to 1$, starting at 0 gives both vertices one label, and starting at 1 gives them two. The scan computes weakly connected components when every edge is traversed in both directions. Strongly connected components are computed by other linear-time algorithms, such as Tarjan's or Kosaraju's.

## Disconnected graphs

When the solution of a graph problem decomposes over connected components, it suffices to solve the problem for connected graphs and to apply that solution separately to each connected component. For example, a graph is [[algorithms/graphs/bipartite-graphs|bipartite]] exactly when every component is, so a two-coloring BFS restarted from each unlabeled vertex, as in the scan above, decides bipartiteness for any graph.

The labeling is static. If edges are inserted over time, recomputing it costs $O(|V| + |E|)$ per insertion; a disjoint-set (union-find) structure with union by rank and path compression handles $m$ insertions and connectivity queries on $n$ vertices in $O((n + m)\,\alpha(n))$ total time, where $\alpha$ is the inverse Ackermann function ([Tarjan 1975](https://doi.org/10.1145/321879.321884)). Union-find does not support edge deletion.

## Related notes

- [[algorithms/graphs/BFS|breadth-first search]]
- [[algorithms/graphs/DFS|depth-first search]]
- [[algorithms/graphs/graphs-intro|graph fundamentals]]
- [[reference/cheatsheets/algorithms/graphs|graph theory cheatsheet]]
