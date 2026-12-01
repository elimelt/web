---
title: Multiprocessor Scheduling
aliases:
  - operating-systems/v2-concurrency/7-multiprocessor-scheduling
category: Operating Systems
tags:
  - multiprocessor scheduling
  - operating systems
  - cache coherence
  - affinity scheduling
date: 2024-03-04
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Per-processor queues and affinity, migration cost, Linux CFS and EEVDF, oblivious and gang scheduling, scheduler activations, work stealing, and multiprocessor EDF.
sources:
  - title: "Operating Systems: Principles and Practice (2nd ed.), Anderson and Dahlin, chapter 7"
    url: https://ospp.cs.washington.edu/
    type: textbook
  - title: Blumofe and Leiserson (1999), Scheduling Multithreaded Computations by Work Stealing
    url: https://dl.acm.org/doi/10.1145/324133.324234
    type: paper
  - title: Linux kernel docs, CFS Scheduler Design
    url: https://www.kernel.org/doc/html/latest/scheduler/sched-design-CFS.html
    type: docs
  - title: Corbet (2024), Completing the EEVDF scheduler, LWN
    url: https://lwn.net/Articles/969062/
    type: article
  - title: Dhall and Liu (1978), On a Real-Time Scheduling Problem
    url: https://doi.org/10.1287/opre.26.1.127
    type: paper
---

A multiprocessor scheduler assigns runnable threads to several processors over time, determining both which thread runs next and on which processor it runs.

The uniprocessor policies in [[systems/operating-systems/v2-concurrency/7-uniprocessor-scheduling|uniprocessor scheduling]] assume a single processor serving a single queue. Modern systems have multiple processors, each with multiple cores, often with hyperthreading as well, and a scheduler must exploit that parallelism while keeping the cost of coordination between processors low. The material follows the multiprocessor scheduling part of chapter 7 of [Operating Systems: Principles and Practice](https://ospp.cs.washington.edu/).

## Scheduling Sequential Applications on Multiprocessors

Consider a server processing a large number of requests. The simplest design is one shared multi-level feedback queue (MLFQ, covered in [[systems/operating-systems/v2-concurrency/7-uniprocessor-scheduling|uniprocessor scheduling]]) protected by a lock, with every processor pulling work from it. When a request blocks on I/O, it re-enters the queue and another request runs. The design has three problems:

- **Contention for the MLFQ lock**: as the number of processors grows, they spend more time waiting for the lock instead of running work.
- **Cache coherence overhead**: each scheduling decision writes the shared queue, invalidating other processors' cached copies. The next processor fetches the queue from memory or a remote cache, one to two orders of magnitude slower than a local cache hit, while holding the lock, which lengthens the critical section.
- **Limited cache reuse**: a thread runs on whichever processor is free, so it usually runs on a processor whose cache holds another thread's data.

For these reasons, operating systems commonly use a separate MLFQ per processor. Each processor uses **affinity scheduling**: once a thread is scheduled on a processor, it continues to be scheduled there, so its cache state remains useful. Load is rebalanced by occasionally migrating threads between per-processor queues.

## Migration Cost and NUMA

Affinity scheduling avoids the cost of moving a thread between processors. That cost has three components, listed in increasing severity.

- **Cache refill.** A migrated thread restarts with cold L1/L2 (and, cross-socket, cold L3). Refilling a 1 MB working set (16,384 lines of 64 bytes) at about 100 ns per DRAM miss would take 1.6 ms if the misses were serialized; overlapping misses and prefetching bring it nearer 100 µs, paid gradually as the thread runs. The [[systems/operating-systems/benchmarks/mlp|MLP benchmark]] measures how much of this latency overlapping misses can hide.
- **Coherence traffic.** Data the thread wrote on the old core must be invalidated or transferred as the thread accesses it from the new core; the [[systems/operating-systems/benchmarks/false_sharing|false sharing benchmark]] measures the per-line cost of these transfers between cores.
- **Remote memory on NUMA.** Cross-socket migration changes the *distance to the thread's own pages*: its memory stays on the old node, and every miss now crosses the interconnect. Remote DRAM latency is roughly 1.5-2x local on two-socket machines, with lower bandwidth; the [[systems/operating-systems/benchmarks/bandwidth|bandwidth benchmark]] gives measured local and remote curves. Unlike the cache costs, it persists until the pages also migrate (Linux's automatic NUMA balancing moves pages toward the threads that access them, slowly and heuristically).

Migration cost therefore increases with distance in the hierarchy. It is close to zero between the SMT siblings of one core, small within an L3 domain, noticeable across L3 domains, and large and *persistent* across sockets.

**Limits of affinity.** Affinity assumes that cached state is worth more than a better load distribution, which fails in two cases. Under load imbalance, a pinned thread waits on a busy core while another core is idle, for longer than a cache refill would take. Under a stale footprint, a thread whose phase has changed (it finished one file and started another) has no reusable cached state, so affinity preserves nothing. Pulling work when idle handles both cases: an idle core takes a thread from a busy one, overriding affinity only when imbalance exists. The Linux kernel does this for its per-CPU queues, and user-level runtimes do it as [work stealing](#work-stealing).

## A Real System: Linux CFS and EEVDF

Linux's CFS (Completely Fair Scheduler, 2007-2023) applies the weighted fair-share scheduling of [[systems/operating-systems/v2-concurrency/7-uniprocessor-scheduling|uniprocessor scheduling]] on each core. Each task accumulates **virtual runtime**, its actual runtime scaled by the inverse of its weight (each `nice` level changes the weight by about 1.25x), and the [scheduler](https://www.kernel.org/doc/html/latest/scheduler/sched-design-CFS.html) always runs the task with minimum `vruntime`, kept at the leftmost node of a red-black tree for $O(\log n)$ maintenance. The scheme is stride scheduling with kernel bookkeeping. A task that falls behind has a smaller vruntime and is selected sooner, which acts as aging, and weighted shares result without any measurement of job lengths.

Each CPU runs its own CFS instance, and **scheduling domains** mirror the hardware hierarchy: SMT siblings, cores sharing L3, sockets. The load balancer runs far more frequently (and moves tasks more willingly) at inner domains than at outer ones, so the policy encodes the migration-cost hierarchy; a CPU about to go idle also tries to pull work from a busier one at once. **Wake affinity** places a woken task on its previous CPU or on its waker's CPU (whose cache holds the data just produced for it), or failing that on an idle CPU sharing their L3.

In kernel 6.6 (2023), CFS's pick policy was replaced by **EEVDF** (earliest eligible virtual deadline first). A task is *eligible* when its lag, the CPU time it is owed relative to its fair share, is non-negative. Among eligible tasks, EEVDF runs the one with the earliest virtual deadline, its eligible time plus its slice divided by its weight. A shorter slice therefore gives lower latency without more CPU time overall, and eligibility keeps short-slice tasks from running ahead of their share and starving the others. Since kernel 6.12 a task can request its slice through the `sched_runtime` field of `sched_setattr()` ([LWN](https://lwn.net/Articles/969062/)).

## Scheduling Parallel Applications on Multiprocessors

A parallel program maps its work onto processors, but the mapping cannot be fixed at compile time: the number of runnable threads and available processors changes at runtime, and work rarely divides evenly.

In **oblivious scheduling**, the scheduler operates without knowledge of the program's intent and schedules each thread independently. It is simple and efficient for the scheduler, and it fails in five recognizable ways:

- **Bulk synchronous delay**: in staged parallel computation (MapReduce, for example), every stage waits for the slowest thread, so one preempted thread stalls the whole stage.
- **Producer-consumer delay**: in a chain of producer and consumer threads (a shell pipeline), the slowest link sets the pace of the chain.
- **Critical path delay**: in a DAG of parallel work (fork-join programs), preempting a thread on the critical path delays the entire program.
- **Preemption of lock holder**: preempting a thread that holds a lock stretches the critical section across its time off the processor, delaying every waiter.
- **I/O**: a thread that blocks in the kernel on a read or write gives up its processor. Keeping the processor busy requires more threads than processors, which aggravates each of the preceding problems.

### Gang Scheduling and Space Sharing

Under gang scheduling, the application decomposes its work into a set of threads, and those threads run together or not at all. The approach suits specialized servers that require fine-grained control over their threads, such as a DBMS. General-purpose kernels do not gang-schedule ordinary threads; such a server instead uses processor affinity (`sched_setaffinity` and cpusets on Linux, affinity masks on Windows) to dedicate processors to its threads.

Dedicating processors to programs is called **space sharing**. It minimizes context switches and cache invalidations, and when speedup is sublinear it also outperforms time-slicing gangs across the machine. By Amdahl's law, a program that is 90% parallel runs $1/(0.1 + 0.9/8) \approx 4.7$ times faster on 8 processors and $1/(0.1 + 0.9/4) \approx 3.1$ times faster on 4. Two such programs time-sliced on 8 processors each get an effective speedup of 2.35; with 4 processors each, both run at 3.1 and finish about 24% sooner. When the set of available processors changes dynamically, space sharing needs additional mechanism, which scheduler activations provide.

### Scheduler Activations

With scheduler activations, the application receives an *execution context*, a **scheduler activation**, on each processor assigned to it. The kernel informs the application via upcalls whenever its processor allocation changes, and a thread blocking on I/O also triggers an upcall so the application can put that processor to other use. The kernel supplies only this mechanism; the scheduling policy stays with the application. [[systems/operating-systems/v2-concurrency/4-concurrency-and-threads|Concurrency and threads]] covers the mechanism in more depth.

### Work Stealing

Within the processors it holds, a parallel program that generates tasks dynamically (fork-join, divide-and-conquer) is commonly scheduled by **work stealing**, whose mechanism has four parts.

- Each worker thread owns a **deque** of ready tasks.
- The owner treats its deque as a stack: it **pushes and pops at the bottom** (LIFO). Newly spawned subtasks are executed next, depth-first. This matches sequential execution order and preserves cache locality, since a new task's inputs were just written.
- An idle worker becomes a **thief**: it picks a victim **uniformly at random** and **steals from the top** of the victim's deque (FIFO). The stolen task is the *oldest*, which in divide-and-conquer is the largest unexplored subtree, so one steal provides the thief with a long stretch of independent work.
- Owner and thief operate on opposite ends, so synchronization overhead is low in the common case. In the Chase-Lev deque, a widely used lock-free implementation, the owner's push and pop need no compare-and-swap except when taking the last task; each steal uses one compare-and-swap on the top index.

```mermaid
flowchart TD
    subgraph DQ[Victim worker's deque]
        TOP[Top, oldest task, largest unexplored subtree]
        MID[older tasks]
        BOT[Bottom, newest spawned task]
        TOP --- MID
        MID --- BOT
    end
    OWN[Owner] -- push and pop, LIFO, cache-hot --> BOT
    THF[Idle thief, picks victim at random] -- steal, FIFO --> TOP
    style BOT fill:#e8f5e9
    style TOP fill:#e3f2fd
```

This greedy, uncoordinated scheme is provably near-optimal. Model the program as a DAG with total work $T_1$ (time on one processor) and span $T_\infty$ (critical path). Any scheduler obeys the work law $T_P \ge T_1/P$ and span law $T_P \ge T_\infty$. [Blumofe and Leiserson](https://dl.acm.org/doi/10.1145/324133.324234) proved randomized work stealing achieves

$$
\mathbb{E}[T_P] \le \frac{T_1}{P} + O(T_\infty),
$$

with space at most $P \cdot S_1$, where $S_1$ is the space of a serial execution. When the parallelism $T_1/T_\infty \gg P$, the first term dominates, and the speedup is nearly linear. Work stealing is the scheduler in Cilk, Intel TBB, Java's ForkJoinPool, Rust's rayon, and Go's goroutine scheduler. It optimizes the throughput of one job's DAG and does not address priorities or deadlines across jobs; with very fine-grained tasks, steal overhead becomes significant; and stealing ignores NUMA placement, so a stolen task can run far from its data. A treatment with a task-DAG trace is in [[systems/scheduling/2-parallel-and-multiprocessor/work-stealing-affinity-and-numa|work stealing, affinity, and NUMA]].

## Real Time Scheduling

When responsiveness matters more than throughput, for instance in control systems or user interfaces, the objective is to complete tasks by a **deadline**. Three techniques apply.

- **Over-provisioning**: schedule only a fraction of the system's capacity, leaving headroom so that deadlines are met during bursts.
- **Earliest Deadline First (EDF)**: run the task with the earliest deadline next. For preemptible CPU-bound tasks on one processor, EDF meets every deadline whenever any schedule does, and it minimizes the maximum lateness. Mixed workloads complicate the policy, since it can be advantageous to start a later-deadline task's I/O early and then run the earlier-deadline task while the I/O is in flight.
- **Priority donation**: *priority inversion* happens when a high priority task waits on a lock held by a low priority task that is not scheduled. With priority donation, the waiting task donates its priority to the lock holder, which runs, releases the lock, and drops back to its original priority.

EDF is not optimal on several processors. **Global EDF** runs the $m$ earliest-deadline jobs on $m$ processors; **partitioned EDF** assigns each task to one processor, which runs uniprocessor EDF. Global EDF can miss a deadline at total utilization barely above 1 ([Dhall and Liu](https://doi.org/10.1287/opre.26.1.127)). Take $m \ge 2$ processors, $m$ light tasks needing $2\varepsilon$ every 1 time unit, and one heavy task needing 1 unit every $1+\varepsilon$. At time 0 the light jobs have earlier deadlines and occupy every processor until $2\varepsilon$, so the heavy job finishes at $1+2\varepsilon$, after its deadline. Partitioning avoids this by giving the heavy task its own processor, but assigning tasks is bin packing: $m+1$ tasks each needing slightly over half a processor do not fit on $m$ processors, although their total utilization is about $(m+1)/2$. [[systems/scheduling/1-single-resource/real-time-scheduling-edf-and-rate-monotonic|Real-time scheduling]] covers Linux's `SCHED_DEADLINE`, which runs global EDF unless cpusets partition it.

## Related notes

- [[systems/scheduling/2-parallel-and-multiprocessor/work-stealing-affinity-and-numa|work stealing, affinity, and NUMA]]
- [[systems/scheduling/1-single-resource/real-time-scheduling-edf-and-rate-monotonic|real-time scheduling]]
- [[systems/operating-systems/v2-concurrency/7-uniprocessor-scheduling|uniprocessor scheduling]]
- [[systems/operating-systems/v2-concurrency/7-queueing-theory|queueing theory]]
- [[systems/operating-systems/v2-concurrency/4-concurrency-and-threads|concurrency and threads]]
