---
title: Hints for Computer System Design
aliases:
  - systems-research/hints-for-computer-system-design
  - systems/research/hints-for-computer-system-design
category: Systems Research
tags:
  - systems
  - scaling
  - review
  - paper
  - caching
date: 2025-01-06
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: "Notes on Lampson's 1983 hints paper, read with lecture discussion. They center on his formulation of caching and hints and on the main design slogans."
sources:
  - title: Hints for Computer System Design (SOSP 1983)
    url: https://www.microsoft.com/en-us/research/wp-content/uploads/2016/02/acrobat-17.pdf
    type: paper
  - title: Hints and Principles for Computer System Design (2020)
    url: https://www.microsoft.com/en-us/research/publication/hints-and-principles-for-computer-system-design-3/
    type: paper
---

Butler Lampson describes a cache as a store of $[f, x, f(x)]$ triples, keyed on $f$ and $x$, so that $f(x)$ is looked up instead of recomputed. A memory hierarchy is one case of it, and the formulation applies well beyond memory.

The formulation is one heuristic among many in [Hints for Computer System Design](https://www.microsoft.com/en-us/research/wp-content/uploads/2016/02/acrobat-17.pdf) (SOSP 1983). Lampson summarizes each with a slogan, illustrates it with examples from systems such as the Alto, and groups the slogans under the goals of functionality, speed and fault tolerance. Successful systems repeat a small set of themes, and the paper names many of them.

My reading is combined with lecture discussion. The lecture proposed approximation as a missing axis, and Lampson's 2020 revision, [Hints and Principles for Computer System Design](https://www.microsoft.com/en-us/research/publication/hints-and-principles-for-computer-system-design-3/), lists it among its main techniques.

## Lampson's formulation of caching

When $f$ is not functional, it can return different results for the same argument. A cached entry can then go stale and must be invalidated or updated. Updating depends on an inexpensive function $g$ such that

$$
f(x + \Delta) = g(x, \Delta, f(x))
$$

In Lampson's example, $x$ is an array, $f$ its sum, and $\Delta$ a write of $v$ at index $i$, so $g = f(x) - x[i] + v$. Take $x = [3, 5, 9]$ with cached sum 17. Writing 2 at index 1 gives $17 - 5 + 2 = 14$. The update takes two operations whatever the array length, compared with 999 additions to resum 1000 elements.

Hardware caches store $[\text{Fetch}, \text{address}, \text{contents}]$ triples. Fetch is not functional, since a Store changes its result, so stores must update or invalidate entries.

Interactive systems should organize the cache so that a small change invalidates few entries. The Bravo editor caches each displayed line, and an edit invalidates only the lines it overlaps.

A cache too small for its active entries thrashes, so its size should adapt to the hit rate.

### Hints

A hint saves a computed result as a cache entry does, but it may be wrong. It must be checked against the truth before any unrecoverable action.

In the Alto file system, each sector's label is the truth. Directory entries and page maps are hints, checked when used and rebuilt by scanning the disk if wrong. [[systems/networks/2-direct-links/multiple-access|Ethernet]] treats an idle carrier as a hint that the channel is free, and a collision shows the hint was wrong.

## Difficulty of system design

Compared with an algorithm, a system's requirements are less precise and change more. It has many internal interfaces, and its measure of success is unclear. The lecture added that the components a system builds on are often poorly designed themselves.

## Interface design

An interface should be simple, complete and admit a small, fast implementation, and these requirements conflict. Of the interface hints, I found these the most useful.

- **Do one thing at a time, and do it well.** Don't promise more than the implementation can deliver. Costs compound: six layers each 50% slower than reasonable make the top $1.5^6 \approx 11$ times too slow.
- **Get it right.** Abstraction can hide cost. One commercial `FindNamedField` ran in $O(n^2)$ time by looping over an $O(n)$ `FindIthField`.
- **Make it fast, rather than general or powerful.** Slow, powerful operations charge every client for power few use. RISC machines outran the VAX on the same hardware.
- **Use procedure arguments**, such as a filter procedure instead of a pattern language. Lampson's Spy, which checked untrusted patches before installing them in the supervisor, anticipates the Linux eBPF verifier.
- **Leave it to the client**, when passing control back and forth is inexpensive. Unix pipelines follow this hint, and the [[systems/research/os-and-virtualization/exokernel|Exokernel]] applies it as far as possible.
- **Keep basic interfaces stable.** LLVM, whose C++ API changes between releases, is a counterexample.
- **Keep a place to stand** when an interface must change, such as a compatibility package or virtual machine that runs old software on a new system.

## Implementation

Plan to throw one away. A first implementation of anything new is for learning.

Keep secrets of the implementation, though each hidden assumption is one a client cannot exploit for performance.

Handle normal and worst cases separately. The normal case must be fast, and caches and hints are special treatment for it. The worst case must make progress, and Lampson judges one crash a week a small price for 20% better performance.

## Speed

If in doubt, split resources in a fixed way rather than sharing them. Dedicated resources are faster and more predictable, at the cost of more total capacity. Lampson's examples are registers and floating-point coprocessors. GPUs and Google's TPU are current instances.

Safety first: avoid disaster rather than seek an optimum. Lampson's rule of thumb is to keep demand for any resource below two-thirds of capacity unless the load is well characterized.

## Reliability

Error recovery must happen [[systems/research/networking/end-to-end-arguments-in-sys-design|end to end]]. Checks at lower levels only improve performance.

Make actions atomic or restartable. An atomic action completes or has no effect. A restartable (idempotent) action can be partially repeated without changing the result. Storing a value is restartable, and incrementing a counter is not.

Log updates. An append-only log is inexpensive to write, easy to keep valid across a crash, and easy to replicate. Replay requires each entry to be a deterministic update procedure with value arguments.

## Further reading

- [DPDK](https://github.com/DPDK/dpdk), kernel-bypass networking that leaves packet processing to the client

## Sources

- [Hints for Computer System Design](https://www.microsoft.com/en-us/research/wp-content/uploads/2016/02/acrobat-17.pdf), Butler Lampson, SOSP 1983.
- [Hints and Principles for Computer System Design](https://www.microsoft.com/en-us/research/publication/hints-and-principles-for-computer-system-design-3/)

## Related notes

- [[systems/research/networking/end-to-end-arguments-in-sys-design|End-to-End Arguments in System Design]]
- [[systems/operating-systems/kernels-and-processes/1-introductions|What Is an Operating System?]]
- [[systems/research/design-principles/locality-principle|The Locality Principle]]
