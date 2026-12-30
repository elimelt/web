---
title: System Design Principles
category: Software Engineering
tags:
  - system-design
date: 2026-12-06
updated: 2026-12-22
status: evergreen
description: "Two essays on principles that outlive the systems they came from: Lampson's hints and Denning's locality principle, and how they meet at the cache."
authors:
  - elimelt
  - claude-opus-5-5
---

What stays true when the machine it was learned on is gone? Two people who had built or studied many systems each wrote down their answer.

Butler Lampson's is a list of slogans, and [[systems/research/design-principles/hints-for-computer-system-design|Hints for Computer System Design]] looks for the reasoning that several of them share. Read it to decide where a system may use something quick that is sometimes wrong, and what has to be there to catch it. It needs no background beyond having built something, so start with this one.

Peter Denning's is a single idea, found while asking why early computers with virtual memory collapsed under load. [[systems/research/design-principles/locality-principle|The Locality Principle]] lets you tell a machine that needs a better policy from one that has been given too much to do. It assumes you know what a page fault is; if not, read about [[systems/operating-systems/memory/paging|paging]] first.

The two meet at the cache. Denning explains why a small one is enough, and Lampson what to do when its contents are out of date.

A third principle, about where in a system a check belongs, comes from networking: [[systems/research/networking/end-to-end-arguments-in-sys-design|end-to-end arguments]].
