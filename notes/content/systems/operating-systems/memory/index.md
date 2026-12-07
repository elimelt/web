---
title: Memory Management
category: Operating Systems
tags:
  - operating systems
  - virtual-memory
  - paging
  - tlb
date: 2026-12-06
updated: 2026-12-07
status: evergreen
description: "Index of the notes on virtual memory: paging, the TLB, page faults and page replacement, and Windows memory management."
---

Virtual memory gives each process a private address space. Page tables, walked by the hardware and cached in the TLB, translate its virtual addresses to physical ones, and the kernel chooses which pages occupy physical memory at any time. The translation mechanism and the replacement policy are separate concerns, and the notes treat them separately.

[[systems/operating-systems/memory/paging|Virtual memory and paging]] introduces page tables, demand paging, replacement and the working set model, and [[systems/operating-systems/memory/tlb|the TLB]] covers the translation cache and the mechanisms page tables support. [[systems/operating-systems/memory/page-faults|Page faults]] is the measured counterpart to both, with fault costs on Linux and replacement policies compared on real program traces. The two Windows notes describe one system in detail. Measurements of TLB reach and page walk cost are in the [[systems/performance/microbenchmarks/tlb|TLB benchmarks]], and [[systems/research/design-principles/locality-principle|the locality principle]] recounts how the working set model arose.

## Translation and policy

- [[systems/operating-systems/memory/paging|Virtual Memory and Paging]]: page tables, address translation and PTE contents, demand paging, replacement algorithms from FIFO to clock, and the working set model.
- [[systems/operating-systems/memory/tlb|Translation Lookaside Buffer (TLB)]]: how the TLB caches translations, how misses, shootdowns and context switches are handled, and shared libraries, memory-mapped files and soft faults.

## Faults and replacement

- [[systems/operating-systems/memory/page-faults|How the Operating System Handles Page Faults]]: the causes and kernel handling of a fault, measured fault costs on Linux, FIFO, CLOCK, LRU, ARC and OPT compared on real program traces with an interactive simulator, and the time and memory cost of page tables.

## Windows

- [[systems/operating-systems/memory/windows-memory-management|Windows Memory Management]]: PFN page states, working set trimming with the standby and modified lists, the idle-user problem and SuperFetch, and an exam question on write strides.
- [[systems/operating-systems/memory/windows-rtz|Hard Lessons Learned: Windows RtlZeroMemory]]: how early Windows NT zeroed memory through floating-point registers that its interrupt path did not save, the file system bug that followed, and how kernels now restrict floating-point use.
