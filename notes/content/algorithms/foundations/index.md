---
title: Algorithm Foundations
category: Algorithms
date: 2026-12-06
updated: 2026-12-22
status: evergreen
description: "Notes on proof by induction, running time and asymptotic notation, stable matching, hash tables, multiplicative hashing and bit mixers."
authors:
  - elimelt
  - claude-opus-5-5
---

The other **[[algorithms/index|Algorithms]]** notes use induction and O notation without explaining them. The first two notes below introduce both.

1. **[[algorithms/foundations/induction|Proof by induction]]**: how an inductive step can fail, with a false proof about connected graphs, and why a stronger claim can be easier to prove.
2. **[[algorithms/foundations/runtime|Running time]]**: step counts when the input doubles, the definitions of O, Ω and Θ, worst and average case, and polynomial time.
3. **[[algorithms/foundations/stable-matching|Stable matching]]**: the Gale-Shapley algorithm, which side it favors, and which side can gain from false lists.
4. **[[algorithms/foundations/hash-tables|Hash tables]]**: why deleting a key can hide others, and a comparison of table designs, including SwissTable, which Rust and Go use. Read it before **[[algorithms/probabilistic/index|Probabilistic data structures]]**.
5. **[[algorithms/foundations/multiplicative-hashing|Multiplicative hashing]]**: where the constant `0x9e3779b9` comes from, why the top bits of the product are used, and which keys it spreads badly.
6. **[[algorithms/foundations/bit-mixers|Bit mixers]]**: how shifts, XORs and multiplications turn a counter or a key into random-looking bits, and where the constants of SplitMix64 and MurmurHash3 come from.
