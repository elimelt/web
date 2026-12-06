---
title: Depth First Search Algorithm and Tree Properties
aliases:
  - algorithms/DFS
category: Algorithms
tags:
  - dfs
  - graph theory
  - depth first search
  - spanning trees
  - graph traversal
  - acyclic graphs
date: 2024-04-14
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Recursive and iterative DFS implementations that build the DFS tree, a proof that every non-tree edge of an undirected DFS tree joins a vertex to one of its ancestors, and how DFS detects cycles.
sources:
  - https://www.cs.princeton.edu/~wayne/kleinberg-tardos/
  - https://mitpress.mit.edu/9780262046305/introduction-to-algorithms/
  - https://docs.python.org/3/library/sys.html#sys.setrecursionlimit
---

**Depth-first search** (DFS) from a vertex $s$ explores a graph by advancing from the current vertex to an undiscovered neighbor whenever one exists, and backtracking to the previous vertex on the current path when none does. The edges along which it discovers vertices form a **DFS tree**, a spanning tree of the connected component of $s$.

With adjacency lists, DFS examines each vertex once and each adjacency list once, so it runs in $O(n + m)$ time on a graph with $n$ vertices and $m$ edges. Unlike the [[algorithms/graphs/BFS|BFS]] tree, a DFS tree has no minimum-depth guarantee, and the depth of a vertex in it need not equal its distance from the root. Its principal structural property is that, in an undirected graph, every non-tree edge joins a vertex to one of its ancestors in the tree.

## The ancestor property

**Lemma** ([Kleinberg and Tardos](https://www.cs.princeton.edu/~wayne/kleinberg-tardos/), 3.7): Let $T$ be a DFS tree of an undirected graph $G = (V, E)$. For every edge $(x, y) \in E$ that is not an edge of $T$, one of $x$ or $y$ is an ancestor of the other in $T$.

**Proof**: Without loss of generality, assume $x$ is discovered first. When $dfs(x)$ is called, $y$ is still undiscovered. The call $dfs(x)$ does not return until every neighbor of $x$ has been discovered, since it examines each neighbor and recurses on the undiscovered ones. So $y$ is discovered after $dfs(x)$ starts and before it returns. Every vertex discovered in that interval is discovered by a call nested inside $dfs(x)$, so it lies in the subtree rooted at $x$. Hence $x$ is an ancestor of $y$. $\blacksquare$

In the following example, a DFS from vertex 1 visits 1, 2, 3 and 4, backtracks to 1, and then visits 5 and 6. Solid edges are tree edges and dashed edges are the non-tree edges of $G$.

```mermaid
flowchart TD
    v1((1)) --- v2((2))
    v2 --- v3((3))
    v3 --- v4((4))
    v1 --- v5((5))
    v5 --- v6((6))
    v4 -.- v2
    v6 -.- v1

    style v1 fill:#e3f2fd,stroke:#1565c0
```

Both dashed edges join a vertex to one of its ancestors. No edge joins the subtree of 2 to the subtree of 5, and the lemma excludes any such edge.

> [!tip] Where non-tree edges can go
> BFS and DFS trees constrain non-tree edges in complementary ways. In a [[algorithms/graphs/BFS|BFS]] tree, a non-tree edge joins vertices in the same level or in adjacent levels, and it may join unrelated subtrees. In a DFS tree, a non-tree edge may span many levels, and it joins a vertex to an ancestor.

## Implementation

Both functions return the DFS tree as a map from each reached vertex to its parent (`None` for the source). The map also serves as the visited set. `G` maps each vertex to a list of its neighbors.

```python
def dfs_recursive(G, u, parent=None, f=print):
    if parent is None:
        parent = {u: None}
    f(u)
    for v in G[u]:
        if v not in parent:
            parent[v] = u
            dfs_recursive(G, v, parent, f)
    return parent

def dfs_iterative(G, src, f=print):
    parent = {}
    stack = [(src, None)]
    while stack:
        u, p = stack.pop()
        if u in parent:
            continue
        parent[u] = p
        f(u)
        for v in reversed(G[u]):
            if v not in parent:
                stack.append((v, u))
    return parent
```

The iterative version pushes neighbors in reverse so that it pops them in list order; with this, both functions visit vertices in the same order and return the same tree. A vertex can be pushed once by each discovered neighbor, so the stack holds at most $2m$ entries, and a vertex is marked visited only when it is popped. Marking vertices when they are pushed instead, as BFS does, produces a spanning tree that is not a DFS tree. On the triangle with edges $\{0,1\}$, $\{0,2\}$ and $\{1,2\}$, starting at 0, marking on push makes both 1 and 2 children of 0, and the non-tree edge $\{1,2\}$ then joins two siblings, which the lemma rules out for a DFS tree.

> [!warning] Recursion depth
> `dfs_recursive` adds a stack frame for every vertex on the current path, so on a path graph with more than about 1000 vertices it exceeds Python's default [recursion limit](https://docs.python.org/3/library/sys.html#sys.setrecursionlimit) of 1000 and raises `RecursionError`. Use `dfs_iterative` when the input can be deep.

## Uses of the DFS tree

DFS visits every vertex in the starting vertex's connected component, so it finds [[algorithms/graphs/connected-components|connected components]], as BFS does.

In an undirected graph, adding any non-tree edge to any spanning tree creates a cycle, so BFS also detects cycles in undirected graphs. The ancestor property makes the cycle easy to report: when DFS at $u$ examines an already-visited neighbor $v$ other than the parent of $u$, $v$ is an ancestor of $u$, and the cycle is the tree path from $v$ down to $u$ (the current recursion stack from $v$ to $u$) followed by the edge $(u, v)$.

In a directed graph the lemma does not hold as stated. A non-tree edge can also point from a vertex to a descendant (a forward edge) or between vertices in different subtrees (a cross edge). The edges that point to an ancestor, called back edges, are those whose head is still on the recursion stack. A directed graph has a cycle if and only if DFS finds a back edge, and in a [[algorithms/graphs/DAGs|directed acyclic graph]] the vertices in decreasing order of the time their DFS call returns form a topological ordering ([CLRS](https://mitpress.mit.edu/9780262046305/introduction-to-algorithms/), sections on depth-first search and topological sort).

## Related notes

- [[algorithms/graphs/graphs-intro|Graph fundamentals]]
- [[algorithms/graphs/BFS|breadth-first search]]
- [[algorithms/graphs/DAGs|directed acyclic graphs]]
