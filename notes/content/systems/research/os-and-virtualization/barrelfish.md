---
title: The Multikernel, A new OS architecture for scalable multicore systems
aliases:
  - systems-research/barrelfish
  - systems/research/barrelfish
category: Systems Research
tags:
  - os
  - operating-system
  - systems
  - multicore
  - kernel
  - paper-notes
date: 2025-02-12
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: incomplete
description: "Notes on the Multikernel (Barrelfish) paper, which structures the OS as a distributed system of per-core kernels that share no state and communicate by message passing."
sources:
  - title: "The Multikernel: A new OS architecture for scalable multicore systems (SOSP 2009)"
    url: https://people.inf.ethz.ch/troscoe/pubs/sosp09-barrelfish.pdf
    type: paper
---

On a 16-core AMD machine, when all 16 cores update the same data, each update costs almost 12,000 extra cycles of stalls. The cores stall on cache misses while cache lines migrate between them. Sending each update by message to one server core has lower latency once an update touches four or more cache lines, and the requesting core can continue other work until the reply arrives.

Baumann et al. use that microbenchmark in [The Multikernel](https://people.inf.ethz.ch/troscoe/pubs/sosp09-barrelfish.pdf) (SOSP 2009) as one argument against shared kernel state. In a conventional kernel, all cores share one copy of each kernel data structure, kept consistent by locks and cache coherence. The paper's architecture instead makes the operating system a distributed system of per-core kernels that share no state. Each core keeps its own copy, and a change on one core reaches the others as an explicit message. Barrelfish is the paper's implementation of the architecture.

## Shared state and changing hardware

The paper argues that traditional OS architectures scale poorly on multicore hardware. Their optimizations tend to be specific to a particular workload and a particular choice of hardware, and they become obsolete as machines change.

Traditional kernels also contain extensive shared state. Global data structures in shared memory cause bottlenecks and unforeseen interactions between components. As core counts grow and hardware becomes more heterogeneous, this shared-state design ceases to scale.

A multikernel treats the machine as a network of independent cores. The paper argues that this model matches the structure of the hardware (networked, heterogeneous) more closely than the sequential shared-state model, and that it allows communication to be pipelined.

## Why message passing over shared memory

Besides the cost of migrating cache lines, the paper points to the diversity of machines, and even of individual cores within a machine. Hardware-specific shared-memory optimizations do not transfer across them. Even on cache-coherent systems, the underlying hardware already operates as a message-passing system, since cache coherence protocols exchange messages between caches. Coherence protocols also become more expensive as core counts grow, and programmable devices such as NICs and GPUs are already not cache coherent with the CPUs.

## Design principles

The paper states the design as principles:

1. Make all inter-core communication explicit.
2. Make the OS structure hardware-neutral.
3. View state as replicated instead of shared.

Under the third principle, sharing becomes an optimization introduced behind the replication interface where the hardware makes it inexpensive. The Barrelfish prototype "never shares data."

```mermaid
flowchart LR
    subgraph C1[Core 1]
        OS1[OS node]
        R1[State replica]
        OS1 --- R1
    end
    subgraph C2[Core 2]
        OS2[OS node]
        R2[State replica]
        OS2 --- R2
    end
    subgraph C3[Core 3]
        OS3[OS node]
        R3[State replica]
        OS3 --- R3
    end
    OS1 <-->|messages| OS2
    OS2 <-->|messages| OS3
    OS1 <-->|messages| OS3
```

## Barrelfish

On each core, Barrelfish runs a privileged CPU driver and a user-mode monitor. The CPU driver is single-threaded, event-driven and nonpreemptable. It enforces protection and time-slices the processes on its core. The monitor runs the agreement protocols that keep replicated state, such as memory allocation tables and address-space mappings, consistent across cores.

Messages travel over URPC. A region of shared memory carries cache-line-sized messages from one sender to one receiver. The sender writes the last word of the line last, and the receiver polls that word, so it never reads a partial message. On the paper's 16-core AMD machine (four quad-core Opterons), one URPC message takes about 450 cycles between cores on the same die and about 550 between sockets.

Only the CPU driver and the message transport are hardware-specific. A system knowledge base (SKB) records the machine's topology and measured latencies. The OS queries it at run time to choose transports and multicast trees.

## TLB shootdown and other results

The main case study is unmapping a page, which requires a TLB shootdown. Every core that may cache the old translation must invalidate it. Linux and Windows send an inter-processor interrupt (IPI) to each such core. Barrelfish sends messages to the monitors.

One message per core would make latency grow linearly with core count. Barrelfish instead uses a two-level multicast, in which the initiating core messages one core per socket and that core forwards to the rest of its socket. A NUMA-aware variant contacts the highest-latency sockets first. On the 32-core machine, the message-based unmap quickly outperforms the IPI-based mechanisms of Linux 2.6.26 and Windows Server 2008 R2 Beta.

OpenMP and SPLASH-2 programs run on Barrelfish with little penalty relative to Linux. On a 4-core machine IP loopback reaches 2154 Mbit/s, compared with 1823 Mbit/s for Linux. The authors caution that "it would be wrong to draw any quantitative conclusions" from comparing a new research system with heavily tuned commercial kernels.

## Assumptions and limits

The argument assumes that messages between cores are inexpensive relative to the coherence traffic they replace. The paper demonstrates this on the cache-coherent x86 machines available to its authors. The benefit on large non-coherent or heterogeneous machines is an extrapolation, since the paper evaluates neither.

Because Barrelfish never shares data, the paper does not measure when sharing would outperform replication. The authors note that the CPU driver/monitor split adds a constant overhead of several thousand cycles to calls from processes into the OS. The evaluation does not cover complex application workloads or higher-level services such as storage.

## Sources

- [The Multikernel: A new OS architecture for scalable multicore systems](https://people.inf.ethz.ch/troscoe/pubs/sosp09-barrelfish.pdf), Baumann et al., SOSP 2009.

## Related notes

- [[systems/operating-systems/kernels-and-processes/components|Components of an OS]]
- [[systems/operating-systems/kernels-and-processes/1-introductions|What Is an Operating System?]]
- [[systems/research/os-and-virtualization/exokernel|Exokernel]]
- [[systems/research/os-and-virtualization/xen|Xen and the Art of Virtualization]]
- [[systems/research/design-principles/locality-principle|The Locality Principle]]
