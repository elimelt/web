---
title: Divide and Conquer Algorithms
aliases:
  - cheatsheets/algorithms/divide-and-conquer
category: Reference
tags:
  - divide and conquer
  - master-theorem
  - root-finding
  - selection
date: 2024-04-28
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: The master theorem, bisection root finding and median-of-medians selection, with proof sketches and small worked examples.
sources:
  - https://www.cs.princeton.edu/~wayne/kleinberg-tardos/
  - https://people.eecs.berkeley.edu/~vazirani/algorithms/chap2.pdf
  - https://doi.org/10.1016/S0022-0000(73)80033-9
---

The running time of a divide and conquer algorithm satisfies a recurrence, such as $T(n) = 2T(\frac{n}{2}) + cn$ for merge sort. [[algorithms/design-techniques/divide-and-conquer|Divide and Conquer Examples and Analysis]] has Python implementations and a full induction proof for bisection.

## Master Theorem

Given any recurrence of the form $T(n) = a T(\frac{n}{b}) + c n^k$ for all $n > b$, with constants $a > 0$, $b > 1$, $c > 0$, $k \ge 0$, and $T(n) = O(1)$ for $n \le b$, we have:

- If $a > b^k$, then $T(n) = \Theta(n^{\log_b a})$
- If $a < b^k$, then $T(n) = \Theta(n^k)$
- If $a = b^k$, then $T(n) = \Theta(n^k \log n)$

Comparing $a$ with $b^k$ is the same as comparing $\log_b a$ with $k$, which is how [Dasgupta, Papadimitriou and Vazirani (Theorem 2.2)](https://people.eecs.berkeley.edu/~vazirani/algorithms/chap2.pdf) state it.

- **Proof sketch**: level $i$ of the recursion tree has $a^i$ subproblems of size $n/b^i$, so it does $a^i \cdot c(n/b^i)^k = c n^k (a/b^k)^i$ work, and there are $\log_b n$ levels. The total is a geometric series with ratio $r = a/b^k$.
  - $r < 1$: the root dominates, giving $\Theta(n^k)$.
  - $r > 1$: the $a^{\log_b n} = n^{\log_b a}$ leaves dominate.
  - $r = 1$: each of the $\log_b n$ levels does $c n^k$ work.
- **Examples**:
  - Binary search, $T(n) = T(\frac{n}{2}) + c$: $a = 1 = 2^0$, so $\Theta(\log n)$.
  - Merge sort, $T(n) = 2T(\frac{n}{2}) + cn$: $a = 2 = 2^1$, so $\Theta(n \log n)$.
  - Karatsuba multiplication, $T(n) = 3T(\frac{n}{2}) + cn$: $a = 3 > 2^1$, so $\Theta(n^{\log_2 3}) \approx \Theta(n^{1.585})$.

The theorem requires every subproblem to have the same size $n/b$. Recurrences with unequal splits, such as the one for [[#kth Smallest Element|selection]], are solved directly from the recursion tree.

## Root Finding

Given a continuous function $f$ and two points $a < b$ such that $f(a) \cdot f(b) < 0$, there exists a root of $f$ in the interval $\lbrack a, b \rbrack$ by the **intermediate value theorem**. The root may be irrational, so we approximate it to an arbitrary precision $\epsilon$ and return a point within $\epsilon$ of some root.

- **Algorithm**: $Bisect(a, b, \epsilon)$, assuming the orientation $f(a) \le 0 \le f(b)$ (flip the comparison otherwise)
  - If $b - a < \epsilon$, $a$ is a suitable approximation
  - Otherwise, calculate the midpoint $m = (a + b)/2$
  - If $f(m) \le 0$ then return $Bisect(m, b, \epsilon)$
  - else return $Bisect(a, m, \epsilon)$
- **Proof sketch**: each call preserves the invariant $f(a) \le 0 \le f(b)$, so $\lbrack a, b \rbrack$ always contains a root. When the algorithm stops, $b - a < \epsilon$, so $a$ lies within $\epsilon$ of that root.
- **Time**: after $i$ calls the interval has length $(b - a)/2^i$, so the algorithm evaluates $f$ exactly $\lfloor \log_2 \frac{b - a}{\epsilon} \rfloor + 1$ times, which is $O(\log \frac{b - a}{\epsilon})$. Scanning every width-$\epsilon$ subinterval takes $O(\frac{b - a}{\epsilon})$.
- **Example**: $f(x) = x^2 - 2$ on $\lbrack 1, 2 \rbrack$ with $\epsilon = 0.01$. Since $\log_2 100 \approx 6.64$, bisection evaluates $f$ 7 times and returns $1.4140625$, which is $1.5 \times 10^{-4}$ below $\sqrt{2}$.

## kth Smallest Element

Given a list $S$ of $n$ numbers and an integer $1 \le k \le n$, return the $k$th smallest element of $S$. Sorting solves this in $O(n \log n)$ time. The median-of-medians algorithm of [Blum, Floyd, Pratt, Rivest and Tarjan (1973)](https://doi.org/10.1016/S0022-0000(73)80033-9) solves it in $O(n)$ worst-case time.

- **Algorithm**: $f(S, k)$
  - If $|S| \le 5$, sort $S$ and return its $k$th element
  - Split $S$ into $\lceil \frac{n}{5} \rceil$ groups of at most $5$ and take the median of each group
  - Recursively select the median $w$ of those $\lceil \frac{n}{5} \rceil$ medians
  - Partition $S$ into $S_{<}, S_{=}, S_{>}$, the elements less than, equal to and greater than $w$
  - If $k \le |S_{<}|$, recurse on $f(S_{<}, k)$
  - Else, if $k \le |S_{<}| + |S_{=}|$, return $w$
  - Else, recurse on $f(S_{>}, k - |S_{<}| - |S_{=}|)$
- **Proof sketch**: at least half of the $\lceil \frac{n}{5} \rceil$ group medians are $\le w$, and each such full group contributes three elements $\le w$ (its median and the two below it). Discounting the group containing $w$ and a possibly short last group, at least $3(\lceil \frac{1}{2} \lceil \frac{n}{5} \rceil \rceil - 2) \ge \frac{3n}{10} - 6$ elements are $\le w$, and symmetrically at least as many are $\ge w$. Either recursive call therefore sees at most $\frac{7n}{10} + 6$ elements.
- **Time**: $T(n) \le T(\lceil \frac{n}{5} \rceil) + T(\frac{7n}{10} + 6) + O(n)$. Since $\frac{1}{5} + \frac{7}{10} = \frac{9}{10} < 1$, level $i$ of the recursion tree does at most about $(\frac{9}{10})^i cn$ work, and the levels sum to $O(n)$.
- **Why groups of 5**: with groups of 3 the same argument gives only $T(n) \le T(\frac{n}{3}) + T(\frac{2n}{3}) + O(n)$. The fractions sum to $1$, every level does $\Theta(n)$ work, and the bound is $O(n \log n)$.

Choosing the pivot uniformly at random instead (quickselect) gives expected $O(n)$ time with a smaller constant, but $\Theta(n^2)$ time in the worst case ([DPV §2.4](https://people.eecs.berkeley.edu/~vazirani/algorithms/chap2.pdf)).

## Related

- [[algorithms/design-techniques/divide-and-conquer|Divide and Conquer Examples and Analysis]]
- [[algorithms/foundations/runtime|Algorithm Efficiency and Asymptotic Notation]]
- [[algorithms/optimization/approximation-algorithms|Approximation Algorithms]]
- [[algorithms/design-techniques/dynamic-programming|Dynamic Programming]]
- [[algorithms/design-techniques/greedy-algorithms|Greedy Algorithms]]
- [[reference/cheatsheets/algorithms/graphs|Graph Theory]]
- [[reference/cheatsheets/algorithms/intervals|Interval Scheduling/Partitioning]]
