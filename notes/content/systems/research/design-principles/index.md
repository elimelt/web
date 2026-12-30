---
title: System Design Principles
category: Software Engineering
tags:
  - system-design
date: 2026-12-06
updated: 2026-12-22
status: evergreen
description: "Notes on two papers about design principles, Lampson's hints for computer system design and Denning's locality principle, with the background each one assumes."
authors:
  - elimelt
  - claude-opus-5-5
---

These notes cover two papers on principles that apply to many kinds of system. Both apply to caches: Denning explains why a small cache is enough, and Lampson how to handle contents that are out of date.

- [[systems/research/design-principles/hints-for-computer-system-design|Hints for Computer System Design]]: Butler Lampson's slogans of 1983 and the reasoning that several of them share. It covers where a system may use information that is fast and sometimes wrong, and what has to check it. It needs only some experience of building programs, so it is the one to read first.
- [[systems/research/design-principles/locality-principle|The Locality Principle]]: Peter Denning's explanation of why throughput collapsed on early computers with virtual memory when they ran too many programs, and why a better eviction policy doesn't prevent it. It assumes familiarity with page faults, which [[systems/operating-systems/memory/paging|paging]] explains.

A related principle from networking, [[systems/research/networking/end-to-end-arguments-in-sys-design|the end-to-end argument]], concerns where in a system a check belongs.
