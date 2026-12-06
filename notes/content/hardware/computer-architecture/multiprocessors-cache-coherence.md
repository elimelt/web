---
title: Multiprocessors, Cache Coherence, and Memory Consistency
category: Computer Architecture
tags:
  - multiprocessor
  - cache-coherence
  - memory-consistency
  - mesi
  - atomics
  - fences
  - litmus-tests
  - false-sharing
  - synchronization
date: 2026-08-01
updated: 2026-12-01
authors:
  - elimelt
  - gpt-5.6-sol
  - gpt-6
  - claude-opus-5-5
status: draft
description: Coherence and consistency as separate properties; gem5's two-level MESI directory protocol traced through its SLICC source; RVWMO preserved program order with two litmus tests; and the ownership transfers behind false sharing.
sources:
  - title: RVWMO Memory Consistency Model (RISC-V unprivileged ISA manual)
    url: https://github.com/riscv/riscv-isa-manual/blob/main/src/unpriv/rvwmo.adoc
    type: spec
  - title: "gem5: MESI_Two_Level-L1cache.sm"
    url: https://github.com/gem5/gem5/blob/stable/src/mem/ruby/protocol/MESI_Two_Level-L1cache.sm
    type: source
  - title: "gem5: MESI_Two_Level-L2cache.sm"
    url: https://github.com/gem5/gem5/blob/stable/src/mem/ruby/protocol/MESI_Two_Level-L2cache.sm
    type: source
---

**Cache coherence** is the property that, for each memory location, all cores observe the writes to that location in a single order. A **memory consistency model** specifies which orderings of loads and stores to multiple locations a program may observe.

Coherence is a guarantee about one location at a time; consistency governs the order in which one core's accesses to *different* locations become visible to others. A machine can be fully coherent and still allow two cores to disagree about the order in which two different variables were written, as the [[#Litmus test: store buffering (SB)|store-buffering test]] shows. The two properties are often conflated.

## Coherence: single-location agreement

Hennessy and Patterson state coherence as three conditions on each location X: (1) a read of X by core P that follows a write of X by P, with no write of X by another core in between, returns the value P wrote; (2) a read of X by core B that follows a write of X by core A returns the value A wrote, if the two accesses are sufficiently separated in time and no other write of X intervenes; (3) writes to X are **serialized**, so all cores see them in the same order. Protocols enforce them through the **single-writer, multiple-reader (SWMR)** invariant (Nagarajan, Sorin, Hill and Wood, *A Primer on Memory Consistency and Cache Coherence*): at any moment a line has either one core that may read and write it or any number of cores that may only read it, and a core that gains access receives the value left by the last writer. A write therefore begins by revoking every other core's access.

### Directory MESI, traced through gem5

**MESI** gives each cached line one of four states: **M**odified (dirty, sole owner, may write without a coherence request), **E**xclusive (clean, sole owner, may also write without one), **S**hared (clean, possibly cached elsewhere, must request ownership before writing) and **I**nvalid (not present). A **directory** records, per line, which caches hold a copy and in what state. A requester sends its request to the directory, which forwards it to the owner or sends invalidations only to the caches that hold the line.

In gem5's `MESI_Two_Level` protocol the directory is the shared, inclusive L2. Each L2 entry keeps a sharer list and the identity of an exclusive owner, and each L1 sends its requests to the L2 bank that the address maps to. The stable L1 transitions are the following.

```mermaid
stateDiagram-v2
    [*] --> I
    I --> S: Load, GETS, other L1s hold the line
    I --> E: Load, GETS, no other L1 holds it
    I --> M: Store, GETX, after all acks
    S --> M: Store, UPGRADE, after all acks
    S --> I: Inv, or silent eviction
    E --> M: Store, no request
    E --> S: Fwd_GETS, data to requester and L2
    E --> I: Fwd_GETX, Inv, or eviction (PUTX)
    M --> S: Fwd_GETS, data to requester and L2
    M --> I: Fwd_GETX, Inv, or eviction (PUTX)
```

The SLICC source declares these states together with the transient states an implementation needs while a request is in flight:

```text
state_declaration(State, desc="Cache states", default="L1Cache_State_I") {
  // Base states
  NP, AccessPermission:Invalid, desc="Not present in either cache";
  I, AccessPermission:Invalid, desc="a L1 cache entry Idle";
  S, AccessPermission:Read_Only, desc="a L1 cache entry Shared";
  E, AccessPermission:Read_Only, desc="a L1 cache entry Exclusive";
  M, AccessPermission:Read_Write, desc="a L1 cache entry Modified", format="!b";

  // Transient States
  IS, AccessPermission:Busy, desc="L1 idle, issued GETS, have not seen response yet";
  IM, AccessPermission:Busy, desc="L1 idle, issued GETX, have not seen response yet";
  SM, AccessPermission:Read_Only, desc="L1 idle, issued GETX, have not seen response yet";
```

(from [gem5 `MESI_Two_Level-L1cache.sm`](https://github.com/gem5/gem5/blob/stable/src/mem/ruby/protocol/MESI_Two_Level-L1cache.sm))

### A write to a shared line

Suppose cores 0, 1 and 2 hold a line in S and core 0 stores to it. The protocol proceeds as follows.

1. Core 0 moves from S to SM and sends `UPGRADE` to the L2. In SM the line keeps its read permission.
2. The L2 moves from SS (shared) to the blocking state SS_MB, sends `INV` to cores 1 and 2, and sends core 0 an acknowledgement that tells it to expect two invalidation acks.
3. Cores 1 and 2 move from S to I and send `ACK` directly to core 0.
4. When the count of outstanding acks reaches zero, core 0 moves from SM to M, performs the store, and sends `Exclusive_Unblock` to the L2, which records core 0 as owner (state MT).

The transaction uses seven messages, and the store waits for three message delays: core 0 to the L2, the L2 to the sharers, and the sharers back to core 0. While in SS_MB the L2 stalls every other request to the line (`zz_stallAndWaitL1RequestQueue`) until the unblock arrives, which serializes writes to the line.

Transient states define the response to messages that arrive mid-transaction. If core 1 also stores to the line and its `UPGRADE` reaches the L2 first, core 0, still in SM, receives an `INV`, acknowledges it and moves to IM (`transition(SM, Inv, IM)`). Core 0 is then no longer a sharer, so the L2 treats its `UPGRADE` as a `GETX` and returns data along with ownership.

When another core requests a line that this core owns, the L1 applies these transitions from M:

```text
transition(M, Fwd_GETX, I) {
  forward_eviction_to_cpu;
  d_sendDataToRequestor;
  l_popRequestQueue;
}
transition(M, {Fwd_GETS, Fwd_GET_INSTR}, S) {
  d_sendDataToRequestor;
  d2_sendDataToL2;
  l_popRequestQueue;
}
```

(from [gem5 `MESI_Two_Level-L1cache.sm`](https://github.com/gem5/gem5/blob/stable/src/mem/ruby/protocol/MESI_Two_Level-L1cache.sm))

On a forwarded write request the dirty data goes directly to the requester, the new owner; the L2 copy stays stale, as its MT state already records. On a forwarded read request the owner keeps a clean shared copy and also sends the data to the L2 (`d2_sendDataToL2`), which must hold the current value once no L1 owns the line. The transitions from E are the same. Evictions differ by state: a line in S is dropped without a message, but a line in E or M is evicted with a `PUTX` to the L2, which carries data only when the line is dirty. Notifying the L2 on a clean E eviction keeps its owner field exact; a request forwarded before the `PUTX` arrives is answered from the evicting cache's buffer (state M_I).

### Snooping vs. directory

**Snooping**: every request is broadcast to every cache, and each cache checks its tags and responds (invalidates, or supplies data). No sharer state is stored, and a shared bus provides the total order of requests that write serialization needs. Every cache examines every request, including caches without a copy, so broadcast bandwidth and tag lookups grow with core count.

**Directory**: an entry per line tracks the sharers, so messages go point to point to the caches involved. The costs are directory storage (a bit per potential sharer per line, or a sharer list) and an extra hop of indirection (core to directory to sharers, instead of core to bus). Many multicore designs combine the two: a snoop filter, or the sharer bits of an inclusive shared cache such as gem5's L2, limits which caches a request reaches.

## Consistency: cross-location ordering, via RVWMO

RVWMO defines a total **global memory order** over every hart's loads and stores, constrained by **preserved program order (PPO)**. An operation $a$ that precedes $b$ in one hart's program order must also precede it in the global order if any of thirteen rules holds. The rules fall into four groups: overlapping addresses (for example, $b$ is a store to an address that $a$ also accesses), explicit synchronization (fences and acquire or release annotations), syntactic dependencies (an address dependency orders any later access; a data or control dependency orders only a later store), and pipeline dependencies. PPO does **not** order a store before a later load to a different address unless a fence or annotation does; store buffers rely on this relaxation.

### Litmus test: store buffering (SB)

In the following test on two harts, `x` and `y` both start at 0, and `t0` contains 1 on both harts.

```text
Hart 0:               Hart 1:
sw t0, 0(x_addr)      sw t0, 0(y_addr)
lw a0, 0(y_addr)      lw a1, 0(x_addr)
```

Under RVWMO, `a0 = 0, a1 = 0` is a **legal** outcome: no PPO rule orders either hart's store before its load. Each store can wait in its hart's store buffer while the following load reads the other variable from memory and returns 0. x86-TSO permits the same outcome, since store-to-later-load is the one reordering TSO allows.

The outcome does not involve store-to-load forwarding, which applies only when a load reads an address that a buffered store wrote ([[systems/performance/microbenchmarks/store_fwd|measured here]]). Inserting `fence w, r` (or the stronger `fence rw, rw`) between each hart's store and load forbids the outcome. PPO rule 4 then places each store before its own hart's load in the global order. If `a0 = 0`, the load value axiom (a load returns the value of the latest store to that byte among the stores that precede it in global order or in program order) requires that hart 0's load precede hart 1's store to `y` in the global order. The order is then store `x`, load `y`, store `y`, load `x`, and hart 1's load returns 1.

### Litmus test: message passing (MP)

Here `data` and `flag` start at 0, and `t0` contains 1 on hart 0.

```text
Hart 0:                    Hart 1:
sw t0, 0(data_addr)        lw a0, 0(flag_addr)   # spin until a0 == 1
fence w, w                 fence r, r
sw t0, 0(flag_addr)        lw a1, 0(data_addr)
```

The fences make it **illegal** for hart 1 to observe `flag == 1` and `data == 0`. By PPO rule 4, `fence w, w` places the store to `data` before the store to `flag` in the global order, and `fence r, r` places the load of `flag` before the load of `data`. If the load of `flag` returns 1, the load value axiom requires that the store to `flag` precede it in the global order. The global order is then store `data`, store `flag`, load `flag`, load `data`, so the load of `data` returns 1. Removing either fence permits `flag == 1, data == 0`, so both the publisher and the subscriber must supply ordering.

## False sharing: coherence traffic without any real conflict

[[systems/performance/microbenchmarks/false_sharing|The false-sharing benchmark]] gives each thread its own counter and increments it with an atomic `lock add`. On the Emerald Rapids VM used there, an increment costs 49.8 ns when two threads' counters share a 64-byte line and 5.9 ns when each counter has its own line (8.5x). With four threads in one line the costs are 135.7 ns and 6.3 ns (21.7x).

In terms of the protocol traced above (x86 messages differ, but ownership moves the same way), an atomic increment needs the line in M or E. Core 0's increment leaves the line in M. Core 1's increment of a different counter in the same line misses and sends `GETX`; the directory forwards it to core 0, which sends the dirty line to core 1 and moves to I (`M, Fwd_GETX -> I`). Core 0's next increment repeats the exchange in the other direction. Every increment by a core other than the previous writer waits for one cache-to-cache transfer, measured at 91 to 119 ns on that machine. The protocol is correct, but its granularity (whole 64-byte lines) turns logically independent writes into contention for ownership of one line. Padding each counter to its own line removes the transfers. `perf c2c` locates such lines by sampling loads and stores, grouping the samples by cache line, and reporting HITM events (loads that hit a Modified line in another core's cache).

## Edge cases and limits

- **Coherence provides no atomicity across two locations.** A protocol can be fully coherent per line and still allow a thread to observe half of a two-word update; preventing that requires a guarantee from the consistency model or from locking.
- **RCsc and RCpc annotations differ on a release followed by an acquire.** PPO rules 5 and 6 make annotations one-directional: an acquire is ordered before every later access of its hart, and a release after every earlier one. Rule 7 orders a release before a later acquire only when both are RCsc, so an SB test written with a store-release and a load-acquire forbids `a0 = a1 = 0` with RCsc annotations and permits it with RCpc ones. RISC-V's `aq` and `rl` bits on AMOs and LR/SC are RCsc; RCpc annotations appear only implicitly, on every access under the Ztso extension.
- **Directory storage grows with core count.** A directory tracking full sharer bit-vectors costs $O(\text{cores})$ bits per line; coarser encodings (limited pointers, coarse vectors) reduce storage at the cost of precision and can cause spurious invalidations when the encoding cannot represent the exact sharer set.

## Sources

- [RVWMO Memory Consistency Model](https://github.com/riscv/riscv-isa-manual/blob/main/src/unpriv/rvwmo.adoc)
- [gem5: MESI_Two_Level-L1cache.sm](https://github.com/gem5/gem5/blob/stable/src/mem/ruby/protocol/MESI_Two_Level-L1cache.sm)
- [gem5: MESI_Two_Level-L2cache.sm](https://github.com/gem5/gem5/blob/stable/src/mem/ruby/protocol/MESI_Two_Level-L2cache.sm)
- Hennessy and Patterson, *Computer Architecture: A Quantitative Approach*, thread-level parallelism chapter
- Nagarajan, Sorin, Hill and Wood, *A Primer on Memory Consistency and Cache Coherence*, 2nd ed.

## Related notes

- [[systems/performance/microbenchmarks/false_sharing|false sharing benchmarks]]
- [[systems/performance/microbenchmarks/store_fwd|store-to-load forwarding benchmarks]]
- [[systems/distributed-systems/replication-and-consistency/consistency|distributed systems consistency models]]
- [[systems/distributed-systems/replication-and-consistency/distributed-cache-coherence|distributed cache coherence]]
- [[hardware/computer-architecture/caches-virtual-memory|caches, virtual memory, and memory systems]]
- [[hardware/computer-architecture/interconnects-noc-dma|interconnects, NoCs, DMA, and memory controllers]]
