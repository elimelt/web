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
description: "Notes on threads that share memory: how threads are implemented, locks and condition variables, and the order in which other cores observe loads and stores."
authors:
  - elimelt
  - claude-opus-5-5
---

These notes cover threads that share memory. The first two follow chapters 4 and 5 of [the textbook](/systems/operating-systems/reference), and beginners should read the three in order.

1. [Concurrency and Threads](/systems/operating-systems/concurrency/4-concurrency-and-threads): a thread library in about fifty lines of C, what is stored for a waiting thread, preemption by a timer, and the cost of a switch in user space and in the kernel.
2. [Synchronizing Access to Shared Objects](/systems/operating-systems/concurrency/5-synchronizing-access-to-shared-objects): races between a check and the action that relies on it, in a queue, in a lock and in going to sleep.
3. [Memory Ordering](/systems/operating-systems/concurrency/memory-ordering): how processors and compilers reorder memory accesses, which results a short program can have, and which fences forbid them. Only code that shares data without a lock needs this, because a lock also orders the accesses.

## Related notes

- [Kernel preemption](/systems/operating-systems/kernels-and-processes/kernel-preemption): when a thread can lose the CPU while it runs kernel code.
- [Multiprocessor scheduling](/systems/scheduling/2-parallel-and-multiprocessor/multiprocessor-scheduling): which core each thread runs on.
- [False sharing](/systems/performance/microbenchmarks/false_sharing): a reason why a program with correct locks can still be slow.
