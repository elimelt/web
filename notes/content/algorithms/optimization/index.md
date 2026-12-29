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

- [[algorithms/optimization/approximation-algorithms|Approximation algorithms]] is the one to start with. You choose families on a map of Florentine marriages until your answer and your proof meet. Finding the best answer is NP-hard in general, so on larger maps a gap may stay open. The note shows how to keep it within a factor of 2, and what happens to that factor in a harder problem.
- [[algorithms/optimization/linear-programming|Linear programming]] shows where such numbers come from. Multiply the rules of the problem, add them up, and you have a limit on every answer. When there is a best answer, the best limit always equals it, and the multipliers say what each rule is worth to you.

The second has more algebra. It also covers the simplex method, and how to write a problem as a linear program in the first place.

You may have met the idea already: a [[algorithms/graphs/network-flows|flow and a cut]] of the same size prove each other best. When the objective is curved, not straight, the place to go is [[math/optimization/index|continuous optimization]].
