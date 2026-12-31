---
title: Operating Systems and Virtualization Papers
category: Operating Systems
tags:
  - kernel-design
  - papers
date: 2026-12-06
updated: 2026-12-22
status: evergreen
description: "Notes on four papers about the structure of an operating system: Unix, the exokernel, Xen and the multikernel. What each moved out of the kernel, and what later systems kept."
authors:
  - elimelt
  - claude-opus-5-5
---

Each of these four papers moves a different part of the operating system out of the kernel.

<span id="four-answers"></span>

## The papers

| Paper | What it moves out of the kernel | Later developments |
| --- | --- | --- |
| [Unix](/systems/research/os-and-virtualization/unix-timesharing-system), 1974 | The command language. The shell is an ordinary program that implements `>` and `&` in a few lines. | Shells still work this way. A 2019 paper proposes to retire `fork`, the call that keeps this code short. |
| [Exokernel](/systems/research/os-and-virtualization/exokernel), 1995 | Everything except the record of who owns each resource. Files and virtual memory become a library. | Never adopted whole. Parts of it are used in Xen, fast networking and eBPF. |
| [Xen](/systems/research/os-and-virtualization/xen), 2003 | The page tables. A guest system holds the real ones, but Xen checks every change. | Processors can now follow two sets of tables, so guests change their own without a request. The disk and network queues of virtio, a standard for virtual devices, work as Xen's did. |
| [The multikernel](/systems/research/os-and-virtualization/barrelfish), 2009 | Consistency between cores. Each core has its own small kernel, and ordinary processes keep these kernels consistent by messages. | Linux kept one kernel and split up the data that its cores contended for. |

<span id="before-and-after"></span>

## Reading order

Start with Unix, because the other three papers compare their systems with its descendants. Read the exokernel before Xen, which uses the same approach. The multikernel can be read on its own.

[Kernels and processes](/systems/operating-systems/kernels-and-processes) covers what a kernel does for programs, and [the virtualization notes](/systems/operating-systems/virtualization) cover how hypervisors work today.
