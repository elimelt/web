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
status: evergreen
description: Index of the C microbenchmarks that measure memory latency and bandwidth, memory-level parallelism, prefetching, TLB misses, branch mispredictions, store forwarding, false sharing and reductions.
---

A microbenchmark isolates one hardware effect in a small loop and measures it. Each note here gives the harness, the machine it ran on, the raw results and the analysis, and links back to the architecture notes that explain the effect. The [[hardware/computer-architecture/experiments-and-benchmarking|experiments and benchmarking]] note describes how the runs are recorded.

## Benchmarks

1. [[systems/performance/microbenchmarks/README|Measuring Real DRAM Latency]]: memory latency
2. [[systems/performance/microbenchmarks/bandwidth|Memory Bandwidth Benchmarks]]
3. [[systems/performance/microbenchmarks/mlp|Memory-Level Parallelism Benchmarks]]
4. [[systems/performance/microbenchmarks/prefetch|Software Prefetching Benchmark: __builtin_prefetch vs Hardware]]
5. [[systems/performance/microbenchmarks/tlb|TLB and Page Walk Benchmarks]]
6. [[systems/performance/microbenchmarks/branch|Branch Misprediction Penalty: Sorted vs Random vs Branchless]]
7. [[systems/performance/microbenchmarks/store_fwd|Store-to-Load Forwarding Benchmarks]]
8. [[systems/performance/microbenchmarks/false_sharing|False Sharing Benchmarks]]
9. [[systems/performance/microbenchmarks/reductions|Parallel Reductions Benchmarks]]
