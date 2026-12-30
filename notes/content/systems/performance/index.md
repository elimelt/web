---
title: Performance Engineering
category: Performance Engineering
date: 2026-07-31
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: "Which performance note to read for which symptom, from a server that slows down under load to a loop that is slow for no visible reason."
---

Something is too slow. Which of these sounds like it?

**You don't know where the time goes.** [[systems/performance/profiling-tracing-flame-graphs|Profiling, tracing, and flame graphs]] has you find the two costliest functions in a real recording, one of them well hidden, and shows when a profile can't be trusted.

**It's fine until the traffic comes.** With [[systems/performance/latency-throughput-and-utilization|latency, throughput, and utilization]] you can work out how long a busy server takes to recover from a pause, and which stage to widen. If nothing is slow and you're here to learn, start with this one.

**The averages look good, and users still wait.** [[systems/performance/tail-latency-percentiles|Tail latency]] shows how a rare slow call spoils many pages, and when asking a second server helps. It is easier after the note above.

**More cores stopped helping.** [[systems/performance/amdahl-gustafson-scalability|Amdahl, Gustafson, and scalability limits]] works out from two timings how much of a program can't be split, and the most that extra cores can still buy.

**The data doesn't fit in memory.** [[systems/performance/streaming|Streaming data]] helps you choose how much to read at a time and how many pieces to hold.

**One small loop is slow, and nothing in it looks expensive.** The [[systems/performance/microbenchmarks/index|microbenchmarks]] measure what the processor is waiting for, one cause at a time.

**You have two timings and are about to believe them.** First see two benchmarks that measured something other than what they were written for: the [[systems/performance/efficiently-implementing-state-pattern-JVM|state pattern on the JVM]], and a [[systems/performance/streaming_benchmarks/cache_line_efficiency/README|bandwidth test on a laptop]]. Then see [[hardware/computer-architecture/experiments-and-benchmarking|how to order and record the runs]] so that yours can be believed.

When the wait turns out to be a queue, go on to [[systems/scheduling/index|scheduling]]. When it is the hardware, [[hardware/computer-architecture/index|computer architecture]] explains the causes.
