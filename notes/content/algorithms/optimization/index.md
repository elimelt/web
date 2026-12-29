---
title: Optimization and Approximation
category: Algorithms
tags:
  - optimization
date: 2026-12-06
updated: 2026-12-22
status: evergreen
description: "Two notes on proving how good an answer is without knowing the best one: approximation algorithms, for problems too hard to solve exactly, and linear programming, where the best answer always comes with a proof."
authors:
  - elimelt
  - claude-opus-5-5
---

How can you tell that an answer is the best, or close to it, if nobody has tried all the others? Both notes compute a number that no answer can beat, and compare the answer with it.

1. **[[algorithms/optimization/approximation-algorithms|Approximation algorithms]]**. Start with this one. You pick as few points of a network as you can so that every link has one of its ends picked. Finding the fewest is NP-hard, but a quick method never needs more than twice as many. For set cover, the second problem, the factor grows with the size of the sets.
2. **[[algorithms/optimization/linear-programming|Linear programming]]**. The general way to get such a number. Multiply each rule of the problem by a suitable amount, add them up, and you have a limit on every answer. If there is a best answer, the tightest limit equals it. The note also covers the simplex method, and has more algebra.

You may have met the idea in **[[algorithms/graphs/network-flows|Network flow]]**, where a flow and a cut of the same size prove each other best. If your objective isn't linear, go to **[[math/optimization/index|Optimization]]** in the math notes.
