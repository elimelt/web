---
title: NUMA-Aware Scheduling and Locality
category: Scheduling
tags:
  - numa
  - locality
  - affinity scheduling
  - placement
  - memory locality
date: 2026-08-01
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: draft
description: "How Linux places threads and pages on NUMA machines, where balancing CPU load alone can leave threads far from their memory. Firmware reports node distances, and placement weighs locality against fairness and utilization."
sources:
  - title: Lameter (2013), NUMA (Non-Uniform Memory Access) - An Overview, ACM Queue
    url: https://queue.acm.org/detail.cfm?id=2513149
    type: paper
  - title: Linux kernel docs, NUMA Memory Policy
    url: https://www.kernel.org/doc/html/latest/admin-guide/mm/numa_memory_policy.html
    type: docs
  - title: Drepper (2007), What Every Programmer Should Know About Memory
    url: https://www.akkadia.org/drepper/cpumemory.pdf
    type: paper
  - title: Linux kernel docs, sysctl numa_balancing
    url: https://docs.kernel.org/admin-guide/sysctl/kernel.html#numa-balancing
    type: docs
  - title: Linux kernel docs, NUMA policy hit/miss statistics
    url: https://docs.kernel.org/admin-guide/numastat.html
    type: docs
  - title: Linux v6.18, kernel/sched/fair.c
    url: https://github.com/torvalds/linux/blob/v6.18/kernel/sched/fair.c
    type: code
---

Should an idle core on node 1 of a two-socket machine take a runnable thread whose memory sits on node 0? Balancing runnable-thread counts alone would move the thread. On a non-uniform memory access (NUMA) machine, where the latency and bandwidth of a memory access depend on where the memory sits relative to the accessing core, the answer depends on how much of the thread's time goes to cache misses ([break-even](#locality-vs-fairness-vs-utilization)).

A balancer that counts only runnable threads can keep every CPU busy while most threads run far from their pages. Every cache miss of such a thread crosses the interconnect. NUMA-aware scheduling adds to the cost model the node that holds a thread's memory, and it places pages as well as threads. The cost hierarchy of migration is in [[systems/scheduling/2-parallel-and-multiprocessor/multiprocessor-scheduling|multiprocessor scheduling]], and the task-parallel view is in [[systems/scheduling/2-parallel-and-multiprocessor/work-stealing-affinity-and-numa|work stealing, affinity, and NUMA]].

## The Cost Asymmetry

A multi-socket machine is a network of nodes. Each node is a package of cores with its own memory controller and local DRAM, and a cache-coherent interconnect (QPI/UPI, Infinity Fabric) joins the nodes. A local access goes through the on-package controller. A remote access crosses the link, which adds latency and contends for link bandwidth.

Firmware describes the asymmetry to the operating system as relative node distances in the ACPI System Locality Information Table (SLIT), which `numactl --hardware` prints. The distance from a node to itself is 10, and Linux [rejects a SLIT](https://github.com/torvalds/linux/blob/v6.18/drivers/acpi/numa/srat.c) whose diagonal holds any other value. When firmware supplies no table, Linux assumes 20 for every remote node. The platform vendor chooses these relative costs; they are not measured latencies. The measured penalty grows with the number of interconnect hops and with load. A congested link or memory controller adds queueing delay to every access that crosses it.

Bandwidth divides the same way. The interconnect's capacity is a fraction of the aggregate local DRAM bandwidth, so a workload dominated by remote accesses saturates the link well before the memory controllers. Remote traffic has its own bandwidth ceiling, below the single-socket ceiling that [[systems/performance/microbenchmarks/bandwidth|the bandwidth benchmark]] needs several threads to reach. Each outstanding remote miss also occupies its miss-handling slot longer, which reduces the overlap computed in the [[systems/performance/microbenchmarks/mlp|MLP benchmark]].

```mermaid
flowchart LR
    C0[Node 0 cores] --> M0[Node 0 DRAM: local, distance 10]
    C1[Node 1 cores] --> M1[Node 1 DRAM: local, distance 10]
    C0 --> X[Interconnect: distance above 10, shared link bandwidth]
    X --> M1
    style C0 fill:#e3f2fd
    style C1 fill:#e3f2fd
    style M0 fill:#e8f5e9
    style M1 fill:#e8f5e9
    style X fill:#f9d0d0,stroke:#c00
```

A cache refill after a migration is a one-time cost. The remote penalty applies per access and persists: a thread migrated across sockets incurs the remote latency on every miss, until its pages are also moved or it moves back.

## Limits of CPU Load Balancing

Under first-touch allocation, the default, a page is allocated on the node of the CPU that first writes it. A thread's pages accumulate on the node where it starts running.

Suppose the load balancer finds five runnable threads on socket 0 and three on socket 1, and migrates one thread across. Runqueue lengths equalize, but the migrated thread's entire working set is now remote. Throughput can *fall* although the load appears better balanced.

A balancer that sees only runqueue lengths also cannot tell which thread to move. The appropriate choice is the thread with the smallest live working set, which a runqueue does not record. Linux obtains part of this information from automatic NUMA balancing ([below](#placement-mechanisms)), whose per-task fault statistics give each task a preferred node. The load balancer then prefers to move tasks that are already away from their preferred node, and favors moves toward a preferred node ([`migrate_degrades_locality`](https://github.com/torvalds/linux/blob/v6.18/kernel/sched/fair.c#L9291)).

Some allocation patterns make the problem worse.

- **The migrated-parent trap.** A process starts on node 0 and allocates its heap there by first touch. The balancer then moves it to node 1. The threads it spawns afterwards tend to start near it, on node 1, and the shared heap remains remote until the kernel or the application migrates it.
- **The serial-initialization trap.** A single thread initializes a large array, so all of its pages are allocated on that thread's node. A parallel phase then reads the array from every node, and on a four-node machine one memory controller serves the whole machine while three are idle. The remedy is to initialize the array in parallel, with the partitioning the compute phase will use. That is application-level scheduling of *pages* rather than of threads.

## Placement Mechanisms

**Thread affinity.** Threads can be pinned to nodes (`sched_setaffinity`, `numactl --cpunodebind`), or the scheduler's NUMA domains can place them softly. Pinning makes placement predictable, at the risk of the load imbalance to which any affinity policy is exposed.

**Page placement policy.** The main [NUMA memory policies](https://www.kernel.org/doc/html/latest/admin-guide/mm/numa_memory_policy.html) are `default`, `bind`, `preferred` and `interleave`. `default` falls back to the system default, which is local allocation, i.e. first touch. `bind` allocates only from the given nodes. `preferred` tries one node, then falls back to the nearest others. `interleave` spreads pages round-robin across nodes.

Interleaving gives up best-case locality in exchange for a uniform average cost, since every access averages over the topology. It suits shared structures accessed evenly from every node, such as page caches and large hash tables, because it spreads load that would otherwise concentrate on one memory controller. Linux applies it to itself for this reason. The system default policy interleaves during boot, so that boot-time allocations do not all land on the boot node, and large boot-time hash tables are spread across nodes ([`hashdist`](https://docs.kernel.org/admin-guide/kernel-parameters.html), on by default for 64-bit NUMA).

**Page migration.** Data can also be moved to the compute, either explicitly (`migrate_pages`, `move_pages`) or automatically. Linux's [automatic NUMA balancing](https://docs.kernel.org/admin-guide/sysctl/kernel.html#numa-balancing) (`kernel.numa_balancing`) periodically unmaps a window of each task's address space, 256 MB by default. The resulting hinting faults serve as samples of which node accesses each page. Once a task has been scanned a few times, a page migrates toward the faulting node only after two consecutive samples come from that node. This [two-stage filter](https://github.com/torvalds/linux/blob/v6.18/kernel/sched/fair.c#L1968) discards one-off accesses. The kernel can instead move the task toward its pages, and it considers both.

The default target is one full pass over a task every 1 to 60 s, but scanning is capped at 2,560 MB/s ([`task_scan_min`](https://github.com/torvalds/linux/blob/v6.18/kernel/sched/fair.c#L1510)). One pass over a task with a 64 GB resident set therefore takes at least 65,536 MB / 2,560 MB/s = 25.6 s. Access patterns that shift faster than this are never followed, and the probing remains as overhead. The kernel documentation advises disabling the feature for workloads already bound to nodes.

**Replication.** Read-mostly data can be replicated on every node (per-node copies of lookup tables, per-node caches), so every read is local. The cost is memory, plus writes that must update every copy. Mainline Linux does not replicate user pages, so applications do this themselves.

## Locality vs. Fairness vs. Utilization

**Locality vs. utilization.** Leaving a core on node 1 idle, instead of migrating a node-0 thread to it, preserves locality and leaves capacity unused. The break-even point depends on how memory-bound the thread is. Suppose it spends a fraction $f$ of its local run time stalled on cache misses, and a remote miss costs $r$ times a local one. Each unit of work then takes $1 + f(r-1)$ times as long remotely. With $f = 0.5$ and an assumed $r = 1.5$, the factor is 1.25, and the thread progresses at 80% of its local rate. That exceeds the 50% it would get sharing a node-0 core with one other thread. With $f = 0.1$ the remote penalty is 5%.

Linux does not compute this per thread. Its scheduling domains encode a general reluctance instead. A domain's balancing interval starts at its CPU count in milliseconds, so the domains that span nodes are balanced least often. While the destination node is lightly loaded, the balancer leaves a small imbalance between nodes in place, so that a pair of communicating tasks stays on one node ([`adjust_numa_imbalance`](https://github.com/torvalds/linux/blob/v6.18/kernel/sched/fair.c#L1408)). The comment beside the idle-CPU case in `migrate_degrades_locality` states the policy: "Leaving a core idle is often worse than degrading locality."

**Locality vs. fairness.** A fair scheduler in the [[systems/scheduling/3-network-and-packet/fair-queueing-wfq-and-drr|max-min sense]] equalizes CPU time. At unequal memory distance, equal CPU time yields unequal *progress*, because a thread running remotely completes less work per allocated cycle. Fairness in progress would require weighting CPU time by achieved IPC. Linux's fair class accounts CPU time only, so the distortion lasts as long as the placement does.

**Packing vs. spreading.** Threads bound by memory bandwidth perform better spread across nodes, where each uses its own controller (the scaling argument of the bandwidth benchmark). Threads that communicate heavily or share cache perform better packed onto one node, where coherence traffic stays on the package, as in the [[systems/performance/microbenchmarks/false_sharing|false sharing benchmark]]. A scheduler that cannot tell the two kinds apart must guess between opposite placements. Gang-scheduled parallel jobs remove the guess by requesting a topology.

Datacenter schedulers face the same structure one level up, in the tradeoff between [[systems/scheduling/4-cluster-and-datacenter/cluster-scheduling-and-dominant-resource-fairness|placement quality and queue fairness]], with rack locality in place of socket locality.

## Diagnosing Placement Problems

A NUMA problem often appears as low IPC on a busy machine with no visibly saturated resource, because the saturated resource is the interconnect.

`numactl --hardware` shows the topology, node distances and per-node free memory. A full node forces remote allocations regardless of policy. `/proc/<pid>/numa_maps` (or `numastat -p <pid>`) shows how many of a process's pages sit on each node.

The per-node counters in [`numastat`](https://docs.kernel.org/admin-guide/numastat.html) count *allocations*, not accesses. `numa_miss` and `numa_foreign` rise when allocations fall back from the preferred node, typically because it is full. `other_node` counts pages allocated on a node for a CPU on another node. Remote *accesses* are measured with hardware counters (`perf stat -e node-loads,node-load-misses`, or the offcore-response events).

The simplest experiment runs the workload under `numactl --cpunodebind=0 --membind=0` and compares it with an unpinned run. Pinning to a single node lowers the nominal parallelism. If the pinned run still outperforms the unpinned configuration, the balancer's placement is costing more than the extra cores provide, and explicit placement will improve throughput.

## Related Notes

- [[systems/scheduling/2-parallel-and-multiprocessor/multiprocessor-scheduling|Multiprocessor Scheduling]]
- [[systems/scheduling/2-parallel-and-multiprocessor/work-stealing-affinity-and-numa|Work Stealing, Affinity, and NUMA]]
- [[systems/performance/microbenchmarks/bandwidth|Memory Bandwidth Benchmarks]]
- [[systems/performance/microbenchmarks/mlp|Memory-Level Parallelism Benchmarks]]
- [[systems/performance/microbenchmarks/false_sharing|False Sharing Benchmarks]]

## Sources

- [Lameter (2013), NUMA (Non-Uniform Memory Access): An Overview, ACM Queue 11(7)](https://queue.acm.org/detail.cfm?id=2513149)
- [Linux kernel docs, NUMA Memory Policy](https://www.kernel.org/doc/html/latest/admin-guide/mm/numa_memory_policy.html)
- [Linux kernel docs, sysctl `numa_balancing`](https://docs.kernel.org/admin-guide/sysctl/kernel.html#numa-balancing)
- [Linux kernel docs, NUMA policy hit/miss statistics](https://docs.kernel.org/admin-guide/numastat.html)
- [Linux v6.18, `kernel/sched/fair.c`](https://github.com/torvalds/linux/blob/v6.18/kernel/sched/fair.c)
- [Drepper (2007), What Every Programmer Should Know About Memory](https://www.akkadia.org/drepper/cpumemory.pdf), section 5
- [LWN, Memory part 4: NUMA support](https://lwn.net/Articles/254445/)
