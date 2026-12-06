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
status: evergreen
description: Index of the notes on what an operating system is, how the kernel isolates processes, the system call interface, and kernel objects and handles.
---

The kernel is the part of the operating system that runs with full hardware privilege. It isolates processes from one another and from itself, and it exposes its services through system calls. These notes cover the roles of an operating system, dual-mode operation, the process abstraction and the UNIX and Windows interfaces for creating and managing processes and the kernel objects they hold.

## Reading order

1. [[systems/operating-systems/kernels-and-processes/1-introductions|What Is an Operating System?]]
2. [[systems/operating-systems/kernels-and-processes/components|Components of an OS]]
3. [[systems/operating-systems/kernels-and-processes/kernel-abstraction|Hardware Modes]]
4. [[systems/operating-systems/kernels-and-processes/2-the-kernel-abstraction|The Kernel Abstraction]]
5. [[systems/operating-systems/kernels-and-processes/processes|Processes]]
6. [[systems/operating-systems/kernels-and-processes/3-the-programming-interface|Syscall API Reference]]
7. [[systems/operating-systems/kernels-and-processes/handle-tables|Handle Tables]]
8. [[systems/operating-systems/kernels-and-processes/windows-objects-handles-refcounts|Objects, Handles and Reference Counts]]
