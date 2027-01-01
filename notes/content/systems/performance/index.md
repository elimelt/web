---
title: Performance Engineering
category: Performance Engineering
date: 2026-07-31
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: "Notes on software performance: profiling, latency and utilization, tail latency, scalability limits, streaming, and microbenchmarks of memory, the core and sharing between cores."
---

These notes cover how to find where a program or service spends its time, and what limits its latency and throughput. Read the note on utilization before the one on tail latency. The others can be read alone.

## Latency and load

1. [[systems/performance/latency-throughput-and-utilization|Latency, throughput, and utilization]]: how utilization sets the time a server needs to recover from a pause, the utilization law, and which stage of a service to optimize. Start here if the subject is new to you.
2. [[systems/performance/tail-latency-percentiles|Tail latency]]: how fan-out turns rare slow calls into frequent slow pages, and when hedged requests help.

## Finding and removing limits

- [[systems/performance/profiling-tracing-flame-graphs|Profiling, tracing, and flame graphs]]: reading a recorded profile by the time spent in each function itself (self time), and the sampling errors that make a profile unreliable.
- [[systems/performance/amdahl-gustafson-scalability|Amdahl's law, Gustafson's law, and scalability limits]]: the speedup that more cores can give, and how to compute a program's serial share from two timings.
- [[systems/performance/streaming|Streaming data]]: buffer sizes, and how many chunks to hold, for data larger than memory.

## Benchmarks

- [[systems/performance/microbenchmarks/index|Microbenchmarks]]: small C loops that each measure one limit of the memory system or the core.
- [[hardware/computer-architecture/experiments-and-benchmarking|Experiments and benchmarking]]: run order, confounders and what to record when two versions are compared.
- [[systems/performance/efficiently-implementing-state-pattern-JVM|State pattern on the JVM]]: why a timing of two designs can't rank them. The test object stopped changing state after two calls.
- [[systems/performance/streaming_benchmarks/cache_line_efficiency/README|Cache line efficiency]]: a reported factor of eight in bandwidth, most likely an error from counting bytes that the compiled loop didn't load.

[[systems/scheduling/index|Scheduling]] covers queueing in more depth, and [[hardware/computer-architecture/index|computer architecture]] the hardware behind the microbenchmarks.
