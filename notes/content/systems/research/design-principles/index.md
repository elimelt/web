---
title: System Design Principles
category: Systems Research
tags:
  - systems research
  - design
  - locality
  - papers
date: 2026-12-06
updated: 2026-12-22
status: evergreen
description: "Index of the essays on general principles of system design: Lampson's hints and Denning's locality principle."
authors:
  - elimelt
  - claude-opus-5-5
---

Lampson's hints and Denning's locality retrospective are both written by authors reflecting on systems they built or studied. Each states a rule that recurs across systems of different kinds, together with the conditions under which it holds. Lampson's 1983 paper collects slogans drawn from systems such as the Alto and groups them by the goal they serve: functionality, speed and fault tolerance. Denning's 2005 retrospective traces locality of reference from an explanation of thrashing in paged virtual memory to a general principle for memory systems.

Lampson treats caching as a general technique. Locality is the property of reference streams that makes a cache effective, and the two papers meet at that point, though either can be read first. The working set model that Denning describes is developed as an operating system mechanism in [[systems/operating-systems/memory/paging|virtual memory and paging]].

## Notes

- [[systems/research/design-principles/hints-for-computer-system-design|Hints for Computer System Design]]: notes on Lampson's paper with lecture discussion, centered on his formulation of caching and hints and on the main design slogans.
- [[systems/research/design-principles/locality-principle|The Locality Principle]]: review of Denning's account of thrashing, the working set model, and how locality of reference became a design principle beyond virtual memory.

## Related sections

- [[systems/research/methods/index|Research methods]] for how the paper notes are read and written
- [[systems/research/os-and-virtualization/index|Operating systems and virtualization papers]]
