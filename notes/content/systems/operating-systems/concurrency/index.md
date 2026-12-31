---
title: Concurrency
aliases:
  - systems/operating-systems/v2-concurrency/index
category: Operating Systems
tags:
  - concurrency
date: 2026-12-06
updated: 2026-12-22
status: evergreen
description: "Notes on threads that share memory: how threads are implemented, how condition variables and locks work and fail, and how processors and compilers reorder memory accesses."
authors:
  - elimelt
  - claude-opus-5-5
---

These notes cover threads that share memory. The first two follow chapters 4 and 5 of [the textbook](/systems/operating-systems/reference), and beginners should read the first three in order.

1. [Concurrency and Threads](/systems/operating-systems/concurrency/4-concurrency-and-threads): a thread library in about fifty lines of C, preemption by a timer, blocking calls, event loops, and the cost of a switch in user space and in the kernel.
2. [Synchronizing Access to Shared Objects](/systems/operating-systems/concurrency/5-synchronizing-access-to-shared-objects): why a condition wait needs a loop, how wakeups are lost, locks built from atomic instructions and a futex, and lock throughput with more threads than CPUs.
3. [Memory Ordering](/systems/operating-systems/concurrency/memory-ordering): which accesses processors and compilers reorder, how to derive the possible results of a short program, and which fences or C11 memory orders prevent the reordering. This matters for code that shares data without a lock, because a lock also orders the accesses.
4. [Spin-Waiting and Spinlocks](/systems/operating-systems/concurrency/spinlocks): what a waiting loop does to the lock's cache line, the `pause` instruction, and test-and-set, ticket, MCS and Linux's queued locks.

## Related notes

- [Kernel preemption](/systems/operating-systems/kernels-and-processes/kernel-preemption): when a thread can lose the CPU while it runs kernel code.
- [Multiprocessor scheduling](/systems/scheduling/2-parallel-and-multiprocessor/multiprocessor-scheduling): which core each thread runs on.
- [False sharing](/systems/performance/microbenchmarks/false_sharing): a reason why a program with correct locks can still be slow.
