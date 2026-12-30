---
title: Microbenchmarks
aliases:
  - systems/operating-systems/benchmarks/index
category: Performance Engineering
tags:
  - benchmarks
  - microarchitecture
  - memory-hierarchy
date: 2026-12-06
updated: 2026-12-22
status: evergreen
description: "The question each C microbenchmark answers about memory, the core and sharing between cores, and the machine it was measured on."
authors:
  - elimelt
  - claude-opus-5-5
---

Each page times a few small C loops, built so that one thing in the hardware sets their speed. Pick the question you have.

| Question | Measured on |
| --- | --- |
| [[systems/performance/microbenchmarks/README\|What does one trip to DRAM cost, if nothing overlaps it?]] | i9-13900HK |
| [[systems/performance/microbenchmarks/mlp\|How many of those trips can one core have under way?]] | Emerald Rapids VM |
| [[systems/performance/microbenchmarks/bandwidth\|How many bytes cross the memory bus when a loop copies an array?]] | Emerald Rapids VM |
| [[systems/performance/microbenchmarks/prefetch\|Which loops gain from a prefetch, and how far ahead?]] | Emerald Rapids VM |
| [[systems/performance/microbenchmarks/tlb\|What does it cost to translate an address, and how do you time only that?]] | Emerald Rapids VM |
| [[systems/performance/streaming_benchmarks/cache_line_efficiency/README\|Does a loop load the bytes its author counted?]] | Apple laptop (chip not recorded), Granite Rapids VM |
| [[systems/performance/microbenchmarks/branch\|How often must a branch be mispredicted before removing it pays?]] | not recorded |
| [[systems/performance/microbenchmarks/store_fwd\|When does a load stall on a store just before it?]] | Granite Rapids VM, i9-13900HK |
| [[systems/performance/microbenchmarks/false_sharing\|Why do threads slow each other down when they share no data?]] | Emerald Rapids VM |
| [[systems/performance/microbenchmarks/reductions\|For a sum: more accumulators, wider registers or more threads?]] | Emerald Rapids VM |

The first four build on each other, so begin at the top. The others stand alone.

Compare numbers within a page, not across the table. The VMs are cloud guests with four virtual CPUs, where translating an address, for one, costs more than on bare hardware. Several pages also keep an older set of results from a machine that nobody wrote down, and say which it is. [[hardware/computer-architecture/experiments-and-benchmarking|Experiments and benchmarking]] covers what to record so that yours can be compared, and [[hardware/computer-architecture/index|computer architecture]] explains the parts being timed.
