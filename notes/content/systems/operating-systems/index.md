---
title: Operating Systems
aliases:
  - systems/operating-systems/lecture-notes/index
category: Operating Systems
date: 2026-07-31
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: "Where to go with a question about operating systems: five things a program believes about its machine, what is really there, and the section on each. Also the order of the course."
sources:
  - title: Operating systems course lecture notes
    type: lecture
  - title: "Operating Systems: Principles and Practice"
    url: https://www.kea.nu/files/textbooks/ospp/
    type: textbook
---

A program behaves as if it had a processor, a large memory and a disk to itself. Most sections here take one belief of this kind and show what is really there.

## What a program believes

Begin with [Kernels and Processes](/systems/operating-systems/kernels-and-processes) if the subject is new to you. It explains what a process is, and how the kernel stays in charge while a program has the processor.

| A program believes | In fact | Read |
| --- | --- | --- |
| The processor is mine. | It can be taken away between any two instructions, and other threads may change the same data. | [Concurrency](/systems/operating-systems/concurrency); [Scheduling](/systems/scheduling) for who runs next |
| My memory is all there. | Much of it is backed by real memory only once it is used, and may not stay so. | [Memory Management](/systems/operating-systems/memory), with a series on running short |
| What I wrote is on the disk. | For a while it is only in memory, and a power cut can lose it or leave half of it. | [Storage and File Systems](/systems/operating-systems/storage-and-file-systems) |
| The kernel stays as it is while I run. | Somebody may have put a new function into it a minute ago. | [eBPF](/systems/operating-systems/ebpf), in six parts |
| This machine is real. | It may be a process on another machine. | [Virtualization](/systems/operating-systems/virtualization), in six parts |

## In course order

Seven notes follow a course and its textbook, *Operating Systems: Principles and Practice*:

| Chapter | About |
| ---: | --- |
| 1 | [What an operating system is for](/systems/operating-systems/kernels-and-processes/1-introductions) |
| 2 | [How a program enters the kernel](/systems/operating-systems/kernels-and-processes/2-the-kernel-abstraction) |
| 3 | [Starting programs and connecting them](/systems/operating-systems/kernels-and-processes/3-the-programming-interface) |
| 4 | [Threads](/systems/operating-systems/concurrency/4-concurrency-and-threads) |
| 5 | [Locks and condition variables](/systems/operating-systems/concurrency/5-synchronizing-access-to-shared-objects) |
| 11 | [File names, and what deleting one does](/systems/operating-systems/storage-and-file-systems/11-file-systems-overview) |
| 13 | [Finding a file's bytes on the disk](/systems/operating-systems/storage-and-file-systems/13-files-and-directories) |

The [chapter table](/systems/operating-systems/reference) has the rest of the book. If you need C or GDB for it, there is a [short review](/systems/operating-systems/section-notes/section-1).

## Neighbours

- [The Linux network stack](/systems/networks/linux-stack): how a packet gets from the card to a waiting program, and out again.
- [Security](/systems/security): how a kernel limits a program that may be hostile.
- [Microbenchmarks](/systems/performance/microbenchmarks): what caches, TLBs and cores cost, measured.
- [Papers](/systems/research/os-and-virtualization): Unix, the exokernel, Xen and the multikernel.
- Windows: three notes, two under [memory](/systems/operating-systems/memory) and one on [kernel objects](/systems/operating-systems/kernels-and-processes/windows-objects-handles-refcounts).
