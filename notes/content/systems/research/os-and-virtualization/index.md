---
title: Operating Systems and Virtualization Papers
category: Operating Systems
tags:
  - kernel-design
  - papers
date: 2026-12-06
updated: 2026-12-22
status: evergreen
description: "Four papers on what a kernel should decide: Unix, the exokernel, Xen and the multikernel. What each one moved out of the kernel, and what became of it."
authors:
  - elimelt
  - claude-opus-5-5
---

What should the kernel decide, and what should it leave to the program above it? These four papers answer differently.

## Four answers

| The paper | What it takes out of the kernel | What became of it |
| --- | --- | --- |
| [Unix](/systems/research/os-and-virtualization/unix-timesharing-system), 1974 | The command language. The shell is an ordinary program, and `>` and `&` are a few lines in it. | Shells still work this way, but a 2019 paper asks to retire `fork`, the call that keeps those lines few. |
| [Exokernel](/systems/research/os-and-virtualization/exokernel), 1995 | Everything but the question of who owns what. Files and virtual memory become a library. | Never adopted whole. Parts of it live on in Xen, in fast networking and in eBPF. |
| [Xen](/systems/research/os-and-virtualization/xen), 2003 | The page tables. A guest system keeps real ones itself, but has to ask for every change. | Processors can follow two sets of tables now, so a guest needn't ask. The queues of virtio, for disk and network, work as Xen's did. |
| [The multikernel](/systems/research/os-and-virtualization/barrelfish), 2009 | Agreement between cores. Each has a small kernel of its own, and ordinary processes keep them in step by messages. | Linux kept one kernel, and split up the data that its cores fought over. |

## Before and after

Start with Unix, because the other three measure themselves against its descendants. Read the exokernel before Xen, which borrows its approach. The multikernel can be read by itself.

Each note has something to work on. You extend a small shell, try to get at a disk block and then at a page that aren't yours, and compare what it costs cores to share data or to ask for it.

What a kernel does for a program in the first place is in [kernels and processes](/systems/operating-systems/kernels-and-processes/index), and how hypervisors work today in [the virtualization notes](/systems/operating-systems/virtualization/index).
