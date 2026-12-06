---
title: Breadth First Search Pattern
aliases:
  - algorithms/patterns/BFS
category: Algorithms
tags:
  - breadth-first search
  - graph algorithms
  - graph traversal
  - shortest-path
  - connected components
date: 2024-04-14
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: draft
description: Why BFS visits vertices in order of shortest-path distance, a reusable queue template with parent pointers and multiple sources, and how to recognize problems on implicit graphs that reduce to it.
sources:
  - title: Kleinberg and Tardos, Algorithm Design, Sections 3.2 and 3.4
    url: https://www.cs.princeton.edu/~wayne/kleinberg-tardos/
    type: book
  - title: Cormen et al., Introduction to Algorithms, 4th ed., Section 20.2
    url: https://mitpress.mit.edu/9780262046305/introduction-to-algorithms/
    type: book
---

**Breadth-first search** (BFS) visits the vertices reachable from a start vertex $s$ in nondecreasing order of their distance from $s$, where the distance of a vertex is the number of edges on a shortest path from $s$ to it. Every vertex at distance $i$ is visited before any vertex at distance $i + 1$.

As a pattern, BFS applies whenever a problem asks for the fewest steps between two states and every step has the same cost. Shortest paths in unweighted graphs, connected components and bipartiteness testing all follow from the level-by-level visit order. The runtime analysis and the structure of the BFS tree are in [[algorithms/graphs/BFS|Breadth First Search Algorithm Implementation and Analysis]].

## Why a queue gives levels

BFS keeps discovered vertices in a first-in, first-out queue. The start vertex is enqueued first, and when a vertex is dequeued, its undiscovered neighbors are enqueued. Every vertex at distance $1$ enters the queue before any vertex at distance $2$, and so on, so each vertex is first discovered along a shortest path from $s$.

## Level sets

The traversal can be described by level sets of vertices. Let $s$ be the start vertex and define

$$
L_0 = \{s\}
$$

$$
\begin{aligned}
L_i = {} & \{ v : (u, v) \in E \text{ for some } u \in L_{i-1} \} \\
& \setminus (L_0 \cup L_1 \cup \cdots \cup L_{i-1})
\end{aligned}
$$

Each level $L_i$ is exactly the set of vertices at distance $i$ from $s$. The proof is by induction on $i$; the case $i = 0$ holds because only $s$ is at distance $0$. Suppose that for every $j < i$, $L_j$ is the set of vertices at distance $j$.

- A vertex $v \in L_i$ has an edge from a vertex of $L_{i-1}$, so its distance is at most $i$. It is not in any earlier level, so by the hypothesis its distance is not less than $i$.
- A vertex $v$ at distance $i$ has a predecessor on a shortest path at distance $i - 1$, which lies in $L_{i-1}$. Since $v$ is at distance $i$, it is in no earlier level, so $v \in L_i$.

In the graph below, the levels are the distance classes around $s$. The edge between $a$ and $b$ joins two vertices of $L_1$, which is the condition a bipartiteness check detects: with $s$ it closes the odd cycle $s, a, b$.

```mermaid
flowchart LR
    subgraph L0
        s((s))
    end
    subgraph L1
        a((a))
        b((b))
    end
    subgraph L2
        c((c))
        d((d))
    end
    s --- a
    s --- b
    a --- b
    a --- c
    b --- c
    b --- d
```

## Template

The function below takes the start vertices and a function returning the neighbors of a vertex, so it runs unchanged on an adjacency list or on a graph that is never stored.

```python
from collections import deque

def bfs(sources, neighbors):
    dist = {s: 0 for s in sources}
    parent = {s: None for s in sources}
    q = deque(sources)
    while q:
        u = q.popleft()
        for v in neighbors(u):
            if v not in dist:          # mark when enqueued
                dist[v] = dist[u] + 1
                parent[v] = u
                q.append(v)
    return dist, parent

def path(parent, t):
    out = []
    while t is not None:
        out.append(t)
        t = parent[t]
    return out[::-1]
```

Three details matter.

1. A vertex is marked (added to `dist`) when it is enqueued, so it enters the queue at most once. Marking it only when it is dequeued lets it enter once for every edge into it scanned before then, which on a complete graph puts $\Theta(|E|)$ entries in the queue instead of $|V|$.
2. `parent` records the edge along which each vertex was discovered. Following it back from a target gives a shortest path, because each parent is one level closer to the sources.
3. With several sources, all start at distance $0$, and `dist[v]` is the distance from $v$ to the nearest source. This equals a single-source BFS from an added vertex joined to every source, minus one, so one pass replaces a BFS per source, for example to find the distance from each cell of a maze to its nearest exit.

With adjacency lists, the running time is $O(|V| + |E|)$ over the vertices and edges reached.

## Implicit graphs

Many BFS problems never mention a graph. The vertices are states, the edges are the allowed moves, and `neighbors` generates the moves on demand, as with the open cells of a grid maze or the configurations of a puzzle.

For example, find the fewest moves from $1$ to $10$ when a move replaces $x$ by $x + 1$ or $2x$. Both moves increase $x$, so states above $10$ can be discarded and the graph has at most $10$ vertices. BFS from $1$ produces the levels $\{1\}$, $\{2\}$, $\{3, 4\}$, $\{5, 6, 8\}$ and $\{7, 9, 10\}$, so the answer is $4$, and the parent pointers give $1, 2, 4, 5, 10$.

```python
def moves(x):
    return [y for y in (x + 1, 2 * x) if y <= 10]

dist, parent = bfs([1], moves)
dist[10], path(parent, 10)   # (4, [1, 2, 4, 5, 10])
```

> [!tip] Recognition cues
> The problem asks for a minimum number of steps, moves or hops; every step has the same cost; and the moves out of a state can be listed. The cost of BFS is then proportional to the number of states and moves it reaches, so bounding the state space, as the cap at $10$ does above, bounds the running time.

> [!warning] Weights break the guarantee
> BFS orders vertices by edge count, not by path weight. On a weighted graph the first path BFS finds can carry more total weight than a path with more edges, so shortest paths with nonnegative weights are computed with Dijkstra's algorithm instead.

## What it solves

- Shortest paths in unweighted graphs, directed or undirected, and on implicit graphs of states.
- [[algorithms/graphs/connected-components|Connected components]] of an undirected graph, by running BFS from every unvisited vertex.
- [[algorithms/graphs/bipartite-graphs|Bipartiteness]] of an undirected graph. Run BFS in each component; the graph is bipartite if and only if no edge joins two vertices of the same level, and the levels colored by parity are then the two sides.

## Related notes

- [[algorithms/graphs/BFS|Breadth First Search Algorithm Implementation and Analysis]]
- [[algorithms/graphs/DFS|Depth First Search Algorithm and Tree Properties]]
- [[reference/cheatsheets/algorithms/graphs|Graph Theory]]
- [[algorithms/practice/sliding-window|Sliding Window Pattern]]
