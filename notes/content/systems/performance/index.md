---
title: Performance Engineering
category: Performance Engineering
tags:
  - performance engineering
  - latency
  - throughput
  - bandwidth
date: 2026-07-31
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Index of the performance engineering notes, which center on bottleneck models and measurements.
---

A system's throughput is bounded by the resource with the highest demand relative to its capacity, and its latency rises steeply as that resource approaches saturation. [[systems/performance/latency-throughput-and-utilization|Latency, throughput, and utilization]] derives both from the utilization law, Little's law and a queueing model. Its vocabulary recurs in the material on tail latency, scalability and profiling.

[[systems/performance/streaming|Streaming data]] treats a concrete bandwidth-bound workload, and the [[systems/performance/streaming_benchmarks/cache_line_efficiency/README|cache-line efficiency benchmark]] measures directly how the access pattern changes throughput.

## Notes

- Foundations: [[systems/performance/latency-throughput-and-utilization|latency, throughput, and utilization]], [[systems/performance/tail-latency-percentiles|tail latency, percentiles, and queueing distributions]], [[systems/performance/amdahl-gustafson-scalability|Amdahl, Gustafson, and scalability limits]]
- Measurement: [[systems/performance/profiling-tracing-flame-graphs|profiling, tracing, and flame graphs]]
- Bandwidth and streaming: [[systems/performance/streaming|streaming data]], [[systems/performance/streaming_benchmarks/cache_line_efficiency/README|cache-line efficiency benchmark]]
- Hardware microbenchmarks: [[systems/performance/microbenchmarks/index|memory latency and bandwidth, TLB, branch, prefetch, store forwarding, false sharing, and reductions]]
- Case study: [[systems/performance/efficiently-implementing-state-pattern-JVM|efficiently implementing the state pattern on the JVM]]
