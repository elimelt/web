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
description: "C microbenchmarks of memory, the core and sharing between cores, with the main result of each and the machine it was measured on."
authors:
  - elimelt
  - claude-opus-5-5
---

Each page times small C loops in which one hardware mechanism determines the speed. The first four build on each other, in this order. The others can be read alone.

| Note | Main result | Measured on |
| --- | --- | --- |
| [[systems/performance/microbenchmarks/README\|DRAM latency]] | 97 ns per dependent load, 8 ns per independent one | i9-13900HK |
| [[systems/performance/microbenchmarks/mlp\|Memory-level parallelism]] | One core can have 15 or 16 L1 misses outstanding | [[reference/cheatsheets/processor-generations#Intel servers\|Emerald Rapids]] VM |
| [[systems/performance/microbenchmarks/bandwidth\|Memory bandwidth]] | Copying 8 bytes of an array too large for the cache usually transfers 24, because the destination is read first | Emerald Rapids VM |
| [[systems/performance/microbenchmarks/prefetch\|Software prefetching]] | A prefetch makes random loads 3.7 times as fast with 16 rounds of arithmetic per element, 1.07 times with none | Emerald Rapids VM |
| [[systems/performance/microbenchmarks/tlb\|TLB misses and page walks]] | A second-level TLB hit adds about 2.5 ns, a page walk 14 to 300 ns | Emerald Rapids VM |
| [[systems/performance/streaming_benchmarks/cache_line_efficiency/README\|Cache line efficiency]] | A reported eightfold gain was most likely a measurement error | Apple laptop (chip not recorded), Granite Rapids and Emerald Rapids VMs |
| [[systems/performance/microbenchmarks/branch\|Branch misprediction]] | Branchless code is faster above 14.7% mispredictions | not recorded |
| [[systems/performance/microbenchmarks/store_fwd\|Store-to-load forwarding]] | A load of bytes from two recent stores stalls for about 20 cycles | Granite Rapids VM, i9-13900HK |
| [[systems/performance/microbenchmarks/false_sharing\|False sharing]] | 136 ns per atomic increment if four threads' counters share a line, 6 ns if not | Emerald Rapids VM |
| [[systems/performance/microbenchmarks/reductions\|Parallel reductions]] | Wider registers help most in L1; threads help only on larger arrays | Emerald Rapids VM |

Compare numbers within a page only. The VMs are cloud guests with four virtual CPUs, where address translation costs more than on bare hardware. Some pages also show older results from an unrecorded machine, marked as such.

[[systems/performance/microbenchmarks/benchmark-idioms|Compiler barriers and timing idioms]] explains the `asm`, `rdtsc` and `taskset` lines in these programs. [[hardware/computer-architecture/experiments-and-benchmarking|Experiments and benchmarking]] lists what to record so that results can be compared, and [[hardware/computer-architecture/index|computer architecture]] explains the hardware.
