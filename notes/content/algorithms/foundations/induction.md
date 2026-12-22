---
title: Mathematical Induction and Pigeonhole Principle Proofs
aliases:
  - algorithms/induction
category: Algorithms
tags:
  - induction
  - pigeonhole principle
  - proof techniques
date: 2024-03-29
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
sources:
  - title: UW CSE 311, Strong induction (lecture 16)
    url: https://courses.cs.washington.edu/courses/cse311/20au/lecture/16-strong-induction-b.pdf
    type: slides
  - title: Duke CompSci 230, Recitation 12, Induction on graphs (build-up vs shrink-down)
    url: https://courses.cs.duke.edu/compsci230/spring20/recitations/Recitation_12___Directed_Graphs__Induction_on_Graphs.pdf
    type: notes
  - title: Chekuri, Notes on induction proofs
    url: https://chekuri.web.engr.illinois.edu/teaching/induction-notes.pdf
    type: notes
description: How a proof by induction is built from a base case, an inductive hypothesis and an inductive step, worked on the sum of the first n positive integers and on the pigeonhole principle. Strong induction is worked on the correctness of merge sort.
---

For $n = 4$, $1 + 2 + 3 + 4 = 10 = 4 \cdot 5 / 2$, as the closed form $\sum_{i=1}^{n} i = n(n + 1)/2$ predicts. Checking further values one at a time never reaches every $n$, but two finite proofs do. **Mathematical induction** proves a statement of the form $\forall n \ge n_0,\ P(n)$ by proving $P(n_0)$ and by proving that $P(n - 1)$ implies $P(n)$ for every $n > n_0$.

Together the two proofs cover every $n \ge n_0$. $P(n_0)$ holds directly, $P(n_0 + 1)$ follows from $P(n_0)$, $P(n_0 + 2)$ from $P(n_0 + 1)$, and so on.

A recursive algorithm solves an instance from solutions to smaller instances, and induction is the principal technique for proving such algorithms correct.

> [!abstract] Proof skeleton
>
> 1. Define the predicate $P(n)$ so the claim is exactly $\forall n \ge n_0,\ P(n)$.
> 2. **Base case**: prove $P(n_0)$ directly.
> 3. **Inductive hypothesis**: assume $P(n - 1)$ for an arbitrary $n > n_0$.
> 4. **Inductive step**: derive $P(n)$ from the hypothesis.

## Sum of the First n Positive Integers

**Claim**:

$$
\forall n \ge 1,\ \sum^{n}_{i = 1} i = \frac{n(n + 1)}{2}
$$

Let $P(n)$ denote the statement $\sum^{n}_{i = 1} i = \frac{n(n + 1)}{2}$.

**Base case** $P(1)$:

$$
1 = \frac{1(1 + 1)}{2}
$$

**Inductive hypothesis**: assume $P(n - 1)$ for some $n \ge 2$.

**Inductive step**: applying $P(n - 1)$ to the first $n - 1$ terms,

$$
\begin{aligned}
1 + \ldots + (n - 1) + n &= \frac{(n - 1)n}{2} + n \\
&= \frac{n^2 - n + 2n}{2} \\
&= \frac{n(n + 1)}{2}
\end{aligned}
$$

so $P(n)$ holds. $\blacksquare$

## Pigeonhole Principle

**Claim**: if $n + 1$ balls are placed into $n$ bins, some bin holds at least 2 balls.

A direct proof needs one line. If every bin held at most 1 ball, the $n$ bins would hold at most $n < n + 1$ balls.

The inductive proof is longer. Its step starts from an arbitrary instance and shrinks it to a smaller one, the direction that the warning after the proof insists on.

$P(n) :=$ *for any way to put $n + 1$ balls into $n$ bins, there exists a bin with $\ge 2$ balls.*

**Base case** $P(1)$: both balls land in the single bin, which then holds 2 balls.

**Inductive hypothesis**: assume $P(n - 1)$ holds for some $n \ge 2$.

**Inductive step**: suppose $n + 1$ balls are placed arbitrarily into bins $b_1, \ldots, b_n$. Consider $b_1$.

- If $b_1$ holds 2 or more balls, we are done.
- If $b_1$ holds exactly 1 ball, discard $b_1$ and its ball. That leaves $n$ balls in the $n - 1$ bins $b_2, \ldots, b_n$, so $P(n - 1)$ gives a bin with $\ge 2$ balls.
- If $b_1$ is empty, all $n + 1$ balls are in $b_2, \ldots, b_n$. Set one arbitrary ball aside. The remaining $n$ balls are in $n - 1$ bins, so $P(n - 1)$ gives a bin with $\ge 2$ of them, and that bin still holds at least 2 once the set-aside ball is returned. $\blacksquare$

> [!warning] The build-up error
> The inductive step must start from an arbitrary instance of size $n$ and shrink it. The pigeonhole proof takes any placement of $n + 1$ balls and discards a bin. An argument in the other direction, which extends a size $n - 1$ instance by one element, covers only the instances reachable in that way. It is a proof only if it also shows that every instance of size $n$ arises from some instance of size $n - 1$.

## Strong Induction

In **strong induction** the inductive hypothesis assumes $P(k)$ for every $k$ with $n_0 \le k < n$, not only for $k = n - 1$. The inductive step may then reduce an instance to any smaller size. Strong induction proves no more than ordinary induction does. Ordinary induction applied to $Q(n) := P(n_0) \wedge \cdots \wedge P(n)$ proves the same statements, since a strong inductive step is exactly a proof that $Q(n - 1)$ implies $Q(n)$.

**Claim**: merge sort returns every array of length $n \ge 1$ in sorted order.

Let $P(n)$ denote the statement that merge sort sorts every array of length $n$.

**Base case** $P(1)$: an array of one element is sorted, and merge sort returns it unchanged.

**Inductive hypothesis**: assume $P(k)$ for every $1 \le k < n$, for some $n \ge 2$.

**Inductive step**: merge sort splits an array of length $n$ into halves of lengths $\lfloor n/2 \rfloor$ and $\lceil n/2 \rceil$. For $n \ge 2$ both lengths are between 1 and $n - 1$, so by the hypothesis the two recursive calls return both halves sorted. Merging two sorted arrays yields a sorted array of all their elements (a separate lemma about the merge loop), so $P(n)$ holds. $\blacksquare$

For $n = 7$ the halves have lengths 3 and 4, so the step uses $P(3)$ and $P(4)$ and not the ordinary hypothesis $P(6)$.

## The General Pattern

The sum and pigeonhole proofs reduce $P(n)$ to $P(n - 1)$ by removing one element from the instance. In a recursive algorithm, the same reduction solves a problem of size $n$ from a solution of size $n - 1$. [[algorithms/design-techniques/divide-and-conquer|Divide and conquer]] instead shrinks the instance to a constant fraction of its size, and [[algorithms/design-techniques/dynamic-programming|dynamic programming]] combines solutions to several smaller subproblems. When a subproblem can be smaller than the instance by more than one element, as in merge sort, the correctness proof uses strong induction.

## Related notes

- [[algorithms/practice/graphs-and-trees|graphs and trees problems]]
- [[reference/cheatsheets/algorithms/divide-and-conquer|divide and conquer cheatsheet]]
- [[algorithms/design-techniques/divide-and-conquer|divide and conquer]]
- [[algorithms/graphs/tree-intro|trees]]
- [[algorithms/design-techniques/dynamic-programming|dynamic programming]]
- [[algorithms/graphs/DAGs|DAGs]], whose topological ordering proof shrinks a graph by removing a source vertex
