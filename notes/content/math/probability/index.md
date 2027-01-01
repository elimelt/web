---
title: "Probability"
category: Mathematics
tags:
  - probability
date: 2026-12-30
authors:
  - elimelt
status: evergreen
description: "Nineteen notes on probability for computer science, following UW's CSE 312 and extending it: counting, conditional probability, expectation, concentration bounds, estimation, Markov chains and differential privacy."
sources:
  - title: "UW CSE 312, Foundations of Computing II"
    url: https://courses.cs.washington.edu/courses/cse312/
    type: course
---

These notes cover probability for computer science: counting, conditional probability, random variables, concentration, estimation, Markov chains and differential privacy. They follow the order of [CSE 312](https://courses.cs.washington.edu/courses/cse312/), the University of Washington's course on probability for computing, and add proofs, measured data and topics the course leaves out. Each part can be read alone and links to the parts it uses.

The prerequisites are sums, logarithms and, from part 9 on, basic calculus. Code is in Python.

## Counting and conditional probability

1. [[math/probability/counting-and-shuffles|Counting and fair shuffles]]: permutations, combinations and inclusion-exclusion, and a proof that a common shuffling algorithm is biased.
2. [[math/probability/birthday-problem|The birthday problem]]: the probability that random IDs collide, and how Git chooses the length of an abbreviated commit hash.
3. [[math/probability/bayes-theorem|Conditional probability and Bayes' theorem]]: odds and likelihood ratios, conditional independence, the Monty Hall problem and Simpson's paradox, with flaky tests as the main example.
4. [[math/probability/independence|Independence and perfect secrecy]]: pairwise and mutual independence, the one-time pad, and secret sharing.

## Expectation and variance

5. [[math/probability/linearity-of-expectation|Linearity of expectation]]: Buffon's needle, the average cost of quicksort, and a randomized algorithm for maximum cut.
6. [[math/probability/geometric-and-exponential-distributions|Geometric and exponential distributions]]: memorylessness, hazard rates, weighted sampling, and the coupon collector problem.
7. [[math/probability/poisson-distribution|The Poisson distribution]]: counts of rare events, and tests for whether a cluster of events is larger than chance predicts.
8. [[math/probability/variance-and-covariance|Variance and covariance]]: which errors averaging removes, control variates, linear prediction, and regression to the mean.

## Sums and concentration

9. [[math/probability/densities|Probability densities and change of variables]]: continuous random variables, inverse transform sampling, and the normal distribution.
10. [[math/probability/central-limit-theorem|The central limit theorem]]: a full proof, the rate of convergence, and cases where the theorem does not apply.
11. [[math/probability/concentration-inequalities|Concentration bounds]]: Markov, Chebyshev, Chernoff and Hoeffding, with the rules for means and variances in one table.
12. [[math/probability/high-dimensional-vectors|Random vectors in high dimensions]]: concentration of length and angle, and random projections that preserve distances.
13. [[math/probability/rare-events|Rare events and KL divergence]]: importance sampling for probabilities near $10^{-10}$, and the relation between Chernoff's bound and KL divergence.

## Estimation and testing

14. [[math/probability/maximum-likelihood|Maximum likelihood estimation]]: estimates and their standard errors, Fisher information, and misspecified models.
15. [[math/probability/bayesian-inference|Bayesian inference and Thompson sampling]]: Beta priors for an unknown rate, and choosing between options while learning their rates.
16. [[math/probability/martingales|Martingales and stopping rules]]: why repeated checks of an A/B test inflate its false positive rate, and tests that stay valid when checked at any time.

## Markov chains and privacy

17. [[math/probability/markov-chains|Markov chains and mixing times]]: stationary distributions, coupling, and mixing times for card shuffles, caches and PageRank.
18. [[math/probability/markov-chain-monte-carlo|Markov chain Monte Carlo]]: the Metropolis algorithm, applied to a substitution cipher, and convergence diagnostics.
19. [[math/probability/differential-privacy|Differential privacy]]: randomized response, the geometric mechanism, composition, and privacy budgets.

## Reference

- [[math/probability/distributions|Distributions reference]]: formulas, means, variances and sampling code for each distribution.
- [[math/probability/bootstrap|The bootstrap]]: error bars from resampling the data, their coverage, paired comparisons, and the unit to resample.
- [[math/probability/problems|Problems]]: forty problems with worked solutions, grouped by part.

<details>
<summary>Which CSE 312 lecture goes with which part</summary>

The table covers five quarters between winter 2024 and autumn 2026. The order of topics differs slightly between them.

| In the course | Here |
| --- | --- |
| Counting, binomial coefficients, inclusion-exclusion, pigeonhole, discrete probability | [[math/probability/counting-and-shuffles\|1]], [[math/probability/birthday-problem\|2]] |
| Conditional probability, Bayes, independence, cryptography | [[math/probability/bayes-theorem\|3]], [[math/probability/independence\|4]] |
| Random variables, expectation, linearity | [[math/probability/linearity-of-expectation\|5]] |
| Variance, covariance, joint distributions, conditional expectation | [[math/probability/variance-and-covariance\|8]] |
| Binomial, geometric, Poisson, exponential | [[math/probability/geometric-and-exponential-distributions\|6]], [[math/probability/poisson-distribution\|7]], [[math/probability/distributions\|reference]] |
| Continuous random variables | [[math/probability/densities\|9]] |
| Normal distribution, central limit theorem, polling | [[math/probability/central-limit-theorem\|10]] |
| Markov, Chebyshev, Chernoff, union bound | [[math/probability/concentration-inequalities\|11]] |
| Maximum likelihood | [[math/probability/maximum-likelihood\|14]] |
| Markov chains, PageRank | [[math/probability/markov-chains\|17]] |
| Differential privacy | [[math/probability/differential-privacy\|19]] |
| Bloom filters, distinct elements, MinHash | [[algorithms/probabilistic/index\|Probabilistic data structures]] |
| Information theory | [[systems/networks/0-foundation/information-theory\|Information theory in networks]] |

Parts 12, 13, 15, 16 and 18 are beyond all five schedules.

</details>
