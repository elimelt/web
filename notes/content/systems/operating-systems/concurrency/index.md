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
status: evergreen
description: Index of the notes on threads, their implementation, synchronizing access to shared objects with locks and condition variables, and memory ordering.
---

A thread is an independently scheduled sequence of execution within a process. Threads that share memory need synchronization to keep shared objects consistent. These notes cover the thread abstraction and its kernel and user-level implementations, then locks, condition variables and the shared objects built from them, and the memory ordering that hardware and C11 atomics provide underneath them. CPU scheduling policies are in the [[systems/scheduling/index|scheduling]] section.

## Reading order

1. [[systems/operating-systems/concurrency/4-concurrency-and-threads|Concurrency and Threads]]
2. [[systems/operating-systems/concurrency/5-synchronizing-access-to-shared-objects|Synchronizing Access to Shared Objects]]
3. [[systems/operating-systems/concurrency/memory-ordering|Memory Ordering, Litmus Tests, and Atomics]]
