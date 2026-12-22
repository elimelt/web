---
title: The Locality Principle
aliases:
  - systems-research/locality-principle
  - systems/research/locality-principle
category: Systems Research
tags:
  - os
  - operating-system
  - systems
  - virtual-memory
  - paging
  - lru
  - caching
  - paper-notes
date: 2025-03-05
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: "Notes on Denning's 2005 retrospective on thrashing and the working set model, and on how locality of reference became a general design principle for memory systems."
sources:
  - title: The Locality Principle, Peter J. Denning, Communications of the ACM 48(7), 2005
    url: https://dl.acm.org/doi/10.1145/1070838.1070856
    type: paper
  - title: Author's PDF
    url: https://denninginstitute.com/pjd/PUBS/CACMcols/cacmJul05.pdf
    type: paper
---

Early virtual memory systems could collapse under load. Peter J. Denning defines this thrashing as "the collapse of system throughput triggered by making the multiprogramming level too high." Once memory is full of active working sets, each added program takes frames from the others. Every program faults more often, and the processor idles while requests queue at the paging device.

Denning recounts in [The Locality Principle](https://dl.acm.org/doi/10.1145/1070838.1070856) (CACM, July 2005) how a regularity found while explaining thrashing became a principle. Programs tend to cluster their references in small subsets of their pages for extended intervals, moving between subsets from time to time. The working set model turned this tendency, locality of reference, into a memory management policy, and it later became a design principle for caches and storage hierarchies.

## Thrashing as a load problem

Denning notes that thrashing "seemed to have nothing to do with the choice of replacement policy." Suppose memory holds 100 frames and each program's working set is 30 pages. Three programs need 90 frames and run with few faults. A fourth raises demand to 120 frames, which no replacement policy fits in 100 frames, and each program then faults on pages another has just evicted.

## Phases and transitions

Denning treats a program's memory demand as a measurable property of its own reference behavior, independent of the memory it is given. Spirn and Denning's 1970s measurements found that behavior best described as phases and transitions. In a long phase, references fall within a small locality set. A short transition then moves them to a new set. In Denning's account, loops and modules with private data cluster references in time, and arrays and other data structures cluster them in space.

A program therefore spends long stretches touching only a few of its pages, and keeping just those pages resident costs little. Because the set in use changes slowly, the recent past predicts the near future, and every cache relies on that prediction.

## The working set

The working set $W(t, T)$ is the set of pages a process referenced in the interval of length $T$ preceding time $t$. It measures which pages the current locality holds. Time is the process's virtual time, counted in its own memory references, so time spent descheduled does not shrink the window. Implementations approximate $W$ by periodically reading and resetting page table use bits.

We can follow a phase change through a reference string with $T = 4$:

```text
t     1  2  3  4  5  6  7  8  9  10
page  a  b  a  c  b  a  d  e  d  e
```

At $t = 6$ the window holds references 3 to 6, so $W = \{a, b, c\}$. At $t = 8$, $W = \{a, b, d, e\}$, and at $t = 10$, $W = \{d, e\}$. The size grows briefly during the transition. Pages of the old locality stay in the window until $T$ references pass without them.

The working set policy keeps each active working set resident and releases a page once it has gone $T$ references without use. Like LRU, it ranks pages by recency. LRU gives a process a fixed number of frames, while the working set policy gives it a number that varies with its recent behavior.

The scheduler prevents thrashing with feedback on the multiprogramming level. It activates a program only if its working set fits in free memory and deactivates one when the active working sets exceed memory. In Denning's words, "Thrashing would be impossible with a working set policy." The same policy appears as an operating system mechanism in [[systems/operating-systems/memory/paging#working-set-model|virtual memory and paging]].

By 1980 the definition had been generalized. Object $x$ is in the locality set at time $t$ if its distance $D(x, t) \le T$. Time since the last reference gives the working set. Spatial distances such as network hops extend the rule to web caches and edge servers.

## Evidence

The paper is a retrospective and cites earlier work rather than presenting new measurements. Belady's 1966 study found LRU "consistently the best performer among those tested." Experiments through the 1970s led Denning to conclude that working set management "with a single system-wide window size is as close to optimal as can practically be realized." That result is tied to the workloads measured then.

On a modern trace, the fault curve in [[systems/operating-systems/memory/page-faults|How the Operating System Handles Page Faults]] has the predicted shape, with faults dropping steeply once the frames cover the working set.

## Assumptions and limits

The model assumes that pages are reused. A sequential scan of a large file references each page once, so caching it only displaces pages that will be reused. Denning notes that IBM disk controllers use LRU but do not cache records from sequential file accesses.

The working set overstates demand during transitions, as in the example. Prieve and Fabry's VMIN looks ahead at future references. It has the same fault sequence but a lower space-time cost at transitions.

Use-bit sampling also measures the working set only to the resolution of the sampling interval.

## Open questions

- Can an adversary exploit systems designed around the common case of locality, forcing worst-case access patterns to cause a denial of service?
- Is designing for high-throughput sequential reads at odds with designing for locality, or can one system serve both?

## Sources

- [The Locality Principle](https://dl.acm.org/doi/10.1145/1070838.1070856), Peter J. Denning, Communications of the ACM 48(7), July 2005
- [Author's PDF at the Denning Institute](https://denninginstitute.com/pjd/PUBS/CACMcols/cacmJul05.pdf)
- [The Working Set Model for Program Behavior, CACM 1968](https://doi.org/10.1145/363095.363141)

## Related notes

- [[systems/operating-systems/memory/paging|Virtual Memory and Paging]]
- [[systems/research/os-and-virtualization/barrelfish|The Multikernel]]
- [[systems/research/design-principles/hints-for-computer-system-design|Hints for Computer System Design]]
