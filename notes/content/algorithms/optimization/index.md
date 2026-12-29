---
title: Optimization and Approximation
category: Algorithms
tags:
  - optimization
date: 2026-12-06
updated: 2026-12-22
status: evergreen
description: "Two notes on proving how good an answer is without knowing the best one: covers and their floors for problems too hard to solve exactly, and linear programs, where the proof always meets the answer."
authors:
  - elimelt
  - claude-opus-5-5
---

How can you tell that an answer is the best, or close to it, if nobody has tried all the others? Both notes compute a number that no answer can beat, and then compare.

1. **[[algorithms/optimization/approximation-algorithms|Approximation algorithms]]**. Start with this one. You pick families on a map of Florentine marriages until your answer and your proof meet. On larger maps a gap may stay open, because finding the best answer is NP-hard. The note keeps it within a factor of 2, then turns to set cover, where no fixed factor is known.
2. **[[algorithms/optimization/linear-programming|Linear programming]]**. This is where such numbers come from. Multiply the rules of the problem, add them up, and you have a limit on every answer. When there is a best answer, the best limit equals it, and the multipliers say what each rule is worth to you. This note has more algebra, and also covers the simplex method.

You may have met the idea in **[[algorithms/graphs/network-flows|Network flow]]**, where a flow and a cut of the same size prove each other best. If your objective is curved and not straight, go to **[[math/optimization/index|Optimization]]** in the math notes.
