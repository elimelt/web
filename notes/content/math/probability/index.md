---
title: "Probability"
category: Mathematics
tags:
  - probability
date: 2026-12-30
authors:
  - elimelt
status: evergreen
description: "Notes on probability for people who write programs: counting, evidence, waiting, noise, estimates, chains and privacy. They cover the ground of UW's CSE 312 and go on from there, with the proofs, real data and programs you can run."
sources:
  - title: "UW CSE 312, Foundations of Computing II"
    url: https://courses.cs.washington.edu/courses/cse312/
    type: course
---

A shuffle that isn't fair, a test that fails for no reason, a hash that repeats, an experiment that was looked at too often: each of these goes wrong in a way that can be worked out on paper. These notes work them out. Each is built on one idea, starts from something a program does, and proves what it claims or says where the proof is.

The order follows [CSE 312](https://courses.cs.washington.edu/courses/cse312/), the University of Washington's course on probability for computing. The examples and proofs are chosen for these notes, and most parts go well past the course. The later parts are being added as they are finished.

## What can happen

1. [[math/probability/counting-and-shuffles|Counting and fair shuffles]]. Count the ways a random program can run, and see that a common shuffle can't be fair, whatever its random numbers. Start here if you're new to the subject.
2. [[math/probability/birthday-problem|The birthday problem]]. How long an ID has to be so that no two are alike, from the lines of Git that choose the length of a short commit name.
3. [[math/probability/bayes-rule|Bayes' rule and evidence]]. A test fails on your branch. What a rerun tells you, and why it matters how the failure reached you.
4. [[math/probability/independence|Independence and perfect secrecy]]. What XOR with fresh random bits hides, why it hides nothing the second time, and how to split a secret among people.

## Averages, waits and spread

5. [[math/probability/linearity-of-expectation|Linearity of expectation]]. Averages add even when nothing else is simple. One line gives Buffon's needle, the cost of quicksort and a good way to cut a graph.
6. [[math/probability/waiting-times|Waiting times]]. A wait that doesn't age has only one possible law. Races, draws by weight, and the time until every server has had a request follow from it.
7. [[math/probability/poisson-distribution|The Poisson distribution]]. How many of many unlikely things happen, and how to tell a cluster with a cause from the clusters that chance makes.

## Many small parts

8. [[math/probability/probability-expectation-concentration|Concentration bounds]]. How likely a value far from the average is, when you know little more than the average. It also has the rules for means and variances in one table.

## What you should know already

Sums, logarithms, and a little calculus. Code is in Python and short. The parts can be read alone, and each links to the ones it uses.

<details>
<summary>Which CSE 312 lecture goes with which part</summary>

The topics are those of five quarters between winter 2024 and autumn 2026, whose order differs a little.

| In the course | Here |
| --- | --- |
| Counting, binomial coefficients, inclusion-exclusion, pigeonhole, discrete probability | [[math/probability/counting-and-shuffles\|1]], [[math/probability/birthday-problem\|2]] |
| Conditional probability, Bayes, independence, cryptography | [[math/probability/bayes-rule\|3]], [[math/probability/independence\|4]] |
| Random variables, expectation, linearity | [[math/probability/linearity-of-expectation\|5]] |
| Binomial, geometric, Poisson, exponential | [[math/probability/waiting-times\|6]], [[math/probability/poisson-distribution\|7]] |
| Markov, Chebyshev, Chernoff, union bound | [[math/probability/probability-expectation-concentration\|8]] |
| Bloom filters, distinct elements, MinHash | [[algorithms/probabilistic/index\|Probabilistic data structures]] |
| Information theory | [[systems/networks/0-foundation/information-theory\|Information theory in networks]] |

</details>
