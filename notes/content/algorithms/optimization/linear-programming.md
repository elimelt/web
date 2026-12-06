---
title: Linear Programming Fundamentals and Applications in Optimization
aliases:
  - algorithms/linear-programming
category: Algorithms
tags:
  - linear systems
  - linear programs
  - optimization
date: 2024-08-04
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Linear systems, the geometry of linear programs and why an optimum lies at a vertex, conversion to standard form, weak duality, and LP formulations of max-flow, min-cost flow, and weighted vertex cover including the rounding 2-approximation.
sources:
  - https://doi.org/10.1007/BF02579150
---

A **linear program** (LP) is the problem of maximizing or minimizing a linear function of real variables subject to a finite set of linear equality and inequality constraints.

The constraints define the feasible region, an intersection of half-spaces, and the objective selects a point of it. Many combinatorial problems reduce to linear programming, and linear programs are solvable in polynomial time ([[#Optimal Solutions and Vertices]]).

## Linear Systems

A system of linear equations, in which every constraint is an equality, can be solved by Gaussian elimination. The solution set of such a system is either empty or an affine subspace, such as a point, a line or a plane.

A linear expression in the variables $x \in \mathbb{R}^d$ is the *inner product* of $x$ with a coefficient vector $a \in \mathbb{R}^d$:

$$
\langle a, x \rangle = a^Tx = \sum_{i=1}^d a_ix_i
$$

A **hyperplane** is the set of points $x$ such that $\langle a, x \rangle = b$ for some $b$. A **half-space** is one side of a hyperplane, $\{x : \langle a, x \rangle \le b\}$ or $\{x : \langle a, x \rangle \ge b\}$.

The intersection of finitely many half-spaces is a **polyhedron**, and a bounded polyhedron is a **polytope**. Every polyhedron is a **convex set**: it contains the line segment between any two of its points.

## Linear Programs

A linear program optimizes a linear **objective function** subject to linear constraints. For example:

$$
\begin{aligned}
&\max  & 3x_1 - 4x_3\\
&\text{s.t.} & x_1 + x_2 \le 5\\
&     & x_3 + x_1 = 4\\
&     & x_3 - x_2 \ge -5\\
&     & x_1, x_2, x_3 \ge 0\\
\end{aligned}
$$

In matrix form, the constraint vectors $a_i^T$ are the rows of an $m \times d$ matrix $A$, and the $m$ constraints $\langle a_i, x \rangle \le b_i$ become the single vector inequality $Ax \le b$, read componentwise.

## Optimal Solutions and Vertices

A point that satisfies every constraint is **feasible**. Every LP has exactly one of three outcomes: it is **infeasible** (no feasible point), **unbounded** (feasible points with arbitrarily good objective value), or it has a finite optimum that some feasible point attains.

A **vertex** of a polyhedron in $\mathbb{R}^d$ is a feasible point at which $d$ constraints with linearly independent normal vectors $a_i$ hold with equality. If the feasible region has a vertex, as it does whenever the constraints include $x \ge 0$, and the LP has a finite optimum, then some vertex is optimal (Bertsimas and Tsitsiklis, *Introduction to Linear Optimization*, Theorem 2.8). Geometrically, the level sets of the objective are parallel hyperplanes; the last one to meet the polyhedron as the value improves meets it in a face, and each face of a polyhedron with a vertex contains one.

In the example above, the equality gives $x_3 = 4 - x_1$, so the objective is $3x_1 - 4(4 - x_1) = 7x_1 - 16$, and $x_3 \ge 0$ limits $x_1$ to at most $4$. The optimum is $12$, attained at every point $(4, x_2, 0)$ with $0 \le x_2 \le 1$. This optimal set is an edge of the polyhedron, and its endpoints $(4, 0, 0)$ and $(4, 1, 0)$ are vertices.

The **simplex method** moves from vertex to adjacent vertex while the objective improves. With Dantzig's pivot rule it visits all $2^d$ vertices of a deformed $d$-dimensional cube (Klee and Minty, 1972), and no pivot rule is known to be polynomial. The ellipsoid method (Khachiyan, 1979) and interior-point methods ([Karmarkar, 1984](https://doi.org/10.1007/BF02579150)) run in time polynomial in the bit length of the input.

## Standard Form

Every linear program can be written in the following *standard form*, the convention of CLRS (Section 29.1).

$$
\begin{array}{rl}
\max & \langle c, x \rangle \\
\text{s.t.} & Ax \le b\\
~ & x \ge 0
\end{array}
$$

Four transformations reach it from any LP: negate the objective to turn a min into a max, negate a constraint to flip a $\ge$ into a $\le$, split an equality into two inequalities, and write a variable that has no sign constraint as the difference of two non-negative variables. Applying the first three,

$$
\begin{array}{rl}
\min &   y_1 - 2y_2\\
\text{s.t.} & y_1 + 2y_2 = 3\\
~ & y_1 - y_2 \ge 1\\
~ & y_1, y_2 \ge 0\\
\end{array}
$$

becomes

$$
\begin{array}{rl}
\max &   -y_1 + 2y_2\\
\text{s.t.} & y_1 + 2y_2 \le 3\\
~ & -(y_1 + 2y_2) \le -3\\
~ & -(y_1 - y_2) \le -1\\
~ & y_1, y_2 \ge 0\\
\end{array}
$$

## Duality

The **dual** of the standard-form LP has one variable $y_i$ for each primal constraint and one constraint for each primal variable:

$$
\begin{array}{rl}
\min & \langle b, y \rangle \\
\text{s.t.} & A^T y \ge c\\
~ & y \ge 0
\end{array}
$$

Every dual-feasible $y$ bounds the objective of every primal-feasible $x$ from above (**weak duality**):

$$
\langle c, x \rangle \le \langle A^T y, x \rangle = \langle y, Ax \rangle \le \langle y, b \rangle,
$$

where the first inequality uses $x \ge 0$ and $A^T y \ge c$, and the second uses $y \ge 0$ and $Ax \le b$. **Strong duality** states that when either LP has a finite optimum, so does the other, and the two optimal values are equal.

## LP Formulations

An LP formulation of a problem chooses the variables and their bounds, a linear objective and its direction, and linear equality or inequality constraints. Problems with LP formulations include two-person zero-sum games, shortest path, max-flow, bipartite matching and multi-commodity flow. The LP relaxation of an integer program, defined in [[#Weighted Vertex Cover]], is solvable in polynomial time and bounds the integer optimum (from below, for a minimization problem), and is used to analyze [[algorithms/optimization/approximation-algorithms|approximation algorithms]].

## Max-Flow

Given a graph $G = (V, E)$ with source $s$ and sink $t$, the LP has a variable $x_e$ for the flow on each edge $e$.

The LP maximizes the flow out of the source (assuming no edge enters $s$) subject to conservation at every vertex other than $s$ and $t$, capacities and non-negativity:

$$
\begin{array}{rll}
\max     & \sum_{e \text{ out of } s} x_e & ~\\
\text{s.t.}   & \sum_{e \text{ out of } v} x_e = \sum_{e \text{ into } v} x_e & \forall v \ne s, t\\
~       & x_e \le c(e) & \forall e\\
~       & x_e \ge 0 & \forall e
\end{array}
$$

The LP can have fractional optimal solutions, but with integer capacities every vertex of its feasible region is integral, so the vertex optimum that the simplex method returns is an integer flow. The constraint matrix, built from the node–arc incidence matrix of $G$ and an identity matrix, is **totally unimodular** (every square submatrix has determinant $0$ or $\pm 1$), and by Cramer's rule a vertex of such a system with integer right-hand sides is integral (Schrijver, *Theory of Linear and Integer Programming*, Chapter 19). Min-cost flow with integer data has the same property.

The dual of the max-flow LP is a fractional min-cut LP with an integral optimum, a cut separating $s$ from $t$, so the [[algorithms/graphs/network-flows|max-flow min-cut theorem]] is strong duality for this pair.

## Min-Cost Flow

Min-cost flow adds a cost $p(e)$ per unit of flow on each edge and minimizes the total cost subject to sending a required flow value $f$:

$$
\begin{array}{rll}
\min     & \sum_{e \in E} p(e) \cdot x_e & ~\\
\text{s.t.}   & \sum_{e \text{ out of } v} x_e = \sum_{e \text{ into } v} x_e & \forall v \ne s, t\\
~       & \sum_{e \text{ out of } s} x_e = f & ~\\
~       & x_e \le c(e) & \forall e\\
~       & x_e \ge 0 & \forall e
\end{array}
$$

## Weighted Vertex Cover

Given a graph $G = (V, E)$ where each vertex has a cost $c_v$, find a vertex cover $S$ minimizing $\sum_{v \in S} c_v$.

Each vertex has a variable $x_v$, intended to be $1$ if $v \in S$ and $0$ otherwise. A cover contains at least one endpoint of each edge, which is the linear constraint $x_u + x_v \ge 1$:

$$
\begin{array}{rll}
\min     & \sum_{v \in V} c_v \cdot x_v & ~\\
\text{s.t.}   & x_u + x_v \ge 1 & \forall (u, v) \in E\\
~       & 0 \le x_v \le 1 & \forall v
\end{array}
$$

With the extra restriction $x_v \in \{0, 1\}$ this is exactly weighted vertex cover, which is NP-hard, so the integer program is not solvable in polynomial time unless P = NP. Dropping the integrality restriction gives the **LP relaxation** above, which is solvable in polynomial time and whose optimum $LP^*$ satisfies $LP^* \le OPT$, since every vertex cover, written as a 0-1 vector, is a feasible LP solution.

Rounding an optimal LP solution yields a vertex cover. Let $S = \{v : x_v \ge \frac{1}{2}\}$. Every edge constraint $x_u + x_v \ge 1$ forces at least one endpoint to be $\ge \frac{1}{2}$, so $S$ is a vertex cover. Rounding at most doubles each variable, so

$$
\sum_{v \in S} c_v \le 2 \sum_{v \in V} c_v x_v = 2 \cdot LP^* \le 2 \cdot OPT
$$

which makes this a 2-approximation for weighted vertex cover.

> [!warning] The LP optimum can lie strictly below OPT
> On a triangle with unit costs, $x_v = \frac{1}{2}$ everywhere is feasible with value $\frac{3}{2}$, while the smallest vertex cover has two vertices. On $K_n$ the gap between $OPT = n - 1$ and $LP^* = \frac{n}{2}$ approaches a factor of $2$, so any analysis that bounds the output against $LP^*$ cannot prove a ratio better than $2$ for this relaxation.

## Related notes

- [[math/linear-algebra/cheatsheet|matrix theory]]
- [[math/linear-algebra/elementry-linear-algebra|linear algebra glossary]]
- [[algorithms/graphs/network-flows|network flows]]
- [[algorithms/optimization/approximation-algorithms|approximation algorithms]]
