---
title: Kernels and Processes
aliases:
  - systems/operating-systems/v1-kernels-and-processes/index
category: Operating Systems
tags:
  - operating systems
  - kernel
  - processes
  - system calls
date: 2026-12-06
updated: 2026-12-11
status: evergreen
description: Index of the notes on what an operating system is, how the kernel isolates processes, the system call interface, and kernel objects and handles.
---

The kernel is the part of the operating system that runs with full hardware privilege. Dual-mode operation lets it isolate processes from each other and from itself, and it exposes its services through system calls, which validate their arguments before acting on them. A process is the unit of isolation: an address space, CPU state, and the kernel resources it holds through handles.

Three notes follow chapters 1 to 3 of *Operating Systems: Principles and Practice* (OSPP), and the others are lecture notes that cover the same ground in more mechanical detail, such as where x86 and MIPS store the current mode or what a handle table contains. The groups below pair each chapter note with the lecture notes on its topic; reading the chapter notes in order gives the main line.

## What an operating system is

- [[systems/operating-systems/kernels-and-processes/1-introductions|What Is an Operating System?]]: OSPP chapter 1 on the roles of an operating system, virtualization and design goals, with answers to the chapter's design exercises.
- [[systems/operating-systems/kernels-and-processes/components|Components of an OS]]: the services an OS provides, and monolithic, layered and microkernel structures compared.

## Dual-mode operation

- [[systems/operating-systems/kernels-and-processes/2-the-kernel-abstraction|The Kernel Abstraction]]: OSPP chapter 2 on dual-mode isolation, mode transfer on x86, system call validation, and the same mechanisms applied to booting and virtual machines.
- [[systems/operating-systems/kernels-and-processes/kernel-abstraction|Hardware Modes]]: what the hardware restricts in user mode, how the CPU enters and leaves kernel mode, and where the mode is stored on x86 and MIPS.
- [[systems/operating-systems/kernels-and-processes/kernel-preemption|Kernel Preemption in Linux]]: where Linux can switch away from a task running kernel code under the none, voluntary, full, lazy and PREEMPT_RT models, why lazy became the default in Linux 7.0, and the measured latency a non-preemptible kernel copy adds under none.
- [[systems/operating-systems/kernels-and-processes/linux-scheduler-internals|Linux Scheduler Internals]]: how the 6.18 fair class picks a task under EEVDF (lag, eligibility, virtual deadlines, slice protection and requested slices), with CPU bandwidth control, the fair deadline server, load balancing, sched_ext, core scheduling and proxy execution, and measured wakeup latency, throttling and balancing times.

## Processes and system calls

- [[systems/operating-systems/kernels-and-processes/3-the-programming-interface|Syscall API Reference]]: OSPP chapter 3 on the UNIX process and I/O system calls, fork, exec and wait compared with Windows CreateProcess, pipes and dup2, and monolithic kernels and microkernels.
- [[systems/operating-systems/kernels-and-processes/processes|Processes]]: the components of a process, the address-space layout, and process IDs.

## Handles and kernel objects

- [[systems/operating-systems/kernels-and-processes/handle-tables|Handle Tables]]: the process control block, state queues, context switches, per-process handle tables and the open-file table, and fork, exec, vfork and copy-on-write.
- [[systems/operating-systems/kernels-and-processes/windows-objects-handles-refcounts|Objects, Handles and Reference Counts]]: how the Windows object manager's handle and reference counts determine when an object's name disappears and when the object is freed, traced through closing a file.

## Related sections

- [[systems/research/os-and-virtualization/index|Operating systems and virtualization papers]] for Unix, the exokernel, Xen and the multikernel
