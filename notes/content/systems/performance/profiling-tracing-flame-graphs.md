---
title: Profiling, Tracing, and Flame Graphs
category: Performance Engineering
tags:
  - profiling
  - tracing
  - flame graphs
  - observability
  - performance debugging
date: 2026-08-01
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: draft
description: Measurement of live systems beneath the performance models, covering metrics, profiling and tracing, sampling mechanics and overhead, the interpretation of flame graphs, a minimal perf workflow, and common measurement errors.
sources:
  - title: Gregg, Flame Graphs
    url: https://www.brendangregg.com/flamegraphs.html
    type: docs
  - title: Gregg (2016), The Flame Graph, ACM Queue
    url: https://queue.acm.org/detail.cfm?id=2927301
    type: paper
  - title: Gregg, Linux perf Examples
    url: https://www.brendangregg.com/perf.html
    type: docs
  - title: Gregg, Off-CPU Analysis
    url: https://www.brendangregg.com/offcpuanalysis.html
    type: docs
  - title: Gregg (2024), The Return of the Frame Pointers
    url: https://www.brendangregg.com/blog/2024-03-17/the-return-of-the-frame-pointers.html
    type: docs
---

Performance measurement of a live system determines where its execution time is spent, and it connects analytic models such as [[systems/performance/latency-throughput-and-utilization|Latency, Throughput, and Utilization]] to observed behavior. Three families of tools answer different questions: metrics count events, profilers sample program state, and tracers record individual events. Applying the wrong family produces an accurate but uninformative result; a CPU profile of an I/O-bound program correctly reports that the program is idle.

## Three kinds of measurement

- **Metrics/counters** count events over an interval, such as CPU utilization, cache misses and requests per second. They have near-zero overhead, can remain enabled permanently, and are the appropriate starting point. Gregg's **USE method** structures the first pass. For every resource (CPU, memory, disk, NIC), Utilization, Saturation and Errors are checked before a profiler is used, so that the profile is directed at the resource that is the bottleneck.
- **Profiling** samples state at a fixed rate, typically the stack of the thread on-CPU at 99 Hz, and aggregates the samples. It is statistical, has low overhead and is safe in production. It answers the question of where the time goes.
- **Tracing** records every occurrence of chosen events, such as syscalls, scheduler switches and function calls, with timestamps. It is complete, but its cost scales with the event rate, and per-function tracing of a hot process can perturb the process enough to invalidate the measurement. It answers what happened and in what order, and it is required for latency outliers and rare events, which a sampler rarely captures.

Sampling and instrumentation trade overhead against completeness. Sampling at 99 Hz costs at most 99 stack walks per second per CPU, independent of how many function calls the program makes, whereas instrumenting every function call has a cost per *event*, which on a hot path can exceed the work of the function itself. The rate of 99 Hz is chosen deliberately. Sampling at exactly 100 Hz risks lockstep with timer-driven activity, which would sample the same code systematically and bias the profile, and an offset frequency decorrelates the two ([Gregg's perf page](https://www.brendangregg.com/perf.html) uses `-F 99` throughout).

## Flame graphs

A flame graph renders a set of sampled stacks so that visual area is proportional to sample count, and so to time ([Gregg 2016, ACM Queue](https://queue.acm.org/detail.cfm?id=2927301)). The layout follows four rules.

- Each box is a function on one call path; the y-axis is stack depth, root at the bottom and callees above their callers.
- Box **width** is the fraction of samples whose stack contains that path, which is the inclusive time of the function and its callees when reached that way.
- The **x-axis is not time**. Stacks are sorted (alphabetically in Gregg's `flamegraph.pl`) so that identical prefixes merge, regardless of when the samples were taken.
- The **top edge** shows the function executing on-CPU when each sample was taken. The frames below it are its ancestors, which give the call path that led there.

A small profile makes the rules concrete. The `stackcollapse` scripts emit stacks in *folded* form, one line per distinct stack with its sample count:

```text
main;eval;hash_lookup 45
main;eval;tokenize 15
main;parse;tokenize 30
main;parse 10
```

Rendered at one character per two samples, those 100 samples give:

```text
[hash_lookup 45      ][tok 15][tokenize 30  ]
[eval 60                     ][parse 40          ]
[main 100                                        ]
```

`main` spans all 100 samples. `eval` is 60% wide but has no self time, since every sample under it ends in a child. `hash_lookup` is the widest box on the top edge, at 45%. The 10% of `parse` not covered by children is its self time. `tokenize` appears in two boxes, 15% and 30%, because it is reached from two callers; its total of 45% ties `hash_lookup` but is visible only by adding the boxes, which is what the search feature of the interactive SVG reports. `eval` sits left of `parse` only because of the alphabetical sort.

The widest box is not necessarily the most informative one. A wide frame near the bottom (`main`, an event loop) is only ancestry. The informative patterns are a wide *plateau along the top edge*, which is a function consuming CPU itself, and a wide frame whose children fan out into many narrow flames, which indicates that its descendants collectively dominate and that the remedy lies in the parent's call rate rather than in any one child. Flame graphs originated while Gregg was investigating a MySQL server that used about 40% more CPU than expected; the text output of a DTrace stack profile ran to 591,622 lines, and its most frequent stack, a `show status` path, held only 1.6% of samples. The flame graph showed most of the CPU time under MySQL join (`JOIN::exec` at 78% of samples), which led to the fix, and CPU usage fell by 40%.

A **flame chart** (`flamegraph.pl --flamechart`, the Chrome DevTools performance panel) keeps samples in time order and does not merge them, so its x-axis is time and identical stacks appear as repeated towers. A **differential** flame graph colors each frame by its change against a baseline profile (red for growth, blue for reduction), though a path present only in the baseline does not appear at all. An **off-CPU** flame graph sums *blocked* time instead of running time and so captures I/O, lock waits and scheduler delay ([Gregg, Off-CPU Analysis](https://www.brendangregg.com/offcpuanalysis.html)). An **icicle** graph is the same plot drawn upside down; a separate option (`--reverse`) merges stacks from the leaf end, which groups a hot leaf such as a spin lock into one box regardless of its callers.

## A minimal workflow

System-wide CPU investigation on Linux with `perf` and the [FlameGraph scripts](https://www.brendangregg.com/flamegraphs.html):

```bash
perf stat -a -- sleep 10             # step 0: counters first - is this even
                                     #   a CPU problem? IPC, branch misses
perf record -F 99 -a -g -- sleep 30  # step 1: sample all CPUs at 99 Hz
                                     #   for 30 s, with call stacks
perf script | ./stackcollapse-perf.pl \
            | ./flamegraph.pl > cpu.svg   # step 2: fold and render
```

The counter summary from `perf stat` sets expectations before any profile is taken. Instructions per cycle near the machine's ceiling indicate compute-bound code, for which the flame graph identifies algorithmic cost. An IPC of 0.2 indicates that the core is mostly stalled on memory or mispredicted branches. The widest frame still shows where the cycles go, but the fix is more likely in data layout than in instruction count, and the cache-miss counters of `perf stat -d` are the next measurement. For blocked time, the eBPF tools in BCC are the current approach. `profile(8)` samples on-CPU stacks and counts them in-kernel, and `offcputime(8)` sums off-CPU durations by stack; both emit folded stacks with `-f`.

Two prerequisites fail without an error. Stack walks with `-g` follow frame pointers, which GCC omits by default when optimizing on x86-64; libraries built that way produce truncated stacks that appear as disconnected towers at the left of the graph, often under `[unknown]`. Fedora 38 and Ubuntu 24.04 re-enabled frame pointers in their package builds ([Gregg 2024](https://www.brendangregg.com/blog/2024-03-17/the-return-of-the-frame-pointers.html)), but self-built code still needs `-fno-omit-frame-pointer`. The alternatives at record time are `--call-graph dwarf`, which copies part of each stack for offline unwinding and produces much larger files, and `--call-graph lbr`, which uses Intel's Last Branch Record and is limited to 8 to 32 frames. JIT runtimes require a symbol map in `/tmp/perf-PID.map`, written by `perf-map-agent` for Java (with `-XX:+PreserveFramePointer`) or by Node's `--perf_basic_prof`; without it every JIT frame is an anonymous address.

## Measurement traps

- **Observer effect.** Every tool has overhead, and tracing hot events can cost enough to change the behavior under study. Tracing scheduler events on a busy MySQL host, Gregg measured a 9% throughput drop with `perf` writing every event to a file, versus 6% with eBPF aggregating in-kernel ([Off-CPU Analysis](https://www.brendangregg.com/offcpuanalysis.html)). Sampling is the appropriate first step, tracing should be applied narrowly, and the tool's effect on the metric of interest should itself be measured.
- **Wrong resource.** An on-CPU profile of a blocked program shows the idle path, which is accurate but uninformative. If utilization counters say the CPU is not the bottleneck, profile off-CPU time or the saturated device instead.
- **Cold start and warmup.** JIT compilation, cold caches, and unpopulated buffer pools dominate early samples. Profiles should cover steady state unless startup *is* the target, and benchmarks should warm up before the measured window.
- **Coordinated omission.** A load generator that waits for each response before sending the next omits the latency that would have been observed during stalls, so the benchmark under-samples exactly the periods in which the system performs worst. Fixed-schedule (open-loop) load generation and recording intended-start-to-completion latency avoid it ([[hardware/computer-architecture/experiments-and-benchmarking|Experiments and Benchmarking]] covers Tene's `wrk2` correction). This is the measurement-side counterpart of the percentile arguments in [[systems/performance/tail-latency-percentiles|Tail Latency and Percentiles]].
- **Averaged mixtures.** A profile summed over day and night traffic, or over two request classes, can show a blend that no single request experiences, the same error as averaging latency distributions. Workloads that differ should be segmented before profiling.
- **Missing symbols and truncated stacks** produce incorrect pictures without reporting an error. A profile with many `[unknown]` frames or disconnected towers indicates a tooling failure and should not be interpreted as data.

The benchmark suites under [[systems/operating-systems/benchmarks/README|the OS benchmarks]] are the controlled-environment counterpart of these tools; they use the same counters without the variability of production traffic.

## Related notes

- [[systems/performance/latency-throughput-and-utilization|Latency, Throughput, and Utilization]]
- [[systems/performance/tail-latency-percentiles|Tail Latency, Percentiles, and Queueing Distributions]]
- [[hardware/computer-architecture/experiments-and-benchmarking|Experiments and Benchmarking in Computer Architecture]]
- [[systems/operating-systems/benchmarks/README|OS Benchmarks]]
- [[ml/serving-systems/gpu-basics|GPU Basics]]

## Sources

- [Gregg, Flame Graphs](https://www.brendangregg.com/flamegraphs.html)
- [Gregg (2016), The Flame Graph, ACM Queue 14(2)](https://queue.acm.org/detail.cfm?id=2927301)
- [Gregg, Linux perf Examples](https://www.brendangregg.com/perf.html)
- [Gregg, Off-CPU Analysis](https://www.brendangregg.com/offcpuanalysis.html)
- [Gregg (2024), The Return of the Frame Pointers](https://www.brendangregg.com/blog/2024-03-17/the-return-of-the-frame-pointers.html)
