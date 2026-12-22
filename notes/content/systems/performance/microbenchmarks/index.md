---
title: Microbenchmarks
aliases:
  - systems/operating-systems/benchmarks/index
category: Performance Engineering
tags:
  - performance
  - benchmarks
  - memory hierarchy
  - microarchitecture
date: 2026-12-06
updated: 2026-12-22
status: evergreen
description: Index of the C microbenchmarks, grouped into the memory hierarchy, the core pipeline and effects between cores.
authors:
  - elimelt
  - claude-opus-5-5
---

Queueing and scaling models take the service time of a resource as given. For memory, address translation, branches and cache coherence, that time is set by the microarchitecture, and each of these benchmarks times a small C loop that isolates one such effect and ties the result to its mechanism. The C harnesses, run scripts and raw results for most of them sit beside the notes.

Most runs are on an Emerald Rapids cloud VM. The DRAM latency and store-forwarding results come from an Intel Core i9-13900HK. The branch note's CPU was not recorded, and part of the memory-level parallelism data comes from an unrecorded machine.

The memory notes form a sequence. [[systems/performance/microbenchmarks/README|DRAM latency]] measures the latency of one miss with a pointer chase. [[systems/performance/microbenchmarks/mlp|Memory-level parallelism]] measures how many misses overlap. [[systems/performance/microbenchmarks/bandwidth|Bandwidth]] relates one core's bandwidth to that overlap by Little's law, and [[systems/performance/microbenchmarks/prefetch|prefetching]] compares software prefetches with the hardware prefetchers. The mechanisms are explained in [[hardware/computer-architecture/index|computer architecture]], and [[hardware/computer-architecture/experiments-and-benchmarking|experiments and benchmarking]] describes how runs are recorded.

## Memory hierarchy

- [[systems/performance/microbenchmarks/README|Measuring Real DRAM Latency]]: serial DRAM latency from a pointer chase, why strided benchmarks understate it, and the SRAM and DRAM circuit behavior behind access latency.
- [[systems/performance/microbenchmarks/mlp|Memory-Level Parallelism Benchmarks]]: the overlap of DRAM misses across independent pointer chains, compared by Little's law with the number of L1D fill buffers.
- [[systems/performance/microbenchmarks/bandwidth|Memory Bandwidth Benchmarks]]: STREAM-style read, copy and triad bandwidth from L1 to DRAM with 1 to 4 threads, and the write-allocate traffic that streaming stores remove.
- [[systems/performance/microbenchmarks/prefetch|Software Prefetching Benchmark: __builtin_prefetch vs Hardware]]: prefetching on an indexed gather and a sequential sum, the speedup as a function of work per element, the best prefetch distance, and prefetch hint levels compared.
- [[systems/performance/microbenchmarks/tlb|TLB and Page Walk Benchmarks]]: the cost of a DTLB miss, a second-level TLB miss and a page walk, from a pointer chase over 32 KiB to 8 GiB backed by 4 KiB, 2 MiB and 1 GiB pages.

## Core pipeline

- [[systems/performance/microbenchmarks/branch|Branch Misprediction Penalty: Sorted vs Random vs Branchless]]: sorted, random and branchless versions of one loop, and the per-miss cost they imply.
- [[systems/performance/microbenchmarks/store_fwd|Store-to-Load Forwarding Benchmarks]]: exact, partially overlapping and independent store/load pairs, and the stall caused by partial overlap.

## Multiple cores

- [[systems/performance/microbenchmarks/false_sharing|False Sharing Benchmarks]]: atomic increments and plain stores on counters that share a cache line, against padded counters, with two and four threads.
- [[systems/performance/microbenchmarks/reductions|Parallel Reductions Benchmarks]]: 64-bit array sums from 16 KiB to 4 GiB, the add-latency bound in L1, the loads-per-line limit in DRAM, compiler accumulator choices, and when threads outperform one core.
