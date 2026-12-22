---
title: Concurrency
aliases:
  - systems/operating-systems/v2-concurrency/index
category: Operating Systems
tags:
  - operating systems
  - concurrency
  - threads
  - synchronization
date: 2026-12-06
updated: 2026-12-22
status: evergreen
description: Index of the notes on threads, their implementation, synchronizing access to shared objects with locks and condition variables, and memory ordering.
authors:
  - elimelt
  - claude-opus-5-5
---

Threads of one process share its address space, so their concurrent access to shared data must be synchronized to prevent lost updates and inconsistent reads. Each thread is a single sequence of execution, with its own registers and stack, that the operating system schedules independently of other threads in the same process.

[[systems/operating-systems/concurrency/4-concurrency-and-threads|Concurrency and threads]] follows chapter 4 of *Operating Systems: Principles and Practice* (OSPP): the thread abstraction and how the kernel and user-level libraries implement it, including the context switch. [[systems/operating-systems/concurrency/5-synchronizing-access-to-shared-objects|Synchronizing access to shared objects]] follows chapter 5. It builds locks and condition variables on that model, implements locks from atomic instructions up to the Linux futex, and measures their throughput and fairness. Beneath the locks lies the [[systems/operating-systems/concurrency/memory-ordering|memory ordering]] that hardware and C11 atomics provide. CPU scheduling policies are in [[systems/scheduling/index|scheduling]], and the cost of threads writing to one cache line is measured in the [[systems/performance/microbenchmarks/false_sharing|false sharing benchmarks]].

## Threads

- [[systems/operating-systems/concurrency/4-concurrency-and-threads|Concurrency and Threads]]: the thread abstraction and life cycle, thread control blocks, kernel and user-level threads with context switching and scheduler activations, and event-driven programming and data parallelism as alternatives.

## Synchronization

- [[systems/operating-systems/concurrency/5-synchronizing-access-to-shared-objects|Synchronizing Access to Shared Objects]]: lost updates, the guarantees of a lock, the bounded queue and readers/writers lock built from locks and condition variables, test-and-set, ticket, MCS and queueing locks, the Linux mutex and futexes, throughput and fairness measured from 1 to 16 threads on a 4-core machine, and an interactive two-thread race.

## Memory ordering

- [[systems/operating-systems/concurrency/memory-ordering|Memory Ordering, Litmus Tests, and Atomics]]: sequential consistency, the x86-TSO store-buffer model, five litmus tests under x86, ARMv8 and POWER, C11 memory orders and what GCC emits for them, and litmus tests and fence costs measured on an x86 VM, with an interactive model explorer.
