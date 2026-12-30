---
title: Kernels and Processes
aliases:
  - systems/operating-systems/v1-kernels-and-processes/index
category: Operating Systems
tags:
  - processes-and-threads
date: 2026-12-06
updated: 2026-12-22
status: evergreen
description: "Notes on the roles of an operating system, user and kernel mode, system calls, processes and handles, and on preemption and scheduling in Linux. They follow chapters 1 to 3 of Operating Systems: Principles and Practice."
authors:
  - elimelt
  - claude-opus-5-5
---

These notes cover how a kernel isolates programs from each other and from itself, and the interface through which programs request its services. A program runs directly on the processor, but it can reach a disk, another program or the kernel's memory only through the kernel.

They follow chapters 1 to 3 of [*Operating Systems: Principles and Practice*](/systems/operating-systems/reference). In each chapter's section, the first note covers the chapter and the others build on it. The three chapter notes are meant to be read in order.

<span id="1-what-the-system-is-for"></span>

## Chapter 1: roles of an operating system

- [What Is an Operating System?](/systems/operating-systems/kernels-and-processes/1-introductions): referee, illusionist and glue, a Linux kernel built without optional protection, scheduling policies, availability, and my 2023 answers to the chapter's exercises.

<span id="2-crossing-into-the-kernel"></span>

## Chapter 2: isolation and entry into the kernel

- [The Kernel Abstraction](/systems/operating-systems/kernels-and-processes/2-the-kernel-abstraction): what the kernel must replace, check or copy at a system call, shown on a small kernel and in Linux, with signals and the measured cost of a crossing.
- [Hardware Modes](/systems/operating-systems/kernels-and-processes/kernel-abstraction): the privilege check in x86 processors, and which instructions run, fault or are ignored in user mode.
- [Components of an OS](/systems/operating-systems/kernels-and-processes/components): monolithic kernels and microkernels, and the measured cost of a file system that runs in a process.

<span id="3-asking-it-for-things"></span>

## Chapter 3: processes, system calls and handles

- [The Programming Interface](/systems/operating-systems/kernels-and-processes/3-the-programming-interface): `fork`, `exec`, pipes and `posix_spawn`, compared with `CreateProcess` on Windows.
- [Processes](/systems/operating-systems/kernels-and-processes/processes): the kernel's record of a process, zombies, what `fork` and `exec` preserve, and the reuse of process IDs.
- [Handle Tables](/systems/operating-systems/kernels-and-processes/handle-tables): file descriptors, open file descriptions and files, and the effect of shell redirections on each.
- [Objects, Handles and Reference Counts](/systems/operating-systems/kernels-and-processes/windows-objects-handles-refcounts): when a Windows kernel object loses its name, and when its memory is freed.

<span id="once-you-want-linux-itself"></span>

## Preemption and scheduling in Linux

- [Kernel Preemption](/systems/operating-systems/kernels-and-processes/kernel-preemption): where Linux can take the CPU from a task that is running kernel code, and how long a woken task waits under each preemption model. It assumes the chapter 2 note.
- [Linux Scheduler Internals](/systems/operating-systems/kernels-and-processes/linux-scheduler-internals): how EEVDF chooses the next task, with bandwidth limits, load balancing and `sched_ext`. It assumes [uniprocessor scheduling](/systems/scheduling/1-single-resource/uniprocessor-scheduling).

## Related notes

- [Threads](/systems/operating-systems/concurrency/4-concurrency-and-threads): chapter 4 of the book.
- [Operating systems papers](/systems/research/os-and-virtualization): Unix, the exokernel, Xen and the multikernel, four designs that differ in what the kernel contains.
