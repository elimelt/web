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
description: "Notes on the roles of an operating system, user and kernel mode, system calls, processes, handles, and preemption and scheduling in Linux. They follow chapters 1 to 3 of Operating Systems: Principles and Practice."
authors:
  - elimelt
  - claude-opus-5-5
---

These notes follow chapters 1 to 3 of [*Operating Systems: Principles and Practice*](/systems/operating-systems/reference), on how a kernel isolates programs and the interface through which programs request its services. The first note under each chapter covers the chapter itself, and the others build on it.

<span id="1-what-the-system-is-for"></span>

## Chapter 1: roles of an operating system

- [What Is an Operating System?](/systems/operating-systems/kernels-and-processes/1-introductions): its three roles, a Linux kernel built without optional protection, scheduling policies, availability, and my 2023 answers to the chapter's exercises.

<span id="2-crossing-into-the-kernel"></span>

## Chapter 2: isolation and entry into the kernel

- [The Kernel Abstraction](/systems/operating-systems/kernels-and-processes/2-the-kernel-abstraction): what the kernel must replace, check, copy and restore at a system call, in a small kernel and in Linux, and the measured cost of a mode transfer.
- [User Mode and Kernel Mode](/systems/operating-systems/kernels-and-processes/user-mode-and-kernel-mode): the privilege check in x86 processors, and which instructions run, fault or are ignored in user mode.
- [Monolithic Kernels and Microkernels](/systems/operating-systems/kernels-and-processes/monolithic-kernels-and-microkernels): the two designs compared, the measured cost of a file system that runs in a process, and recovery after a crash.

<span id="3-asking-it-for-things"></span>

## Chapter 3: processes, system calls and handles

- [The Programming Interface](/systems/operating-systems/kernels-and-processes/3-the-programming-interface): `fork`, `exec`, pipes and `posix_spawn`, compared with `CreateProcess` on Windows.
- [Processes](/systems/operating-systems/kernels-and-processes/processes): the kernel's record of a process, zombies, what `fork` and `exec` preserve, and the reuse of process IDs.
- [File Descriptors and Handle Tables](/systems/operating-systems/kernels-and-processes/file-descriptors): file descriptors, the open file descriptions they point to, the order of shell redirections, and inheritance across `fork`.
- [Objects, Handles and Reference Counts](/systems/operating-systems/kernels-and-processes/windows-objects-handles-refcounts): when a Windows kernel object's name is removed, and when its memory is freed.

<span id="once-you-want-linux-itself"></span>

## Preemption and scheduling in Linux

- [Kernel Preemption in Linux](/systems/operating-systems/kernels-and-processes/kernel-preemption): where Linux can switch away from a task inside a system call, and how long a woken task waits. Read the chapter 2 note first.
- [Linux Scheduler Internals](/systems/operating-systems/kernels-and-processes/linux-scheduler-internals): how earliest eligible virtual deadline first (EEVDF) chooses the next task, the effect of a shorter time slice, CPU limits, load balancing, and schedulers written in eBPF (`sched_ext`). Read [uniprocessor scheduling](/systems/scheduling/1-single-resource/uniprocessor-scheduling) first.

## Related notes

- [Threads](/systems/operating-systems/concurrency/4-concurrency-and-threads): chapter 4 of the book.
- [Operating systems papers](/systems/research/os-and-virtualization): Unix, the exokernel, Xen and the multikernel.
