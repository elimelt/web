---
title: Operating Systems and Virtualization Papers
category: Systems Research
tags:
  - systems research
  - operating systems
  - virtualization
  - papers
date: 2026-12-06
updated: 2026-12-22
status: evergreen
description: "Index of the paper notes on operating system structure and virtualization: Unix, the exokernel, Xen and the multikernel."
authors:
  - elimelt
  - claude-opus-5-5
---

Each paper proposes a structure for the operating system and evaluates it on the hardware of its time. Unix (1974) built a small kernel around a hierarchical file system in which devices are files, and a process model of fork, exec and pipes. The exokernel (1995) limits the kernel to multiplexing hardware securely and moves abstractions such as virtual memory and file systems into library operating systems. Xen (2003) modifies guest kernels so that many can share one x86 machine under a hypervisor. The multikernel (2009) runs a kernel per core, with no shared state and communication only by messages.

Publication order is a workable reading order. The course treatment of kernel structure, dual-mode operation and virtual machines is in [[systems/operating-systems/kernels-and-processes/index|kernels and processes]].

## Kernel structure

- [[systems/research/os-and-virtualization/unix-timesharing-system|The Unix Timesharing System]]: paper and lecture notes on the i-node file system, devices as special files, and the fork, exec and pipe process model.
- [[systems/research/os-and-virtualization/exokernel|Exokernel: An Operating System Architecture for Application-Level Resource Management]]: the separation of resource protection, kept in the kernel, from resource management, moved into application-level library operating systems.
- [[systems/research/os-and-virtualization/barrelfish|The Multikernel, A new OS architecture for scalable multicore systems]]: Barrelfish's per-core kernels communicating by message passing; the review is incomplete.

## Virtualization

- [[systems/research/os-and-virtualization/xen|Xen and the Art of Virtualization]]: why x86 motivated paravirtualization, Xen's guest interface, the cost of porting a guest, and the evaluation.
