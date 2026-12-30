---
title: Algorithm Foundations
category: Algorithms
date: 2026-12-06
updated: 2026-12-22
status: evergreen
description: "Notes on proof by induction, running time and asymptotic notation, stable matching, and hash tables."
authors:
  - elimelt
  - claude-opus-5-5
---

These four notes cover proof techniques, the analysis of running time, a classic matching problem and hash tables. The other **[[algorithms/index|Algorithms]]** notes use induction and O without explaining them, so read the first two before those.

1. **[[algorithms/foundations/induction|Proof by induction]]**: how the inductive step can fail, shown on a false proof about connected graphs, and why proving a stronger claim can be easier.
2. **[[algorithms/foundations/runtime|Running time]]**: step counts when the input doubles, the definitions of O, Ω and Θ, worst and average case, and polynomial time.
3. **[[algorithms/foundations/stable-matching|Stable matching]]**: the Gale-Shapley algorithm, which side it favors, and who can gain from a false list.
4. **[[algorithms/foundations/hash-tables|Hash tables]]**: why deleting a key can hide others, and a comparison of table designs, including SwissTable, the kind built into Rust and Go. Read it before **[[algorithms/probabilistic/index|Probabilistic data structures]]**.
