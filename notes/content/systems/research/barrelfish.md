---
title: The Multikernel, A new OS architecture for scalable multicore systems
aliases:
  - systems-research/barrelfish
category: Systems Research
tags:
  - os
  - operating-system
  - systems
  - multicore
  - kernel
  - paper-notes
date: 2025-02-12
updated: 2026-12-01
authors:
  - elimelt
  - claude-opus-5-5
status: incomplete
description: Review notes on the Multikernel (Barrelfish) paper, which structures the OS as a distributed system of per-core kernels that communicate by message passing.
sources:
  - title: "The Multikernel: A new OS architecture for scalable multicore systems (SOSP 2009)"
    url: https://people.inf.ethz.ch/troscoe/pubs/sosp09-barrelfish.pdf
    type: paper
---

[The Multikernel](https://people.inf.ethz.ch/troscoe/pubs/sosp09-barrelfish.pdf) (Baumann et al., SOSP 2009) proposes an operating system architecture for multicore machines in which the OS is a distributed system of per-core kernels that share no state and communicate only by explicit message passing. Barrelfish is the paper's implementation of the architecture.

In a conventional kernel, all cores share one copy of each kernel data structure, kept consistent by locks and cache coherence. In a multikernel, each core keeps its own copy, and a change on one core reaches the others as a message.

## Citation

- [The Multikernel: A new OS architecture for scalable multicore systems](https://people.inf.ethz.ch/troscoe/pubs/sosp09-barrelfish.pdf), Baumann et al., SOSP 2009.

## Problem

Traditional OS architectures scale poorly on multicore hardware. Optimizations tend to be specific to a particular workload and a particular choice of hardware, so they become obsolete as machines change. Traditional kernels also contain extensive shared state, global data structures in shared memory that cause bottlenecks and unforeseen interactions between components. As core counts grow and hardware becomes more heterogeneous, this shared-state design ceases to scale.

## Main idea

The multikernel treats the machine as a network of independent cores and structures the OS as a distributed system. Each core runs its own OS instance, and all inter-core communication happens through explicit message passing rather than shared memory. The paper argues that this model matches the structure of the hardware (networked, heterogeneous) more closely than the sequential shared-state model, and that it allows communication to be pipelined.

## Mechanism

The design rests on three principles stated in the paper:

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
    style R1 fill:#e8f5e9,stroke:#2e7d32
    style R2 fill:#e8f5e9,stroke:#2e7d32
    style R3 fill:#e8f5e9,stroke:#2e7d32
```

On each core, Barrelfish runs a privileged CPU driver and a user-mode monitor. The CPU driver is single-threaded, event-driven and nonpreemptable; it enforces protection and time-slices the processes on its core. The monitor runs the agreement protocols that keep replicated state, such as memory allocation tables and address-space mappings, consistent across cores.

Messages travel over URPC, in which a region of shared memory carries cache-line-sized messages from one sender to one receiver, and the receiver polls the last word of the line, which the sender writes last, so it never reads a partial message. On the paper's 16-core AMD machine (four quad-core Opterons), one URPC message takes about 450 cycles between cores on the same die and about 550 between sockets.

Only the CPU driver and the message transport are hardware-specific. A system knowledge base (SKB) records the machine's topology and measured latencies, and the OS queries it at run time to choose transports and multicast trees.

## Why message passing over shared memory

The paper gives four reasons:

- Machines, and even individual cores within a machine, are diverse. Hardware-specific shared-memory optimizations do not transfer across them.
- Even on cache-coherent systems, the underlying hardware already operates as a message-passing system, since cache coherence protocols exchange messages between caches.
- Shared state causes cores to stall on cache misses while cache lines migrate between cores. In the paper's microbenchmark on the 16-core machine, when all 16 cores update the same data, each update costs almost 12,000 extra cycles of stalls. Sending each update to one server core by message has lower latency once an update touches four or more cache lines, and the requesting core can continue other work until the reply arrives.
- Coherence protocols become more expensive as core counts grow, and programmable devices such as NICs and GPUs are already not cache coherent with the CPUs.

## Evidence

The main case study is unmapping a page, which requires a TLB shootdown: every core that may cache the old translation must invalidate it. Linux and Windows send an inter-processor interrupt (IPI) to each such core. Barrelfish sends messages to the monitors. Since one message per core makes latency grow linearly with core count, it uses a two-level multicast in which the initiating core messages one core per socket, which forwards to the rest of its socket. A NUMA-aware variant contacts the highest-latency sockets first. On the 32-core machine, the message-based unmap quickly outperforms the IPI-based mechanisms of Linux 2.6.26 and Windows Server 2008 R2 Beta.

OpenMP and SPLASH-2 programs run on Barrelfish with little penalty relative to Linux, and on a 4-core machine IP loopback reaches 2154 Mbit/s against 1823 Mbit/s for Linux. The authors caution that "it would be wrong to draw any quantitative conclusions" from comparing a new research system with heavily tuned commercial kernels.

## Assumptions and limits

The argument assumes that messages between cores are inexpensive relative to the coherence traffic they replace, which the paper demonstrates on the cache-coherent x86 machines available to its authors. The benefit on large non-coherent or heterogeneous machines is an extrapolation, since the paper evaluates neither.

Because it never shares data, the paper does not measure when sharing would beat replication. The authors note that the CPU driver/monitor split adds a constant overhead of several thousand cycles to calls from processes into the OS. The evaluation does not cover complex application workloads or higher-level services such as storage.

## Sources

- [The Multikernel: A new OS architecture for scalable multicore systems](https://people.inf.ethz.ch/troscoe/pubs/sosp09-barrelfish.pdf)

## Related notes

- [[systems/operating-systems/lecture-notes/components|Components of an OS]]
- [[systems/operating-systems/v1-kernels-and-processes/1-introductions|What Is an Operating System?]]
- [[systems/research/exokernel|Exokernel]]
- [[systems/research/xen|Xen and the Art of Virtualization]]
- [[systems/research/locality-principle|The Locality Principle]]
