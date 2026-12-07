---
title: Algorithm Foundations
category: Algorithms
tags:
  - algorithms
  - proofs
  - asymptotic analysis
date: 2026-12-06
updated: 2026-12-07
status: evergreen
description: "Index of the introductory algorithms notes: proof by induction, asymptotic notation, stable matching, and hash tables."
---

The analysis of an algorithm has two parts: a proof that it is correct, most often by induction on the input size or on the number of steps taken, and a bound on its running time, stated in asymptotic notation. Stable matching is the first complete example of both, an algorithm with proofs of termination, correctness and optimality and a bound on the number of iterations. Hash tables follow, the first data structure whose cost is an expectation over the hash function.

The induction and asymptotic notation notes come first. Later notes build on them directly; the proofs in [[algorithms/graphs/tree-intro|trees]] and [[algorithms/design-techniques/divide-and-conquer|divide and conquer]] are inductive, and every running time in [[algorithms/index|algorithms]] is stated with O, Ω or Θ.

## Proof and analysis

- [[algorithms/foundations/induction|Mathematical Induction and Pigeonhole Principle Proofs]]: base case, inductive hypothesis and inductive step, worked on the sum of the first n integers and the pigeonhole principle, and strong induction applied to the correctness of merge sort.
- [[algorithms/foundations/runtime|Measuring Algorithm Efficiency with Asymptotic Notation]]: definitions of O, Ω and Θ with a worked example, the relative growth of logarithmic, polynomial and exponential functions, and efficiency defined as polynomial worst-case running time.

## A first algorithm

- [[algorithms/foundations/stable-matching|Stable Matching Algorithms and Proofs in Computer Science]]: the Gale-Shapley algorithm, proofs of termination and stability, the theorem that every proposer gets its best valid partner, incentives to misreport, behavior on random preferences, and the residency match.

## A first data structure

- [[algorithms/foundations/hash-tables|Hash Tables: Chaining, Open Addressing, and SIMD Probing]]: separate chaining, linear probing and its clustering, double hashing, deletion with tombstones or backward shift, Robin Hood and SwissTable, with probe counts and lookup times measured against Knuth's formulas.
