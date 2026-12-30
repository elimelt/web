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

A kernel shares one processor, one memory and one disk among many programs. These notes cover how it does this, mostly in Linux on x86-64, and how one machine can run several kernels.

<span id="in-course-order"></span>

## Reading order for beginners

These nine notes are in the order of the course textbook, *Operating Systems: Principles and Practice*. For C and gdb, there is a [short review](/systems/operating-systems/section-notes/section-1).

| Chapter | Note | Subject |
| ---: | --- | --- |
| 1 | [What Is an Operating System?](/systems/operating-systems/kernels-and-processes/1-introductions) | The roles of an operating system, a Linux kernel without its optional protection, and scheduling policies |
| 2 | [The Kernel Abstraction](/systems/operating-systems/kernels-and-processes/2-the-kernel-abstraction) | User and kernel mode, system calls and signals |
| 3 | [The Programming Interface](/systems/operating-systems/kernels-and-processes/3-the-programming-interface) | Starting programs with `fork` and `exec`, and connecting them with pipes |
| 4 | [Concurrency and Threads](/systems/operating-systems/concurrency/4-concurrency-and-threads) | Context switches, preemption and thread libraries |
| 5 | [Synchronizing Access to Shared Objects](/systems/operating-systems/concurrency/5-synchronizing-access-to-shared-objects) | Locks and condition variables |
| 8 | [Virtual Memory and Paging](/systems/operating-systems/memory/paging) | Page tables, demand paging and copy-on-write |
| 9 | [Page Faults](/systems/operating-systems/memory/page-faults) | How the kernel handles a fault, and page replacement |
| 11 | [File Systems, Introduction and Overview](/systems/operating-systems/storage-and-file-systems/11-file-systems-overview) | File names, links, and what deleting a file does |
| 13 | [Files and Directories](/systems/operating-systems/storage-and-file-systems/13-files-and-directories) | How a path is resolved to blocks on the disk |

The [chapter table](/systems/operating-systems/reference) covers the rest of the book.

<span id="what-a-program-believes"></span>

## Topics

- [Kernels and Processes](/systems/operating-systems/kernels-and-processes): privilege levels, system calls, processes, file descriptors, and preemption and scheduling in Linux.
- [Concurrency](/systems/operating-systems/concurrency): threads, condition variables, locks, and the reordering of memory accesses.
- [Memory Management](/systems/operating-systems/memory): paging, the TLB and page faults.
- Linux under memory pressure, a series in seven parts: [the buddy allocator and fragmentation](/systems/operating-systems/memory/page-frames), [the slab allocator](/systems/operating-systems/memory/slab), [the page cache, writeback and readahead](/systems/operating-systems/memory/page-cache), [page reclaim](/systems/operating-systems/memory/reclaim), [swap, zram and zswap](/systems/operating-systems/memory/swap), [transparent huge pages](/systems/operating-systems/memory/huge-pages), and [memory limits and the OOM killer](/systems/operating-systems/memory/limits-and-oom).
- [Storage and File Systems](/systems/operating-systems/storage-and-file-systems): names and links, disk I/O, the layout of ext4, and the effects of a power cut.
- [eBPF](/systems/operating-systems/ebpf): six notes on programs that run inside the Linux kernel: loading, verification, maps, hooks, and portability between kernels.
- [Virtualization](/systems/operating-systems/virtualization): six notes on hypervisors, the virtual processor, memory and devices, live migration, and inspecting a guest from outside.
- Windows: [memory management](/systems/operating-systems/memory/windows-memory-management), [kernel objects and handles](/systems/operating-systems/kernels-and-processes/windows-objects-handles-refcounts), and an [early Windows NT bug](/systems/operating-systems/memory/windows-rtz) that left old data in zeroed memory.

## Common problems

| Problem | Likely cause | Note |
| --- | --- | --- |
| A pipeline hangs although its first command has finished | A process still has a write end of the pipe open | [The Programming Interface](/systems/operating-systems/kernels-and-processes/3-the-programming-interface) |
| A large process starts other programs slowly | `fork` copies its page tables | [The Programming Interface](/systems/operating-systems/kernels-and-processes/3-the-programming-interface) |
| `kill -9` does not remove a process | It has already exited (a zombie), and its parent has not collected the exit status | [Processes](/systems/operating-systems/kernels-and-processes/processes) |
| A container is slow, although its average CPU use is below its limit | Its threads use up the CPU time for a period early and are stopped until the next one | [Linux Scheduler Internals](/systems/operating-systems/kernels-and-processes/linux-scheduler-internals) |
| A thread sleeps although the condition it waits for is true | Its wakeup was lost, or the signal woke another thread | [Synchronizing Access to Shared Objects](/systems/operating-systems/concurrency/5-synchronizing-access-to-shared-objects) |
| Code without locks occasionally reads old values | The processor or the compiler reordered memory accesses | [Memory Ordering](/systems/operating-systems/concurrency/memory-ordering) |
| An allocation fails with a gigabyte of memory free | Fragmentation: no free block is large enough | [The buddy allocator](/systems/operating-systems/memory/page-frames) |
| A large copy slows down other programs | Their reads and `fsync` calls queue behind it at the disk | [The page cache](/systems/operating-systems/memory/page-cache) |
| A machine without swap reads constantly from its disk | Program code is evicted and read again, because idle heap and stack pages have to stay | [Swap](/systems/operating-systems/memory/swap) |
| A program uses far more memory than it writes | The first write to a 2 MB huge page allocates all of it | [Transparent huge pages](/systems/operating-systems/memory/huge-pages) |
| At a container's memory limit, the kernel kills a process that did not fill the memory | The OOM killer counts mapped pages, and the limit also counts others, such as files in `/dev/shm` | [Memory limits](/systems/operating-systems/memory/limits-and-oom) |
| A disk stays full after a large file is deleted | A program still has the file open, or the file has another name | [File Systems, Introduction and Overview](/systems/operating-systems/storage-and-file-systems/11-file-systems-overview) |
| A saved file is empty after a power cut | It was renamed into place without an `fsync` on the new file, and ext4's `auto_da_alloc` was off | [File Systems and Power Cuts](/systems/operating-systems/storage-and-file-systems/file-systems) |
| The kernel rejects a safe eBPF program | The verifier's bounds for a register are too wide | [The verifier](/systems/operating-systems/ebpf/verifier) |
| An eBPF program reads wrong values on another kernel | A struct field became narrower or changed its unit | [BTF and CO-RE](/systems/operating-systems/ebpf/btf-and-core) |
| Memory freed in a virtual machine is not returned to the host | The guest records free pages only in its own memory | [Memory in virtual machines](/systems/operating-systems/virtualization/memory) |
| A live migration never finishes | The guest writes memory faster than the link sends it, and the shortest possible pause exceeds the limit | [Live migration](/systems/operating-systems/virtualization/live-migration) |

<span id="neighbours"></span>

## Related sections

- [Scheduling](/systems/scheduling): scheduling on processors, network links and clusters, and queueing theory.
- [The Linux network stack](/systems/networks/linux-stack): the path of a packet from the network card to a waiting program, and out again.
- [Security](/systems/security): how Linux restricts programs that may be hostile, and defences against memory corruption and speculative execution.
- [Microbenchmarks](/systems/performance/microbenchmarks): the measured cost of cache misses, TLB misses and sharing between cores.
- [Operating systems papers](/systems/research/os-and-virtualization): Unix, the exokernel, Xen and the multikernel.
