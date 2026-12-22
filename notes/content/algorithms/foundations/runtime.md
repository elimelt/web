---
title: Measuring Algorithm Efficiency with Asymptotic Notation
aliases:
  - algorithms/runtime
category: Algorithms
tags:
  - time complexity
  - asymptotic notation
  - efficiency
date: 2024-03-29
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: The definitions of O, Omega and Theta, worked on one quadratic, the relative growth of polynomial, logarithmic, exponential and factorial functions, and the definition of an efficient algorithm as one with polynomial worst-case running time.
sources:
  - title: Kleinberg and Tardos, Algorithm Design, chapter 2
    url: https://www.cs.princeton.edu/~wayne/kleinberg-tardos/
    type: book
  - title: Cormen, Leiserson, Rivest and Stein, Introduction to Algorithms, 4th ed., chapter 3
    url: https://mitpress.mit.edu/9780262046305/introduction-to-algorithms/
    type: book
---

Two algorithms can be compared without benchmarking them. Running time is roughly proportional to the number of simple operations performed, so we count those operations as a function of the input size $n$.

Different inputs of the same size can take different numbers of steps. Worst-case analysis defines $T(n)$ as the largest number of steps taken on any input of size $n$.

Asymptotic notation classifies such functions by their growth rate, disregarding constant factors and the values of the function below some threshold $n_0$. $O$, $\Omega$ and $\Theta$ express upper, lower and tight bounds.

## O-Notation

Given two functions $f(n)$ and $g(n)$, we say that $f(n)$ is $O(g(n))$ if there exist positive constants $c$ and $n_0$ such that $0 \leq f(n) \leq c \cdot g(n)$ for all $n \geq n_0$.

This is often written $f(n) = O(g(n))$, although $O(g(n))$ is a set of functions.

## Omega-Notation

Given two functions $f(n)$ and $g(n)$, we say that $f(n)$ is $\Omega(g(n))$ if there exist positive constants $c$ and $n_0$ such that $0 \leq c \cdot g(n) \leq f(n)$ for all $n \geq n_0$.

The constant $c$ must be positive. With $c = 0$ the inequality holds for every nonnegative $f$, and the bound would say nothing.

## Theta-Notation

Given two functions $f(n)$ and $g(n)$, we say that $f(n)$ is $\Theta(g(n))$ if there exist positive constants $c_1$, $c_2$, and $n_0$ such that $0 \leq c_1 \cdot g(n) \leq f(n) \leq c_2 \cdot g(n)$ for all $n \geq n_0$.

Equivalently, $f(n)$ is $\Theta(g(n))$ exactly when it is both $O(g(n))$ and $\Omega(g(n))$.

> [!abstract] The three bounds
>
> | Notation | Role | For all $n \ge n_0$ |
> | --- | --- | --- |
> | $O(g)$ | upper bound | $f(n) \le c \cdot g(n)$ |
> | $\Omega(g)$ | lower bound | $f(n) \ge c \cdot g(n)$ |
> | $\Theta(g)$ | tight bound | both, with separate $c$ |

## Worked example

Take $f(n) = 3n^2 + 10n + 5$. For the upper bound, $10n + 5 \le n^2$ once $n \ge 11$, so $f(n) \le 4n^2$ for all $n \ge 11$. At $n = 10$ the inequality fails, since $105 > 100$. For the lower bound, $f(n) \ge 3n^2$ for all $n \ge 1$. Hence $f(n)$ is $\Theta(n^2)$ with $c_1 = 3$, $c_2 = 4$ and $n_0 = 11$.

The constants are not unique. Bounding each lower-order term by a multiple of $n^2$ gives $f(n) \le 3n^2 + 10n^2 + 5n^2 = 18n^2$ for all $n \ge 1$, the same bound with $c_2 = 18$ and $n_0 = 1$. An upper bound need not be tight either; $f(n)$ is also $O(n^3)$, which says less than $\Theta(n^2)$.

## Common Bounds

Logarithms grow slower than every polynomial $n^\epsilon$ with $\epsilon > 0$, and every polynomial grows slower than every exponential $b^n$ with $b > 1$.

### Polynomial

$$
a_0 + a_1n + \ldots + a_kn^k \in \Theta(n^k)
$$

This holds when $a_k > 0$, since the leading term dominates, as in the [[#Worked example|worked example]]. The condition is needed because the definitions require $f(n) \ge 0$ for large $n$.

### Logarithmic

$$
\log_a n \in \Theta(\log_b n) \text{ for all } a, b > 1
$$

A change of base alters a logarithm only by a constant factor, since $\log_a n = \frac{\log_b n}{\log_b a}$. The base is therefore omitted inside asymptotic notation, as in $O(\log n)$.

### Exponential

$$
a^n \in O(b^n) \text{ for all } 1 < a \le b
$$

The base of an exponential, unlike that of a logarithm, matters. For $a < b$, $b^n$ is not $O(a^n)$, since $b^n / a^n = (b/a)^n$ grows without bound. For example, $4^n = 2^n \cdot 2^n$ is not $O(2^n)$.

### Factorial

$$
n! \in O(n^n)
$$

Each of the $n$ factors of $n!$ is at most $n$, so $n! \le n^n$ for all $n \ge 1$.

## “Efficient” Algorithms

A single CPU core executes on the order of $10^9$ simple operations per second, and at that rate an exponential algorithm is practical only on small inputs. $2^{60}$ operations take about 37 years, and $n!$ exceeds that count at $n = 20$.

Kleinberg and Tardos define an efficient algorithm as one whose worst-case running time is polynomial in the input size, at most $c \cdot n^d$ steps for some constants $c, d > 0$. If the input size then grows by a constant factor, the running-time bound also grows by a constant factor. Doubling $n$ multiplies $c \cdot n^d$ by $2^d$, so the bound for an $n^3$ algorithm grows 8-fold on an input twice the size. A $2^n$ bound instead doubles each time $n$ increases by one.

The definition is a convention with exceptions on both sides. An $n^{100}$ algorithm is polynomial but unusable, and some exponential algorithms are fast on the inputs that occur in practice. Kleinberg and Tardos adopt it because polynomial-time algorithms for natural problems usually have small exponents, and because it makes "no efficient algorithm exists" a precise statement.

## Related notes

- [[algorithms/design-techniques/divide-and-conquer|divide and conquer]]
- [[algorithms/design-techniques/dynamic-programming|dynamic programming]]
- [[reference/cheatsheets/algorithms/intervals|interval scheduling]]
