---
title: Cache Line Efficiency Benchmark
aliases:
  - performance-engineering/streaming_benchmarks/cache_line_efficiency/README
category: Performance Engineering
tags:
  - cache
  - memory
  - benchmarks
  - performance
  - dram
  - prefetching
date: 2024-12-08
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: needs-review
description: Effective memory bandwidth measured for three access patterns over a 1 GB buffer (sequential partial-line reads, sequential full-line reads and a random pointer chase). The exact CPU model and the measured output table were not recorded.
sources:
  - benchmark.c and Makefile in the same directory
---

Effective memory bandwidth is the rate at which a program consumes the bytes it loads from memory. On a given machine it depends less on how many bytes a program needs than on how many cache lines it touches, and on whether the hardware prefetchers can predict the next line. Three access patterns over a 1 GB buffer give concrete figures for the memory-access model in [[systems/performance/streaming|Streaming Data]].

## Setup

The machine is an Apple laptop with 24 GB of LPDDR5 (Hynix), as reported by `system_profiler`.

```bash
$ system_profiler SPMemoryDataType

Memory:

      Memory: 24 GB
      Type: LPDDR5
      Manufacturer: Hynix
```

The exact chip model and OS version were not recorded. The Makefile compiles with clang and `-O3 -Wall -std=c11 -march=armv8.5-a+simd`.

## Workload

All three kernels walk the same 1 GB buffer, allocated with `posix_memalign` on a 64 B boundary and touched once with `memset` so every page is faulted in before timing. The cache line size is taken as 64 B.

- **seq8**: Sequential scan reading one 8 B load per 64 B line, so 1/8 of each line is consumed.
- **seq64**: Sequential scan consuming the full 64 B line via `memcpy` into an aligned temporary.
- **rand8**: Pointer chase through all lines in a shuffled order, one dependent 8 B load per line. Each load's address depends on the previous load, so the CPU cannot overlap or prefetch the misses.

## Method

`benchmark.c` times each kernel with `clock_gettime(CLOCK_MONOTONIC)`, accumulates loads into a `volatile` sum so the compiler cannot delete the loop, and reports GB/s averaged over 5 passes. seq8 and rand8 count only the 8 bytes actually loaded per line; seq64 counts all 64.

## Results

In the recorded run, seq64 consumed every byte brought in from DRAM and reached about 55 GB/s, near the machine's peak memory bandwidth. The hardware prefetchers streamed lines just as efficiently for seq8, but its effective bandwidth was about 1/8 of peak because most of each line went unused.

rand8 fell to about 70 MB/s. Its rate is set by memory latency and by the limit on outstanding misses.

The raw CSV output of the run was not saved. Rerunning prints a `seq8,seq64,rand8` header row followed by the three averages in GB/s.

## Interpretation

seq64 and seq8 share the same traversal and prefetch behavior, and the bytes they consume per line differ by a factor of 8. Comparing them isolates line utilization, and the measured bandwidth scales with the consumed fraction.

seq8 and rand8 load the same bytes per line, so comparing them isolates prefetching and memory-level parallelism. The dependent chain in rand8 serializes the misses, and each load incurs the full DRAM latency.

The gap between seq64 and rand8 is roughly three orders of magnitude. For streaming code, the cost model it implies is to process data in the order it is laid out in memory and to consume whole cache lines where possible.

## Reproduction

```bash
make
./benchmark
```

The Makefile builds `benchmark.c` with the flags above. The `-march=armv8.5-a+simd` flag assumes an ARMv8.5 CPU; on other hardware, adjust the flag and expect different absolute numbers.

## Related notes

- [[systems/performance/streaming|Streaming Data]]
- [[systems/performance/microbenchmarks/bandwidth|Memory Bandwidth Benchmarks]]
- [[systems/performance/microbenchmarks/store_fwd|Store-to-Load Forwarding Benchmarks]]
- [[systems/performance/microbenchmarks/branch|Branch Prediction Benchmarks]]
