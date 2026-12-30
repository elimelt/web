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
description: "Three notes for three questions about threads that share memory: who is running, who may touch the data, and in what order another core sees the writes."
authors:
  - elimelt
  - claude-opus-5-5
---

Two threads that never touch the same memory can run in any order, and neither will notice. Once they share something, the order matters, and three questions come up. If the subject is new to you, take them from the top.

**Who is running?** [Concurrency and Threads](/systems/operating-systems/concurrency/4-concurrency-and-threads) builds a thread library in about fifty lines of C. Afterwards you can say what is left of a thread while it waits, why switching costs more in the kernel, and what goes wrong when a timer strikes at a bad moment. It follows chapter 4 of [the textbook](/systems/operating-systems/reference).

Two notes elsewhere go on from there. [Kernel preemption](/systems/operating-systems/kernels-and-processes/kernel-preemption) is about when a thread can lose the CPU in the middle of the kernel's own code, and [multiprocessor scheduling](/systems/scheduling/2-parallel-and-multiprocessor/multiprocessor-scheduling) about which core each thread should get.

**Who may touch this?** In [Synchronizing Access to Shared Objects](/systems/operating-systems/concurrency/5-synchronizing-access-to-shared-objects) you choose the next thread until a queue breaks. You learn to spot the gap between a check and the action that relies on it, in a queue, in a lock and in going to sleep. It follows chapter 5. If the locks are right and the program is still slow, look at [false sharing](/systems/performance/microbenchmarks/false_sharing).

**In what order does another core see the writes?** Let each of two threads raise a flag and then look at the other's. Whichever looks second should see a flag up, yet on an x86 machine both saw the other's down in 2.8% of 50 million tries. [Memory Ordering](/systems/operating-systems/concurrency/memory-ordering) lets you work out which results a short program can have, and which fence forbids the bad ones. You need it only for code that shares data without a lock, because a lock keeps the order for you.
