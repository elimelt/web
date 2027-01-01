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
description: "Notes on operating systems by topic, mostly on Linux: processes, concurrency, memory, file systems, eBPF and virtualization. With a reading order for beginners and a table that maps common problems to their causes."
sources:
  - title: Operating systems course lecture notes
    type: lecture
  - title: "Operating Systems: Principles and Practice"
    url: https://www.kea.nu/files/textbooks/ospp/
    type: textbook
---

An operating system divides a machine's processors, memory and storage among programs, and isolates the programs from each other. These notes cover how this works, mostly in Linux on x86-64.

<span id="in-course-order"></span>

## Reading order for beginners

These notes follow the order of the course textbook, *Operating Systems: Principles and Practice*. The [chapter table](/systems/operating-systems/reference) covers the whole book, and there is a [short review of C and gdb](/systems/operating-systems/section-notes/section-1).

| Chapter | Note | Subject |
| ---: | --- | --- |
| 1 | [What Is an Operating System?](/systems/operating-systems/kernels-and-processes/1-introductions) | The roles of an operating system |
| 2 | [The Kernel Abstraction](/systems/operating-systems/kernels-and-processes/2-the-kernel-abstraction) | User and kernel mode, system calls and signals |
| 3 | [The Programming Interface](/systems/operating-systems/kernels-and-processes/3-the-programming-interface) | `fork`, `exec`, pipes, and why a pipeline can hang |
| 4 | [Concurrency and Threads](/systems/operating-systems/concurrency/4-concurrency-and-threads) | Context switches and preemption |
| 5 | [Synchronizing Access to Shared Objects](/systems/operating-systems/concurrency/5-synchronizing-access-to-shared-objects) | Locks, condition variables and lost wakeups |
| 8 | [Virtual Memory and Paging](/systems/operating-systems/memory/paging) | Page tables, demand paging and copy-on-write |
| 9 | [Page Faults](/systems/operating-systems/memory/page-faults) | Fault handling and page replacement |
| 11 | [File Systems, Introduction and Overview](/systems/operating-systems/storage-and-file-systems/11-file-systems-overview) | Links, and deleted files that still use disk space |
| 13 | [Files and Directories](/systems/operating-systems/storage-and-file-systems/13-files-and-directories) | How a path leads to blocks on the disk |

<span id="what-a-program-believes"></span>

## Topics

- [Kernels and Processes](/systems/operating-systems/kernels-and-processes): privilege levels, system calls, file descriptors, Linux scheduling, and Windows kernel objects.
- [Concurrency](/systems/operating-systems/concurrency): threads, condition variables, locks, and the reordering of memory accesses.
- [Memory Management](/systems/operating-systems/memory): paging, the TLB, page faults, Linux under memory pressure (seven parts), and Windows.
- [Storage and File Systems](/systems/operating-systems/storage-and-file-systems): names and links, disk I/O, the layout of ext4, and the effects of a power failure.
- [eBPF](/systems/operating-systems/ebpf): programs that run inside the Linux kernel: loading, verification, compilation, maps and hooks.
- [Virtualization](/systems/operating-systems/virtualization): hypervisors, the virtual processor, memory and devices, live migration, and inspecting a guest from outside.

## Common problems

| Problem | Likely cause | Note |
| --- | --- | --- |
| `kill -9` does not remove a process | It has already exited, and its parent has not collected the exit status (a zombie) | [Processes](/systems/operating-systems/kernels-and-processes/processes) |
| A container is slow, although its average CPU use is below its limit | Its threads use up the CPU time for a period early, and are stopped until the next period | [Linux Scheduler Internals](/systems/operating-systems/kernels-and-processes/linux-scheduler-internals) |
| Code without locks occasionally reads old values | The processor or the compiler reordered memory accesses | [Memory Ordering](/systems/operating-systems/concurrency/memory-ordering) |
| The kernel cannot allocate 64 KB with a gigabyte free | No free block is large enough (fragmentation) | [The buddy allocator](/systems/operating-systems/memory/page-frames) |
| A large copy slows down other programs | Their reads and `fsync` calls queue behind it at the disk | [The page cache](/systems/operating-systems/memory/page-cache) |
| A machine short of memory, without swap, reads constantly from its disk | Program code is evicted and read again, because heap and stack pages cannot be evicted | [Swap](/systems/operating-systems/memory/swap) |
| At a container's memory limit, the kernel kills a process other than the one that filled the memory | The out-of-memory (OOM) killer compares processes by their mapped pages, but the limit also counts unmapped ones, such as files in `/dev/shm` | [Memory limits](/systems/operating-systems/memory/limits-and-oom) |
| A saved file is empty after a power failure | It was renamed into place without `fsync`, on ext4 with its safeguard for this case (`auto_da_alloc`) off | [File System Crash Consistency](/systems/operating-systems/storage-and-file-systems/crash-consistency) |
| Memory freed in a virtual machine is not returned to the host | The guest records free pages only in its own memory | [Memory in virtual machines](/systems/operating-systems/virtualization/memory) |

<span id="neighbours"></span>

## Related sections

- [Scheduling](/systems/scheduling): processors, network links and clusters, and queueing theory.
- [The Linux network stack](/systems/networks/linux-stack): the path of a packet between the network card and a program.
- [Security](/systems/security): how Linux restricts programs, and defences against memory corruption and speculative execution.
- [Microbenchmarks](/systems/performance/microbenchmarks): the measured cost of cache misses, TLB misses and sharing between cores.
- [Operating systems papers](/systems/research/os-and-virtualization): Unix, the exokernel, Xen and the multikernel.
