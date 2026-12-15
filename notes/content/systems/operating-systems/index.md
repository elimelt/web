---
title: Operating Systems
aliases:
  - systems/operating-systems/lecture-notes/index
category: Operating Systems
tags:
  - operating systems
  - processes
  - threads
  - virtual-memory
  - file systems
date: 2026-07-31
updated: 2026-12-14
authors:
  - elimelt
  - claude-opus-5-5
status: evergreen
description: Index of the operating systems notes, grouped into kernels and processes, concurrency, memory management, storage, and virtualization.
sources:
  - title: Operating systems course lecture notes
    type: lecture
  - title: "Operating Systems: Principles and Practice"
    url: https://www.kea.nu/files/textbooks/ospp/
    type: textbook
---

An operating system is the software that manages a computer's hardware resources and provides programs with abstractions over them, among them processes, threads, virtual memory and files. The notes are grouped by subject: kernels and processes, concurrency, memory management, storage, and virtualization. Textbook chapter notes and lecture notes on the same subject sit together, and CPU scheduling and the hardware microbenchmarks have their own sections under [[systems/scheduling/index|scheduling]] and [[systems/performance/microbenchmarks/index|performance engineering]].

The conceptual sequence begins with [[systems/operating-systems/kernels-and-processes/2-the-kernel-abstraction|the kernel abstraction]] and [[systems/operating-systems/kernels-and-processes/3-the-programming-interface|the programming interface]], continues with the concurrency notes [[systems/operating-systems/concurrency/4-concurrency-and-threads|concurrency and threads]] and [[systems/operating-systems/concurrency/5-synchronizing-access-to-shared-objects|synchronization]], and reaches storage in [[systems/operating-systems/storage-and-file-systems/11-file-systems-overview|file systems overview]].

## Sections

- [[systems/operating-systems/kernels-and-processes/index|Kernels and processes]]: the kernel abstraction, system calls, processes, and kernel objects and handles
- [[systems/operating-systems/concurrency/index|Concurrency]]: threads and synchronization
- [[systems/operating-systems/memory/index|Memory management]]: paging, the TLB, page faults, and Windows memory management
- [[systems/operating-systems/storage-and-file-systems/index|Storage and file systems]]: I/O devices, disks and SSDs, and file system design
- [[systems/operating-systems/ebpf/index|eBPF]]: a six-part series from classic BPF to the instruction set, JIT, verifier, maps, hooks and BTF, with measurements on Linux 6.18
- [[systems/operating-systems/virtualization/index|Virtualization and hypervisors]]: a six-part series on KVM and QEMU, from trap-and-emulate to VM exits, nested paging, virtio, live migration and introspection
- [[systems/operating-systems/section-notes/section-1|Section notes]]: C and GDB review and lab questions
- Related sections: [[systems/scheduling/index|CPU scheduling]], [[systems/performance/microbenchmarks/index|memory and CPU microbenchmarks]]
- Reference: [[systems/operating-systems/reference|OSPP volumes]]
